'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck, Edit3, Plus, Receipt, ShieldCheck, Trash2, Wrench } from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';
import { apiRequest } from '@/lib/api';
import { normalizeMoneyInput } from '@/lib/format';
import {
  CREDIT_POST_LABELS,
  WORK_ORDER_KIND_LABELS,
  WORK_ORDER_RESPONSIBILITY_LABELS,
  WORK_ORDER_SOURCE_LABELS,
  WORK_ORDER_STATUS_BADGES,
} from '@/lib/labels';

interface WorkOrderRow {
  id: string;
  orderNo: string;
  storeName: string;
  roomId: string;
  roomLabel: string;
  kind: string;
  source: string;
  description: string;
  directEnterRepair: boolean;
  preAuditStatus: string;
  orderStatus: string;
  dispatcherName: string | null;
  assigneeName: string | null;
  confirmerName: string | null;
  responsibility: string;
  collectCost: string;
  partsCost: string;
  intersectionDone: boolean;
  creditPostStatus: string;
  financeBillId: string | null;
  aiReturnVisitFlag: boolean;
  tenantCommentRating: number | null;
  tenantCommentText: string | null;
  version: number;
  createdAt: string;
}

interface WorkOrderSummary {
  total: number;
  bySource: { PC: number; APP: number; WECHAT_TENANT: number; SYSTEM_AUTO: number };
  collectTotal: string;
  partsTotal: string;
  unpostedCount: number;
}

export default function WorkOrdersPage() {
  const { profile, hasPermission } = useAuth();
  const queryClient = useQueryClient();

  const [sourceFilter, setSourceFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<WorkOrderRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkOrderRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [dispatchTarget, setDispatchTarget] = useState<WorkOrderRow | null>(null);
  const [assigneeId, setAssigneeId] = useState('');
  const [completeTarget, setCompleteTarget] = useState<WorkOrderRow | null>(null);
  const [completeForm, setCompleteForm] = useState({
    responsibility: 'COMPANY' as 'COMPANY' | 'TENANT' | 'LANDLORD' | 'THIRD_PARTY',
    collectCost: '0.00',
    partsCost: '0.00',
    tenantCommentRating: '5',
    tenantCommentText: '',
  });
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const [form, setForm] = useState({
    storeId: '',
    roomId: '',
    kind: 'REPAIR' as 'REPAIR' | 'CLEANING' | 'PATROL',
    source: 'PC' as 'PC' | 'APP' | 'WECHAT_TENANT',
    description: '',
    directEnterRepair: false,
    responsibility: 'COMPANY' as 'COMPANY' | 'TENANT' | 'LANDLORD' | 'THIRD_PARTY',
    collectCost: '0.00',
    partsCost: '0.00',
  });
  const [editForm, setEditForm] = useState({
    roomId: '',
    kind: 'REPAIR' as 'REPAIR' | 'CLEANING' | 'PATROL',
    source: 'PC' as 'PC' | 'APP' | 'WECHAT_TENANT',
    description: '',
    directEnterRepair: false,
    responsibility: 'COMPANY' as 'COMPANY' | 'TENANT' | 'LANDLORD' | 'THIRD_PARTY',
    collectCost: '0.00',
    partsCost: '0.00',
  });

  const params = new URLSearchParams({ pageSize: '50' });
  if (sourceFilter) params.set('source', sourceFilter);
  if (kindFilter) params.set('kind', kindFilter);

  const { data: orders } = useQuery({
    queryKey: ['work-orders', profile?.companyId, sourceFilter, kindFilter],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<WorkOrderRow[]>(`/api/v1/work-orders?${params.toString()}`)).data,
  });

  const { data: summary } = useQuery({
    queryKey: ['work-orders-summary', profile?.companyId],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<WorkOrderSummary>('/api/v1/work-orders/summary')).data,
  });

  const { data: rooms } = useQuery({
    queryKey: ['wo-rooms', profile?.companyId],
    enabled: Boolean(profile && (createOpen || Boolean(editTarget))),
    queryFn: async () =>
      (await apiRequest<Array<{ id: string; storeId: string; houseCode: string; roomNumber: string; communityName?: string }>>('/api/v1/rooms?pageSize=50')).data,
  });

  const { data: members } = useQuery({
    queryKey: ['wo-members', profile?.companyId],
    enabled: Boolean(profile && dispatchTarget),
    queryFn: async () =>
      (await apiRequest<Array<{ id: string; displayName: string; positionName: string }>>('/api/v1/org/members?pageSize=50')).data,
  });

  const refreshOrders = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['work-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['work-orders-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['finance-bills'] }),
    ]);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setErrorMsg(null);
    const chosenRoom = rooms?.find((r) => r.id === form.roomId) || rooms?.[0];
    if (!chosenRoom) {
      setModalError('请先选择关联房源房间');
      return;
    }
    try {
      await apiRequest('/api/v1/work-orders', {
        method: 'POST',
        body: {
          ...form,
          storeId: chosenRoom.storeId,
          roomId: chosenRoom.id,
          collectCost: normalizeMoneyInput(form.collectCost),
          partsCost: normalizeMoneyInput(form.partsCost),
        },
      });
      setCreateOpen(false);
      setForm({ ...form, description: '', collectCost: '0.00', partsCost: '0.00' });
      setStatusNotice('已创建全渠道维修/保洁工单');
      await refreshOrders();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleUpdateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setModalError(null);
    try {
      await apiRequest(`/api/v1/work-orders/${editTarget.id}`, {
        method: 'PATCH',
        body: {
          ...editForm,
          collectCost: normalizeMoneyInput(editForm.collectCost),
          partsCost: normalizeMoneyInput(editForm.partsCost),
          version: editTarget.version,
        },
      });
      setEditTarget(null);
      setStatusNotice(`已保存工单 ${editTarget.orderNo} 的内容与费用修改`);
      await refreshOrders();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setModalError(null);
    try {
      await apiRequest(`/api/v1/work-orders/${deleteTarget.id}`, { method: 'DELETE' });
      setStatusNotice(`已删除工单 ${deleteTarget.orderNo}`);
      setSelectedOrderIds((prev) => prev.filter((id) => id !== deleteTarget.id));
      setDeleteTarget(null);
      await refreshOrders();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  const handleBatchDelete = async () => {
    if (selectedOrderIds.length === 0) return;
    setDeleting(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ deletedCount: number; skippedPostedCount: number }>(
        '/api/v1/work-orders/batch-delete',
        { method: 'POST', body: { orderIds: selectedOrderIds } },
      );
      setBatchDeleteOpen(false);
      setSelectedOrderIds([]);
      setStatusNotice(
        `批量删除完成：已删除 ${res.data.deletedCount} 条工单${
          res.data.skippedPostedCount > 0 ? `，自动跳过 ${res.data.skippedPostedCount} 条已入账工单` : ''
        }`,
      );
      await refreshOrders();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  const handleTransition = async (wo: WorkOrderRow, nextStatus: string) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/work-orders/${wo.id}/transition`, {
        method: 'POST',
        body: { nextStatus, version: wo.version },
      });
      setStatusNotice(`工单 ${wo.orderNo} 状态已推进`);
      await refreshOrders();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handlePostToFinance = async (wo: WorkOrderRow) => {
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ pendingApproval?: boolean; approvalNo?: string; billCode?: string; billAmount: string }>(
        `/api/v1/work-orders/${wo.id}/post-to-finance`,
        {
          method: 'POST',
          body: { version: wo.version },
        },
      );
      if (res.data.pendingApproval) {
        setStatusNotice(`已开启维修入账审核：已发起审批单 ${res.data.approvalNo} (¥${res.data.billAmount})，审批通过后将自动入账`);
      } else {
        setStatusNotice(`工单 ${wo.orderNo} 已核准入账，自动生成财务账单 ${res.data.billCode} (¥${res.data.billAmount})`);
      }
      await refreshOrders();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleConfirmDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchTarget) return;
    setModalError(null);
    try {
      await apiRequest(`/api/v1/work-orders/${dispatchTarget.id}/transition`, {
        method: 'POST',
        body: { nextStatus: 'DISPATCHED', assigneeMemberId: assigneeId || members?.[0]?.id || null, version: dispatchTarget.version },
      });
      setStatusNotice(`工单 ${dispatchTarget.orderNo} 已指派维修/保洁负责人`);
      setDispatchTarget(null);
      await refreshOrders();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleConfirmComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeTarget) return;
    setModalError(null);
    try {
      await apiRequest(`/api/v1/work-orders/${completeTarget.id}/transition`, {
        method: 'POST',
        body: {
          nextStatus: 'COMPLETED_WAIT_CONFIRM',
          responsibility: completeForm.responsibility,
          collectCost: normalizeMoneyInput(completeForm.collectCost),
          partsCost: normalizeMoneyInput(completeForm.partsCost),
          intersectionDone: true,
          tenantCommentRating: Number(completeForm.tenantCommentRating || 5),
          tenantCommentText: completeForm.tenantCommentText,
          version: completeTarget.version,
        },
      });
      setStatusNotice(`工单 ${completeTarget.orderNo} 已完工交差${completeTarget.kind === 'CLEANING' ? '（保洁房源已自动清除脏房标记）' : ''}`);
      setCompleteTarget(null);
      await refreshOrders();
      await queryClient.invalidateQueries({ queryKey: ['rooms'] });
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  return (
    <AppShell>
      <div className="space-y-3">
        <h1 className="sr-only">维修保洁工单</h1>

        {/* QFT VToolbar: Left WorkOrder Kind Tabs | Right Summary Badges + Create CTA */}
        <div className="mw-qft-toolbar mw-page-header">
          <div className="flex flex-wrap gap-1 rounded-[10px] border border-[#dce4ec] bg-[#f2f5fb] p-0.5 text-[12px] font-medium">
            {[
              { k: '', l: `全部工单 (${summary?.total ?? 0})` },
              { k: 'REPAIR', l: '维修工单' },
              { k: 'CLEANING', l: '保洁工单' },
              { k: 'PATROL', l: '巡房转单' },
            ].map((s) => (
              <button
                key={s.k}
                type="button"
                onClick={() => setKindFilter(s.k)}
                className={`whitespace-nowrap rounded-[8px] px-3 py-1.5 transition ${
                  kindFilter === s.k ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077] hover:text-[#191b2e]'
                }`}
              >
                {s.l}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <span className="rounded-full bg-[#fef7ec] px-2.5 py-1 font-medium text-[#9a5b10] tabular-nums">
              待入账 {summary?.unpostedCount ?? 0} 单
            </span>
            <span className="hidden rounded-full bg-white px-2.5 py-1 font-mono text-[#216c54] tabular-nums sm:inline">
              收 ¥{summary?.collectTotal ?? '0.00'} / 料 ¥{summary?.partsTotal ?? '0.00'}
            </span>
            {hasPermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE) && (
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setCreateOpen(true);
                }}
                className="mw-btn-primary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium"
              >
                <Plus className="h-3.5 w-3.5" />
                新建工单
              </button>
            )}
          </div>
        </div>

        {/* Source Channel Filter Strip */}
        <div className="mw-qft-statusbar">
          <div className="flex flex-wrap gap-1.5 text-[11.5px]">
            {[
              { k: '', l: '全部渠道' },
              { k: 'WECHAT_TENANT', l: `微信报修 (${summary?.bySource.WECHAT_TENANT ?? 0})` },
              { k: 'PC', l: 'PC后台' },
              { k: 'APP', l: '管家App' },
            ].map((s) => (
              <button
                key={s.k}
                type="button"
                onClick={() => setSourceFilter(s.k)}
                className={`rounded-full border px-3 py-1 transition ${
                  sourceFilter === s.k
                    ? 'border-[#245ce5]/45 bg-[#e4eeff] font-semibold text-[#185bb1]'
                    : 'border-white/90 bg-white/85 text-[#526077] hover:border-[#c7d3e3] hover:bg-white'
                }`}
              >
                {s.l}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 text-[11.5px] text-[#8b8fa3] tabular-nums">
            {selectedOrderIds.length > 0 && hasPermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE) && (
              <button
                type="button"
                onClick={() => setBatchDeleteOpen(true)}
                className="inline-flex items-center gap-1 rounded-[7px] border border-[#f3c9cb] bg-[#fff6f5] px-2.5 py-1 text-[11.5px] font-medium text-[#a43e42] hover:bg-[#ffe8e6]"
              >
                <Trash2 className="h-3 w-3" /> 批量删除 ({selectedOrderIds.length})
              </button>
            )}
            <span>共 {orders?.length ?? 0} 条记录</span>
          </div>
        </div>

        {errorMsg && <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">{errorMsg}</div>}
        {statusNotice && <div className="rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">{statusNotice}</div>}

        <div className="mw-card overflow-x-auto">
          <table className="w-full text-left text-[12px]">
            <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
              <tr>
                <th className="w-9 px-2.5 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="全选工单"
                    checked={Boolean(orders && orders.length > 0 && orders.every((o) => selectedOrderIds.includes(o.id)))}
                    onChange={(e) => setSelectedOrderIds(e.target.checked && orders ? orders.map((o) => o.id) : [])}
                  />
                </th>
                <th className="whitespace-nowrap px-2.5 py-2.5">工单号 / 类型来源</th>
                <th className="whitespace-nowrap px-2.5 py-2.5">房源与故障描述</th>
                <th className="whitespace-nowrap px-2.5 py-2.5">责任归属 / 费用</th>
                <th className="whitespace-nowrap px-2.5 py-2.5">工单状态 / 入账</th>
                <th className="whitespace-nowrap px-2.5 py-2.5">流转操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f3f6fa]">
              {orders?.map((wo) => {
                const stBadge = WORK_ORDER_STATUS_BADGES[wo.orderStatus] || WORK_ORDER_STATUS_BADGES.SUBMITTED;
                const postBadge = CREDIT_POST_LABELS[wo.creditPostStatus] || CREDIT_POST_LABELS.UNPOSTED;
                return (
                  <tr key={wo.id} className="hover:bg-[#f8fbff]">
                    <td className="px-2.5 py-2.5">
                      <input
                        type="checkbox"
                        aria-label={`选择工单 ${wo.orderNo}`}
                        checked={selectedOrderIds.includes(wo.id)}
                        onChange={(e) =>
                          setSelectedOrderIds((prev) =>
                            e.target.checked ? [...prev, wo.id] : prev.filter((id) => id !== wo.id),
                          )
                        }
                      />
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5">
                      <div className="font-mono font-semibold text-[#245ce5]">{wo.orderNo}</div>
                      <div className="text-[11px] text-[#647189]">
                        {WORK_ORDER_KIND_LABELS[wo.kind] || wo.kind} · {WORK_ORDER_SOURCE_LABELS[wo.source] || wo.source}
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5">
                      <div className="font-medium text-[#191b2e]">
                        {wo.roomLabel}
                        {wo.directEnterRepair && (
                          <span className="ml-1.5 rounded bg-[#edf8f2] px-1.5 py-0.5 text-[10px] text-[#216c54]">可直进门</span>
                        )}
                      </div>
                      <div className="max-w-[260px] truncate text-[11px] text-[#647189]" title={wo.description}>
                        {wo.description}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5">
                      <div className="text-[#191b2e]">{WORK_ORDER_RESPONSIBILITY_LABELS[wo.responsibility] || wo.responsibility}</div>
                      <div className="font-mono text-[11px] text-[#647189]">收 ¥{wo.collectCost} · 材 ¥{wo.partsCost}</div>
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5">
                      <div className="flex flex-col gap-1">
                        <span className={stBadge.className}>{stBadge.label}</span>
                        <span className={postBadge.className}>{postBadge.label}</span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5">
                      <div className="flex flex-nowrap gap-1">
                        {wo.orderStatus === 'PRE_AUDIT_PENDING' && (
                          <button type="button" onClick={() => void handleTransition(wo, 'SUBMITTED')} className="mw-btn-primary inline-flex items-center gap-1 px-2 py-1 text-[11px]">
                            <ShieldCheck className="h-3 w-3" /> 审核通过
                          </button>
                        )}
                        {wo.orderStatus === 'SUBMITTED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null);
                              setAssigneeId('');
                              setDispatchTarget(wo);
                            }}
                            className="mw-btn-primary inline-flex items-center gap-1 px-2 py-1 text-[11px]"
                          >
                            <Wrench className="h-3 w-3" /> 派单接单
                          </button>
                        )}
                        {(wo.orderStatus === 'DISPATCHED' || wo.orderStatus === 'IN_PROGRESS') && (
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null);
                              setCompleteForm({
                                responsibility: wo.responsibility as typeof completeForm.responsibility,
                                collectCost: wo.collectCost,
                                partsCost: wo.partsCost,
                                tenantCommentRating: '5',
                                tenantCommentText: '',
                              });
                              setCompleteTarget(wo);
                            }}
                            className="mw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]"
                          >
                            <ClipboardCheck className="h-3 w-3" /> 完工交差
                          </button>
                        )}
                        {wo.creditPostStatus === 'UNPOSTED' && (Number(wo.collectCost) > 0 || Number(wo.partsCost) > 0) && (
                          <button type="button" onClick={() => void handlePostToFinance(wo)} className="mw-btn-primary inline-flex items-center gap-1 px-2 py-1 text-[11px]">
                            <Receipt className="h-3 w-3" /> 一键财务入账
                          </button>
                        )}
                        {(wo.orderStatus === 'COMPLETED_WAIT_CONFIRM' || wo.orderStatus === 'POSTED_TO_FINANCE') && (
                          <button type="button" onClick={() => void handleTransition(wo, 'CLOSED_ARCHIVED')} className="mw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]">
                            <CheckCircle2 className="h-3 w-3" /> 回访归档
                          </button>
                        )}
                        {wo.creditPostStatus !== 'POSTED' && wo.orderStatus !== 'CLOSED_ARCHIVED' && wo.orderStatus !== 'CANCELLED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null);
                              setEditForm({
                                roomId: wo.roomId,
                                kind: wo.kind as typeof editForm.kind,
                                source: (wo.source === 'SYSTEM_AUTO' ? 'PC' : wo.source) as typeof editForm.source,
                                description: wo.description,
                                directEnterRepair: wo.directEnterRepair,
                                responsibility: wo.responsibility as typeof editForm.responsibility,
                                collectCost: wo.collectCost,
                                partsCost: wo.partsCost,
                              });
                              setEditTarget(wo);
                            }}
                            className="mw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]"
                          >
                            <Edit3 className="h-3 w-3" /> 修改
                          </button>
                        )}
                        {wo.creditPostStatus !== 'POSTED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null);
                              setDeleteTarget(wo);
                            }}
                            className="inline-flex items-center gap-1 rounded border border-[#f3c9cb] px-2 py-1 text-[11px] text-[#a43e42] hover:bg-[#fff6f5]"
                          >
                            <Trash2 className="h-3 w-3" /> 删除
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {createOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreate(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">新建维修 / 保洁工单</h3>
              {modalError && <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{modalError}</div>}
              <MwSelect
                size="md"
                value={form.roomId || rooms?.[0]?.id || ''}
                onChange={(e) => setForm({ ...form, roomId: e.target.value })}
                className="w-full"
              >
                {rooms?.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.communityName} · {r.houseCode} · {r.roomNumber}
                  </option>
                ))}
              </MwSelect>
              <div className="grid grid-cols-3 gap-2">
                <MwSelect
                  size="md"
                  value={form.kind}
                  onChange={(e) => setForm({ ...form, kind: e.target.value as typeof form.kind })}
                  className="w-full"
                >
                  <option value="REPAIR">工程维修</option>
                  <option value="CLEANING">保洁</option>
                  <option value="PATROL">巡房</option>
                </MwSelect>
                <MwSelect
                  size="md"
                  value={form.source}
                  onChange={(e) => setForm({ ...form, source: e.target.value as typeof form.source })}
                  className="w-full"
                >
                  <option value="PC">PC后台</option>
                  <option value="APP">管家App</option>
                  <option value="WECHAT_TENANT">微信报修</option>
                </MwSelect>
                <MwSelect
                  size="md"
                  value={form.responsibility}
                  onChange={(e) => setForm({ ...form, responsibility: e.target.value as typeof form.responsibility })}
                  className="w-full"
                >
                  <option value="COMPANY">公司承担</option>
                  <option value="TENANT">租客承担</option>
                  <option value="LANDLORD">房东承担</option>
                </MwSelect>
              </div>
              <textarea required rows={3} placeholder="请描述具体报修物品及故障问题（至少2字）" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded border border-[#dce4ec] p-2.5 text-[13px]" />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-[#526077]">向租客收费 (元)</label>
                  <input placeholder="0.00" value={form.collectCost} onChange={(e) => setForm({ ...form, collectCost: e.target.value })} className="mt-1 h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
                <div>
                  <label className="text-[11px] text-[#526077]">配件支出成本 (元)</label>
                  <input placeholder="0.00" value={form.partsCost} onChange={(e) => setForm({ ...form, partsCost: e.target.value })} className="mt-1 h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
              </div>
              <label className="flex items-center gap-2 text-[12px] text-[#4f5368]">
                <input type="checkbox" checked={form.directEnterRepair} onChange={(e) => setForm({ ...form, directEnterRepair: e.target.checked })} />
                允许师傅直接进门维修
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px]">提交工单</button>
              </div>
            </form>
          </div>
        )}

        {editTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleUpdateOrder(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">修改工单 — {editTarget.orderNo}</h3>
              {modalError && <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{modalError}</div>}
              <MwSelect
                size="md"
                value={editForm.roomId}
                onChange={(e) => setEditForm({ ...editForm, roomId: e.target.value })}
                className="w-full"
              >
                {rooms?.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.communityName} · {r.houseCode} · {r.roomNumber}
                  </option>
                ))}
              </MwSelect>
              <div className="grid grid-cols-3 gap-2">
                <MwSelect
                  size="md"
                  value={editForm.kind}
                  onChange={(e) => setEditForm({ ...editForm, kind: e.target.value as typeof editForm.kind })}
                  className="w-full"
                >
                  <option value="REPAIR">工程维修</option>
                  <option value="CLEANING">保洁</option>
                  <option value="PATROL">巡房</option>
                </MwSelect>
                <MwSelect
                  size="md"
                  value={editForm.source}
                  onChange={(e) => setEditForm({ ...editForm, source: e.target.value as typeof editForm.source })}
                  className="w-full"
                >
                  <option value="PC">PC后台</option>
                  <option value="APP">管家App</option>
                  <option value="WECHAT_TENANT">微信报修</option>
                </MwSelect>
                <MwSelect
                  size="md"
                  value={editForm.responsibility}
                  onChange={(e) => setEditForm({ ...editForm, responsibility: e.target.value as typeof editForm.responsibility })}
                  className="w-full"
                >
                  <option value="COMPANY">公司承担</option>
                  <option value="TENANT">租客承担</option>
                  <option value="LANDLORD">房东承担</option>
                  <option value="THIRD_PARTY">物业/质保</option>
                </MwSelect>
              </div>
              <textarea required rows={3} value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} className="w-full rounded border border-[#dce4ec] p-2.5 text-[13px]" />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-[#526077]">向租客收费 (元)</label>
                  <input value={editForm.collectCost} onChange={(e) => setEditForm({ ...editForm, collectCost: e.target.value })} className="mt-1 h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
                <div>
                  <label className="text-[11px] text-[#526077]">配件支出成本 (元)</label>
                  <input value={editForm.partsCost} onChange={(e) => setEditForm({ ...editForm, partsCost: e.target.value })} className="mt-1 h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
              </div>
              <label className="flex items-center gap-2 text-[12px] text-[#4f5368]">
                <input type="checkbox" checked={editForm.directEnterRepair} onChange={(e) => setEditForm({ ...editForm, directEnterRepair: e.target.checked })} />
                允许师傅直接进门维修
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px]">保存修改</button>
              </div>
            </form>
          </div>
        )}

        {dispatchTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleConfirmDispatch(e)} className="w-full max-w-sm space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">派单指派师傅 — {dispatchTarget.orderNo}</h3>
              {modalError && <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{modalError}</div>}
              <MwSelect
                size="md"
                value={assigneeId || members?.[0]?.id || ''}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="w-full"
              >
                {members?.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName} ({m.positionName})
                  </option>
                ))}
              </MwSelect>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setDispatchTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px]">确认派单</button>
              </div>
            </form>
          </div>
        )}

        {completeTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleConfirmComplete(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">完工定损交差 — {completeTarget.orderNo}</h3>
              {modalError && <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{modalError}</div>}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] text-[#526077]">责任承担方</label>
                  <MwSelect
                    size="md"
                    value={completeForm.responsibility}
                    onChange={(e) => setCompleteForm({ ...completeForm, responsibility: e.target.value as typeof completeForm.responsibility })}
                    className="mt-1 w-full"
                  >
                    <option value="TENANT">租客承担</option>
                    <option value="LANDLORD">房东承担</option>
                    <option value="COMPANY">公司承担</option>
                    <option value="THIRD_PARTY">物业/质保</option>
                  </MwSelect>
                </div>
                <div>
                  <label className="text-[11px] text-[#526077]">向租客收费</label>
                  <input value={completeForm.collectCost} onChange={(e) => setCompleteForm({ ...completeForm, collectCost: e.target.value })} className="mt-1 h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
                <div>
                  <label className="text-[11px] text-[#526077]">配件成本</label>
                  <input value={completeForm.partsCost} onChange={(e) => setCompleteForm({ ...completeForm, partsCost: e.target.value })} className="mt-1 h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
              </div>
              <input value={completeForm.tenantCommentText} onChange={(e) => setCompleteForm({ ...completeForm, tenantCommentText: e.target.value })} placeholder="验收/客户回访评语" className="h-[36px] w-full rounded border border-[#dce4ec] px-2.5 text-[12px]" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCompleteTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px]">确认完工交差</button>
              </div>
            </form>
          </div>
        )}

        <MwConfirmDialog
          open={Boolean(deleteTarget)}
          title="删除维修 / 保洁工单确认"
          description={`确认删除工单「${deleteTarget?.orderNo || ''}」吗？删除后将自动关闭并撤回未审批流程；已财务入账的工单不可直接删除。`}
          confirmText="确认删除"
          loading={deleting}
          error={modalError}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />

        <MwConfirmDialog
          open={batchDeleteOpen}
          title="批量删除工单确认"
          description={`确认批量删除选中的 ${selectedOrderIds.length} 条工单吗？已财务入账的工单将被自动跳过。`}
          confirmText="确认批量删除"
          tone="danger"
          loading={deleting}
          error={errorMsg}
          onConfirm={() => void handleBatchDelete()}
          onCancel={() => setBatchDeleteOpen(false)}
        />
      </div>
    </AppShell>
  );
}
