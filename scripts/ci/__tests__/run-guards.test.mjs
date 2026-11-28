import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runGuards } from '../run-guards.mjs';
import { VALID_PR_BODY, makeRepo } from './fixtures.mjs';
import { T } from './tokens.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const script = path.resolve(scriptDir, '../run-guards.mjs');
const scriptsRoot = path.resolve(scriptDir, '..');

function runCli(repo, env) {
  return execFileSync(process.execPath, [script], {
    cwd: repo.dir,
    encoding: 'utf8',
    env: { ...process.env, ...env, GUARD_REPO: repo.dir },
  });
}

test('push 事件没有 diff 可比时通过', () => {
  const result = runGuards({ eventName: 'push', repo: process.cwd() });
  assert.equal(result.ok, true);
  assert.equal(result.skipped, 'push');
});

test('引导模式放行只改说明文件的拉取请求', () => {
  const repo = makeRepo();
  try {
    repo.write('README.md', 'base\n');
    const base = repo.commit('base');
    repo.write('README.md', 'head\n');
    const head = repo.commit('head');
    const output = runCli(repo, {
      GITHUB_EVENT_NAME: 'pull_request',
      BASE_SHA: base,
      HEAD_SHA: head,
      PR_BODY: VALID_PR_BODY,
      PR_AUTHOR: 'someone',
    });
    assert.match(output, /引导模式/);
  } finally {
    repo.cleanup();
  }
});

test('引导模式拦住测试里的跳过标记', () => {
  const repo = makeRepo();
  try {
    repo.write('README.md', 'base\n');
    const base = repo.commit('base');
    repo.write('pkg/sample.test.ts', `it${T.skipMark}('名称', () => {});\n`);
    const head = repo.commit('head');
    assert.throws(
      () =>
        runCli(repo, {
          GITHUB_EVENT_NAME: 'pull_request',
          BASE_SHA: base,
          HEAD_SHA: head,
          PR_BODY: VALID_PR_BODY,
          PR_AUTHOR: 'someone',
        }),
      (error) => {
        const output = `${error.stdout || ''}${error.stderr || ''}`;
        assert.match(output, /forbidden-skip/);
        return error.status !== 0;
      },
    );
  } finally {
    repo.cleanup();
  }
});

test('base 已有入口脚本时用 base 版本拦住 work-context', () => {
  const repo = makeRepo();
  try {
    cpSync(scriptsRoot, path.join(repo.dir, 'scripts/ci'), { recursive: true });
    repo.write('README.md', 'base\n');
    const base = repo.commit('base');
    repo.write('apps/api/src/common/work-context.ts', 'export const touched = true;\n');
    const head = repo.commit('head');
    assert.throws(
      () =>
        runCli(repo, {
          GITHUB_EVENT_NAME: 'pull_request',
          BASE_SHA: base,
          HEAD_SHA: head,
          PR_BODY: VALID_PR_BODY,
          PR_AUTHOR: 'someone',
        }),
      (error) => {
        const output = `${error.stdout || ''}${error.stderr || ''}`;
        assert.match(output, /frozen-file/);
        assert.match(output, /work-context\.ts/);
        return error.status !== 0;
      },
    );
  } finally {
    repo.cleanup();
  }
});
