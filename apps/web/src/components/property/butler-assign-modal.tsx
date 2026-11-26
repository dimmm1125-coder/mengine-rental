'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { History, Phone, ShieldAlert, Trash2, UserCheck, X } from 'lucide-react';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import {
  BUTLER_COVER_LABELS,
  BUTLER_INSERT_TYPE_LABELS,
  flattenOrgTree,
  type OrgTreeNode,
} from '@/components/property/property-labels';
import { SearchableMemberSelect, type SearchableOption } from '@/components/property/searchable-member-select';
import { apiRequest } from '@/lib/api';

export interface ButlerAssignTarget {
  id: string;
  housingId: string;
  roomId?: string;
  businessType: 'CENTRALIZED' | 'WHOLE' | 'JOINT';
  communityId?: string;
  communityName?: string;
  houseCode?: string;
  doorNumber?: string;
  roomNumber?: string;
  currentButlerId?: string | null;
  currentButlerName?: string | null;
}

interface ButlerCurrentResp {
  id: string;
  butlerMemberId?: string | null;
  roomButlerMemberId?: string | null;
  userName?: string | null;
  phone?: string | null;
}

interface ButlerRecordItem {
  id: string;
  houseCode: string;
  doorNumber: string;
  roomNumber: string | null;
  previousButlerMemberId: string | null;
  nextButlerMemberId: string | null;
  previousUserName: string | null;
  nextUserName: string | null;
  creatorName: string;
  insertType: number;
  coverType: number | null;
  createdAt: string;
}

interface ButlerRecordsPayload {
  items: ButlerRecordItem[];
  total: number;
  page: number;
  pageSize: number;
}

interface AssignButlerResponse {
  value?: string;
  status?: string;
  nextStep?: string;
  conflictCount?: number;
  updatedCount?: number;
  targetScope?: 'HOUSING' | 'ROOM';
}

export function ButlerAssignModal({
  open,
  mode,
  target,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: 'HOUSING_BUTLER' | 'ROOM_BUTLER';
  target: ButlerAssignTarget | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [selectedButlerId, setSelectedButlerId] = useState('');
  const [activeSubTab, setActiveSubTab] = useState<'assign' | 'records'>('assign');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [conflictModal, setConflictModal] = useState<{
    open: boolean;
    conflictCount: number;
    coverType: 1 | 2;
  } | null>(null);

  const isRoom = mode === 'ROOM_BUTLER';
  const scopeTitle = isRoom ? '添加出房管家' : '添加管家';

  const { data: orgTree } = useQuery({
    queryKey: ['org-tree'],
    enabled: open,
    queryFn: async () => (await apiRequest<OrgTreeNode[]>('/api/v1/org/tree')).data,
  });

  const { data: currentButler, refetch: refetchCurrent } = useQuery({
    queryKey: ['butler-current', mode, target?.housingId, target?.roomId],
    enabled: open && Boolean(target),
    queryFn: async () => {
      if (!target) return null;
      const url = isRoom
        ? `/api/v1/butlers/room?roomId=${target.roomId || target.id}&businessType=${target.businessType}`
        : `/api/v1/butlers?housingId=${target.housingId}&businessType=${target.businessType}`;
      return (await apiRequest<ButlerCurrentResp>(url)).data;
    },
  });

  const { data: recordsData, refetch: refetchRecords } = useQuery({
    queryKey: ['butler-records', mode, target?.housingId, target?.roomId],
    enabled: open && Boolean(target),
    queryFn: async () => {
      if (!target) return null;
      const url = isRoom
        ? `/api/v1/butlers/room/records?roomId=${target.roomId || target.id}`
        : `/api/v1/butlers/records?housingId=${target.housingId}`;
      return (await apiRequest<ButlerRecordsPayload>(url)).data;
    },
  });

  useEffect(() => {
    if (!open || !target) return;
    setErrorMsg(null);
    setConflictModal(null);
    setActiveSubTab('assign');
    const initId = isRoom
      ? currentButler?.roomButlerMemberId ?? currentButler?.butlerMemberId ?? target.currentButlerId ?? ''
      : currentButler?.butlerMemberId ?? target.currentButlerId ?? '';
    setSelectedButlerId(initId || '');
  }, [open, target, isRoom, currentButler]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !clearConfirmOpen && !conflictModal?.open && !submitting) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, clearConfirmOpen, conflictModal?.open, submitting, onClose]);

  const { members } = useMemo(() => flattenOrgTree(orgTree), [orgTree]);

  const memberOptions: SearchableOption[] = useMemo(
    () =>
      members.map((m) => ({
        value: m.id,
        label: m.displayName,
        subLabel: `${m.storeName}${m.roleName ? ` · ${m.roleName}` : ''}`,
        keywords: `${m.displayName} ${m.storeName} ${m.groupName || ''} ${m.roleName}`,
      })),
    [members],
  );

  const selectedMemberPhone = useMemo(() => {
    if (!selectedButlerId) return '—';
    const currentId = isRoom
      ? currentButler?.roomButlerMemberId ?? currentButler?.butlerMemberId
      : currentButler?.butlerMemberId;
    if (selectedButlerId === currentId && currentButler?.phone) {
      return currentButler.phone;
    }
    const matched = members.find((m) => m.id === selectedButlerId);
    return matched ? `${matched.storeName} · 在职员工` : '—';
  }, [selectedButlerId, currentButler, isRoom, members]);

  if (!open || !target) return null;

  const currentAssignedId = isRoom
    ? currentButler?.roomButlerMemberId ?? currentButler?.butlerMemberId ?? target.currentButlerId ?? null
    : currentButler?.butlerMemberId ?? target.currentButlerId ?? null;

  const submitAssign = async (insertType: 1 | 2 | 3, coverType?: 1 | 2) => {
    if (!selectedButlerId) {
      setErrorMsg('请先选择需要分配的管家');
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const endpoint = isRoom ? '/api/v1/butlers/room' : '/api/v1/butlers';
      const res = await apiRequest<AssignButlerResponse>(endpoint, {
        method: 'POST',
        body: {
          targetScope: isRoom ? 'ROOM' : 'HOUSING',
          businessType: target.businessType,
          housingId: target.housingId,
          ...(isRoom ? { roomId: target.roomId || target.id } : {}),
          ...(target.communityId ? { communityId: target.communityId } : {}),
          butlerMemberId: selectedButlerId,
          ...(insertType === 3 && currentAssignedId ? { previousButlerMemberId: currentAssignedId } : {}),
          insertType,
          ...(coverType !== undefined ? { coverType } : {}),
        },
      });

      if (res.data.nextStep === 'next_step') {
        setConflictModal({
          open: true,
          conflictCount: res.data.conflictCount ?? 1,
          coverType: 1,
        });
        return;
      }

      setConflictModal(null);
      await Promise.all([
        refetchCurrent(),
        refetchRecords(),
        queryClient.invalidateQueries({ queryKey: ['rooms'] }),
        queryClient.invalidateQueries({ queryKey: ['room-profile'] }),
        queryClient.invalidateQueries({ queryKey: ['housing-classic-bundle'] }),
      ]);
      const count = res.data.updatedCount ?? 1;
      onSaved(
        insertType === 1
          ? `已保存${isRoom ? '出房' : '房源'}管家至当前${isRoom ? '房间' : '房源'}`
          : insertType === 2
            ? `已按小区级联分配${isRoom ? '出房' : '房源'}管家，共更新 ${count} 条记录`
            : `已替换原管家名下全部房源，共更新 ${count} 条记录`,
      );
      onClose();
    } catch (err) {
      setErrorMsg((err as Error).message || '分配管家失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClearButler = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const clearId = isRoom ? target.roomId || target.id : target.housingId;
      const endpoint = isRoom ? `/api/v1/butlers/room/${clearId}` : `/api/v1/butlers/${clearId}`;
      await apiRequest(endpoint, { method: 'DELETE' });
      setClearConfirmOpen(false);
      setSelectedButlerId('');
      await Promise.all([
        refetchCurrent(),
        refetchRecords(),
        queryClient.invalidateQueries({ queryKey: ['rooms'] }),
        queryClient.invalidateQueries({ queryKey: ['room-profile'] }),
        queryClient.invalidateQueries({ queryKey: ['housing-classic-bundle'] }),
      ]);
      onSaved(`已清空当前${isRoom ? '房间出房' : '房源'}管家`);
      onClose();
    } catch (err) {
      setErrorMsg((err as Error).message || '清空管家失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[55] flex items-center justify-center bg-[#191b2e]/40 p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={scopeTitle}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-[18px] border border-[#dce4ec] bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#edf1f7] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-[#245ce5]" />
            <h3 className="text-[15px] font-semibold text-[#191b2e]">{scopeTitle}</h3>
            <span className="rounded bg-[#f2f5fb] px-2 py-0.5 font-mono text-[11px] text-[#526077]">
              {target.houseCode || '房源'}
              {target.roomNumber ? ` · ${target.roomNumber}` : ''}
            </span>
          </div>
          <button
            type="button"
            aria-label="关闭管家弹窗"
            onClick={onClose}
            className="rounded-lg p-1 text-[#647189] hover:bg-[#f2f5fb] hover:text-[#191b2e]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Underline sub-tabs */}
        <div className="flex items-center gap-6 border-b border-[#edf1f7] bg-[#fafbfd] px-5 text-[12.5px]">
          <button
            type="button"
            onClick={() => setActiveSubTab('assign')}
            className={`relative py-2.5 font-medium transition ${
              activeSubTab === 'assign'
                ? 'text-[#245ce5] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[#245ce5]'
                : 'text-[#526077] hover:text-[#191b2e]'
            }`}
          >
            管家设置与级联
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('records')}
            className={`relative inline-flex items-center gap-1.5 py-2.5 font-medium transition ${
              activeSubTab === 'records'
                ? 'text-[#245ce5] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[#245ce5]'
                : 'text-[#526077] hover:text-[#191b2e]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>管家变更记录</span>
            {recordsData && recordsData.total > 0 && (
              <span className="rounded-full bg-[#e4eeff] px-1.5 text-[10.5px] font-semibold text-[#185bb1] tabular-nums">
                {recordsData.total}
              </span>
            )}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 text-[12.5px]">
          {errorMsg && (
            <div className="mb-3 flex items-start gap-2 rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {activeSubTab === 'assign' ? (
            <div className="space-y-4">
              <div className="rounded-[12px] border border-[#dce4ec] bg-[#fafbfd] p-3.5 text-[12px] text-[#526077]">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span>所在小区/门牌：</span>
                    <strong className="text-[#191b2e]">
                      {target.communityName || '当前小区'} {target.doorNumber || ''}
                    </strong>
                  </div>
                  <div>
                    <span>当前{isRoom ? '出房' : '房源'}管家：</span>
                    <strong className="text-[#245ce5]">
                      {currentButler?.userName || target.currentButlerName || '暂未分配'}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-[12px] font-medium text-[#526077]">
                    <span className="text-[#a43e42]">* </span>选择管家
                  </label>
                  <SearchableMemberSelect
                    aria-label="选择管家"
                    value={selectedButlerId}
                    onChange={(val) => setSelectedButlerId(val)}
                    options={memberOptions}
                    placeholder="搜索并选择管家..."
                    size="md"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-[12px] font-medium text-[#526077]">联系电话（自动带出）</label>
                  <div className="flex h-[36px] items-center gap-2 rounded-[8px] border border-[#dce4ec] bg-[#f8fafc] px-3 font-mono text-[12.5px] text-[#4f5368]">
                    <Phone className="h-3.5 w-3.5 text-[#8b8fa3]" />
                    <span>{selectedMemberPhone}</span>
                  </div>
                </div>
              </div>

              <div className="rounded-[12px] border border-[#bfd6ff] bg-[#f4f8ff] p-3.5 text-[12px] text-[#185bb1]">
                <div className="font-semibold">功能说明</div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-[#4f5368]">
                  保存到本小区，即保存到本业务地址下所有房源，如本房物业地址{target.communityName || '万科锦城'}，则
                  {target.communityName || '万科锦城'}全部房间保存此管家。该功能同样会修改不在巡房计划内的房源。
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {!recordsData || recordsData.items.length === 0 ? (
                <div className="rounded-[12px] border border-dashed border-[#dce4ec] bg-[#fafcff] py-10 text-center text-[12.5px] text-[#8b8fa3]">
                  暂无管家分配与变更记录
                </div>
              ) : (
                <div className="overflow-x-auto rounded-[10px] border border-[#e2e8f0]">
                  <table className="mw-qft-table">
                    <thead>
                      <tr>
                        <th>房源 / 房间</th>
                        <th>变更方式</th>
                        <th>原管家</th>
                        <th>现管家</th>
                        <th>操作人</th>
                        <th>变更时间</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recordsData.items.map((rec) => (
                        <tr key={rec.id}>
                          <td className="font-mono text-[#191b2e]">
                            {rec.houseCode} {rec.doorNumber}
                            {rec.roomNumber ? ` · ${rec.roomNumber}` : ''}
                          </td>
                          <td>
                            <span className="rounded bg-[#eef4ff] px-1.5 py-0.5 text-[11px] text-[#185bb1]">
                              {BUTLER_INSERT_TYPE_LABELS[rec.insertType] || `方式 ${rec.insertType}`}
                            </span>
                            {rec.coverType && (
                              <span className="ml-1 text-[10.5px] text-[#647189]">
                                ({rec.coverType === 1 ? '全覆盖' : '仅补缺'})
                              </span>
                            )}
                          </td>
                          <td className="text-[#526077]">{rec.previousUserName || '未分配'}</td>
                          <td className="font-medium text-[#191b2e]">{rec.nextUserName || '已清空'}</td>
                          <td className="text-[#526077]">{rec.creatorName}</td>
                          <td className="font-mono text-[11.5px] text-[#647189] tabular-nums">
                            {rec.createdAt.slice(0, 16).replace('T', ' ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {recordsData && recordsData.total > recordsData.items.length && (
                <div className="text-right text-[11px] text-[#8b8fa3]">
                  当前展示最近 {recordsData.items.length} 条记录（总计 {recordsData.total} 条）
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf1f7] bg-[#f8fafc] px-5 py-3">
          <div>
            {activeSubTab === 'assign' && currentAssignedId && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => setClearConfirmOpen(true)}
                className="inline-flex items-center gap-1 rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-1.5 text-[12px] font-medium text-[#a43e42] hover:bg-[#feeae8] disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                清空管家
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="mw-btn-secondary px-3.5 py-1.5 text-[12px]"
            >
              取消
            </button>
            {activeSubTab === 'assign' && (
              <>
                {currentAssignedId && (
                  <button
                    type="button"
                    disabled={submitting || !selectedButlerId || selectedButlerId === currentAssignedId}
                    onClick={() => void submitAssign(3)}
                    className="mw-btn-secondary px-3 py-1.5 text-[12px] font-medium text-[#245ce5] disabled:opacity-50"
                  >
                    替换原管家所有房源
                  </button>
                )}
                <button
                  type="button"
                  disabled={submitting || !selectedButlerId}
                  onClick={() => void submitAssign(2)}
                  className="mw-btn-secondary px-3 py-1.5 text-[12px] font-medium text-[#185bb1] disabled:opacity-50"
                >
                  保存到本小区
                </button>
                <button
                  type="button"
                  disabled={submitting || !selectedButlerId}
                  onClick={() => void submitAssign(1)}
                  className="mw-btn-primary px-4 py-1.5 text-[12px] font-medium disabled:opacity-50"
                >
                  {submitting ? '保存中...' : '保存到本条'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Clear Confirm */}
      <MwConfirmDialog
        open={clearConfirmOpen}
        title="确认清空管家"
        description={`确认清空「${target.communityName || ''} ${target.doorNumber || ''}${target.roomNumber ? ` · ${target.roomNumber}` : ''}」当前的${isRoom ? '出房' : '房源'}管家绑定吗？清空后将同步记录一条清空日志。`}
        confirmText="确认清空"
        tone="danger"
        loading={submitting}
        onCancel={() => setClearConfirmOpen(false)}
        onConfirm={handleClearButler}
      />

      {/* Community Cascade Conflict Dialog (coverType: 1 | 2) */}
      {conflictModal?.open && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-[#191b2e]/45 p-4"
          onClick={() => setConflictModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-[18px] bg-white p-5 shadow-2xl text-[12.5px]"
          >
            <h4 className="text-[15px] font-semibold text-[#191b2e]">小区管家冲突处理确认</h4>
            <p className="text-[#526077]">
              检测到该小区（{target.communityName || '当前小区'}）下已有{' '}
              <strong className="font-mono text-[#245ce5]">{conflictModal.conflictCount}</strong> 条房源配置了其他管家，请选择处理策略：
            </p>
            <div className="space-y-2">
              {([1, 2] as const).map((ct) => (
                <label
                  key={ct}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-[10px] border p-3 transition ${
                    conflictModal.coverType === ct
                      ? 'border-[#245ce5] bg-[#eef4ff] text-[#185bb1]'
                      : 'border-[#dce4ec] bg-white text-[#4f5368]'
                  }`}
                >
                  <input
                    type="radio"
                    name="butlerCoverType"
                    checked={conflictModal.coverType === ct}
                    onChange={() => setConflictModal((prev) => (prev ? { ...prev, coverType: ct } : null))}
                    className="mt-0.5"
                  />
                  <span>{BUTLER_COVER_LABELS[ct]}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConflictModal(null)}
                className="mw-btn-secondary px-3.5 py-1.5 text-[12px]"
              >
                返回修改
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitAssign(2, conflictModal.coverType)}
                className="mw-btn-primary px-4 py-1.5 text-[12px] font-medium"
              >
                {submitting ? '执行中...' : '确认执行'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
