'use client';

import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, UserMinus } from 'lucide-react';
import { AUTH_CODES, type VisibleRangePolicyDto } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';

interface OrgNode {
  nodeType: string;
  id: string;
  label: string;
  children: OrgNode[];
}

interface MemberRow {
  id: string;
  userNumber: string;
  displayName: string;
  storeName?: string;
  positionName?: string;
  employmentStatus: string;
}

interface PositionSummary {
  id: string;
  roleCode: string;
  roleName: string;
  dataRange: string;
  memberCount: number;
}

interface PositionDetail {
  id: string;
  roleCode: string;
  roleName: string;
  isSuperManager: boolean;
  dataRange: 'SELF' | 'GROUP' | 'STORE' | 'CITY' | 'COMPANY';
  authCodes: string[];
  fieldMaskingConfig: Record<string, boolean>;
  visibleRangePolicy: VisibleRangePolicyDto;
}

const VISIBILITY_FLAG_LABELS: Array<{ key: keyof VisibleRangePolicyDto; label: string; group: 'SAME' | 'CROSS' }> = [
  { key: 'canSeeOtherDepositStatus', label: '查看本店他人已定房源', group: 'SAME' },
  { key: 'canSeeOtherTreatCheckOut', label: '查看本店他人待退房源', group: 'SAME' },
  { key: 'canSeeOtherTreatBarter', label: '查看本店他人待换房源', group: 'SAME' },
  { key: 'canSeeOtherTreatSublease', label: '查看本店他人待转租房源', group: 'SAME' },
  { key: 'canSeeRoomIsFreeze', label: '查看本店冻结房源', group: 'SAME' },
  { key: 'otherStoreNotRented', label: '查看跨店未租空房', group: 'CROSS' },
  { key: 'otherStoreOneselfDepositStatus', label: '查看跨店本人定金房', group: 'CROSS' },
  { key: 'otherStoreOneselfAlreadyRented', label: '查看跨店本人已租房', group: 'CROSS' },
  { key: 'otherStoreOneselfAlreadyRecv', label: '查看跨店本人收房', group: 'CROSS' },
  { key: 'otherStoreOtherTreatCheckOut', label: '查看跨店待退房源', group: 'CROSS' },
  { key: 'otherStoreOtherTreatBarter', label: '查看跨店待换房源', group: 'CROSS' },
  { key: 'otherStoreOtherTreatSublease', label: '查看跨店待转租房源', group: 'CROSS' },
  { key: 'otherStoreRoomIsFreeze', label: '查看跨店冻结房源', group: 'CROSS' },
];

export default function SettingsPage() {
  const { profile, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'org' | 'rbac' | 'rules' | 'dict' | 'quotas'>('org');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Resign transfer modal state
  const [resignTarget, setResignTarget] = useState<MemberRow | null>(null);
  const [successorId, setSuccessorId] = useState('');

  // RBAC state
  const [selectedPosId, setSelectedPosId] = useState('');
  const [editedPolicy, setEditedPolicy] = useState<VisibleRangePolicyDto | null>(null);

  // Rule inheritance state
  const [ruleScopeType, setRuleScopeType] = useState<'COMPANY' | 'STORE'>('COMPANY');
  const [ruleAdvanceDays, setRuleAdvanceDays] = useState('15');
  const [ruleBurnDays, setRuleBurnDays] = useState('30');

  // Dictionary add state
  const [newDictLabel, setNewDictLabel] = useState('');

  const { data: orgTree } = useQuery({
    queryKey: ['org-tree', profile?.companyId],
    enabled: Boolean(profile && tab === 'org'),
    queryFn: async () => (await apiRequest<OrgNode[]>('/api/v1/org/tree')).data,
  });

  const { data: members } = useQuery({
    queryKey: ['org-members', profile?.companyId],
    enabled: Boolean(profile && tab === 'org' && hasPermission(AUTH_CODES.SYSTEM_ORG_MANAGE)),
    queryFn: async () => (await apiRequest<MemberRow[]>('/api/v1/org/members?pageSize=50')).data,
  });

  const { data: positions } = useQuery({
    queryKey: ['rbac-positions', profile?.companyId],
    enabled: Boolean(profile && tab === 'rbac' && hasPermission(AUTH_CODES.SYSTEM_RBAC_MANAGE)),
    queryFn: async () => (await apiRequest<PositionSummary[]>('/api/v1/rbac/positions')).data,
  });

  const activePosId = selectedPosId || positions?.[0]?.id || '';
  const { data: positionDetail } = useQuery({
    queryKey: ['rbac-position-detail', activePosId],
    enabled: Boolean(profile && tab === 'rbac' && activePosId && hasPermission(AUTH_CODES.SYSTEM_RBAC_MANAGE)),
    queryFn: async () => (await apiRequest<PositionDetail>(`/api/v1/rbac/positions/${activePosId}`)).data,
  });

  useEffect(() => {
    if (positionDetail?.visibleRangePolicy) {
      setEditedPolicy(positionDetail.visibleRangePolicy);
    }
  }, [positionDetail]);

  const { data: effectiveRules } = useQuery({
    queryKey: ['rules-effective', profile?.companyId, ruleScopeType, profile?.storeId],
    enabled: Boolean(profile && tab === 'rules' && hasPermission(AUTH_CODES.SYSTEM_RULES_MANAGE)),
    queryFn: async () =>
      (
        await apiRequest<{ ruleKey: string; effectiveValue: Record<string, unknown>; sourceScope: string; keySources: Record<string, string> }[]>(
          `/api/v1/rules/effective?ruleDomain=RENTAL_DEFAULT&businessType=WHOLE${ruleScopeType === 'STORE' ? `&storeId=${profile!.storeId}` : ''}`,
        )
      ).data,
  });

  const { data: dictTree } = useQuery({
    queryKey: ['dict-tree', profile?.companyId],
    enabled: Boolean(profile && tab === 'dict'),
    queryFn: async () =>
      (
        await apiRequest<{ categoryCode: string; categoryName: string; items: { id: string; dictCode: string; itemKey: string; itemLabel: string }[] }[]>(
          '/api/v1/dictionaries/tree',
        )
      ).data,
  });

  const { data: quotas } = useQuery({
    queryKey: ['tenant-quotas', profile?.companyId],
    enabled: Boolean(profile && tab === 'quotas'),
    queryFn: async () =>
      (await apiRequest<{ id: string; quotaType: string; totalPurchased: number; usedAmount: number }[]>('/api/v1/tenant/quotas')).data,
  });

  const handleSaveRbacPolicy = async () => {
    if (!positionDetail || !editedPolicy) return;
    setStatusMsg(null);
    await apiRequest(`/api/v1/rbac/positions/${positionDetail.id}`, {
      method: 'PUT',
      body: {
        roleCode: positionDetail.roleCode,
        roleName: positionDetail.roleName,
        dataRange: positionDetail.dataRange,
        authCodes: positionDetail.authCodes,
        fieldMaskingConfig: positionDetail.fieldMaskingConfig,
        visibleRangePolicy: editedPolicy,
      },
    });
    setStatusMsg('16 维可见范围策略已保存并即时生效');
    await queryClient.invalidateQueries({ queryKey: ['rbac-position-detail'] });
  };

  const handleSaveRuleOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setStatusMsg(null);
    const scopeId = ruleScopeType === 'COMPANY' ? profile.companyId : profile.storeId;
    await apiRequest(`/api/v1/rules/${ruleScopeType}/${scopeId}`, {
      method: 'PUT',
      body: {
        ruleDomain: 'RENTAL_DEFAULT',
        businessType: 'WHOLE',
        ruleKey: 'rental_defaults:WHOLE',
        rulePayload: {
          tenantsAdvanceDays: Number(ruleAdvanceDays),
          burnHouseWarnDays: Number(ruleBurnDays),
        },
      },
    });
    setStatusMsg(`已在 ${ruleScopeType} 层级保存规则覆盖`);
    await queryClient.invalidateQueries({ queryKey: ['rules-effective'] });
  };

  const handleResignTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resignTarget) return;
    const succ = successorId || members?.find((m) => m.id !== resignTarget.id && m.employmentStatus === 'ACTIVE')?.id;
    if (!succ) return;
    const res = await apiRequest<{ transferredRooms: number; transferredContracts: number }>(
      `/api/v1/org/members/${resignTarget.id}/resign-transfer`,
      {
        method: 'POST',
        body: {
          successorMemberId: succ,
          leaveDate: new Date().toISOString().slice(0, 10),
          leaveReason: '岗位离职交接',
        },
      },
    );
    setResignTarget(null);
    setStatusMsg(`已完成离职交接：转移房间 ${res.data.transferredRooms} 间，合同 ${res.data.transferredContracts} 份`);
    await queryClient.invalidateQueries({ queryKey: ['org-members'] });
    await queryClient.invalidateQueries({ queryKey: ['org-tree'] });
  };

  const handleAddCustomDict = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDictLabel.trim()) return;
    await apiRequest('/api/v1/dictionaries/house_tag/items', {
      method: 'POST',
      body: {
        itemKey: `tag_${Date.now().toString().slice(-5)}`,
        itemLabel: newDictLabel.trim(),
        sortOrder: 50,
      },
    });
    setNewDictLabel('');
    setStatusMsg('已新增特色标签字典项');
    await queryClient.invalidateQueries({ queryKey: ['dict-tree'] });
  };

  const renderTree = (nodes: OrgNode[], depth = 0) =>
    nodes.map((n) => (
      <div key={n.id} style={{ paddingLeft: `${depth * 18}px` }} className="py-1 text-sm">
        <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">{n.nodeType}</span>
        <span className="text-slate-800">{n.label}</span>
        {n.children?.length > 0 && <div>{renderTree(n.children, depth + 1)}</div>}
      </div>
    ));

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-bold text-slate-900">组织权限、配置继承、字典与配额中心</h1>
          <p className="text-sm text-slate-500">城市/门店/员工组织树 · 16 维可见范围策略矩阵 · 公司/门店规则覆盖 · 7 大分类字典树</p>
        </div>

        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 text-sm font-medium">
          {[
            { id: 'org', label: '组织与离职交接' },
            { id: 'rbac', label: '职位权限与 16 维可见范围' },
            { id: 'rules', label: '三级规则继承链' },
            { id: 'dict', label: '7 大系统字典树' },
            { id: 'quotas', label: 'SaaS 配额账本' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setStatusMsg(null);
                setTab(t.id as typeof tab);
              }}
              className={`rounded-lg px-4 py-1.5 ${
                tab === t.id ? 'bg-indigo-600 text-white' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {statusMsg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-700">
            {statusMsg}
          </div>
        )}

        {/* TAB 1: ORG TREE & RESIGN */}
        {tab === 'org' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="mb-3 text-sm font-bold text-slate-900">混合递归组织树 (CITY → STORE → GROUP → MEMBER)</h3>
              {orgTree ? renderTree(orgTree) : <div className="text-xs text-slate-400">加载组织树...</div>}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="mb-3 text-sm font-bold text-slate-900">企业员工与离职资产一键交接</h3>
              <div className="space-y-2">
                {members?.map((m) => (
                  <div key={m.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-xs">
                    <div>
                      <div className="font-semibold text-slate-800">
                        {m.displayName} ({m.userNumber})
                      </div>
                      <div className="text-slate-500">
                        {m.storeName} · {m.positionName} · {m.employmentStatus}
                      </div>
                    </div>
                    {m.employmentStatus === 'ACTIVE' && m.id !== profile?.memberId && (
                      <button
                        type="button"
                        onClick={() => setResignTarget(m)}
                        className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2.5 py-1 text-rose-700"
                      >
                        <UserMinus className="h-3 w-3" />
                        离职交接
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: RBAC & 16-FLAG MATRIX */}
        {tab === 'rbac' && (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <label className="text-sm font-medium text-slate-700">选择职位：</label>
                <select
                  value={activePosId}
                  onChange={(e) => setSelectedPosId(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  {positions?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.roleName} ({p.roleCode} · {p.dataRange})
                    </option>
                  ))}
                </select>
              </div>
              {editedPolicy && (
                <button
                  type="button"
                  onClick={() => void handleSaveRbacPolicy()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  <Save className="h-3.5 w-3.5" />
                  保存 16 维可见策略
                </button>
              )}
            </div>

            {editedPolicy && (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <div className="rounded-lg border border-slate-200 p-4 space-y-2.5">
                  <div className="text-xs font-bold text-slate-700">本门店 / 同组流转房态控制（5 项 + 细粒度模式）</div>
                  {VISIBILITY_FLAG_LABELS.filter((f) => f.group === 'SAME').map((flag) => (
                    <label key={flag.key} className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={Boolean(editedPolicy[flag.key])}
                        onChange={(e) => setEditedPolicy({ ...editedPolicy, [flag.key]: e.target.checked })}
                      />
                      {flag.label}
                    </label>
                  ))}
                </div>
                <div className="rounded-lg border border-slate-200 p-4 space-y-2.5">
                  <div className="text-xs font-bold text-slate-700">跨门店协同房态矩阵（8 项控制开关）</div>
                  {VISIBILITY_FLAG_LABELS.filter((f) => f.group === 'CROSS').map((flag) => (
                    <label key={flag.key} className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={Boolean(editedPolicy[flag.key])}
                        onChange={(e) => setEditedPolicy({ ...editedPolicy, [flag.key]: e.target.checked })}
                      />
                      {flag.label}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: 3-TIER RULE INHERITANCE */}
        {tab === 'rules' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">生效规则解析链 (ROOM &gt; COMMUNITY &gt; STORE &gt; COMPANY)</h3>
                <select
                  value={ruleScopeType}
                  onChange={(e) => setRuleScopeType(e.target.value as 'COMPANY' | 'STORE')}
                  className="rounded border px-2 py-1 text-xs"
                >
                  <option value="COMPANY">仅解析公司基准层</option>
                  <option value="STORE">解析当前门店生效值</option>
                </select>
              </div>
              {effectiveRules?.map((r) => (
                <div key={r.ruleKey} className="rounded-lg border border-slate-200 p-3 text-xs space-y-1.5">
                  <div className="flex justify-between font-semibold">
                    <span>{r.ruleKey}</span>
                    <span className="rounded bg-indigo-50 px-2 py-0.5 text-indigo-700">来源层: {r.sourceScope}</span>
                  </div>
                  <pre className="rounded bg-slate-50 p-2 text-[11px]">{JSON.stringify(r.effectiveValue, null, 2)}</pre>
                </div>
              ))}
            </div>
            <form onSubmit={(e) => void handleSaveRuleOverride(e)} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">保存 {ruleScopeType} 层规则覆写</h3>
              <div>
                <label className="text-xs font-medium text-slate-600">租客催租提前天数</label>
                <input value={ruleAdvanceDays} onChange={(e) => setRuleAdvanceDays(e.target.value)} className="mt-1 w-full rounded border px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600">空置烧房预警天数</label>
                <input value={ruleBurnDays} onChange={(e) => setRuleBurnDays(e.target.value)} className="mt-1 w-full rounded border px-3 py-2 text-sm" />
              </div>
              <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">
                写入覆盖配置
              </button>
            </form>
          </div>
        )}

        {/* TAB 4: DICTIONARY TREE */}
        {tab === 'dict' && (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <form onSubmit={(e) => void handleAddCustomDict(e)} className="flex gap-2">
              <input
                placeholder="为 house_tag (房间特色标签) 新增自定义词条..."
                value={newDictLabel}
                onChange={(e) => setNewDictLabel(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white">
                新增标签
              </button>
            </form>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {dictTree?.map((cat) => (
                <div key={cat.categoryCode} className="rounded-lg border border-slate-200 p-4">
                  <div className="font-bold text-sm text-slate-900">{cat.categoryName}</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {cat.items.map((it) => (
                      <span key={it.id} className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700" title={it.dictCode}>
                        {it.itemLabel}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 5: QUOTA LEDGER */}
        {tab === 'quotas' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {quotas?.map((q) => {
              const pct = q.totalPurchased > 0 ? Math.min(100, Math.round((q.usedAmount / q.totalPurchased) * 100)) : 0;
              return (
                <div key={q.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                  <div className="flex justify-between text-xs font-semibold text-slate-800">
                    <span>{q.quotaType}</span>
                    <span>
                      {q.usedAmount} / {q.totalPurchased}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full bg-indigo-600" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Resign Transfer Modal */}
        {resignTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
            <form onSubmit={(e) => void handleResignTransfer(e)} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl">
              <h3 className="text-base font-bold text-slate-900">离职资产原子交接 — {resignTarget.displayName}</h3>
              <div>
                <label className="text-xs font-medium text-slate-600">选择接任员工</label>
                <select
                  value={successorId || members?.find((m) => m.id !== resignTarget.id)?.id || ''}
                  onChange={(e) => setSuccessorId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {members
                    ?.filter((m) => m.id !== resignTarget.id && m.employmentStatus === 'ACTIVE')
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayName} ({m.storeName})
                      </option>
                    ))}
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setResignTarget(null)} className="rounded-lg border px-3.5 py-2 text-sm">
                  取消
                </button>
                <button type="submit" className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white">
                  确认转移并停用账号
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}
