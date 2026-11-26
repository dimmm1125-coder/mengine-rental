'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Calculator, KeyRound, LogOut, Plus, RotateCcw, Search, Trash2, X, XCircle } from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';
import { QftDetailModal } from '@/components/qft-detail-modal';
import { QftPagination } from '@/components/qft-pagination';
import { apiRequest } from '@/lib/api';
import { normalizeMoneyInput } from '@/lib/format';
import {
  HOTEL_CHANNEL_LABELS,
  HOTEL_CHECKOUT_TYPE_LABELS,
  HOTEL_ORDER_STATUS_BADGES,
} from '@/lib/labels';

interface HotelOrderRow {
  id: string;
  orderNo: string;
  roomId: string | null;
  roomTypeName?: string | null;
  roomAddress: string;
  storeId?: string | null;
  storeName: string | null;
  channelSource: string;
  guestName: string;
  guestPhoneMasked: string;
  guestIdCardMasked?: string | null;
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

interface CandidateHotelRoom {
  id: string;
  storeId: string;
  businessType?: string;
  roomTypeName?: string | null;
  label: string;
}

interface HotelOverviewData {
  summary: {
    total: number;
    reservedCount: number;
    checkedInCount: number;
    checkedOutCount: number;
    revenueTotal: string;
  };
  roomTypes?: string[];
  items: HotelOrderRow[];
  candidateRooms: CandidateHotelRoom[];
}

interface CalcResult {
  nights: number;
  nightlyRate: string;
  roomFeeTotal: string;
  depositAmount: string;
  discountAmount: string;
  totalAmount: string;
  payableAmount: string;
}

export default function HotelOrdersPage() {
  const { profile, hasPermission } = useAuth();
  const queryClient = useQueryClient();

  const [customerTab, setCustomerTab] = useState<'ordered' | 'pending'>('ordered');
  const [statusFilter, setStatusFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [roomTypeFilter, setRoomTypeFilter] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [detailOrder, setDetailOrder] = useState<HotelOrderRow | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const todayStr = new Date().toISOString().slice(0, 10);
  const tomorrowStr = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
  const [formRoomTypeFilter, setFormRoomTypeFilter] = useState('');
  const [form, setForm] = useState({
    roomId: '',
    roomTypeName: '',
    roomAddress: '',
    channelSource: 'MEITUAN',
    guestName: '',
    guestPhone: '',
    guestIdCardMasked: '',
    checkInDate: todayStr,
    checkOutDate: tomorrowStr,
    nightlyRate: '220.00',
    depositAmount: '200.00',
    paidAmount: '220.00',
    remark: '',
  });
  const [calcPreview, setCalcPreview] = useState<CalcResult | null>(null);

  const [checkoutTarget, setCheckoutTarget] = useState<HotelOrderRow | null>(null);
  const [checkoutForm, setCheckoutForm] = useState({
    checkoutType: 'EXPIRED_CHECKOUT' as 'EXPIRED_CHECKOUT' | 'EARLY_CHECKOUT',
    actualCheckOutDate: todayStr,
    postToFinance: true,
    remark: '',
  });
  const [checkoutCalc, setCheckoutCalc] = useState<CalcResult | null>(null);

  const [confirmAction, setConfirmAction] = useState<
    { kind: 'delete'; order: HotelOrderRow } | { kind: 'cancel'; order: HotelOrderRow } | null
  >(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const params = new URLSearchParams();
  if (statusFilter) params.set('orderStatus', statusFilter);
  if (channelFilter) params.set('channelSource', channelFilter);
  if (keyword.trim()) params.set('keyword', keyword.trim());

  const { data } = useQuery({
    queryKey: ['hotel-orders', profile?.companyId, statusFilter, channelFilter, keyword],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<HotelOverviewData>(`/api/v1/hotel-orders?${params.toString()}`)).data,
  });

  const filteredCandidateRooms = useMemo(() => {
    const rooms = data?.candidateRooms ?? [];
    if (!formRoomTypeFilter) return rooms;
    return rooms.filter((r) => (r.roomTypeName || '标准房型') === formRoomTypeFilter);
  }, [data?.candidateRooms, formRoomTypeFilter]);

  const items = useMemo(() => {
    const list = data?.items ?? [];
    if (!roomTypeFilter) return list;
    return list.filter((o) => (o.roomTypeName || '标准房型') === roomTypeFilter);
  }, [data?.items, roomTypeFilter]);

  const pagedItems = useMemo(() => {
    const start = (page - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, page, pageSize]);

  // Real-time calculator for create modal
  useEffect(() => {
    if (!createOpen) return;
    if (!form.checkInDate || !form.checkOutDate || form.checkOutDate <= form.checkInDate) {
      setCalcPreview(null);
      return;
    }
    const timer = setTimeout(() => {
      void apiRequest<CalcResult>('/api/v1/hotel-orders/calculator', {
        method: 'POST',
        body: {
          checkInDate: form.checkInDate,
          checkOutDate: form.checkOutDate,
          nightlyRate: form.nightlyRate.trim() ? normalizeMoneyInput(form.nightlyRate) : undefined,
          roomId: form.roomId || null,
          depositAmount: form.depositAmount.trim() ? normalizeMoneyInput(form.depositAmount) : '0.00',
          discountAmount: '0.00',
        },
      })
        .then((res) => setCalcPreview(res.data))
        .catch(() => setCalcPreview(null));
    }, 200);
    return () => clearTimeout(timer);
  }, [
    createOpen,
    form.checkInDate,
    form.checkOutDate,
    form.nightlyRate,
    form.roomId,
    form.depositAmount,
  ]);

  // Real-time calculator for checkout modal
  useEffect(() => {
    if (!checkoutTarget) return;
    const effectiveEnd =
      checkoutForm.checkoutType === 'EARLY_CHECKOUT' && checkoutForm.actualCheckOutDate
        ? checkoutForm.actualCheckOutDate
        : checkoutTarget.checkOutDate;
    if (!effectiveEnd || effectiveEnd <= checkoutTarget.checkInDate) {
      setCheckoutCalc(null);
      return;
    }
    const timer = setTimeout(() => {
      void apiRequest<CalcResult>('/api/v1/hotel-orders/calculator', {
        method: 'POST',
        body: {
          checkInDate: checkoutTarget.checkInDate,
          checkOutDate: effectiveEnd,
          nightlyRate: checkoutTarget.nightlyRate,
          roomId: checkoutTarget.roomId,
          depositAmount: checkoutTarget.depositAmount,
          discountAmount: '0.00',
        },
      })
        .then((res) => setCheckoutCalc(res.data))
        .catch(() => setCheckoutCalc(null));
    }, 150);
    return () => clearTimeout(timer);
  }, [checkoutTarget, checkoutForm.checkoutType, checkoutForm.actualCheckOutDate]);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['hotel-orders'] });
    await queryClient.invalidateQueries({ queryKey: ['finance-bills'] });
  };

  const openCreateModal = () => {
    setModalError(null);
    const firstRoom = data?.candidateRooms?.[0];
    setFormRoomTypeFilter('');
    setForm({
      roomId: firstRoom?.id || '',
      roomTypeName: firstRoom?.roomTypeName || '',
      roomAddress: firstRoom?.label || '',
      channelSource: 'MEITUAN',
      guestName: '',
      guestPhone: '',
      guestIdCardMasked: '',
      checkInDate: todayStr,
      checkOutDate: tomorrowStr,
      nightlyRate: '220.00',
      depositAmount: '200.00',
      paidAmount: '220.00',
      remark: '',
    });
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    try {
      const chosenRoom =
        data?.candidateRooms.find((r) => r.id === form.roomId) ?? filteredCandidateRooms[0] ?? data?.candidateRooms[0];
      const res = await apiRequest<{ orderNo: string; nights: number; totalAmount: string }>('/api/v1/hotel-orders', {
        method: 'POST',
        body: {
          roomId: chosenRoom?.id ?? null,
          roomTypeName: form.roomTypeName.trim() || chosenRoom?.roomTypeName || null,
          roomAddress: form.roomAddress.trim() || chosenRoom?.label || '短租日租房',
          storeId: chosenRoom?.storeId ?? null,
          channelSource: form.channelSource,
          guestName: form.guestName.trim(),
          guestPhone: form.guestPhone.trim(),
          guestIdCardMasked: form.guestIdCardMasked.trim() || null,
          checkInDate: form.checkInDate,
          checkOutDate: form.checkOutDate,
          nightlyRate: normalizeMoneyInput(form.nightlyRate),
          depositAmount: normalizeMoneyInput(form.depositAmount),
          paidAmount: normalizeMoneyInput(form.paidAmount),
          remark: form.remark.trim() || null,
        },
      });
      setCreateOpen(false);
      setNotice(`已新建日租订单 ${res.data.orderNo}（${res.data.nights}晚，合计 ¥${res.data.totalAmount}）`);
      await refresh();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleCheckIn = async (order: HotelOrderRow) => {
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ orderStatus: string; doorPasswordCode?: string }>(
        `/api/v1/hotel-orders/${order.id}/transition`,
        {
          method: 'POST',
          body: { action: 'CHECK_IN', postToFinance: false },
        },
      );
      setNotice(`订单 ${order.orderNo} 已办理入住，智能门锁临时密码：${res.data.doorPasswordCode || '已下发'}`);
      setDetailOrder(null);
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const openCheckoutModal = (order: HotelOrderRow) => {
    setModalError(null);
    setCheckoutForm({
      checkoutType: 'EXPIRED_CHECKOUT',
      actualCheckOutDate: order.checkOutDate,
      postToFinance: true,
      remark: '',
    });
    setCheckoutTarget(order);
  };

  const handleConfirmCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutTarget) return;
    setModalError(null);
    try {
      const res = await apiRequest<{ nights?: number; totalAmount?: string; financeBillId?: string }>(
        `/api/v1/hotel-orders/${checkoutTarget.id}/transition`,
        {
          method: 'POST',
          body: {
            action: 'CHECK_OUT',
            postToFinance: checkoutForm.postToFinance,
            checkoutType: checkoutForm.checkoutType,
            ...(checkoutForm.checkoutType === 'EARLY_CHECKOUT' && checkoutForm.actualCheckOutDate
              ? { actualCheckOutDate: checkoutForm.actualCheckOutDate }
              : {}),
            ...(checkoutForm.remark.trim() ? { remark: checkoutForm.remark.trim() } : {}),
          },
        },
      );
      setNotice(
        `订单 ${checkoutTarget.orderNo} 已完成${HOTEL_CHECKOUT_TYPE_LABELS[checkoutForm.checkoutType]}（实住 ${res.data.nights ?? checkoutTarget.nights} 晚，合计 ¥${res.data.totalAmount ?? checkoutTarget.totalAmount}）${res.data.financeBillId ? '，已同步入账' : ''}`,
      );
      setCheckoutTarget(null);
      setDetailOrder(null);
      await refresh();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleConfirmDialogAction = async () => {
    if (!confirmAction) return;
    setModalError(null);
    setConfirmLoading(true);
    try {
      if (confirmAction.kind === 'cancel') {
        await apiRequest(`/api/v1/hotel-orders/${confirmAction.order.id}/transition`, {
          method: 'POST',
          body: { action: 'CANCEL', checkoutType: 'ORDER_CANCEL', postToFinance: false },
        });
        setNotice(`订单 ${confirmAction.order.orderNo} 已取消`);
      } else {
        await apiRequest(`/api/v1/hotel-orders/${confirmAction.order.id}`, { method: 'DELETE' });
        setNotice(`已删除日租订单 ${confirmAction.order.orderNo}`);
      }
      setConfirmAction(null);
      setDetailOrder(null);
      await refresh();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setConfirmLoading(false);
    }
  };

  const canOperate =
    hasPermission(AUTH_CODES.LEASE_HOTEL_ORDER_OPERATE) || hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE);

  return (
    <AppShell>
      <div className="mw-saas-sheet">
        <h1 className="sr-only">酒店订单</h1>

        {/* Underline Module Tab & Right Action Toolbar (QFT 1192: 已下单客户 | 未下单客户) */}
        <div className="mw-saas-sheet-toolbar">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => {
                setCustomerTab('ordered');
                setStatusFilter('');
                setPage(1);
              }}
              className={`relative whitespace-nowrap py-1.5 text-[13.5px] transition ${
                customerTab === 'ordered'
                  ? 'font-semibold text-[#245ce5] after:absolute after:inset-x-0 after:-bottom-[10px] after:h-[2px] after:bg-[#245ce5]'
                  : 'text-[#526077] hover:text-[#191b2e]'
              }`}
            >
              已下单客户
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomerTab('pending');
                setStatusFilter('RESERVED');
                setPage(1);
              }}
              className={`relative whitespace-nowrap py-1.5 text-[13.5px] transition ${
                customerTab === 'pending'
                  ? 'font-semibold text-[#245ce5] after:absolute after:inset-x-0 after:-bottom-[10px] after:h-[2px] after:bg-[#245ce5]'
                  : 'text-[#526077] hover:text-[#191b2e]'
              }`}
            >
              未下单客户
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#8b8fa3]" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value);
                  setPage(1);
                }}
                placeholder="综合查询：订单号 / 酒店名称 / 住客"
                className="mw-input w-60 pl-8"
              />
            </div>
            {canOperate && (
              <button type="button" onClick={openCreateModal} className="mw-btn mw-btn-primary">
                <Plus className="h-3.5 w-3.5" />
                下单
              </button>
            )}
          </div>
        </div>

        {/* 2-Row QFT Filter Strip + Status Pills */}
        <div className="mw-saas-sheet-filters flex-col items-stretch">
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <div className="flex items-center gap-1">
              <span className="text-[#647189]">来源：</span>
              <MwSelect
                aria-label="来源"
                size="xs"
                value={channelFilter}
                onChange={(e) => {
                  setChannelFilter(e.target.value);
                  setPage(1);
                }}
                className="w-28"
              >
                <option value="">全部</option>
                {Object.entries(HOTEL_CHANNEL_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </MwSelect>
            </div>

            <div className="flex items-center gap-1">
              <span className="text-[#647189]">房型：</span>
              <MwSelect
                aria-label="房型"
                size="xs"
                value={roomTypeFilter}
                onChange={(e) => {
                  setRoomTypeFilter(e.target.value);
                  setPage(1);
                }}
                className="w-32"
              >
                <option value="">全部</option>
                {(data?.roomTypes ?? []).map((rt) => (
                  <option key={rt} value={rt}>
                    {rt}
                  </option>
                ))}
              </MwSelect>
            </div>

            <button
              type="button"
              onClick={() => {
                setCustomerTab('ordered');
                setStatusFilter('');
                setChannelFilter('');
                setRoomTypeFilter('');
                setKeyword('');
                setPage(1);
              }}
              className="mw-btn mw-btn-outline"
            >
              <RotateCcw className="h-3 w-3" />
              重置
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] tabular-nums">
            {[
              { k: '', l: `全部 (${data?.summary.total ?? 0})` },
              { k: 'RESERVED', l: `预定完成 (${data?.summary.reservedCount ?? 0})` },
              { k: 'CHECKED_IN', l: `入住中 (${data?.summary.checkedInCount ?? 0})` },
              { k: 'CHECKED_OUT', l: `已离店 (${data?.summary.checkedOutCount ?? 0})` },
              { k: 'CANCELLED', l: '预定取消' },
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

        {errorMsg && (
          <div className="mx-4 mt-2.5 rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">
            {errorMsg}
          </div>
        )}
        {notice && (
          <div className="mx-4 mt-2.5 rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">
            {notice}
          </div>
        )}

        <div className="mw-saas-sheet-body">
          <table className="mw-qft-table">
            <thead>
              <tr>
                <th>订单号</th>
                <th>来源</th>
                <th>店面</th>
                <th>酒店名称 / 房型</th>
                <th>酒店地址</th>
                <th>住客姓名</th>
                <th>联系电话</th>
                <th>开始 / 结束日期</th>
                <th>总金额</th>
                <th>状态</th>
                <th className="mw-qft-sticky-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {pagedItems.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-12 text-center text-[#8b8fa3]">
                    暂无数据
                  </td>
                </tr>
              ) : (
                pagedItems.map((o) => {
                  const badge = HOTEL_ORDER_STATUS_BADGES[o.orderStatus] || HOTEL_ORDER_STATUS_BADGES.RESERVED;
                  return (
                    <tr key={o.id}>
                      <td className="font-mono font-semibold text-[#245ce5]">
                        <button type="button" onClick={() => setDetailOrder(o)} className="hover:underline">
                          {o.orderNo}
                        </button>
                      </td>
                      <td className="whitespace-nowrap text-[#4f5368]">
                        {HOTEL_CHANNEL_LABELS[o.channelSource] || o.channelSource}
                      </td>
                      <td className="whitespace-nowrap text-[#4f5368]">{o.storeName || '—'}</td>
                      <td className="whitespace-nowrap font-medium text-[#185bb1]">{o.roomTypeName || '标准房型'}</td>
                      <td className="max-w-[180px] truncate font-medium text-[#191b2e]" title={o.roomAddress}>
                        {o.roomAddress}
                      </td>
                      <td className="whitespace-nowrap font-medium text-[#191b2e]">{o.guestName}</td>
                      <td className="whitespace-nowrap font-mono text-[#647189] tabular-nums">{o.guestPhoneMasked}</td>
                      <td className="whitespace-nowrap font-mono text-[#4f5368] tabular-nums">
                        {o.checkInDate} ~ {o.checkOutDate}
                      </td>
                      <td className="whitespace-nowrap font-mono font-semibold text-[#191b2e] tabular-nums">
                        ¥{o.totalAmount}
                      </td>
                      <td className="whitespace-nowrap">
                        <span className={badge.className}>{badge.label}</span>
                      </td>
                      <td className="mw-qft-sticky-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button type="button" onClick={() => setDetailOrder(o)} className="mw-qft-btn-view">
                            详情
                          </button>
                          {o.orderStatus === 'RESERVED' && canOperate && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleCheckIn(o)}
                                className="mw-qft-btn-more"
                              >
                                <KeyRound className="h-3 w-3" /> 下单
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setModalError(null);
                                  setConfirmAction({ kind: 'cancel', order: o });
                                }}
                                className="mw-qft-btn-view"
                              >
                                <XCircle className="h-3 w-3" /> 取消订单
                              </button>
                            </>
                          )}
                          {o.orderStatus === 'CHECKED_IN' && canOperate && (
                            <button
                              type="button"
                              onClick={() => openCheckoutModal(o)}
                              className="mw-qft-btn-more"
                            >
                              <LogOut className="h-3 w-3" /> 退房结算
                            </button>
                          )}
                          {canOperate && (
                            <button
                              type="button"
                              onClick={() => {
                                setModalError(null);
                                setConfirmAction({ kind: 'delete', order: o });
                              }}
                              className="inline-flex h-[26px] items-center rounded-[5px] border border-[#f3c9cb] bg-[#fff6f5] px-2 text-[#a43e42] hover:bg-[#fee2e2]"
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
              <span>
                共 <strong className="text-[#191b2e]">{items.length}</strong> 条
              </span>
              <span className="font-mono">
                总金额：<strong className="text-[#185bb1]">¥{data?.summary.revenueTotal ?? '0.00'}</strong>
              </span>
            </div>
          }
        />

        {/* Create Hotel Order Modal with RoomType Linkage & Live Calculator */}
        {createOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form
              onSubmit={(e) => void handleCreate(e)}
              className="max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-[16px] border border-[#dce4ec] bg-white p-6 text-[12.5px] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[#edf1f7] pb-2">
                <h3 className="text-[15.5px] font-semibold text-[#191b2e]">下单 · 房价计算器</h3>
                <button type="button" onClick={() => setCreateOpen(false)} className="rounded p-1 text-[#8b8fa3]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {modalError && (
                <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">
                  {modalError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-[#647189]">按集中式房型过滤</span>
                  <MwSelect
                    size="sm"
                    value={formRoomTypeFilter}
                    onChange={(e) => {
                      const rt = e.target.value;
                      setFormRoomTypeFilter(rt);
                      const matched = (data?.candidateRooms ?? []).find(
                        (r) => !rt || (r.roomTypeName || '标准房型') === rt,
                      );
                      setForm((prev) => ({
                        ...prev,
                        roomId: matched?.id || '',
                        roomTypeName: matched?.roomTypeName || rt,
                        roomAddress: matched?.label || prev.roomAddress,
                      }));
                    }}
                    className="w-full"
                  >
                    <option value="">全部房型</option>
                    {(data?.roomTypes ?? []).map((rt) => (
                      <option key={rt} value={rt}>
                        {rt}
                      </option>
                    ))}
                  </MwSelect>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-[#647189]">预订渠道</span>
                  <MwSelect
                    size="sm"
                    value={form.channelSource}
                    onChange={(e) => setForm({ ...form, channelSource: e.target.value })}
                    className="w-full"
                  >
                    {Object.entries(HOTEL_CHANNEL_LABELS).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </MwSelect>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-[#647189]">选择房源房间 *</span>
                  <MwSelect
                    size="sm"
                    value={form.roomId || filteredCandidateRooms[0]?.id || ''}
                    onChange={(e) => {
                      const r = data?.candidateRooms.find((item) => item.id === e.target.value);
                      setForm({
                        ...form,
                        roomId: e.target.value,
                        roomTypeName: r?.roomTypeName || '',
                        roomAddress: r?.label || form.roomAddress,
                      });
                    }}
                    className="w-full"
                  >
                    {filteredCandidateRooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                        {r.roomTypeName ? ` (${r.roomTypeName})` : ''}
                      </option>
                    ))}
                  </MwSelect>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[#647189]">房型名称</span>
                  <input
                    placeholder="自动带出或手填"
                    value={form.roomTypeName}
                    onChange={(e) => setForm({ ...form, roomTypeName: e.target.value })}
                    className="mw-input w-full"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  placeholder="住客姓名 *"
                  value={form.guestName}
                  onChange={(e) => setForm({ ...form, guestName: e.target.value })}
                  className="mw-input"
                />
                <input
                  required
                  placeholder="手机号 *"
                  value={form.guestPhone}
                  onChange={(e) => setForm({ ...form, guestPhone: e.target.value })}
                  className="mw-input font-mono"
                />
                <input
                  placeholder="证件号（选填）"
                  value={form.guestIdCardMasked}
                  onChange={(e) => setForm({ ...form, guestIdCardMasked: e.target.value })}
                  className="mw-input font-mono"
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
                    className="mw-input w-full font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[#647189]">离店日期</span>
                  <input
                    type="date"
                    required
                    value={form.checkOutDate}
                    onChange={(e) => setForm({ ...form, checkOutDate: e.target.value })}
                    className="mw-input w-full font-mono"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-[#647189]">日租单价（如需调整价格请直接修改单价）</span>
                  <input
                    required
                    value={form.nightlyRate}
                    onChange={(e) => setForm({ ...form, nightlyRate: e.target.value })}
                    className="mw-input w-full font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[#647189]">押金</span>
                  <input
                    value={form.depositAmount}
                    onChange={(e) => setForm({ ...form, depositAmount: e.target.value })}
                    className="mw-input w-full font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[#647189]">已预付金额</span>
                  <input
                    value={form.paidAmount}
                    onChange={(e) => setForm({ ...form, paidAmount: e.target.value })}
                    className="mw-input w-full font-mono"
                  />
                </label>
              </div>

              {calcPreview && (
                <div className="rounded-[10px] border border-[#bfd6ff] bg-[#e4eeff]/50 p-3 text-[12px] tabular-nums">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold text-[#185bb1]">
                    <Calculator className="h-3.5 w-3.5" /> 实时价格试算预览（{calcPreview.nights} 晚）
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[#475569]">
                    <div>
                      折前房费：<strong className="font-mono text-[#191b2e]">¥{calcPreview.roomFeeTotal}</strong>
                    </div>
                    <div>
                      应收房费：<strong className="font-mono text-[#245ce5]">¥{calcPreview.totalAmount}</strong>
                    </div>
                    <div>
                      含押金合计：<strong className="font-mono text-[#216c54]">¥{calcPreview.payableAmount}</strong>
                    </div>
                  </div>
                </div>
              )}

              <input
                placeholder="订单备注（选填）"
                value={form.remark}
                onChange={(e) => setForm({ ...form, remark: e.target.value })}
                className="mw-input w-full"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setCreateOpen(false)} className="mw-btn mw-btn-outline">
                  取消
                </button>
                <button type="submit" className="mw-btn mw-btn-primary">
                  确认创建
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Checkout Settlement Modal */}
        {checkoutTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form
              onSubmit={(e) => void handleConfirmCheckout(e)}
              className="w-full max-w-md space-y-3.5 rounded-[16px] border border-[#dce4ec] bg-white p-6 text-[12.5px] shadow-2xl"
            >
              <h3 className="text-[15.5px] font-semibold text-[#191b2e]">
                日租退房结算 — {checkoutTarget.orderNo}
              </h3>
              <div className="text-[12px] text-[#526077]">
                住客：{checkoutTarget.guestName} · 原定离店：{checkoutTarget.checkOutDate}
              </div>
              {modalError && (
                <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">
                  {modalError}
                </div>
              )}

              <div className="space-y-2">
                <label className="text-[11.5px] font-medium text-[#526077]">退房类型</label>
                <MwSelect
                  size="sm"
                  value={checkoutForm.checkoutType}
                  onChange={(e) =>
                    setCheckoutForm({
                      ...checkoutForm,
                      checkoutType: e.target.value as 'EXPIRED_CHECKOUT' | 'EARLY_CHECKOUT',
                    })
                  }
                  className="w-full"
                >
                  <option value="EXPIRED_CHECKOUT">到期退房</option>
                  <option value="EARLY_CHECKOUT">提前退房（按实际离店日重算晚数）</option>
                </MwSelect>
              </div>

              {checkoutForm.checkoutType === 'EARLY_CHECKOUT' && (
                <label className="block space-y-1">
                  <span className="text-[11.5px] text-[#526077]">实际离店日期</span>
                  <input
                    type="date"
                    required
                    min={checkoutTarget.checkInDate}
                    max={checkoutTarget.checkOutDate}
                    value={checkoutForm.actualCheckOutDate}
                    onChange={(e) => setCheckoutForm({ ...checkoutForm, actualCheckOutDate: e.target.value })}
                    className="mw-input w-full font-mono"
                  />
                </label>
              )}

              {checkoutCalc && (
                <div className="rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-3 text-[12px] tabular-nums">
                  <div>
                    重算实际入住：<strong>{checkoutCalc.nights} 晚</strong> · 应收房费{' '}
                    <strong className="font-mono text-[#245ce5]">¥{checkoutCalc.totalAmount}</strong>
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-2.5 text-[12px]">
                <input
                  type="checkbox"
                  checked={checkoutForm.postToFinance}
                  onChange={(e) => setCheckoutForm({ ...checkoutForm, postToFinance: e.target.checked })}
                />
                退房时同步生成已结算财务入账账单
              </label>

              <input
                placeholder="退房交接备注（选填）"
                value={checkoutForm.remark}
                onChange={(e) => setCheckoutForm({ ...checkoutForm, remark: e.target.value })}
                className="mw-input w-full"
              />

              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setCheckoutTarget(null)} className="mw-btn mw-btn-outline">
                  取消
                </button>
                <button type="submit" className="mw-btn mw-btn-primary">
                  确认退房结算
                </button>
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
                    label: HOTEL_CHANNEL_LABELS[detailOrder.channelSource] || detailOrder.channelSource,
                    className:
                      'rounded-full border border-[#bfd6ff] bg-[#e4eeff] px-2.5 py-0.5 text-[11px] font-medium text-[#185bb1]',
                  },
                  {
                    label: (HOTEL_ORDER_STATUS_BADGES[detailOrder.orderStatus] || HOTEL_ORDER_STATUS_BADGES.RESERVED)
                      .label,
                    className: (
                      HOTEL_ORDER_STATUS_BADGES[detailOrder.orderStatus] || HOTEL_ORDER_STATUS_BADGES.RESERVED
                    ).className,
                  },
                ]
              : []
          }
          headerActions={
            detailOrder &&
            canOperate && (
              <>
                {detailOrder.orderStatus === 'RESERVED' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleCheckIn(detailOrder)}
                      className="mw-btn mw-btn-primary"
                    >
                      办理入住
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setModalError(null);
                        setConfirmAction({ kind: 'cancel', order: detailOrder });
                      }}
                      className="mw-btn mw-btn-outline"
                    >
                      取消订单
                    </button>
                  </>
                )}
                {detailOrder.orderStatus === 'CHECKED_IN' && (
                  <button
                    type="button"
                    onClick={() => openCheckoutModal(detailOrder)}
                    className="mw-btn mw-btn-primary"
                  >
                    退房入账
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setConfirmAction({ kind: 'delete', order: detailOrder });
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
                  <div className="space-y-1.5 text-[#475569] tabular-nums">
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
                <span className="text-[#647189]">住客证件号：</span>
                <span className="font-mono text-[#191b2e]">{detailOrder.guestIdCardMasked || '未登记'}</span>
              </div>
              <div>
                <span className="text-[#647189]">集中房型：</span>
                <span className="text-[#185bb1] font-medium">{detailOrder.roomTypeName || '标准房型'}</span>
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
                <span className="text-[#191b2e]">
                  {HOTEL_CHANNEL_LABELS[detailOrder.channelSource] || detailOrder.channelSource}
                </span>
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

        <MwConfirmDialog
          open={Boolean(confirmAction)}
          title={confirmAction?.kind === 'cancel' ? '确认取消酒店预订订单' : '确认删除酒店订单'}
          description={
            confirmAction?.kind === 'cancel'
              ? `确认取消订单「${confirmAction.order.orderNo}」吗？取消后房间日历将释放。`
              : `确认删除日租订单「${confirmAction?.order.orderNo || ''}」吗？`
          }
          confirmText={confirmAction?.kind === 'cancel' ? '确认取消订单' : '确认删除'}
          loading={confirmLoading}
          error={modalError}
          onConfirm={handleConfirmDialogAction}
          onCancel={() => setConfirmAction(null)}
        />
      </div>
    </AppShell>
  );
}
