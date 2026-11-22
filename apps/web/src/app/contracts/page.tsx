'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, FileSignature, LogOut, Plus, RefreshCw } from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';

interface ContractRow {
  id: string;
  contractNo: string;
  rentType: 'TENANT_RECEIVABLE' | 'LANDLORD_PAYABLE';
  businessType: 'CENTRALIZED' | 'WHOLE' | 'JOINT';
  contractStatus: string;
  signStatus: string;
  beforeAuditStatus: string;
  afterAuditStatus: string;
  propertyAddressSnapshot: string;
  roomNumberSnapshot: string | null;
  counterpartyNameSnapshot: string;
  counterpartyPhoneMasked: string;
  contractStart: string;
  contractEnd: string;
  rentPrice: string;
  depositMoney: string;
  version: number;
}

interface CheckoutPreview {
  contractId: string;
  depositHeld: string;
  proratedRentAmount: string;
  unpaidBillsTotal: string;
  netRefundOrCollect: string;
}

export default function ContractsPage() {
  const { profile, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const [rentType, setRentType] = useState<'TENANT_RECEIVABLE' | 'LANDLORD_PAYABLE'>('TENANT_RECEIVABLE');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [checkoutTarget, setCheckoutTarget] = useState<ContractRow | null>(null);
  const [checkoutDate, setCheckoutDate] = useState(new Date().toISOString().slice(0, 10));
  const [form, setForm] = useState({
    roomId: '',
    counterpartyName: '王新签（示例）',
    counterpartyPhone: '13988887777',
    contractStart: '2026-12-01',
    contractEnd: '2027-11-30',
    rentPrice: '2600.00',
    depositMoney: '2600.00',
  });

  const { data: contracts, isLoading } = useQuery({
    queryKey: ['contracts', profile?.companyId, rentType],
    enabled: Boolean(profile),
    queryFn: async () =>
      (await apiRequest<ContractRow[]>(`/api/v1/contracts?rentType=${rentType}&pageSize=50`)).data,
  });

  const { data: counts } = useQuery({
    queryKey: ['contract-counts', profile?.companyId, rentType],
    enabled: Boolean(profile),
    queryFn: async () =>
      (
        await apiRequest<{
          allCount: number;
          toBeSignCount: number;
          signedCount: number;
          willExpireCount: number;
        }>(`/api/v1/contracts/summary-counts?rentType=${rentType}`)
      ).data,
  });

  const { data: vacantRooms } = useQuery({
    queryKey: ['vacant-rooms-for-contract', profile?.companyId],
    enabled: Boolean(profile && createOpen),
    queryFn: async () =>
      (
        await apiRequest<
          { id: string; housingId: string; businessType: string; houseCode: string; roomNumber: string; pricingAmount: string }[]
        >('/api/v1/rooms?leaseState=VACANT&pageSize=50')
      ).data,
  });

  const { data: preview } = useQuery({
    queryKey: ['checkout-preview', checkoutTarget?.id, checkoutDate],
    enabled: Boolean(checkoutTarget),
    queryFn: async () =>
      (
        await apiRequest<CheckoutPreview>(
          `/api/v1/contracts/${checkoutTarget!.id}/checkout-preview?actualCheckoutDate=${checkoutDate}`,
        )
      ).data,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['contracts'] });
    await queryClient.invalidateQueries({ queryKey: ['contract-counts'] });
    await queryClient.invalidateQueries({ queryKey: ['rooms'] });
  };

  const handleSign = async (c: ContractRow) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/contracts/${c.id}/sign`, {
        method: 'POST',
        body: { signMode: 'ELECTRONIC_CA', paperFileUrls: [] },
      });
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleRenew = async (c: ContractRow) => {
    setErrorMsg(null);
    try {
      const endYear = Number(c.contractEnd.slice(0, 4)) + 1;
      await apiRequest(`/api/v1/contracts/${c.id}/renew`, {
        method: 'POST',
        body: {
          newContractEnd: `${endYear}${c.contractEnd.slice(4)}`,
          newRentPrice: c.rentPrice,
          version: c.version,
        },
      });
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const chosenRoom = vacantRooms?.find((r) => r.id === form.roomId) || vacantRooms?.[0];
    if (!chosenRoom) {
      setErrorMsg('暂无空置可签约房间');
      return;
    }
    try {
      await apiRequest('/api/v1/contracts', {
        method: 'POST',
        body: {
          rentType,
          businessType: chosenRoom.businessType,
          housingId: chosenRoom.housingId,
          roomId: rentType === 'TENANT_RECEIVABLE' ? chosenRoom.id : null,
          counterpartyName: form.counterpartyName,
          counterpartyPhone: form.counterpartyPhone,
          contractStart: form.contractStart,
          contractEnd: form.contractEnd,
          rentPrice: form.rentPrice,
          depositMoney: form.depositMoney,
        },
      });
      setCreateOpen(false);
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleConfirmCheckout = async () => {
    if (!checkoutTarget) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/contracts/${checkoutTarget.id}/checkout`, {
        method: 'POST',
        body: {
          actualCheckoutDate: checkoutDate,
          checkoutTypeCode: 'normal_expire',
          refundAccountName: checkoutTarget.counterpartyNameSnapshot,
          version: checkoutTarget.version,
        },
      });
      setCheckoutTarget(null);
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">统一双方向合同中心</h1>
            <p className="text-sm text-slate-500">承载租客收款与房东托管契约 · 签约快照防篡改与签前/签后双门审批</p>
          </div>
          {hasPermission(AUTH_CODES.CONTRACT_TREATY_CREATE) && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              发起签约合同
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex rounded-lg border border-slate-200 p-0.5 text-sm font-medium">
            <button
              type="button"
              onClick={() => setRentType('TENANT_RECEIVABLE')}
              className={`rounded-md px-4 py-1.5 ${
                rentType === 'TENANT_RECEIVABLE' ? 'bg-indigo-600 text-white' : 'text-slate-600'
              }`}
            >
              租客收款合同
            </button>
            <button
              type="button"
              onClick={() => setRentType('LANDLORD_PAYABLE')}
              className={`rounded-md px-4 py-1.5 ${
                rentType === 'LANDLORD_PAYABLE' ? 'bg-indigo-600 text-white' : 'text-slate-600'
              }`}
            >
              房东托管合同
            </button>
          </div>

          <div className="flex gap-4 text-xs text-slate-600">
            <span>全部 {counts?.allCount ?? 0}</span>
            <span>待签署 {counts?.toBeSignCount ?? 0}</span>
            <span>已签署 {counts?.signedCount ?? 0}</span>
            <span>30天内到期 {counts?.willExpireCount ?? 0}</span>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">合同编号 / 房源快照</th>
                <th className="px-4 py-3">签约人（脱敏控制）</th>
                <th className="px-4 py-3">租期</th>
                <th className="px-4 py-3">月租 / 押金</th>
                <th className="px-4 py-3">状态 / 双审门控</th>
                <th className="px-4 py-3">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    加载合同列表...
                  </td>
                </tr>
              )}
              {contracts?.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-mono text-xs font-semibold text-indigo-700">{c.contractNo}</div>
                    <div className="mt-0.5 text-slate-800">
                      {c.propertyAddressSnapshot} {c.roomNumberSnapshot ? `· ${c.roomNumberSnapshot}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{c.counterpartyNameSnapshot}</div>
                    <div className="text-xs text-slate-500">{c.counterpartyPhoneMasked}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {c.contractStart} 至 {c.contractEnd}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-800">
                    <div>租金 ¥{c.rentPrice}</div>
                    <div className="text-slate-500">押金 ¥{c.depositMoney}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                      {c.contractStatus}
                    </span>
                    <div className="mt-1 text-[11px] text-slate-400">
                      签前:{c.beforeAuditStatus} / 签后:{c.afterAuditStatus}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {c.contractStatus === 'TO_BE_SIGNED' && hasPermission(AUTH_CODES.CONTRACT_TREATY_SIGN) && (
                        <button
                          type="button"
                          onClick={() => void handleSign(c)}
                          className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                        >
                          <FileSignature className="h-3 w-3" />
                          电子签约
                        </button>
                      )}
                      {c.contractStatus === 'ACTIVE' && hasPermission(AUTH_CODES.CONTRACT_TREATY_CREATE) && (
                        <button
                          type="button"
                          onClick={() => void handleRenew(c)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                        >
                          <RefreshCw className="h-3 w-3" />
                          续约1年
                        </button>
                      )}
                      {(c.contractStatus === 'ACTIVE' || c.contractStatus === 'PENDING_AFTER_AUDIT') &&
                        hasPermission(AUTH_CODES.CONTRACT_TREATY_CHECKOUT) && (
                          <button
                            type="button"
                            onClick={() => setCheckoutTarget(c)}
                            className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-xs text-rose-700 hover:bg-rose-100"
                          >
                            <LogOut className="h-3 w-3" />
                            退房结算
                          </button>
                        )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Create Contract Modal */}
        {createOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
            <form onSubmit={(e) => void handleCreate(e)} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl">
              <h3 className="text-base font-bold text-slate-900">发起{rentType === 'TENANT_RECEIVABLE' ? '租客' : '房东托管'}合同</h3>
              <div>
                <label className="text-xs font-medium text-slate-600">选择空置房间</label>
                <select
                  value={form.roomId || vacantRooms?.[0]?.id || ''}
                  onChange={(e) => setForm({ ...form, roomId: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                >
                  {vacantRooms?.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.houseCode} · {r.roomNumber} (¥{r.pricingAmount})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-600">签约人姓名</label>
                  <input
                    required
                    value={form.counterpartyName}
                    onChange={(e) => setForm({ ...form, counterpartyName: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600">联系电话</label>
                  <input
                    required
                    value={form.counterpartyPhone}
                    onChange={(e) => setForm({ ...form, counterpartyPhone: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-600">起租日</label>
                  <input
                    type="date"
                    required
                    value={form.contractStart}
                    onChange={(e) => setForm({ ...form, contractStart: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600">到期日</label>
                  <input
                    type="date"
                    required
                    value={form.contractEnd}
                    onChange={(e) => setForm({ ...form, contractEnd: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-600">月租 (元)</label>
                  <input
                    required
                    value={form.rentPrice}
                    onChange={(e) => setForm({ ...form, rentPrice: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600">押金 (元)</label>
                  <input
                    required
                    value={form.depositMoney}
                    onChange={(e) => setForm({ ...form, depositMoney: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-700"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  提交并生成分期账单
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Checkout Preview & Execute Modal */}
        {checkoutTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
            <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl">
              <h3 className="text-base font-bold text-slate-900">退房清算试算 — {checkoutTarget.contractNo}</h3>
              <div>
                <label className="text-xs font-medium text-slate-600">实际退房日</label>
                <input
                  type="date"
                  value={checkoutDate}
                  onChange={(e) => setCheckoutDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                />
              </div>
              {preview && (
                <div className="space-y-1.5 rounded-xl bg-slate-50 p-4 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-500">已持押金：</span>
                    <span className="font-mono font-medium">¥{preview.depositHeld}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">当期折算租金：</span>
                    <span className="font-mono font-medium">-¥{preview.proratedRentAmount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">未结欠费账单：</span>
                    <span className="font-mono font-medium">-¥{preview.unpaidBillsTotal}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-2 font-bold">
                    <span>最终净退/应收：</span>
                    <span className="font-mono text-indigo-700">¥{preview.netRefundOrCollect}</span>
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCheckoutTarget(null)}
                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-700"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmCheckout()}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700"
                >
                  <Check className="h-4 w-4" />
                  确认退房平账并释放房源
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
