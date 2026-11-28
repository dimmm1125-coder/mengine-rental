import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseNameStatus, parseUnifiedDiff } from './lib/diff.mjs';
import { gitOptional, gitText, pathExistsAt, showFile } from './lib/git.mjs';
import { emitReport } from './lib/report.mjs';
import { checkEmptyCommits, listNonMergeCommits } from './guard-empty-commits.mjs';
import { checkPrDescription } from './guard-pr-description.mjs';
import { checkProtectedFiles } from './guard-protected-files.mjs';
import { compareRedactionCounts, scanGitTree } from './guard-redaction-literals.mjs';
import { checkTestIntegrity } from './guard-test-integrity.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

export function runGuards(options = {}) {
  const repo = options.repo || process.env.GUARD_REPO || process.cwd();
  const eventName = options.eventName ?? process.env.GITHUB_EVENT_NAME ?? '';
  if (eventName === 'push') {
    console.log('push 事件只跑脚本自测，Guards 跳过 diff 检查。');
    return { ok: true, failures: [], warnings: [], skipped: 'push' };
  }

  const range = resolveRange(repo, options);
  const inner = options.inner === true || process.argv.includes('--inner') || process.env.GUARD_INNER === '1';
  const forcedBootstrap = options.bootstrap === true || process.argv.includes('--bootstrap');
  if (!inner && !forcedBootstrap && options.delegate !== false && pathExistsAt(repo, range.base, 'scripts/ci/run-guards.mjs')) {
    return delegateToBase(repo, range);
  }

  const bootstrap =
    forcedBootstrap || !pathExistsAt(repo, range.base, 'scripts/ci/run-guards.mjs');
  if (bootstrap) {
    console.log('引导模式：base 还没有 scripts/ci/run-guards.mjs，不拦截 scripts/ci 与 ci.yml 的新增。');
  }

  const diffText = gitText(repo, ['diff', '-M', '-U3', range.base, range.head]);
  const parsedFiles = parseUnifiedDiff(diffText);
  const byPath = new Map();
  for (const file of parsedFiles) {
    if (file.path) byPath.set(file.path, file);
    if (file.oldPath) byPath.set(file.oldPath, file);
  }
  const records = parseNameStatus(gitText(repo, ['diff', '-M', '-z', '--name-status', range.base, range.head]));
  const integrityFiles = records
    .filter((record) => record.path || record.oldPath)
    .map((record) => {
      const parsed = byPath.get(record.path) || (record.oldPath ? byPath.get(record.oldPath) : null);
      const basePath = record.oldPath || record.path;
      return {
        path: record.path,
        oldPath: record.oldPath,
        status: record.status,
        baseSource: record.status === 'A' ? '' : showFile(repo, range.base, basePath) || '',
        headSource: record.status === 'D' ? '' : showFile(repo, range.head, record.path) || '',
        hunks: parsed?.hunks || [],
      };
    });

  const allowlist = readBaseAllowlist(repo, range.base);
  const protectedChanges = records.map((record) => ({
    path: record.path,
    oldPath: record.oldPath,
    status: record.status,
    hunks: (byPath.get(record.path) || (record.oldPath ? byPath.get(record.oldPath) : null))?.hunks || [],
  }));

  const integrity = checkTestIntegrity(integrityFiles);
  const protectedFiles = checkProtectedFiles({
    changes: protectedChanges,
    bootstrap,
    allowlist,
    today: options.today,
  });
  const emptyCommits = checkEmptyCommits(listNonMergeCommits(repo, range.base, range.head));
  const prEvent = eventName === 'pull_request' || (eventName === '' && options.prBody != null) || (eventName === '' && process.env.PR_BODY != null && options.eventName == null);
  const pr = checkPrDescription({
    eventName: prEvent ? 'pull_request' : eventName,
    author: options.author ?? process.env.PR_AUTHOR ?? process.env.GITHUB_ACTOR ?? '',
    body: options.prBody ?? process.env.PR_BODY ?? '',
  });
  const baseline = readBaseline();
  const counts = scanGitTree(repo, range.head);
  const redaction = compareRedactionCounts(counts, baseline.files || {});

  const failures = [
    ...integrity.failures,
    ...protectedFiles.failures,
    ...emptyCommits.failures,
    ...pr.failures,
    ...redaction.failures,
  ];
  const warnings = [...integrity.warnings, ...redaction.warnings];
  return { ok: failures.length === 0, failures, warnings, bootstrap, base: range.base, head: range.head };
}

function resolveRange(repo, options) {
  const head = String(options.head || process.env.HEAD_SHA || gitText(repo, ['rev-parse', 'HEAD'])).trim();
  let base = String(options.base || process.env.BASE_SHA || '').trim();
  if (!base) {
    const baseRef = process.env.BASE_REF || 'main';
    const candidates = [`origin/${baseRef}`, baseRef];
    for (const ref of candidates) {
      if (gitOptional(repo, ['rev-parse', '--verify', ref]) == null) continue;
      base = gitText(repo, ['merge-base', ref, head]).trim();
      break;
    }
  }
  if (!base) throw new Error('无法确定比较基准。请设置 BASE_SHA，或保证 origin/main 可访问。');
  return { base, head };
}

function delegateToBase(repo, range) {
  const parent = mkdtempSync(path.join(tmpdir(), 'mengine-guards-'));
  const directory = path.join(parent, 'base');
  try {
    const added = spawnSync('git', ['-C', repo, 'worktree', 'add', '--detach', directory, range.base], {
      encoding: 'utf8',
    });
    if (added.status !== 0) {
      throw new Error((added.stderr || '无法检出 base 版本的守卫脚本').trim());
    }
    const child = spawnSync(process.execPath, [path.join(directory, 'scripts/ci/run-guards.mjs'), '--inner'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        GUARD_INNER: '1',
        GUARD_REPO: repo,
        BASE_SHA: range.base,
        HEAD_SHA: range.head,
      },
    });
    if (child.stdout) process.stdout.write(child.stdout);
    if (child.stderr) process.stderr.write(child.stderr);
    return {
      ok: child.status === 0,
      failures: child.status === 0 ? [] : [{ rule: 'delegated-base', message: 'base 版本的守卫未通过', file: '', line: 1 }],
      warnings: [],
      delegated: true,
      status: child.status,
    };
  } finally {
    spawnSync('git', ['-C', repo, 'worktree', 'remove', '--force', directory], { encoding: 'utf8' });
    rmSync(parent, { recursive: true, force: true });
  }
}

function readBaseAllowlist(repo, base) {
  const text = showFile(repo, base, 'scripts/ci/allowlist.json');
  if (text == null) return [];
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) throw new Error('scripts/ci/allowlist.json 必须是数组');
  return parsed;
}

function readBaseline() {
  const text = readFileSync(path.join(here, 'baselines/redaction-literals.json'), 'utf8');
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || !parsed.files) {
    throw new Error('脱敏字面量基线必须包含 files 对象');
  }
  return parsed;
}

function isDirectRun() {
  const entry = process.argv[1] ? path.resolve(process.argv[1]) : '';
  return entry === fileURLToPath(import.meta.url);
}

if (isDirectRun()) {
  try {
    const result = runGuards();
    if (!result.delegated) emitReport(result.failures, result.warnings);
    if (!result.ok) process.exit(1);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
