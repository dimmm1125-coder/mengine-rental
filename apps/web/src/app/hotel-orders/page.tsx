'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, KeyRound, LogOut, Plus, Receipt, RotateCcw, Search, Trash2, XCircle } from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { MwSelect } from '@/components/mw-select';
import { QftDetailModal } from '@/components/qft-detail-modal';
import { QftPagination } from '@/components/qft-pagination';
import { apiDownloadFile, apiRequest } from '@/lib/api';

interface HotelOrderRow {
  id: string;
  orderNo: string;
  roomId: string | null;
  roomAddress: string;
  storeName: string | null;
  channelSource: string;
  guestName: string;
  guestPhoneMasked: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  nightlyRate: string;
  totalAmount: string;
  depositAmount: string;
  paidAmount: string;
  orderStatus: 'RESERVED' | 'CHECKED_IN' | 'CHECKED_OUT' | 'CANCELLED';
  doorPasswordCode: string | null;
  financeBillId: string | null;
  remark: string | null;
}

interface HotelOverviewData {
  summary: {
    total: number;
    reservedCount: number;
    checkedInCount: number;
    checkedOutCount: number;
    revenueTotal: string;
  };
  items: HotelOrderRow[];
  candidateRooms: Array<{ id: string; storeId: string; label: string }>;
}

const CHANNEL_LABELS: Record<string, string> = {
  DIRECT: '门店直订',
  MEITUAN: '美团民宿',
  CTRIP: '携程酒店',
  WECHAT: '微信微店',
  FLIGGY: '飞猪旅行',
};

const ORDER_STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  RESERVED: { label: '待入住', cls: 'rounded-full bg-[#fef7ec] px-2 py-0.5 text-[11px] font-medium text-[#9a5b10]' },
  CHECKED_IN: { label: '在住中', cls: 'rounded-full bg-[#e4eeff] px-2 py-0.5 text-[11px] font-medium text-[#185bb1]' },
  CHECKED_OUT: { label: '已退房结清', cls: 'rounded-full bg-[#edf8f2] px-2 py-0.5 text-[11px] font-medium text-[#216c54]' },
  CANCELLED: { label: '已取消', cls: 'rounded-full bg-[#f3f6fa] px-2 py-0.5 text-[11px] font-medium text-[#647189]' },
};

export default function HotelOrdersPage() {
  const { profile, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [detailOrder, setDetailOrder] = useState<HotelOrderRow | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const todayStr = new Date().toISOString().slice(0, 10);
  const tomorrowStr = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
  const [form, setForm] = useState({
    roomId: '',
    roomAddress: '',
    channelSource: 'MEITUAN',
    guestName: '',
    guestPhone: '',
    checkInDate: todayStr,
    checkOutDate: tomorrowStr,
    nightlyRate: '220.00',
    depositAmount: '200.00',
    paidAmount: '220.00',
    remark: '',
  });

  const params = new URLSearchParams();
  if (statusFilter) params.set('orderStatus', statusFilter);
  if (channelFilter) params.set('channelSource', channelFilter);
  if (keyword.trim()) params.set('keyword', keyword.trim());

  const { data } = useQuery({
    queryKey: ['hotel-orders', profile?.companyId, statusFilter, channelFilter, keyword],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<HotelOverviewData>(`/api/v1/hotel-orders?${params.toString()}`)).data,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['hotel-orders'] });
    await queryClient.invalidateQueries({ queryKey: ['finance-bills'] });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const chosenRoom = data?.candidateRooms.find((r) => r.id === form.roomId) ?? data?.candidateRooms[0];
      const res = await apiRequest<{ orderNo: string; nights: number; totalAmount: string }>('/api/v1/hotel-orders', {
        method: 'POST',
        body: {
          roomId: chosenRoom?.id ?? null,
          roomAddress: form.roomAddress.trim() || chosenRoom?.label || '短租日租房',
          storeId: chosenRoom?.storeId ?? null,
          channelSource: form.channelSource,
          guestName: form.guestName,
          guestPhone: form.guestPhone,
          checkInDate: form.checkInDate,
          checkOutDate: form.checkOutDate,
          nightlyRate: form.nightlyRate,
          depositAmount: form.depositAmount,
          paidAmount: form.paidAmount,
          remark: form.remark || null,
        },
      });
      setCreateOpen(false);
      setForm({ ...form, guestName: '', guestPhone: '', remark: '' });
      setNotice(`已新建日租订单 ${res.data.orderNo}（${res.data.nights}晚，合计 ¥${res.data.totalAmount}）`);
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleTransition = async (order: HotelOrderRow, action: 'CHECK_IN' | 'CHECK_OUT' | 'CANCEL', postToFinance = false) => {
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ orderStatus: string; doorPasswordCode?: string; financeBillId?: string }>(
        `/api/v1/hotel-orders/${order.id}/transition`,
        {
          method: 'POST',
          body: { action, postToFinance },
        },
      );
      if (action === 'CHECK_IN') {
        setNotice(`订单 ${order.orderNo} 已办理入住，智能门锁临时密码：${res.data.doorPasswordCode}`);
      } else if (action === 'CHECK_OUT') {
        setNotice(
          `订单 ${order.orderNo} 已退房结算${res.data.financeBillId ? '，并同步生成财务已结算账单' : ''}`,
        );
      } else {
        setNotice(`订单 ${order.orderNo} 已取消`);
      }
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleDelete = async (order: HotelOrderRow) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/hotel-orders/${order.id}`, { method: 'DELETE' });
      setNotice(`已删除日租订单 ${order.orderNo}`);
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const canWrite = hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE);
  const items = data?.items ?? [];
  const pagedItems = useMemo(() => {
    const start = (page - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, page, pageSize]);

  return (
    <AppShell>
      <div className="space-y-3">
        <div className="mw-saas-sheet flex flex-col">
          {/* Underline Module Tab & Right Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5eaf2] bg-white px-4">
            <div className="flex items-center gap-6">
              <span className="relative whitespace-nowrap py-2.5 text-[13.5px] font-semibold text-[#245ce5] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[#245ce5]">
                酒店与日租订单
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 py-1.5">
              <button
                type="button"
                onClick={() => void apiDownloadFile(`/api/v1/hotel-orders/export?${params.toString()}`, '日租酒店订单.xlsx')}
                className="mw-btn-secondary inline-flex h-[32px] items-center gap-1.5 px-2.5 text-[12px]"
              >
                <Download className="h-3.5 w-3.5 text-[#245ce5]" />
                导出 Excel
              </button>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="mw-btn-primary inline-flex h-[32px] items-center gap-1.5 px-3 text-[12px] font-medium"
                >
                  <Plus className="h-3.5 w-3.5" />
                  新建日租预订
                </button>
              )}
            </div>
          </div>

          {/* 2-Row QFT Filter Strip + Status Pills */}
          <div className="space-y-2 border-b border-[#e5eaf2] bg-[#fafbfd] px-4 py-2 text-[12px]">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                <span className="text-[#647189]">预订渠道：</span>
                <MwSelect
                  aria-label="筛选预订渠道"
                  size="xs"
                  value={channelFilter}
                  onChange={(e) => {
                    setChannelFilter(e.target.value);
                    setPage(1);
                  }}
                  className="w-28"
                >
                  <option value="">全部渠道</option>
                  <option value="DIRECT">门店直订</option>
                  <option value="MEITUAN">美团民宿</option>
                  <option value="CTRIP">携程酒店</option>
                  <option value="WECHAT">微信微店</option>
                  <option value="FLIGGY">飞猪旅行</option>
                </MwSelect>
              </div>
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#8b8fa3]" />
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => {
                    setKeyword(e.target.value);
                    setPage(1);
                  }}
                  placeholder="搜订单号 / 住客 / 房间地址"
                  className="h-[28px] w-56 rounded-[6px] border border-[#dce4ec] bg-white pl-8 pr-2.5 text-[12px] focus:border-[#245ce5] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('');
                  setChannelFilter('');
                  setKeyword('');
                  setPage(1);
                }}
                className="mw-btn-secondary inline-flex h-[28px] items-center gap-1 px-2.5 text-[12px]"
              >
                <RotateCcw className="h-3 w-3" />
                重置
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
              {[
                { k: '', l: `全部 (${data?.summary.total ?? 0})` },
                { k: 'RESERVED', l: `待入住 (${data?.summary.reservedCount ?? 0})` },
                { k: 'CHECKED_IN', l: `在住中 (${data?.summary.checkedInCount ?? 0})` },
                { k: 'CHECKED_OUT', l: `已退房 (${data?.summary.checkedOutCount ?? 0})` },
                { k: 'CANCELLED', l: '已取消' },
              ].map((s) => (
                <button
                  key={s.k || 'ALL'}
                  type="button"
                  onClick={() => {
                    setStatusFilter(s.k);
                    setPage(1);
                  }}
                  className={`rounded-full border px-2.5 py-0.5 transition ${
                    statusFilter === s.k
                      ? 'border-[#245ce5]/45 bg-[#e4eeff] font-semibold text-[#185bb1]'
                      : 'border-[#dce4ec] bg-white text-[#526077]'
                  }`}
                >
                  {s.l}
                </button>
              ))}
            </div>
          </div>

          {errorMsg && <div className="mx-4 mt-2.5 rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">{errorMsg}</div>}
          {notice && <div className="mx-4 mt-2.5 rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">{notice}</div>}

          <div className="mw-saas-sheet-body max-h-[calc(100vh-300px)] overflow-auto">
            <table className="mw-qft-table">
              <thead>
                <tr>
                  <th>订单编号</th>
                  <th>预订渠道</th>
                  <th>店面</th>
                  <th>房间地址</th>
                  <th>住客姓名</th>
                  <th>联系电话</th>
                  <th>入离日期</th>
                  <th>晚数 / 单价</th>
                  <th>房费总额</th>
                  <th>已付金额</th>
                  <th>门锁密码 / 入账</th>
                  <th>订单状态</th>
                  <th className="mw-qft-sticky-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {pagedItems.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="px-4 py-12 text-center text-[#8b8fa3]">
                      暂无匹配的酒店与日租订单记录
                    </td>
                  </tr>
                ) : (
                  pagedItems.map((o) => {
                    const badge = ORDER_STATUS_BADGES[o.orderStatus] || ORDER_STATUS_BADGES.RESERVED;
                    return (
                      <tr key={o.id}>
                        <td className="font-mono font-semibold text-[#245ce5]">
                          <button type="button" onClick={() => setDetailOrder(o)} className="hover:underline">
                            {o.orderNo}
                          </button>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-[#4f5368]">{CHANNEL_LABELS[o.channelSource] || o.channelSource}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-[#4f5368]">{o.storeName || '—'}</td>
                        <td className="max-w-[180px] truncate px-3 py-2 font-medium text-[#191b2e]" title={o.roomAddress}>
                          {o.roomAddress}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-medium text-[#191b2e]">{o.guestName}</td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[#647189]">{o.guestPhoneMasked}</td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[#4f5368]">
                          {o.checkInDate} ~ {o.checkOutDate}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[#647189] tabular-nums">
                          {o.nights} 晚 · ¥{o.nightlyRate}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-[#191b2e] tabular-nums">¥{o.totalAmount}</td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[#216c54] tabular-nums">¥{o.paidAmount}</td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <div className="flex items-center gap-1.5">
                            {o.doorPasswordCode ? (
                              <span className="inline-flex items-center gap-1 rounded bg-[#eef4ff] px-1.5 py-0.5 font-mono text-[10.5px] text-[#185bb1]">
                                <KeyRound className="h-3 w-3" /> {o.doorPasswordCode}
                              </span>
                            ) : (
                              <span className="text-[#8b8fa3]">—</span>
                            )}
                            {o.financeBillId && (
                              <span className="inline-flex items-center gap-0.5 text-[10.5px] text-[#216c54]">
                                <Receipt className="h-3 w-3" /> 已入账
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <span className={badge.cls}>{badge.label}</span>
                        </td>
                        <td className="mw-qft-sticky-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDetailOrder(o)}
                              className="mw-qft-btn-view"
                            >
                              查看
                            </button>
                            {o.orderStatus === 'RESERVED' && canWrite && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleTransition(o, 'CHECK_IN', false)}
                                  className="mw-qft-btn-more inline-flex items-center gap-0.5"
                                >
                                  <KeyRound className="h-3 w-3" /> 入住
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleTransition(o, 'CANCEL', false)}
                                  className="mw-qft-btn-view inline-flex items-center gap-0.5"
                                >
                                  <XCircle className="h-3 w-3" /> 取消
                                </button>
                              </>
                            )}
                            {(o.orderStatus === 'RESERVED' || o.orderStatus === 'CHECKED_IN') && canWrite && (
                              <button
                                type="button"
                                onClick={() => void handleTransition(o, 'CHECK_OUT', true)}
                                className="mw-qft-btn-more inline-flex items-center gap-0.5"
                              >
                                <LogOut className="h-3 w-3" /> 退房入账
                              </button>
                            )}
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => void handleDelete(o)}
                                className="inline-flex items-center gap-1 rounded-[4px] border border-[#f3c9cb] bg-[#fff6f5] px-2 py-0.5 text-[11.5px] text-[#a43e42] hover:bg-[#fee2e2]"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <QftPagination
            page={page}
            pageSize={pageSize}
            total={items.length}
            onPageChange={setPage}
            onPageSizeChange={(n) => {
              setPageSize(n);
              setPage(1);
            }}
            leftSummary={
              <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#526077] tabular-nums">
                <span>共 <strong className="text-[#191b2e]">{items.length}</strong> 笔订单</span>
                <span className="font-mono">
                  累计日租营收：<strong className="text-[#185bb1]">¥{data?.summary.revenueTotal ?? '0.00'}</strong>
                </span>
              </div>
            }
          />
        </div>

        {/* Create Hotel Order Modal */}
        {createOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreate(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl text-[12.5px]">
              <h3 className="text-[15.5px] font-semibold text-[#191b2e]">新建酒店 / 日租短租订单</h3>
              <div className="grid grid-cols-2 gap-2">
                <MwSelect
                  size="sm"
                  value={form.roomId || data?.candidateRooms[0]?.id || ''}
                  onChange={(e) => setForm({ ...form, roomId: e.target.value })}
                  className="w-full"
                >
                  {(data?.candidateRooms ?? []).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </MwSelect>
                <MwSelect
                  size="sm"
                  value={form.channelSource}
                  onChange={(e) => setForm({ ...form, channelSource: e.target.value })}
                  className="w-full"
                >
                  <option value="DIRECT">门店直订</option>
                  <option value="MEITUAN">美团民宿</option>
                  <option value="CTRIP">携程酒店</option>
                  <option value="WECHAT">微信微店</option>
                  <option value="FLIGGY">飞猪旅行</option>
                </MwSelect>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="住客姓名 *"
                  value={form.guestName}
                  onChange={(e) => setForm({ ...form, guestName: e.target.value })}
                  className="h-[36px] rounded-[8px] border border-[#dce4ec] px-2.5"
                />
                <input
                  required
                  placeholder="手机号 *"
                  value={form.guestPhone}
                  onChange={(e) => setForm({ ...form, guestPhone: e.target.value })}
                  className="h-[36px] rounded-[8px] border border-[#dce4ec] px-2.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-[#647189]">入住日期</span>
                  <input
                    type="date"
                    required
                    value={form.checkInDate}
                    onChange={(e) => setForm({ ...form, checkInDate: e.target.value })}
                    className="h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[#647189]">离店日期</span>
                  <input
                    type="date"
                    required
                    value={form.checkOutDate}
                    onChange={(e) => setForm({ ...form, checkOutDate: e.target.value })}
                    className="h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5"
                  />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-[#647189]">日租单价</span>
                  <input
                    required
                    value={form.nightlyRate}
                    onChange={(e) => setForm({ ...form, nightlyRate: e.target.value })}
                    className="h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[#647189]">押金</span>
                  <input
                    value={form.depositAmount}
                    onChange={(e) => setForm({ ...form, depositAmount: e.target.value })}
                    className="h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[#647189]">已预付金额</span>
                  <input
                    value={form.paidAmount}
                    onChange={(e) => setForm({ ...form, paidAmount: e.target.value })}
                    className="h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono"
                  />
                </label>
              </div>
              <input
                placeholder="订单备注（选填）"
                value={form.remark}
                onChange={(e) => setForm({ ...form, remark: e.target.value })}
                className="h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-3"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setCreateOpen(false)} className="mw-btn-secondary px-3.5 py-2">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 font-medium">确认创建</button>
              </div>
            </form>
          </div>
        )}
        <QftDetailModal
          open={Boolean(detailOrder)}
          title={`日租/酒店订单详情 · ${detailOrder?.orderNo || ''}`}
          subtitle={`${detailOrder?.roomAddress || ''}${detailOrder?.storeName ? ` · ${detailOrder.storeName}` : ''}`}
          badges={
            detailOrder
              ? [
                  {
                    label: CHANNEL_LABELS[detailOrder.channelSource] || detailOrder.channelSource,
                    className: 'rounded-full border border-[#bfd6ff] bg-[#e4eeff] px-2.5 py-0.5 text-[11px] font-medium text-[#185bb1]',
                  },
                  {
                    label: (ORDER_STATUS_BADGES[detailOrder.orderStatus] || ORDER_STATUS_BADGES.RESERVED).label,
                    className: (ORDER_STATUS_BADGES[detailOrder.orderStatus] || ORDER_STATUS_BADGES.RESERVED).cls,
                  },
                ]
              : []
          }
          headerActions={
            detailOrder && canWrite && (
              <>
                {detailOrder.orderStatus === 'RESERVED' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailOrder;
                        setDetailOrder(null);
                        void handleTransition(target, 'CHECK_IN', false);
                      }}
                      className="mw-btn-primary px-3 py-1.5 text-[12px] font-medium"
                    >
                      办理入住
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailOrder;
                        setDetailOrder(null);
                        void handleTransition(target, 'CANCEL', false);
                      }}
                      className="mw-btn-secondary px-3 py-1.5 text-[12px]"
                    >
                      取消订单
                    </button>
                  </>
                )}
                {(detailOrder.orderStatus === 'RESERVED' || detailOrder.orderStatus === 'CHECKED_IN') && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailOrder;
                      setDetailOrder(null);
                      void handleTransition(target, 'CHECK_OUT', true);
                    }}
                    className="mw-btn-primary px-3 py-1.5 text-[12px] font-medium"
                  >
                    退房入账
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const target = detailOrder;
                    setDetailOrder(null);
                    void handleDelete(target);
                  }}
                  className="rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-1.5 text-[12px] text-[#a43e42]"
                >
                  删除订单
                </button>
              </>
            )
          }
          rightRail={
            detailOrder && (
              <div className="space-y-3 text-[12px]">
                <div className="rounded-lg border border-[#e2e8f0] bg-white p-3">
                  <div className="mb-2 font-semibold text-[#191b2e]">费用与门锁汇总</div>
                  <div className="space-y-1.5 text-[#475569]">
                    <div className="flex justify-between">
                      <span>房费总额</span>
                      <span className="font-mono font-semibold text-[#191b2e]">¥{detailOrder.totalAmount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>押金金额</span>
                      <span className="font-mono text-[#191b2e]">¥{detailOrder.depositAmount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>已预付/实收</span>
                      <span className="font-mono font-semibold text-[#216c54]">¥{detailOrder.paidAmount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>临时门锁密码</span>
                      <span className="font-mono text-[#185bb1]">{detailOrder.doorPasswordCode || '未下发'}</span>
                    </div>
                  </div>
                </div>
              </div>
            )
          }
          onClose={() => setDetailOrder(null)}
        >
          {detailOrder && (
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-4 text-[12.5px]">
              <div>
                <span className="text-[#647189]">住客姓名：</span>
                <strong className="text-[#191b2e]">{detailOrder.guestName}</strong>
              </div>
              <div>
                <span className="text-[#647189]">联系电话：</span>
                <span className="font-mono text-[#191b2e]">{detailOrder.guestPhoneMasked}</span>
              </div>
              <div>
                <span className="text-[#647189]">入住 / 离店：</span>
                <span className="font-mono text-[#191b2e]">
                  {detailOrder.checkInDate} ~ {detailOrder.checkOutDate}
                </span>
              </div>
              <div>
                <span className="text-[#647189]">入住晚数 / 日租单价：</span>
                <span className="font-mono text-[#191b2e]">
                  {detailOrder.nights} 晚 · ¥{detailOrder.nightlyRate}/晚
                </span>
              </div>
              <div>
                <span className="text-[#647189]">预订渠道：</span>
                <span className="text-[#191b2e]">{CHANNEL_LABELS[detailOrder.channelSource] || detailOrder.channelSource}</span>
              </div>
              <div>
                <span className="text-[#647189]">财务入账状态：</span>
                <span className="text-[#191b2e]">
                  {detailOrder.financeBillId ? `已入账（${detailOrder.financeBillId}）` : '尚未入账'}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-[#647189]">订单备注：</span>
                <span className="text-[#475569]">{detailOrder.remark || '—'}</span>
              </div>
            </div>
          )}
        </QftDetailModal>
      </div>
    </AppShell>
  );
}
