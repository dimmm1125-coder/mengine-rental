'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Save, UserMinus } from 'lucide-react';
import { AUTH_CODES, type VisibleRangePolicyDto } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';
import {
  DATA_RANGE_LABELS,
  FIELD_PERMISSION_LABELS,
  QUOTA_LABELS,
  RULE_DOMAIN_LABELS,
  SCOPE_TIER_LABELS,
} from '@/lib/labels';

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

interface CatalogModuleNode {
  authCode: string;
  name: string;
  moduleCode: string;
  children: Array<{ authCode: string; name: string }>;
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

function SettingsContent() {
  const { profile, hasPermission } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const urlTab = (searchParams.get('tab') || 'org') as 'org' | 'rbac' | 'rules' | 'dict' | 'quotas';
  const [tab, setTab] = useState<'org' | 'rbac' | 'rules' | 'dict' | 'quotas'>(urlTab);
  useEffect(() => {
    setTab(urlTab);
  }, [urlTab]);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [resignTarget, setResignTarget] = useState<MemberRow | null>(null);
  const [successorId, setSuccessorId] = useState('');
  const [onboardOpen, setOnboardOpen] = useState(false);
  const [onboardForm, setOnboardForm] = useState({
    realName: '新入职管家（示例）',
    phone: '13800008899',
    userNumber: `EMP-${Date.now().toString().slice(-4)}`,
    storeId: '',
    positionId: '',
  });

  // RBAC state
  const [selectedPosId, setSelectedPosId] = useState('');
  const [editedPolicy, setEditedPolicy] = useState<VisibleRangePolicyDto | null>(null);
  const [editedAuthCodes, setEditedAuthCodes] = useState<string[]>([]);
  const [editedFieldMasking, setEditedFieldMasking] = useState<Record<string, boolean>>({});
  const [editedDataRange, setEditedDataRange] = useState<'SELF' | 'GROUP' | 'STORE' | 'CITY' | 'COMPANY'>('STORE');

  // Rule inheritance state
  const [ruleDomain, setRuleDomain] = useState<'RENTAL_DEFAULT' | 'AUDIT_GATE' | 'FINANCE_POLICY'>('RENTAL_DEFAULT');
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

  const { data: stores } = useQuery({
    queryKey: ['stores', profile?.companyId],
    enabled: Boolean(profile && onboardOpen && hasPermission(AUTH_CODES.SYSTEM_ORG_MANAGE)),
    queryFn: async () => (await apiRequest<{ id: string; storeName: string }[]>('/api/v1/org/stores')).data,
  });

  const { data: positions } = useQuery({
    queryKey: ['rbac-positions', profile?.companyId],
    enabled: Boolean(profile && (tab === 'rbac' || onboardOpen) && hasPermission(AUTH_CODES.SYSTEM_RBAC_MANAGE)),
    queryFn: async () => (await apiRequest<PositionSummary[]>('/api/v1/rbac/positions')).data,
  });

  const { data: permCatalog } = useQuery({
    queryKey: ['rbac-perm-catalog'],
    enabled: Boolean(profile && tab === 'rbac' && hasPermission(AUTH_CODES.SYSTEM_RBAC_MANAGE)),
    queryFn: async () => (await apiRequest<CatalogModuleNode[]>('/api/v1/rbac/permission-catalog')).data,
  });

  const activePosId = selectedPosId || positions?.[0]?.id || '';
  const { data: positionDetail } = useQuery({
    queryKey: ['rbac-position-detail', activePosId],
    enabled: Boolean(profile && tab === 'rbac' && activePosId && hasPermission(AUTH_CODES.SYSTEM_RBAC_MANAGE)),
    queryFn: async () => (await apiRequest<PositionDetail>(`/api/v1/rbac/positions/${activePosId}`)).data,
  });

  useEffect(() => {
    if (positionDetail) {
      setEditedPolicy(positionDetail.visibleRangePolicy);
      setEditedAuthCodes(positionDetail.authCodes || []);
      setEditedFieldMasking(positionDetail.fieldMaskingConfig || {});
      setEditedDataRange(positionDetail.dataRange);
    }
  }, [positionDetail]);

  const { data: effectiveRules } = useQuery({
    queryKey: ['rules-effective', profile?.companyId, ruleDomain, ruleScopeType, profile?.storeId],
    enabled: Boolean(profile && tab === 'rules' && hasPermission(AUTH_CODES.SYSTEM_RULES_MANAGE)),
    queryFn: async () =>
      (
        await apiRequest<{ ruleKey: string; effectiveValue: Record<string, unknown>; sourceScope: string; keySources: Record<string, string> }[]>(
          `/api/v1/rules/effective?ruleDomain=${ruleDomain}${ruleDomain === 'RENTAL_DEFAULT' ? '&businessType=WHOLE' : ''}${ruleScopeType === 'STORE' ? `&storeId=${profile!.storeId}` : ''}`,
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

  const switchTab = (next: typeof tab) => {
    setStatusMsg(null);
    setTab(next);
    router.replace(`/settings?tab=${next}`);
  };

  const handleSaveRbacPolicy = async () => {
    if (!positionDetail || !editedPolicy) return;
    setStatusMsg(null);
    await apiRequest(`/api/v1/rbac/positions/${positionDetail.id}`, {
      method: 'PUT',
      body: {
        roleCode: positionDetail.roleCode,
        roleName: positionDetail.roleName,
        dataRange: editedDataRange,
        authCodes: editedAuthCodes,
        fieldMaskingConfig: editedFieldMasking,
        visibleRangePolicy: editedPolicy,
      },
    });
    setStatusMsg('职位功能权限 (authCode)、字段脱敏配置与 16 维房态可见策略已保存并生效');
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
    setStatusMsg(`已在 ${SCOPE_TIER_LABELS[ruleScopeType]} 保存规则覆写`);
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
    setStatusMsg(`已完成离职资产原子交接：转移房间 ${res.data.transferredRooms} 间，合同 ${res.data.transferredContracts} 份`);
    await queryClient.invalidateQueries({ queryKey: ['org-members'] });
    await queryClient.invalidateQueries({ queryKey: ['org-tree'] });
  };

  const handleOnboardMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    await apiRequest('/api/v1/org/members', {
      method: 'POST',
      body: {
        ...onboardForm,
        storeId: onboardForm.storeId || stores?.[0]?.id || profile?.storeId,
        positionId: onboardForm.positionId || positions?.[0]?.id,
      },
    });
    setOnboardOpen(false);
    setStatusMsg('已完成员工入职登记并加入组织树');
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
    setStatusMsg('已新增房间特色标签字典项');
    await queryClient.invalidateQueries({ queryKey: ['dict-tree'] });
  };

  const nodeTypeLabels: Record<string, string> = {
    CITY: '城市',
    STORE: '门店',
    GROUP: '分组',
    MEMBER: '员工',
  };

  const renderTree = (nodes: OrgNode[], depth = 0) =>
    nodes.map((n) => (
      <div key={n.id} style={{ paddingLeft: `${depth * 18}px` }} className="py-1 text-[13px]">
        <span className="mr-2 rounded bg-[#e4eeff] px-1.5 py-0.5 text-[10px] font-semibold text-[#185bb1]">
          {nodeTypeLabels[n.nodeType] || n.nodeType}
        </span>
        <span className="text-[#191b2e]">{n.label}</span>
        {n.children?.length > 0 && <div>{renderTree(n.children, depth + 1)}</div>}
      </div>
    ));

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="mw-card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <h1 className="text-[19px] font-semibold text-[#191b2e]">组织权限、配置继承、字典与配额中心</h1>
            <p className="mt-0.5 text-[12px] text-[#647189]">
              门店员工混合组织树 · 职位功能码 + 字段脱敏 + 16 维房态可见范围 · 3 级配置继承与 7 大字典体系
            </p>
          </div>
          {tab === 'org' && hasPermission(AUTH_CODES.SYSTEM_ORG_MANAGE) && (
            <button
              type="button"
              onClick={() => setOnboardOpen(true)}
              className="mw-btn-primary inline-flex h-[36px] items-center gap-1.5 px-3.5 text-[13px] font-medium"
            >
              <Plus className="h-4 w-4" />
              新增员工入职
            </button>
          )}
        </div>

        <div className="mw-card flex flex-wrap gap-1.5 p-2 text-[12px] font-medium">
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
              onClick={() => switchTab(t.id as typeof tab)}
              className={`rounded-[8px] px-3.5 py-1.5 whitespace-nowrap ${
                tab === t.id ? 'bg-[#e4eeff] text-[#185bb1] font-semibold' : 'text-[#526077] hover:bg-[#f3f6fa]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {statusMsg && (
          <div className="rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] font-medium text-[#216c54]">
            {statusMsg}
          </div>
        )}

        {/* TAB 1: ORG TREE & RESIGN */}
        {tab === 'org' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="mw-card p-5">
              <h3 className="mb-3 text-[15px] font-semibold text-[#191b2e]">混合递归组织树 (城市 → 门店 → 分组 → 在职员工)</h3>
              {orgTree ? renderTree(orgTree) : <div className="text-[12px] text-[#8b8fa3]">加载组织树...</div>}
            </div>
            <div className="mw-card p-5">
              <h3 className="mb-3 text-[15px] font-semibold text-[#191b2e]">企业员工与离职资产一键交接</h3>
              <div className="space-y-2.5">
                {members?.map((m) => (
                  <div key={m.id} className="flex items-center justify-between rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-3 text-[12px]">
                    <div>
                      <div className="font-semibold text-[#191b2e]">
                        {m.displayName} ({m.userNumber})
                      </div>
                      <div className="text-[#647189]">
                        {m.storeName} · {m.positionName} · {m.employmentStatus === 'ACTIVE' ? '在职' : m.employmentStatus === 'RESIGNED' ? '已离职' : m.employmentStatus}
                      </div>
                    </div>
                    {m.employmentStatus === 'ACTIVE' && m.id !== profile?.memberId && (
                      <button
                        type="button"
                        onClick={() => setResignTarget(m)}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] px-2.5 py-1 text-[#a43e42]"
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

        {/* TAB 2: RBAC FULL 3-LAYER POLICY EDITOR */}
        {tab === 'rbac' && (
          <div className="mw-card space-y-5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-[13px] font-medium text-[#4f5368]">选择职位：</label>
                <select
                  value={activePosId}
                  onChange={(e) => setSelectedPosId(e.target.value)}
                  className="h-[36px] rounded-[8px] border border-[#dce4ec] bg-white px-3 text-[13px]"
                >
                  {positions?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.roleName} ({p.roleCode} · {DATA_RANGE_LABELS[p.dataRange] || p.dataRange})
                    </option>
                  ))}
                </select>
                <select
                  value={editedDataRange}
                  onChange={(e) => setEditedDataRange(e.target.value as typeof editedDataRange)}
                  className="h-[36px] rounded-[8px] border border-[#dce4ec] bg-white px-3 text-[13px]"
                >
                  {Object.entries(DATA_RANGE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      数据域：{lbl}
                    </option>
                  ))}
                </select>
              </div>
              {editedPolicy && (
                <button
                  type="button"
                  onClick={() => void handleSaveRbacPolicy()}
                  className="mw-btn-primary inline-flex h-[36px] items-center gap-1.5 px-4 text-[13px] font-medium"
                >
                  <Save className="h-3.5 w-3.5" />
                  保存职位三层权限配置
                </button>
              )}
            </div>

            {editedPolicy && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="space-y-2.5 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-4">
                  <div className="text-[12px] font-semibold text-[#191b2e]">Layer 2A：本门店 / 同组流转房态控制（5 项）</div>
                  {VISIBILITY_FLAG_LABELS.filter((f) => f.group === 'SAME').map((flag) => (
                    <label key={flag.key} className="flex items-center gap-2 text-[13px] text-[#4f5368]">
                      <input
                        type="checkbox"
                        checked={Boolean(editedPolicy[flag.key])}
                        onChange={(e) => setEditedPolicy({ ...editedPolicy, [flag.key]: e.target.checked })}
                      />
                      {flag.label}
                    </label>
                  ))}
                </div>

                <div className="space-y-2.5 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-4">
                  <div className="text-[12px] font-semibold text-[#191b2e]">Layer 2B：跨门店协同房态矩阵（8 项控制开关）</div>
                  {VISIBILITY_FLAG_LABELS.filter((f) => f.group === 'CROSS').map((flag) => (
                    <label key={flag.key} className="flex items-center gap-2 text-[13px] text-[#4f5368]">
                      <input
                        type="checkbox"
                        checked={Boolean(editedPolicy[flag.key])}
                        onChange={(e) => setEditedPolicy({ ...editedPolicy, [flag.key]: e.target.checked })}
                      />
                      {flag.label}
                    </label>
                  ))}
                </div>

                <div className="space-y-2.5 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-4">
                  <div className="text-[12px] font-semibold text-[#191b2e]">Layer 3：服务端行级敏感字段明文权限</div>
                  {FIELD_PERMISSION_LABELS.map((fp) => (
                    <label key={fp.key} className="flex items-center gap-2 text-[13px] text-[#4f5368]">
                      <input
                        type="checkbox"
                        checked={Boolean(editedFieldMasking[fp.key])}
                        onChange={(e) => setEditedFieldMasking({ ...editedFieldMasking, [fp.key]: e.target.checked })}
                      />
                      {fp.label}
                    </label>
                  ))}
                </div>

                <div className="space-y-2.5 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-4">
                  <div className="text-[12px] font-semibold text-[#191b2e]">Layer 1：功能权限码 (authCode 按模块勾选)</div>
                  <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                    {permCatalog?.map((mod) => (
                      <div key={mod.authCode} className="rounded-lg border border-[#dce4ec] bg-white p-2.5">
                        <div className="text-[12px] font-semibold text-[#191b2e]">{mod.name}</div>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          {mod.children.map((ch) => (
                            <label key={ch.authCode} className="inline-flex items-center gap-1 text-[11px] text-[#4f5368]">
                              <input
                                type="checkbox"
                                checked={editedAuthCodes.includes(ch.authCode)}
                                onChange={(e) => {
                                  setEditedAuthCodes((prev) =>
                                    e.target.checked ? [...prev, ch.authCode] : prev.filter((x) => x !== ch.authCode),
                                  );
                                }}
                              />
                              {ch.name}
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: 3-TIER RULE INHERITANCE */}
        {tab === 'rules' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="mw-card space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[15px] font-semibold text-[#191b2e]">生效规则解析链 (单间 &gt; 小区 &gt; 门店 &gt; 公司)</h3>
                <div className="flex gap-2">
                  <select
                    value={ruleDomain}
                    onChange={(e) => setRuleDomain(e.target.value as typeof ruleDomain)}
                    className="h-[32px] rounded-[8px] border border-[#dce4ec] px-2 text-[12px]"
                  >
                    {(['RENTAL_DEFAULT', 'AUDIT_GATE', 'FINANCE_POLICY'] as const).map((d) => (
                      <option key={d} value={d}>
                        {RULE_DOMAIN_LABELS[d]}
                      </option>
                    ))}
                  </select>
                  <select
                    value={ruleScopeType}
                    onChange={(e) => setRuleScopeType(e.target.value as 'COMPANY' | 'STORE')}
                    className="h-[32px] rounded-[8px] border border-[#dce4ec] px-2 text-[12px]"
                  >
                    <option value="COMPANY">仅公司基准层</option>
                    <option value="STORE">当前门店生效值</option>
                  </select>
                </div>
              </div>

              {effectiveRules?.map((r) => (
                <div key={r.ruleKey} className="space-y-2 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-4 text-[12px]">
                  <div className="flex items-center justify-between font-semibold">
                    <span className="font-mono text-[#191b2e]">{r.ruleKey}</span>
                    <span className="rounded-full border border-[#bfd6ff] bg-[#e4eeff] px-2.5 py-0.5 text-[11px] text-[#185bb1]">
                      最终来源: {SCOPE_TIER_LABELS[r.sourceScope] || r.sourceScope}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {Object.entries(r.effectiveValue).map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between rounded bg-white px-2.5 py-1 border border-[#dce4ec]/60">
                        <span className="text-[#526077]">{k}</span>
                        <span className="font-mono font-medium text-[#191b2e]">
                          {String(v)}{' '}
                          <span className="text-[10px] text-[#8b8fa3]">
                            ({SCOPE_TIER_LABELS[r.keySources[k]] || r.keySources[k]})
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={(e) => void handleSaveRuleOverride(e)} className="mw-card space-y-4 p-5">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">写入 {SCOPE_TIER_LABELS[ruleScopeType]} 规则覆写</h3>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">租客催租提前天数 (whole)</label>
                <input value={ruleAdvanceDays} onChange={(e) => setRuleAdvanceDays(e.target.value)} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-3 text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">空置烧房预警天数 (whole)</label>
                <input value={ruleBurnDays} onChange={(e) => setRuleBurnDays(e.target.value)} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-3 text-[13px]" />
              </div>
              <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">
                写入覆盖配置
              </button>
            </form>
          </div>
        )}

        {/* TAB 4: DICTIONARY TREE */}
        {tab === 'dict' && (
          <div className="mw-card space-y-4 p-5">
            <form onSubmit={(e) => void handleAddCustomDict(e)} className="flex gap-2">
              <input
                placeholder="为 house_tag (房间特色标签) 新增自定义词条..."
                value={newDictLabel}
                onChange={(e) => setNewDictLabel(e.target.value)}
                className="h-[38px] flex-1 rounded-[8px] border border-[#dce4ec] px-3 text-[13px]"
              />
              <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">
                新增标签
              </button>
            </form>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {dictTree?.map((cat) => (
                <div key={cat.categoryCode} className="rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-4">
                  <div className="text-[14px] font-semibold text-[#191b2e]">{cat.categoryName}</div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {cat.items.map((it) => (
                      <span
                        key={it.id}
                        title={it.dictCode}
                        className="rounded-full border border-[#dce4ec] bg-white px-2.5 py-0.5 text-[11px] text-[#4f5368]"
                      >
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
                <div key={q.id} className="mw-card space-y-2.5 p-4">
                  <div className="flex justify-between text-[12px] font-semibold text-[#191b2e]">
                    <span>{QUOTA_LABELS[q.quotaType] || q.quotaType}</span>
                    <span className="font-mono tabular-nums text-[#245ce5]">
                      {q.usedAmount} / {q.totalPurchased}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#e4eeff]">
                    <div className="h-full rounded-full bg-[#245ce5]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Resign Transfer Modal */}
        {resignTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleResignTransfer(e)} className="w-full max-w-md space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">离职资产原子交接 — {resignTarget.displayName}</h3>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">选择接任员工</label>
                <select
                  value={successorId || members?.find((m) => m.id !== resignTarget.id)?.id || ''}
                  onChange={(e) => setSuccessorId(e.target.value)}
                  className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-3 text-[13px]"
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
                <button type="button" onClick={() => setResignTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                  取消
                </button>
                <button type="submit" className="rounded-[8px] bg-[#a43e42] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#8d3337]">
                  确认转移并停用账号
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Onboard Member Modal */}
        {onboardOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleOnboardMember(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">新增员工入职登记</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] text-[#526077]">员工姓名</label>
                  <input required value={onboardForm.realName} onChange={(e) => setOnboardForm({ ...onboardForm, realName: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] text-[#526077]">工号</label>
                  <input required value={onboardForm.userNumber} onChange={(e) => setOnboardForm({ ...onboardForm, userNumber: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">手机号</label>
                <input required value={onboardForm.phone} onChange={(e) => setOnboardForm({ ...onboardForm, phone: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] text-[#526077]">归属门店</label>
                  <select value={onboardForm.storeId || stores?.[0]?.id || ''} onChange={(e) => setOnboardForm({ ...onboardForm, storeId: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]">
                    {stores?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.storeName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[12px] text-[#526077]">职位角色</label>
                  <select value={onboardForm.positionId || positions?.[0]?.id || ''} onChange={(e) => setOnboardForm({ ...onboardForm, positionId: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]">
                    {positions?.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.roleName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setOnboardOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                  取消
                </button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">
                  确认入职
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-[#647189]">正在加载系统配置...</div>}>
      <SettingsContent />
    </Suspense>
  );
}
