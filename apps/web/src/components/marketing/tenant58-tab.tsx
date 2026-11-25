'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download, FileSignature, Plus, Search, Trash2, X } from 'lucide-react';
import { apiDownloadFile, apiRequest } from '@/lib/api';
import { normalizeMoneyInput } from '@/lib/format';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';

interface Tenant58OrderRow {
  id: string;
  orderNo: string;
  channelName: string;
  roomId: string | null;
  roomAddress: string;
  tenantName: string;
  tenantPhoneMasked: string;
  monthlyRent: string;
  leaseMonths: number;
  moveInDate: string | null;
  orderStatus: 'PENDING' | 'CONFIRMED' | 'SIGNED' | 'CANCELLED';
  contractNo: string | null;
  followNote: string | null;
  createdAt: string;
}

interface Tenant58Payload {
  summary: {
    total: number;
    pendingCount: number;
    confirmedCount: number;
    signedCount: number;
    cancelledCount: number;
  };
  items: Tenant58OrderRow[];
  availableRooms: Array<{ id: string; label: string; pricingAmount: string }>;
}

const ORDER_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  PENDING: { label: '待确认', cls: 'bg-[#fff7ea] text-[#9a5b10]' },
  CONFIRMED: { label: '已确认待签', cls: 'bg-[#e4eeff] text-[#245ce5]' },
  SIGNED: { label: '已签约', cls: 'bg-[#edf9f2] text-[#17784d]' },
  CANCELLED: { label: '已取消', cls: 'bg-[#f4f5f8] text-[#7a8699]' },
};

export function MarketingTenant58Tab({
  onNotify,
  onError,
}: {
  onNotify: (msg: string) => void;
  onError: (msg: string | null) => void;
}) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState('');
  const [keyword, setKeyword] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    roomId: '',
    roomAddress: '',
    tenantName: '',
    tenantPhone: '',
    monthlyRent: '2800.00',
    leaseMonths: '12',
    moveInDate: new Date().toISOString().slice(0, 10),
    followNote: '',
  });
  const [signTarget, setSignTarget] = useState<Tenant58OrderRow | null>(null);
  const [contractNo, setContractNo] = useState('');
  const [followNote, setFollowNote] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Tenant58OrderRow | null>(null);
  const [busy, setBusy] = useState(false);

  const qs = new URLSearchParams();
  if (statusFilter) qs.set('orderStatus', statusFilter);
  if (keyword.trim()) qs.set('keyword', keyword.trim());

  const { data } = useQuery({
    queryKey: ['marketing-tenant58', profile?.companyId, statusFilter, keyword],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<Tenant58Payload>(`/api/v1/marketing/tenant58/orders?${qs.toString()}`)).data,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['marketing-tenant58'] });
  };

  const openCreate = () => {
    const firstRoom = data?.availableRooms?.[0];
    setForm({
      roomId: firstRoom?.id || '',
      roomAddress: firstRoom?.label || '',
      tenantName: '',
      tenantPhone: '',
      monthlyRent: firstRoom?.pricingAmount || '2800.00',
      leaseMonths: '12',
      moveInDate: new Date().toISOString().slice(0, 10),
      followNote: '',
    });
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    setBusy(true);
    try {
      await apiRequest('/api/v1/marketing/tenant58/orders', {
        method: 'POST',
        body: {
          roomId: form.roomId || null,
          roomAddress: form.roomAddress.trim(),
          tenantName: form.tenantName.trim(),
          tenantPhone: form.tenantPhone.trim(),
          monthlyRent: normalizeMoneyInput(form.monthlyRent, '2800.00'),
          leaseMonths: Number(form.leaseMonths) || 12,
          moveInDate: form.moveInDate || null,
          followNote: form.followNote.trim() || null,
        },
      });
      setCreateOpen(false);
      onNotify('已录入 58 租客直签订单');
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '录入直签订单失败');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSigned = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signTarget) return;
    onError(null);
    setBusy(true);
    try {
      await apiRequest(`/api/v1/marketing/tenant58/orders/${signTarget.id}`, {
        method: 'PATCH',
        body: {
          orderStatus: 'SIGNED',
          contractNo: contractNo.trim() || `ZK-58-${Date.now().toString().slice(-6)}`,
          followNote: followNote.trim() || '已完成线上直签并关联租客合同',
        },
      });
      setSignTarget(null);
      onNotify(`订单 ${signTarget.orderNo} 已转为【已签约】`);
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '转签约状态失败');
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const fname = await apiDownloadFile(`/api/v1/marketing/tenant58/orders/export?${qs.toString()}`, `58租客直签订单_${today}.xlsx`);
    onNotify(`已导出 Excel：${fname}`);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">58 租客订单总数</div>
          <div className="mt-1 text-[20px] font-bold text-[#191b2e] tabular-nums">{data?.summary.total ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">待管家确认</div>
          <div className="mt-1 text-[20px] font-bold text-[#9a5b10] tabular-nums">{data?.summary.pendingCount ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">已确认待签</div>
          <div className="mt-1 text-[20px] font-bold text-[#245ce5] tabular-nums">{data?.summary.confirmedCount ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">已转合同签约</div>
          <div className="mt-1 text-[20px] font-bold text-[#17784d] tabular-nums">{data?.summary.signedCount ?? 0}</div>
        </div>
      </div>

      <div className="mw-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eceff5] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#7a8699]" />
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜订单号 / 租客 / 房源 / 合同号"
                className="mw-input w-56 pl-8 text-[12px]"
              />
            </div>
            <MwSelect
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { value: '', label: '全部状态' },
                { value: 'PENDING', label: '待确认' },
                { value: 'CONFIRMED', label: '已确认待签' },
                { value: 'SIGNED', label: '已签约' },
                { value: 'CANCELLED', label: '已取消' },
              ]}
              className="w-36"
            />
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={handleExport} className="mw-btn mw-btn-outline text-[12px]">
              <Download className="h-3.5 w-3.5" /> 导出订单
            </button>
            <button type="button" onClick={openCreate} className="mw-btn mw-btn-primary text-[12px]">
              <Plus className="h-3.5 w-3.5" /> 新增 58 直签单
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="mw-table">
            <thead>
              <tr>
                <th>订单编号</th>
                <th>租客姓名 / 电话</th>
                <th>承租房源地址</th>
                <th className="text-right">意向月租</th>
                <th className="text-right">租期(月)</th>
                <th>预计入住日</th>
                <th>状态 / 关联合同</th>
                <th>跟进备注</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {(data?.items || []).map((o) => {
                const st = ORDER_STATUS_MAP[o.orderStatus] ?? ORDER_STATUS_MAP.PENDING;
                return (
                  <tr key={o.id}>
                    <td className="font-mono text-[12px] font-semibold text-[#191b2e]">{o.orderNo}</td>
                    <td>
                      <div className="font-medium text-[#191b2e]">{o.tenantName}</div>
                      <div className="text-[11px] text-[#7a8699]">{o.tenantPhoneMasked}</div>
                    </td>
                    <td className="text-[12px] text-[#526077]">{o.roomAddress}</td>
                    <td className="text-right font-semibold text-[#245ce5] tabular-nums">¥{o.monthlyRent}</td>
                    <td className="text-right tabular-nums text-[12px]">{o.leaseMonths} 期</td>
                    <td className="text-[12px] text-[#526077] tabular-nums">{o.moveInDate || '-'}</td>
                    <td>
                      <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${st.cls}`}>
                        {st.label}
                      </span>
                      {o.contractNo && <div className="mt-0.5 font-mono text-[11px] text-[#17784d]">{o.contractNo}</div>}
                    </td>
                    <td className="max-w-[220px] truncate text-[12px] text-[#647189]">{o.followNote || '-'}</td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1">
                        {o.orderStatus === 'PENDING' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiRequest(`/api/v1/marketing/tenant58/orders/${o.id}`, {
                                method: 'PATCH',
                                body: { orderStatus: 'CONFIRMED', followNote: '已电话确认租客意向' },
                              });
                              onNotify(`已确认订单 ${o.orderNo}`);
                              await refresh();
                            }}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[#245ce5] hover:bg-[#eff4ff]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> 确认
                          </button>
                        )}
                        {(o.orderStatus === 'PENDING' || o.orderStatus === 'CONFIRMED') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSignTarget(o);
                              setContractNo('');
                              setFollowNote('');
                            }}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[#17784d] hover:bg-[#edf9f2]"
                          >
                            <FileSignature className="h-3.5 w-3.5" /> 转签约
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(o)}
                          className="rounded px-2 py-1 text-[11px] text-[#a43e42] hover:bg-[#fff1f0]"
                          title="删除"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-[#191b2e]/40 p-4" onClick={() => setCreateOpen(false)}>
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg space-y-3 rounded-[16px] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#eceff5] pb-2.5">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">模拟接入 58 租客直签订单</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-[#7a8699]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-[12px]">
              <div className="col-span-2">
                <label className="mb-1 block font-medium text-[#526077]">选择房源</label>
                <MwSelect
                  value={form.roomId}
                  onChange={(e) => {
                    const v = e.target.value;
                    const found = data?.availableRooms.find((r) => r.id === v);
                    setForm((p) => ({
                      ...p,
                      roomId: v,
                      roomAddress: found?.label || p.roomAddress,
                      monthlyRent: found?.pricingAmount || p.monthlyRent,
                    }));
                  }}
                  options={[
                    { value: '', label: '手动输入房源地址' },
                    ...(data?.availableRooms || []).map((r) => ({ value: r.id, label: r.label })),
                  ]}
                />
              </div>
              <div className="col-span-2">
                <label className="mb-1 block font-medium text-[#526077]">房源地址 *</label>
                <input
                  required
                  value={form.roomAddress}
                  onChange={(e) => setForm((p) => ({ ...p, roomAddress: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">租客姓名 *</label>
                <input
                  required
                  value={form.tenantName}
                  onChange={(e) => setForm((p) => ({ ...p, tenantName: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">租客手机 *</label>
                <input
                  required
                  value={form.tenantPhone}
                  onChange={(e) => setForm((p) => ({ ...p, tenantPhone: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">月租金(元) *</label>
                <input
                  required
                  value={form.monthlyRent}
                  onChange={(e) => setForm((p) => ({ ...p, monthlyRent: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">租期(月)</label>
                <input
                  type="number"
                  min={1}
                  value={form.leaseMonths}
                  onChange={(e) => setForm((p) => ({ ...p, leaseMonths: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">预计入住日期</label>
                <input
                  type="date"
                  value={form.moveInDate}
                  onChange={(e) => setForm((p) => ({ ...p, moveInDate: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">跟进备注</label>
                <input
                  value={form.followNote}
                  onChange={(e) => setForm((p) => ({ ...p, followNote: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="mw-btn mw-btn-outline text-[12px]">
                取消
              </button>
              <button type="submit" disabled={busy} className="mw-btn mw-btn-primary text-[12px]">
                {busy ? '提交中...' : '保存直签单'}
              </button>
            </div>
          </form>
        </div>
      )}

      {signTarget && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-[#191b2e]/40 p-4" onClick={() => setSignTarget(null)}>
          <form
            onSubmit={handleConfirmSigned}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-[16px] bg-white p-5 shadow-2xl"
          >
            <h3 className="text-[15px] font-semibold text-[#191b2e]">标记已签约 · {signTarget.orderNo}</h3>
            <div className="space-y-2.5 text-[12px]">
              <div>
                <label className="mb-1 block font-medium text-[#526077]">关联合同编号（留空自动生成）</label>
                <input
                  value={contractNo}
                  onChange={(e) => setContractNo(e.target.value)}
                  placeholder="如：ZK-2026-0018"
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">签约说明</label>
                <input
                  value={followNote}
                  onChange={(e) => setFollowNote(e.target.value)}
                  placeholder="已签署电子合同并下发门锁密码"
                  className="mw-input w-full"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setSignTarget(null)} className="mw-btn mw-btn-outline text-[12px]">
                取消
              </button>
              <button type="submit" disabled={busy} className="mw-btn mw-btn-primary text-[12px]">
                {busy ? '处理中...' : '确认已签约'}
              </button>
            </div>
          </form>
        </div>
      )}

      <MwConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除 58 租客直签订单"
        description={`确认删除订单 ${deleteTarget?.orderNo ?? ''}（${deleteTarget?.tenantName ?? ''}）？`}
        confirmText="确认删除"
        tone="danger"
        loading={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setBusy(true);
          try {
            await apiRequest(`/api/v1/marketing/tenant58/orders/${deleteTarget.id}`, { method: 'DELETE' });
            onNotify(`已删除订单 ${deleteTarget.orderNo}`);
            setDeleteTarget(null);
            await refresh();
          } catch (err) {
            onError(err instanceof Error ? err.message : '删除订单失败');
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
