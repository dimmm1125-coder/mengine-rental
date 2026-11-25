'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { QFT_PERMISSION_MODULES } from '@mengine/contracts';
import { ArrowRightLeft, Copy, Edit3, GitMerge, Plus, Search, SearchCheck, Trash2, X } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';
import type { RbacPositionSummary } from './rbac-types';
import { formatCnDate } from './rbac-types';

interface MergeCandidateGroup {
  groupIndex: number;
  authCodeCount: number;
  positions: Array<{
    id: string;
    roleCode: string;
    roleName: string;
    activeMemberCount: number;
    disabledMemberCount: number;
  }>;
}

interface LookupResult {
  authCode: string;
  permissionLabel: string;
  positions: Array<{ id: string; roleName: string; isSuperManager: boolean; memberCount: number }>;
  employees: Array<{
    id: string;
    displayName: string;
    phoneMasked: string;
    positionName: string;
    departmentName: string | null;
    storeName: string;
    isDisabled: boolean;
  }>;
}

export function RbacPositionsTab({
  onOpenCreate,
  onOpenEdit,
  onJumpToEmployees,
  onNotify,
}: {
  onOpenCreate: () => void;
  onOpenEdit: (positionId: string) => void;
  onJumpToEmployees: (positionId: string, status: 'ACTIVE' | 'DISABLED') => void;
  onNotify: (msg: string) => void;
}) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [keyword, setKeyword] = useState('');
  const [copyTarget, setCopyTarget] = useState<RbacPositionSummary | null>(null);
  const [copyName, setCopyName] = useState('');
  const [transferSource, setTransferSource] = useState<RbacPositionSummary | null>(null);
  const [transferTargetId, setTransferTargetId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<RbacPositionSummary | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Merge positions modal
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeGroups, setMergeGroups] = useState<MergeCandidateGroup[]>([]);
  const [mergeLoading, setMergeLoading] = useState(false);
  const [mergeSelectedTarget, setMergeSelectedTarget] = useState<Record<number, string>>({});

  // Permission Lookup modal
  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupMod, setLookupMod] = useState(QFT_PERMISSION_MODULES[1]!.moduleCode);
  const [lookupCode, setLookupCode] = useState(QFT_PERMISSION_MODULES[1]!.subModules[0]!.actions[0]!.authCode);
  const [lookupRes, setLookupRes] = useState<LookupResult | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  const { data: positions, isLoading } = useQuery({
    queryKey: ['rbac-positions', profile?.companyId, keyword],
    enabled: Boolean(profile),
    queryFn: async () => {
      const qs = keyword.trim() ? `?keyword=${encodeURIComponent(keyword.trim())}` : '';
      return (await apiRequest<RbacPositionSummary[]>(`/api/v1/rbac/positions${qs}`)).data;
    },
  });

  const refreshPositions = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['rbac-positions'] }),
      queryClient.invalidateQueries({ queryKey: ['rbac-employees'] }),
    ]);
  };

  const openMergeModal = async () => {
    setMergeOpen(true);
    setMergeLoading(true);
    try {
      const res = await apiRequest<MergeCandidateGroup[]>('/api/v1/rbac/positions/merge-candidates');
      setMergeGroups(res.data);
      const defaults: Record<number, string> = {};
      res.data.forEach((g) => {
        if (g.positions[0]) defaults[g.groupIndex] = g.positions[0].id;
      });
      setMergeSelectedTarget(defaults);
    } finally {
      setMergeLoading(false);
    }
  };

  const executeMergeGroup = async (group: MergeCandidateGroup) => {
    const targetId = mergeSelectedTarget[group.groupIndex];
    if (!targetId) return;
    const sources = group.positions.filter((p) => p.id !== targetId).map((p) => p.id);
    if (sources.length === 0) return;
    const res = await apiRequest<{ mergedCount: number; movedMemberCount: number; targetPositionName: string }>(
      '/api/v1/rbac/positions/merge',
      { method: 'POST', body: { sourcePositionIds: sources, targetPositionId: targetId } },
    );
    onNotify(`已将 ${res.data.mergedCount} 个相同权限职位合并入「${res.data.targetPositionName}」（迁移 ${res.data.movedMemberCount} 人）`);
    await refreshPositions();
    await openMergeModal();
  };

  const runPermissionLookup = async (code = lookupCode) => {
    setLookupLoading(true);
    try {
      const res = await apiRequest<LookupResult>(
        `/api/v1/rbac/permission-lookup?authCode=${encodeURIComponent(code)}`,
      );
      setLookupRes(res.data);
    } finally {
      setLookupLoading(false);
    }
  };

  const activeModObj = QFT_PERMISSION_MODULES.find((m) => m.moduleCode === lookupMod) || QFT_PERMISSION_MODULES[0]!;

  return (
    <div className="space-y-3 rounded-[12px] border border-[#e2e8f0] bg-white p-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenCreate}
            className="mw-btn-primary inline-flex h-[34px] items-center gap-1 px-3.5 text-[12px] font-medium"
          >
            <Plus className="h-3.5 w-3.5" />
            添加职位
          </button>
          <button
            type="button"
            onClick={() => void openMergeModal()}
            className="mw-btn-secondary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px]"
          >
            <GitMerge className="h-3.5 w-3.5 text-[#2563EB]" />
            合并职位
          </button>
          <button
            type="button"
            onClick={() => {
              setLookupOpen(true);
              void runPermissionLookup(lookupCode);
            }}
            className="mw-btn-secondary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px]"
          >
            <SearchCheck className="h-3.5 w-3.5 text-[#2563EB]" />
            权限查询
          </button>
        </div>

        <div className="relative w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#94a3b8]" />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索职位名称"
            className="h-[34px] w-full rounded-[8px] border border-[#dce4ec] bg-white pl-8 pr-3 text-[12px]"
          />
        </div>
      </div>

      {/* 8-Column Positions Table */}
      <div className="overflow-x-auto rounded-[10px] border border-[#e2e8f0]">
        <table className="w-full border-collapse text-left text-[12px]">
          <thead>
            <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-[#475569]">
              <th className="px-3.5 py-2.5 font-medium">职位</th>
              <th className="px-3 py-2.5 text-center font-medium">在职员工</th>
              <th className="px-3 py-2.5 text-center font-medium">已关闭员工</th>
              <th className="px-3 py-2.5 font-medium">可看房源范围</th>
              <th className="px-3 py-2.5 font-medium">操作人</th>
              <th className="px-3 py-2.5 font-medium">操作时间</th>
              <th className="px-3 py-2.5 font-medium">备注</th>
              <th className="px-3.5 py-2.5 text-right font-medium">其他操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f1f5f9]">
            {isLoading ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-[#64748b]">加载职位列表...</td>
              </tr>
            ) : !positions?.length ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-[#94a3b8]">暂无职位记录</td>
              </tr>
            ) : (
              positions.map((pos) => (
                <tr key={pos.id} className="hover:bg-[#f8fbff]">
                  <td className="px-3.5 py-2.5 font-medium text-[#0f172a]">
                    <div className="flex items-center gap-1.5">
                      <span>{pos.roleName}</span>
                      {pos.isSuperManager && (
                        <span className="rounded bg-[#eff6ff] px-1.5 py-0.5 text-[10px] font-semibold text-[#2563EB]">内置超管</span>
                      )}
                    </div>
                    <div className="text-[10px] text-[#94a3b8]">{pos.authCodeCount} 项功能权限</div>
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => onJumpToEmployees(pos.id, 'ACTIVE')}
                      className="font-semibold text-[#2563EB] hover:underline"
                    >
                      {pos.activeMemberCount}
                    </button>
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => onJumpToEmployees(pos.id, 'DISABLED')}
                      className="text-[#475569] hover:text-[#2563EB] hover:underline"
                    >
                      {pos.disabledMemberCount}
                    </button>
                  </td>
                  <td className="max-w-[220px] truncate px-3 py-2.5 text-[#475569]" title={pos.visibleScopeSummary}>
                    {pos.visibleScopeSummary}
                  </td>
                  <td className="px-3 py-2.5 text-[#475569]">{pos.updatedByName || '-'}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-[#64748b]">{formatCnDate(pos.updatedAt)}</td>
                  <td className="max-w-[180px] truncate px-3 py-2.5 text-[#64748b]" title={pos.description || ''}>
                    {pos.description || '-'}
                  </td>
                  <td className="px-3.5 py-2.5 text-right">
                    {pos.isSuperManager ? (
                      <span className="text-[#94a3b8]">-</span>
                    ) : (
                      <div className="inline-flex flex-wrap justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenEdit(pos.id)}
                          className="inline-flex items-center gap-0.5 rounded border border-[#dce4ec] px-2 py-0.5 text-[11px] text-[#2563EB] hover:bg-[#eff6ff]"
                        >
                          <Edit3 className="h-3 w-3" />
                          编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCopyTarget(pos);
                            setCopyName(`${pos.roleName}-副本`);
                            setActionError(null);
                          }}
                          className="inline-flex items-center gap-0.5 rounded border border-[#dce4ec] px-2 py-0.5 text-[11px] text-[#334155] hover:bg-[#f8fafc]"
                        >
                          <Copy className="h-3 w-3" />
                          复制职位
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTransferSource(pos);
                            setTransferTargetId('');
                            setActionError(null);
                          }}
                          className="inline-flex items-center gap-0.5 rounded border border-[#dce4ec] px-2 py-0.5 text-[11px] text-[#334155] hover:bg-[#f8fafc]"
                        >
                          <ArrowRightLeft className="h-3 w-3" />
                          批量转移
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(pos);
                            setActionError(null);
                          }}
                          className="inline-flex items-center gap-0.5 rounded border border-[#f3c9cb] px-2 py-0.5 text-[11px] text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          删除
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Copy Position Modal */}
      {copyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setActionError(null);
              try {
                await apiRequest(`/api/v1/rbac/positions/${copyTarget.id}/copy`, {
                  method: 'POST',
                  body: { roleName: copyName },
                });
                setCopyTarget(null);
                onNotify(`已复制职位生成「${copyName}」`);
                await refreshPositions();
              } catch (err) {
                setActionError(err instanceof Error ? err.message : '复制失败');
              }
            }}
            className="w-full max-w-sm space-y-3 rounded-[16px] bg-white p-5 shadow-2xl"
          >
            <h4 className="text-[15px] font-semibold text-[#0f172a]">复制职位 — {copyTarget.roleName}</h4>
            {actionError && <div className="rounded bg-red-50 px-3 py-1.5 text-[12px] text-red-700">{actionError}</div>}
            <input
              required
              value={copyName}
              onChange={(e) => setCopyName(e.target.value)}
              placeholder="输入新职位名称"
              className="h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-3 text-[13px]"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCopyTarget(null)} className="mw-btn-secondary px-3.5 py-1.5 text-[12px]">取消</button>
              <button type="submit" className="mw-btn-primary px-4 py-1.5 text-[12px]">确认复制</button>
            </div>
          </form>
        </div>
      )}

      {/* Batch Transfer Members between Roles Modal */}
      {transferSource && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-[16px] bg-white p-5 shadow-2xl">
            <h4 className="text-[15px] font-semibold text-[#0f172a]">批量转移员工职位 — {transferSource.roleName}</h4>
            {actionError && <div className="rounded bg-red-50 px-3 py-1.5 text-[12px] text-red-700">{actionError}</div>}
            <p className="text-[12px] text-[#64748b]">
              将该职位下当前 {transferSource.memberCount} 名员工整体转移至目标职位：
            </p>
            <MwSelect size="md" value={transferTargetId} onChange={(e) => setTransferTargetId(e.target.value)} className="w-full">
              <option value="">选择目标职位</option>
              {(positions || [])
                .filter((p) => p.id !== transferSource.id)
                .map((p) => (
                  <option key={p.id} value={p.id}>{p.roleName}</option>
                ))}
            </MwSelect>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTransferSource(null)} className="mw-btn-secondary px-3.5 py-1.5 text-[12px]">取消</button>
              <button
                type="button"
                disabled={!transferTargetId}
                onClick={async () => {
                  try {
                    const res = await apiRequest<{ movedCount: number; targetPositionName: string }>(
                      `/api/v1/rbac/positions/${transferSource.id}/batch-transfer`,
                      { method: 'POST', body: { targetPositionId: transferTargetId } },
                    );
                    setTransferSource(null);
                    onNotify(`已转移 ${res.data.movedCount} 名员工至「${res.data.targetPositionName}」`);
                    await refreshPositions();
                  } catch (err) {
                    setActionError(err instanceof Error ? err.message : '转移失败');
                  }
                }}
                className="mw-btn-primary px-4 py-1.5 text-[12px] disabled:opacity-50"
              >
                确认转移
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Merge Identical Positions Modal */}
      {mergeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/40 p-4">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-[18px] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#e2e8f0] px-6 py-4">
              <div>
                <h4 className="text-[16px] font-semibold text-[#0f172a]">合并功能权限相同的职位</h4>
                <p className="text-[12px] text-[#64748b]">系统自动扫描功能权限完全一致的职位组，合并后原员工自动迁入目标职位</p>
              </div>
              <button type="button" onClick={() => setMergeOpen(false)} className="rounded p-1 text-[#64748b] hover:bg-[#f1f5f9]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-6">
              {mergeLoading ? (
                <div className="py-10 text-center text-[13px] text-[#64748b]">正在比对职位权限签名...</div>
              ) : mergeGroups.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#cbd5e1] py-10 text-center text-[13px] text-[#64748b]">
                  当前暂无功能权限完全相同的可合并职位组
                </div>
              ) : (
                mergeGroups.map((grp) => (
                  <div key={grp.groupIndex} className="rounded-[12px] border border-[#e2e8f0] bg-[#f8fbff] p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-[13px] font-semibold text-[#0f172a]">
                        相同权限组 #{grp.groupIndex}（共 {grp.authCodeCount} 项功能权限）
                      </span>
                      <button
                        type="button"
                        onClick={() => void executeMergeGroup(grp)}
                        className="mw-btn-primary px-3 py-1 text-[12px]"
                      >
                        合并此组
                      </button>
                    </div>
                    <div className="space-y-1.5 text-[12px]">
                      <div className="text-[#475569]">请选择合并后保留的目标职位：</div>
                      {grp.positions.map((p) => (
                        <label key={p.id} className="flex items-center gap-2 text-[#1e293b]">
                          <input
                            type="radio"
                            name={`merge-${grp.groupIndex}`}
                            checked={mergeSelectedTarget[grp.groupIndex] === p.id}
                            onChange={() => setMergeSelectedTarget((prev) => ({ ...prev, [grp.groupIndex]: p.id }))}
                          />
                          <span className="font-medium">{p.roleName}</span>
                          <span className="text-[#64748b]">（在职 {p.activeMemberCount} 人 / 已关闭 {p.disabledMemberCount} 人）</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Permission Lookup Modal (权限查询) */}
      {lookupOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/40 p-4">
          <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-[18px] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#e2e8f0] px-6 py-4">
              <div className="flex items-center gap-2">
                <SearchCheck className="h-5 w-5 text-[#2563EB]" />
                <h4 className="text-[16px] font-semibold text-[#0f172a]">权限查询（反查持有指定权限的职位与员工）</h4>
              </div>
              <button type="button" onClick={() => setLookupOpen(false)} className="rounded p-1 text-[#64748b] hover:bg-[#f1f5f9]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-b border-[#e2e8f0] bg-[#f8fafc] px-6 py-3">
              <MwSelect
                size="sm"
                value={lookupMod}
                onChange={(e) => {
                  const modCode = e.target.value;
                  setLookupMod(modCode);
                  const first = QFT_PERMISSION_MODULES.find((m) => m.moduleCode === modCode)?.subModules[0]?.actions[0]?.authCode;
                  if (first) {
                    setLookupCode(first);
                    void runPermissionLookup(first);
                  }
                }}
                className="w-40 bg-white"
              >
                {QFT_PERMISSION_MODULES.map((m) => (
                  <option key={m.moduleCode} value={m.moduleCode}>{m.moduleName}</option>
                ))}
              </MwSelect>
              <MwSelect
                size="sm"
                value={lookupCode}
                onChange={(e) => {
                  setLookupCode(e.target.value);
                  void runPermissionLookup(e.target.value);
                }}
                className="min-w-[260px] flex-1 bg-white"
              >
                {activeModObj.subModules.flatMap((sm) =>
                  sm.actions.map((a) => (
                    <option key={a.authCode} value={a.authCode}>
                      {sm.subModuleName} — {a.name}
                    </option>
                  )),
                )}
              </MwSelect>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-6 text-[12px]">
              {lookupLoading ? (
                <div className="py-10 text-center text-[#64748b]">查询持有该权限的人员中...</div>
              ) : lookupRes ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#0f172a]">持有职位 ({lookupRes.positions.length})：</span>
                    {lookupRes.positions.map((p) => (
                      <span key={p.id} className="rounded-full bg-[#eff6ff] px-3 py-1 text-[11px] font-medium text-[#2563EB]">
                        {p.roleName}（{p.memberCount}人）
                      </span>
                    ))}
                  </div>
                  <div className="overflow-x-auto rounded-[10px] border border-[#e2e8f0]">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-[#475569]">
                          <th className="px-3 py-2 font-medium">员工姓名</th>
                          <th className="px-3 py-2 font-medium">手机号</th>
                          <th className="px-3 py-2 font-medium">所属职位</th>
                          <th className="px-3 py-2 font-medium">部门</th>
                          <th className="px-3 py-2 font-medium">门店</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f1f5f9]">
                        {lookupRes.employees.map((e) => (
                          <tr key={e.id}>
                            <td className="px-3 py-2 font-medium text-[#0f172a]">{e.displayName}</td>
                            <td className="px-3 py-2 text-[#475569]">{e.phoneMasked}</td>
                            <td className="px-3 py-2 text-[#2563EB]">{e.positionName}</td>
                            <td className="px-3 py-2 text-[#475569]">{e.departmentName || '-'}</td>
                            <td className="px-3 py-2 text-[#475569]">{e.storeName}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}

      <MwConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除职位确认"
        description={`确定要删除职位「${deleteTarget?.roleName || ''}」吗？（若该职位下仍有在职/关闭员工需先批量转移）`}
        confirmText="确认删除"
        error={actionError}
        onCancel={() => {
          setDeleteTarget(null);
          setActionError(null);
        }}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await apiRequest(`/api/v1/rbac/positions/${deleteTarget.id}`, { method: 'DELETE' });
            setDeleteTarget(null);
            onNotify(`已删除职位「${deleteTarget.roleName}」`);
            await refreshPositions();
          } catch (err) {
            setActionError(err instanceof Error ? err.message : '删除失败');
          }
        }}
      />
    </div>
  );
}
