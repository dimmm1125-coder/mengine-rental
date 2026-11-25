'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BedDouble, Download, KeyRound, LogOut, Plus, Receipt, Search, Trash2, XCircle } from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { MwSelect } from '@/components/mw-select';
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
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  return (
    <AppShell>
      <div className="space-y-3">
        {/* KPI Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: '日租订单总计', val: data?.summary.total ?? 0, cls: 'text-[#191b2e]' },
            { label: '待入住预订', val: data?.summary.reservedCount ?? 0, cls: 'text-[#9a5b10]' },
            { label: '当前在住中', val: data?.summary.checkedInCount ?? 0, cls: 'text-[#245ce5]' },
            { label: '已退房结清', val: data?.summary.checkedOutCount ?? 0, cls: 'text-[#216c54]' },
            { label: '累计日租营收 (元)', val: `¥${data?.summary.revenueTotal ?? '0.00'}`, cls: 'text-[#185bb1]' },
          ].map((k) => (
            <div key={k.label} className="mw-card px-4 py-3">
              <div className="text-[11.5px] text-[#647189]">{k.label}</div>
              <div className={`mt-1 font-mono text-[19px] font-semibold tabular-nums ${k.cls}`}>{k.val}</div>
            </div>
          ))}
        </div>

        <div className="mw-saas-sheet">
          <div className="mw-saas-sheet-toolbar">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-[#191b2e]">
              <BedDouble className="h-4 w-4 text-[#245ce5]" />
              <span>日租与酒店短租订单管理</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-52">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#8b8fa3]" />
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="搜订单号 / 住客 / 房号"
                  className="h-[34px] w-full rounded-[9px] border border-[#dce4ec] bg-white pl-8 pr-3 text-[12px]"
                />
              </div>
              <MwSelect
                aria-label="筛选预订渠道"
                size="sm"
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
                className="w-32"
              >
                <option value="">全部渠道</option>
                <option value="DIRECT">门店直订</option>
                <option value="MEITUAN">美团民宿</option>
                <option value="CTRIP">携程酒店</option>
                <option value="WECHAT">微信微店</option>
                <option value="FLIGGY">飞猪旅行</option>
              </MwSelect>
              <button
                type="button"
                onClick={() => void apiDownloadFile(`/api/v1/hotel-orders/export?${params.toString()}`, '日租酒店订单.xlsx')}
                className="mw-btn-secondary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px]"
              >
                <Download className="h-3.5 w-3.5 text-[#245ce5]" />
                导出 Excel
              </button>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="mw-btn-primary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium"
                >
                  <Plus className="h-3.5 w-3.5" />
                  新建日租预订
                </button>
              )}
            </div>
          </div>

          <div className="mw-saas-sheet-filters">
            <div className="flex flex-wrap gap-1.5 text-[11.5px]">
              {[
                { k: '', l: '全部订单' },
                { k: 'RESERVED', l: '待入住' },
                { k: 'CHECKED_IN', l: '在住中' },
                { k: 'CHECKED_OUT', l: '已退房' },
                { k: 'CANCELLED', l: '已取消' },
              ].map((s) => (
                <button
                  key={s.k}
                  type="button"
                  onClick={() => setStatusFilter(s.k)}
                  className={`rounded-full border px-3 py-1 transition ${
                    statusFilter === s.k ? 'border-[#245ce5]/45 bg-[#e4eeff] font-semibold text-[#185bb1]' : 'border-[#dce4ec] bg-white text-[#526077]'
                  }`}
                >
                  {s.l}
                </button>
              ))}
            </div>
            <span className="text-[11.5px] text-[#8b8fa3]">共 {data?.items.length ?? 0} 笔订单</span>
          </div>

          {errorMsg && <div className="mx-4 mt-3 rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">{errorMsg}</div>}
          {notice && <div className="mx-4 mt-3 rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">{notice}</div>}

          <div className="mw-saas-sheet-body">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#e2e8f0] bg-[#f8fafc] font-semibold text-[#475569]">
                <tr>
                  <th className="px-4 py-2.5">订单编号 / 渠道</th>
                  <th className="px-4 py-2.5">房间地址 / 住客</th>
                  <th className="px-4 py-2.5">入离日期与晚数</th>
                  <th className="px-4 py-2.5">房费总额 / 已付</th>
                  <th className="px-4 py-2.5">状态 / 门锁密码</th>
                  <th className="px-4 py-2.5 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f1f5f9]">
                {(data?.items ?? []).map((o) => {
                  const badge = ORDER_STATUS_BADGES[o.orderStatus] || ORDER_STATUS_BADGES.RESERVED;
                  return (
                    <tr key={o.id} className="hover:bg-[#f8fbff]">
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="font-mono font-semibold text-[#245ce5]">{o.orderNo}</div>
                        <div className="text-[11px] text-[#647189]">{CHANNEL_LABELS[o.channelSource] || o.channelSource}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#191b2e]">{o.roomAddress}</div>
                        <div className="text-[11px] text-[#647189]">
                          {o.guestName} · {o.guestPhoneMasked}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <div>
                          {o.checkInDate} ~ {o.checkOutDate}
                        </div>
                        <div className="text-[11px] text-[#8b8fa3]">共 {o.nights} 晚（¥{o.nightlyRate}/晚）</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono">
                        <div className="font-semibold text-[#191b2e]">¥{o.totalAmount}</div>
                        <div className="text-[11px] text-[#216c54]">已付 ¥{o.paidAmount}</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className={badge.cls}>{badge.label}</span>
                        {o.doorPasswordCode && (
                          <div className="mt-1 inline-flex items-center gap-1 rounded bg-[#eef4ff] px-1.5 py-0.5 font-mono text-[10.5px] text-[#185bb1] ml-1.5">
                            <KeyRound className="h-3 w-3" /> {o.doorPasswordCode}
                          </div>
                        )}
                        {o.financeBillId && (
                          <div className="mt-1 flex items-center gap-1 text-[10.5px] text-[#216c54]">
                            <Receipt className="h-3 w-3" /> 已入账财务
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {o.orderStatus === 'RESERVED' && canWrite && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleTransition(o, 'CHECK_IN', false)}
                                className="mw-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
                              >
                                <KeyRound className="h-3 w-3" /> 办理入住发密
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleTransition(o, 'CANCEL', false)}
                                className="mw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]"
                              >
                                <XCircle className="h-3 w-3" /> 取消
                              </button>
                            </>
                          )}
                          {(o.orderStatus === 'RESERVED' || o.orderStatus === 'CHECKED_IN') && canWrite && (
                            <button
                              type="button"
                              onClick={() => void handleTransition(o, 'CHECK_OUT', true)}
                              className="inline-flex items-center gap-1 rounded-[7px] border border-[#bfe5d2] bg-[#edf8f2] px-2.5 py-1 text-[11px] font-medium text-[#216c54] hover:bg-[#daf2e5]"
                            >
                              <LogOut className="h-3 w-3" /> 退房结账入财务
                            </button>
                          )}
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => void handleDelete(o)}
                              className="mw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] text-[#a43e42]"
                            >
                              <Trash2 className="h-3 w-3" />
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
      </div>
    </AppShell>
  );
}
