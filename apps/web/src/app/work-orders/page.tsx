'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck, Plus, Receipt, ShieldCheck, Wrench } from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';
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
  const [createOpen, setCreateOpen] = useState(false);
  const [dispatchTarget, setDispatchTarget] = useState<WorkOrderRow | null>(null);
  const [assigneeId, setAssigneeId] = useState('');
  const [completeTarget, setCompleteTarget] = useState<WorkOrderRow | null>(null);
  const [completeForm, setCompleteForm] = useState({
    responsibility: 'TENANT' as 'COMPANY' | 'TENANT' | 'LANDLORD' | 'THIRD_PARTY',
    collectCost: '0.00',
    partsCost: '0.00',
    tenantCommentRating: '5',
    tenantCommentText: '师傅响应及时，已完工验收',
  });
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    storeId: '',
    roomId: '',
    kind: 'REPAIR' as 'REPAIR' | 'CLEANING' | 'PATROL',
    source: 'PC' as 'PC' | 'APP' | 'WECHAT_TENANT',
    description: '玄关感应灯闪烁及橱柜合页紧固',
    directEnterRepair: true,
    responsibility: 'TENANT' as 'COMPANY' | 'TENANT' | 'LANDLORD' | 'THIRD_PARTY',
    collectCost: '120.00',
    partsCost: '65.00',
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
    enabled: Boolean(profile && createOpen),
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
    setErrorMsg(null);
    const chosenRoom = rooms?.find((r) => r.id === form.roomId) || rooms?.[0];
    if (!chosenRoom) return;
    try {
      await apiRequest('/api/v1/work-orders', {
        method: 'POST',
        body: { ...form, storeId: chosenRoom.storeId, roomId: chosenRoom.id },
      });
      setCreateOpen(false);
      setStatusNotice('已创建全渠道维修/保洁工单');
      await refreshOrders();
    } catch (err) {
      setErrorMsg((err as Error).message);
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
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/work-orders/${dispatchTarget.id}/transition`, {
        method: 'POST',
        body: { nextStatus: 'DISPATCHED', assigneeMemberId: assigneeId || members?.[0]?.id || null, version: dispatchTarget.version },
      });
      setStatusNotice(`工单 ${dispatchTarget.orderNo} 已指派维修/保洁负责人`);
      setDispatchTarget(null);
      await refreshOrders();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleConfirmComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeTarget) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/work-orders/${completeTarget.id}/transition`, {
        method: 'POST',
        body: {
          nextStatus: 'COMPLETED_WAIT_CONFIRM',
          responsibility: completeForm.responsibility,
          collectCost: completeForm.collectCost,
          partsCost: completeForm.partsCost,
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
      setErrorMsg((err as Error).message);
    }
  };

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="mw-card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <h1 className="text-[19px] font-semibold text-[#191b2e]">全渠道维修保洁工单与财务入账</h1>
            <p className="mt-0.5 text-[12px] text-[#647189]">
              全房通租后闭环：微信自助报修前置审核 → 派单接单 (允许直接进门风控) → 施工交差 → 责任定损 → 一键财务入账
            </p>
          </div>
          {hasPermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE) && (
            <button type="button" onClick={() => setCreateOpen(true)} className="mw-btn-primary inline-flex h-[36px] items-center gap-1.5 px-3.5 text-[13px] font-medium">
              <Plus className="h-4 w-4" />
              新建维修/保洁工单
            </button>
          )}
        </div>

        {/* Source & Financial Cost Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="mw-card p-3.5">
            <div className="text-[11px] text-[#647189]">全部工单总量</div>
            <div className="mt-1 text-[20px] font-semibold text-[#191b2e] tabular-nums">{summary?.total ?? 0} 单</div>
          </div>
          <div className="mw-card p-3.5">
            <div className="text-[11px] text-[#647189]">微信租客报修</div>
            <div className="mt-1 text-[20px] font-semibold text-[#245ce5] tabular-nums">{summary?.bySource.WECHAT_TENANT ?? 0} 单</div>
          </div>
          <div className="mw-card p-3.5">
            <div className="text-[11px] text-[#647189]">PC / 管家App登记</div>
            <div className="mt-1 text-[20px] font-semibold text-[#191b2e] tabular-nums">
              {(summary?.bySource.PC ?? 0) + (summary?.bySource.APP ?? 0)} 单
            </div>
          </div>
          <div className="mw-card p-3.5">
            <div className="text-[11px] text-[#647189]">待核准入账工单</div>
            <div className="mt-1 text-[20px] font-semibold text-[#9a5b10] tabular-nums">{summary?.unpostedCount ?? 0} 单</div>
          </div>
          <div className="mw-card p-3.5">
            <div className="text-[11px] text-[#647189]">收客 vs 配件合计</div>
            <div className="mt-1 font-mono text-[14px] font-semibold text-[#216c54] tabular-nums">
              ¥{summary?.collectTotal ?? '0.00'} / ¥{summary?.partsTotal ?? '0.00'}
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mw-card flex flex-wrap items-center justify-between gap-2 p-3 text-[12px]">
          <div className="flex flex-wrap gap-1.5">
            {[
              { k: '', l: '全部渠道' },
              { k: 'WECHAT_TENANT', l: '微信报修' },
              { k: 'PC', l: 'PC后台' },
              { k: 'APP', l: '管家App' },
            ].map((s) => (
              <button
                key={s.k}
                type="button"
                onClick={() => setSourceFilter(s.k)}
                className={`rounded-full border px-3 py-1 ${sourceFilter === s.k ? 'border-[#245ce5]/40 bg-[#e4eeff] font-semibold text-[#185bb1]' : 'border-[#dce4ec] bg-white text-[#526077]'}`}
              >
                {s.l}
              </button>
            ))}
          </div>
          <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value)} className="h-[34px] rounded-[8px] border border-[#dce4ec] bg-white px-2.5 text-[12px]">
            <option value="">全部工单类型</option>
            <option value="REPAIR">工程维修</option>
            <option value="CLEANING">退租/日常保洁</option>
            <option value="PATROL">巡房</option>
          </select>
        </div>

        {errorMsg && <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">{errorMsg}</div>}
        {statusNotice && <div className="rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">{statusNotice}</div>}

        <div className="mw-card overflow-x-auto">
          <table className="w-full text-left text-[12px]">
            <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
              <tr>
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
                              setCompleteForm({
                                responsibility: wo.responsibility as typeof completeForm.responsibility,
                                collectCost: wo.collectCost,
                                partsCost: wo.partsCost,
                                tenantCommentRating: '5',
                                tenantCommentText: '师傅响应及时，已完工验收',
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
              <select value={form.roomId || rooms?.[0]?.id || ''} onChange={(e) => setForm({ ...form, roomId: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2.5 text-[12px]">
                {rooms?.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.communityName} · {r.houseCode} · {r.roomNumber}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as typeof form.kind })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]">
                  <option value="REPAIR">工程维修</option>
                  <option value="CLEANING">保洁</option>
                  <option value="PATROL">巡房</option>
                </select>
                <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value as typeof form.source })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]">
                  <option value="PC">PC后台</option>
                  <option value="APP">管家App</option>
                  <option value="WECHAT_TENANT">微信报修</option>
                </select>
                <select value={form.responsibility} onChange={(e) => setForm({ ...form, responsibility: e.target.value as typeof form.responsibility })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]">
                  <option value="COMPANY">公司承担</option>
                  <option value="TENANT">租客承担</option>
                  <option value="LANDLORD">房东承担</option>
                </select>
              </div>
              <textarea required rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded border border-[#dce4ec] p-2.5 text-[13px]" />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-[#526077]">向租客收费 (元)</label>
                  <input value={form.collectCost} onChange={(e) => setForm({ ...form, collectCost: e.target.value })} className="mt-1 h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
                <div>
                  <label className="text-[11px] text-[#526077]">配件支出成本 (元)</label>
                  <input value={form.partsCost} onChange={(e) => setForm({ ...form, partsCost: e.target.value })} className="mt-1 h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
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

        {dispatchTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleConfirmDispatch(e)} className="w-full max-w-sm space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">派单指派师傅 — {dispatchTarget.orderNo}</h3>
              <select value={assigneeId || members?.[0]?.id || ''} onChange={(e) => setAssigneeId(e.target.value)} className="h-[36px] w-full rounded border border-[#dce4ec] px-2.5 text-[12px]">
                {members?.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName} ({m.positionName})
                  </option>
                ))}
              </select>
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
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] text-[#526077]">责任承担方</label>
                  <select value={completeForm.responsibility} onChange={(e) => setCompleteForm({ ...completeForm, responsibility: e.target.value as typeof completeForm.responsibility })} className="mt-1 h-[36px] w-full rounded border border-[#dce4ec] px-2 text-[12px]">
                    <option value="TENANT">租客承担</option>
                    <option value="LANDLORD">房东承担</option>
                    <option value="COMPANY">公司承担</option>
                    <option value="THIRD_PARTY">物业/质保</option>
                  </select>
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
      </div>
    </AppShell>
  );
}
