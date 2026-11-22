'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CheckCircle2, KeyRound, LogOut, MessageSquare, Plus, ShieldCheck, Wrench } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';
import {
  WECHAT_CHECKOUT_STATUS_BADGES,
  WECHAT_VIEWING_RESULT_LABELS,
  WORK_ORDER_KIND_LABELS,
  WORK_ORDER_STATUS_BADGES,
} from '@/lib/labels';

interface WorkOrderRow {
  id: string;
  orderNo: string;
  roomLabel: string;
  kind: string;
  description: string;
  orderStatus: string;
  directEnterRepair: boolean;
  collectCost: string;
  partsCost: string;
  version: number;
}

interface ComplainRow {
  id: string;
  complainKind: string;
  submitterName: string;
  content: string;
  roomLabel: string;
  isHandled: boolean;
  isClosed: boolean;
  visitResultText: string | null;
  createdAt: string;
}

interface ViewingRow {
  id: string;
  roomLabel: string;
  visitorName: string;
  visitorPhoneMasked: string;
  lookingTime: string;
  timeSlot: string | null;
  allowDirectEnter: boolean;
  channelSource: string | null;
  resultCode: string | null;
  resultRemark: string | null;
}

interface CheckoutReqRow {
  id: string;
  contractId: string;
  contractNo: string;
  tenantName: string;
  roomLabel: string;
  requestType: string;
  expectedDate: string;
  reason: string | null;
  refundAccountName: string | null;
  refundBankName: string | null;
  refundAccountMasked: string | null;
  status: string;
}

function WeChatContent() {
  const { profile } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const urlTab = (searchParams.get('tab') || 'repair') as 'repair' | 'complain' | 'viewing' | 'checkout';
  const [tab, setTab] = useState<'repair' | 'complain' | 'viewing' | 'checkout'>(urlTab);
  useEffect(() => {
    setTab(urlTab);
  }, [urlTab]);

  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [viewingOpen, setViewingOpen] = useState(false);
  const [vForm, setVForm] = useState({
    roomId: '',
    visitorName: '钱看房(示例)',
    visitorPhone: '13844445555',
    lookingTime: new Date(Date.now() + 86400000).toISOString().slice(0, 16),
    timeSlot: '15:00-16:00',
    allowDirectEnter: true,
    channelSource: '小程序预约',
  });

  const { data: wechatRepairs } = useQuery({
    queryKey: ['wechat-repairs', profile?.companyId],
    enabled: Boolean(profile && tab === 'repair'),
    queryFn: async () =>
      (await apiRequest<WorkOrderRow[]>('/api/v1/work-orders?source=WECHAT_TENANT&pageSize=50')).data,
  });

  const { data: complains } = useQuery({
    queryKey: ['wechat-complains', profile?.companyId],
    enabled: Boolean(profile && tab === 'complain'),
    queryFn: async () => (await apiRequest<ComplainRow[]>('/api/v1/wechat/complains')).data,
  });

  const { data: viewings } = useQuery({
    queryKey: ['wechat-viewings', profile?.companyId],
    enabled: Boolean(profile && tab === 'viewing'),
    queryFn: async () => (await apiRequest<ViewingRow[]>('/api/v1/wechat/viewings')).data,
  });

  const { data: checkoutReqs } = useQuery({
    queryKey: ['wechat-checkouts', profile?.companyId],
    enabled: Boolean(profile && tab === 'checkout'),
    queryFn: async () => (await apiRequest<CheckoutReqRow[]>('/api/v1/wechat/checkout-requests')).data,
  });

  const { data: vacantRooms } = useQuery({
    queryKey: ['wechat-vacant-rooms', profile?.companyId],
    enabled: Boolean(profile && viewingOpen),
    queryFn: async () =>
      (await apiRequest<Array<{ id: string; houseCode: string; roomNumber: string; communityName?: string }>>('/api/v1/rooms?leaseState=VACANT&pageSize=50')).data,
  });

  const refreshWechat = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['wechat-repairs'] }),
      queryClient.invalidateQueries({ queryKey: ['wechat-complains'] }),
      queryClient.invalidateQueries({ queryKey: ['wechat-viewings'] }),
      queryClient.invalidateQueries({ queryKey: ['wechat-checkouts'] }),
      queryClient.invalidateQueries({ queryKey: ['rooms'] }),
    ]);
  };

  const switchTab = (next: typeof tab) => {
    setTab(next);
    router.replace(`/wechat?tab=${next}`);
  };

  const handleTransitionRepair = async (wo: WorkOrderRow, nextStatus: string) => {
    await apiRequest(`/api/v1/work-orders/${wo.id}/transition`, {
      method: 'POST',
      body: { nextStatus, version: wo.version },
    });
    setStatusNotice(`微信报修单 ${wo.orderNo} 状态已更新`);
    await refreshWechat();
  };

  const handleCloseComplain = async (c: ComplainRow) => {
    await apiRequest(`/api/v1/wechat/complains/${c.id}/close`, {
      method: 'POST',
      body: { visitResultText: '客服已联系租客致歉并安排清理整改完毕，租客反馈满意' },
    });
    setStatusNotice(`微信投诉建议已办结回访归档`);
    await refreshWechat();
  };

  const handleCreateViewing = async (e: React.FormEvent) => {
    e.preventDefault();
    const roomId = vForm.roomId || vacantRooms?.[0]?.id;
    if (!roomId) return;
    await apiRequest('/api/v1/wechat/viewings', {
      method: 'POST',
      body: { ...vForm, roomId, lookingTime: new Date(vForm.lookingTime).toISOString() },
    });
    setViewingOpen(false);
    setStatusNotice('已登记微信预约看房日程');
    await refreshWechat();
  };

  const handleViewingResult = async (id: string, resultCode: 'INTENDED' | 'RESERVED' | 'NO_INTEREST') => {
    await apiRequest(`/api/v1/wechat/viewings/${id}/result`, {
      method: 'POST',
      body: { resultCode, resultRemark: '带看完成现场反馈' },
    });
    setStatusNotice('已回填带看结果');
    await refreshWechat();
  };

  const handleProcessCheckout = async (id: string, status: 'IN_PROGRESS' | 'APPROVED' | 'REJECTED') => {
    await apiRequest(`/api/v1/wechat/checkout-requests/${id}/process`, {
      method: 'POST',
      body: { status },
    });
    setStatusNotice(status === 'APPROVED' ? '已审核通过并联动房间打标待退/待转租' : '已更新自助退转租申请状态');
    await refreshWechat();
  };

  const handleIssueTempPassword = async (id: string) => {
    try {
      const res = await apiRequest<{ passcodePlain: string; deviceSerialNo: string; validEndAt: string }>(
        `/api/v1/wechat/viewings/${id}/issue-temp-password`,
        { method: 'POST' },
      );
      setStatusNotice(`已下发门锁 ${res.data.deviceSerialNo} 2小时看房临时密码：${res.data.passcodePlain}`);
      await queryClient.invalidateQueries({ queryKey: ['iot-passwords'] });
    } catch (err) {
      setStatusNotice(`密码下发提示：${(err as Error).message}`);
    }
  };

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="mw-card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <h1 className="text-[19px] font-semibold text-[#191b2e]">微信租客端服务与运营闭环</h1>
            <p className="mt-0.5 text-[12px] text-[#647189]">
              全房通微信公众号 / 小程序租客触点承接：微信自助报修、双闭环投诉回访、预约带看回填与自助退房转租银行收款收集
            </p>
          </div>
          {tab === 'viewing' && (
            <button type="button" onClick={() => setViewingOpen(true)} className="mw-btn-primary inline-flex h-[36px] items-center gap-1.5 px-3.5 text-[13px] font-medium">
              <Plus className="h-4 w-4" />
              新增预约看房
            </button>
          )}
        </div>

        <div className="mw-card flex flex-wrap gap-1 p-2 text-[12px] font-medium">
          {[
            { id: 'repair', label: '微信报修', icon: Wrench },
            { id: 'complain', label: '微信投诉/建议', icon: MessageSquare },
            { id: 'viewing', label: '预约看房', icon: CalendarClock },
            { id: 'checkout', label: '自助退房/转租', icon: LogOut },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTab(t.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 whitespace-nowrap ${
                  tab === t.id ? 'bg-[#e4eeff] font-semibold text-[#185bb1]' : 'text-[#526077] hover:bg-[#f3f6fa]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {statusNotice && <div className="rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">{statusNotice}</div>}

        {/* TAB 1: WECHAT REPAIR */}
        {tab === 'repair' && (
          <div className="mw-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                <tr>
                  <th className="px-3 py-2.5">工单编号</th>
                  <th className="px-3 py-2.5">房源 / 报修内容</th>
                  <th className="px-3 py-2.5">当前状态</th>
                  <th className="px-3 py-2.5">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3f6fa]">
                {wechatRepairs?.map((wo) => {
                  const badge = WORK_ORDER_STATUS_BADGES[wo.orderStatus] || WORK_ORDER_STATUS_BADGES.SUBMITTED;
                  return (
                    <tr key={wo.id} className="hover:bg-[#f8fbff]">
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-[#245ce5]">
                        {wo.orderNo}
                        <div className="text-[11px] font-normal text-[#8b8fa3]">{WORK_ORDER_KIND_LABELS[wo.kind]}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-[#191b2e]">
                          {wo.roomLabel} {wo.directEnterRepair && <span className="ml-1 rounded bg-[#edf8f2] px-1.5 py-0.5 text-[10px] text-[#216c54]">租客允许直接进门</span>}
                        </div>
                        <div className="text-[11px] text-[#647189]">{wo.description}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span className={badge.className}>{badge.label}</span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        {wo.orderStatus === 'PRE_AUDIT_PENDING' && (
                          <button type="button" onClick={() => void handleTransitionRepair(wo, 'SUBMITTED')} className="mw-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]">
                            <ShieldCheck className="h-3 w-3" /> 客服接单审核
                          </button>
                        )}
                        {wo.orderStatus === 'SUBMITTED' && (
                          <button type="button" onClick={() => void handleTransitionRepair(wo, 'DISPATCHED')} className="mw-btn-primary px-2.5 py-1 text-[11px]">
                            指派师傅上门
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 2: COMPLAINS */}
        {tab === 'complain' && (
          <div className="space-y-3">
            {complains?.map((c) => (
              <div key={c.id} className="mw-card flex flex-wrap items-center justify-between gap-4 p-4 text-[13px]">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[#e4eeff] px-2 py-0.5 text-[11px] font-semibold text-[#185bb1]">
                      {c.complainKind === 'COMPLAIN' ? '投诉工单' : '改善建议'}
                    </span>
                    <span className="font-semibold text-[#191b2e]">{c.submitterName}</span>
                    <span className="text-[12px] text-[#647189]">· {c.roomLabel}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${c.isClosed ? 'bg-[#edf8f2] text-[#216c54]' : 'bg-[#fef7ec] text-[#9a5b10]'}`}>
                      {c.isClosed ? '已回访闭环' : c.isHandled ? '已受理待回访' : '待受理'}
                    </span>
                  </div>
                  <p className="text-[#293746]">{c.content}</p>
                  {c.visitResultText && <p className="text-[12px] text-[#216c54]">回访结论：{c.visitResultText}</p>}
                </div>
                {!c.isClosed && (
                  <button type="button" onClick={() => void handleCloseComplain(c)} className="mw-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-[12px]">
                    <CheckCircle2 className="h-3.5 w-3.5" /> 受理并回访结案
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* TAB 3: VIEWINGS */}
        {tab === 'viewing' && (
          <div className="mw-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                <tr>
                  <th className="px-3 py-2.5">约看房源</th>
                  <th className="px-3 py-2.5">预约人 / 渠道</th>
                  <th className="px-3 py-2.5">预约看房时间段</th>
                  <th className="px-3 py-2.5">带看结果反馈</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3f6fa]">
                {viewings?.map((v) => (
                  <tr key={v.id} className="hover:bg-[#f8fbff]">
                    <td className="px-3 py-2.5 font-medium text-[#191b2e]">
                      {v.roomLabel}
                      {v.allowDirectEnter && <span className="ml-1.5 rounded bg-[#edf8f2] px-1.5 py-0.5 text-[10px] text-[#216c54]">可密码自助看房</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {v.visitorName} ({v.visitorPhoneMasked})
                      <div className="text-[11px] text-[#8b8fa3]">{v.channelSource || '微信官微'}</div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[#4f5368]">
                      {v.lookingTime.slice(0, 10)} {v.timeSlot || ''}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {v.resultCode ? (
                          <div>
                            <span className="rounded bg-[#e4eeff] px-2 py-0.5 text-[11px] font-medium text-[#185bb1]">
                              {WECHAT_VIEWING_RESULT_LABELS[v.resultCode] || v.resultCode}
                            </span>
                            {v.resultRemark && <div className="mt-0.5 text-[11px] text-[#647189]">{v.resultRemark}</div>}
                          </div>
                        ) : (
                          <div className="flex gap-1">
                            <button type="button" onClick={() => void handleViewingResult(v.id, 'INTENDED')} className="mw-btn-primary px-2 py-1 text-[11px]">标记有意向</button>
                            <button type="button" onClick={() => void handleViewingResult(v.id, 'NO_INTEREST')} className="mw-btn-secondary px-2 py-1 text-[11px]">暂不合适</button>
                          </div>
                        )}
                        {v.allowDirectEnter && (
                          <button type="button" onClick={() => void handleIssueTempPassword(v.id)} className="mw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]">
                            <KeyRound className="h-3 w-3" /> 下发看房临时密码
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 4: CHECKOUT & SUBLEASE REQUESTS */}
        {tab === 'checkout' && (
          <div className="space-y-3">
            {checkoutReqs?.map((r) => {
              const badge = WECHAT_CHECKOUT_STATUS_BADGES[r.status] || WECHAT_CHECKOUT_STATUS_BADGES.PENDING;
              return (
                <div key={r.id} className="mw-card flex flex-wrap items-center justify-between gap-4 p-4 text-[13px]">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#fff6f5] px-2 py-0.5 text-[11px] font-semibold text-[#a43e42]">
                        {r.requestType === 'CHECKOUT' ? '微信退房申请' : '微信转租申请'}
                      </span>
                      <span className="font-mono font-semibold text-[#245ce5]">{r.contractNo}</span>
                      <span className="font-semibold text-[#191b2e]">{r.tenantName}</span>
                      <span className="text-[#647189]">· {r.roomLabel} · 期望日 {r.expectedDate}</span>
                      <span className={badge.className}>{badge.label}</span>
                    </div>
                    <div className="text-[12px] text-[#4f5368]">申请原因：{r.reason || '租客在线自助提交'}</div>
                    {r.refundAccountMasked && (
                      <div className="text-[12px] text-[#216c54]">
                        退款银行账户：{r.refundAccountName} · {r.refundBankName} ({r.refundAccountMasked})
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    {(r.status === 'PENDING' || r.status === 'IN_PROGRESS') && (
                      <>
                        <button type="button" onClick={() => void handleProcessCheckout(r.id, 'APPROVED')} className="mw-btn-primary px-3 py-1.5 text-[12px]">
                          核准并打标房态
                        </button>
                        <button type="button" onClick={() => void handleProcessCheckout(r.id, 'REJECTED')} className="mw-btn-secondary px-3 py-1.5 text-[12px] text-[#a43e42]">
                          驳回申请
                        </button>
                      </>
                    )}
                    {r.status === 'APPROVED' && r.requestType === 'CHECKOUT' && (
                      <Link href={`/contracts?tab=tenant&checkoutContractId=${r.contractId}`} className="mw-btn-primary px-3 py-1.5 text-[12px]">
                        代办退房结算
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Create Viewing Modal */}
        {viewingOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreateViewing(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">新增预约看房排期</h3>
              <select value={vForm.roomId || vacantRooms?.[0]?.id || ''} onChange={(e) => setVForm({ ...vForm, roomId: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2 text-[12px]">
                {vacantRooms?.map((r) => <option key={r.id} value={r.id}>{r.communityName} · {r.houseCode} · {r.roomNumber}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="访客姓名" value={vForm.visitorName} onChange={(e) => setVForm({ ...vForm, visitorName: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]" />
                <input required placeholder="访客手机" value={vForm.visitorPhone} onChange={(e) => setVForm({ ...vForm, visitorPhone: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="datetime-local" value={vForm.lookingTime} onChange={(e) => setVForm({ ...vForm, lookingTime: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]" />
                <input placeholder="预约时段" value={vForm.timeSlot} onChange={(e) => setVForm({ ...vForm, timeSlot: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]" />
              </div>
              <label className="flex items-center gap-2 text-[12px] text-[#4f5368]">
                <input type="checkbox" checked={vForm.allowDirectEnter} onChange={(e) => setVForm({ ...vForm, allowDirectEnter: e.target.checked })} />
                授权下发看房临时门锁密码
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setViewingOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px]">提交预约</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function WeChatPage() {
  return (
    <Suspense fallback={<div className="mw-workspace-bg min-h-screen p-8 text-sm text-[#647189]">正在加载微信管理中心...</div>}>
      <WeChatContent />
    </Suspense>
  );
}
