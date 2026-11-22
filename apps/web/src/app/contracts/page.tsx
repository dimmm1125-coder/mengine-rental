'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Check, FileSignature, LogOut, Plus, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';
import { AUDIT_GATE_LABELS, BUSINESS_TYPE_LABELS, CONTRACT_STATUS_BADGES } from '@/lib/labels';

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

interface ContractDetail extends ContractRow {
  rentStages: Array<{
    payCount: number;
    startDate: string;
    endDate: string;
    dueDate: string;
    freeRentDays: number;
    stageAmount: string;
  }>;
}

interface CheckoutPreview {
  contractId: string;
  depositHeld: string;
  proratedRentAmount: string;
  unpaidBillsTotal: string;
  netRefundOrCollect: string;
}

function ContractsContent() {
  const { profile, hasPermission } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const urlTab = (searchParams.get('tab') || 'tenant') as 'tenant' | 'landlord' | 'enterprise' | 'templates';
  const [tab, setTab] = useState<'tenant' | 'landlord' | 'enterprise' | 'templates'>(urlTab);
  useEffect(() => {
    setTab(urlTab);
  }, [urlTab]);

  const [statusFilter, setStatusFilter] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [checkoutTarget, setCheckoutTarget] = useState<ContractRow | null>(null);
  const [checkoutDate, setCheckoutDate] = useState(new Date().toISOString().slice(0, 10));
  const [checkoutStep, setCheckoutStep] = useState<1 | 2>(1);
  const [checkoutBank, setCheckoutBank] = useState({ accountName: '', bankName: '中国工商银行', accountNo: '' });
  const [exchangeTarget, setExchangeTarget] = useState<ContractRow | null>(null);
  const [exchangeForm, setExchangeForm] = useState({
    targetRoomId: '',
    exchangeDate: new Date().toISOString().slice(0, 10),
    newRentPrice: '2800.00',
    newDepositMoney: '2800.00',
  });
  const [modalError, setModalError] = useState<string | null>(null);
  const [form, setForm] = useState({
    roomId: '',
    counterpartyName: '王新签（示例）',
    counterpartyPhone: '13988887777',
    contractStart: '2026-12-01',
    contractEnd: '2027-11-30',
    rentPrice: '2600.00',
    depositMoney: '2600.00',
  });

  const rentType = tab === 'landlord' ? 'LANDLORD_PAYABLE' : 'TENANT_RECEIVABLE';
  const statusQuery = statusFilter ? `&contractStatus=${statusFilter}` : '';

  const { data: contracts, isLoading } = useQuery({
    queryKey: ['contracts', profile?.companyId, rentType, statusFilter],
    enabled: Boolean(profile && (tab === 'tenant' || tab === 'landlord')),
    queryFn: async () =>
      (await apiRequest<ContractRow[]>(`/api/v1/contracts?rentType=${rentType}${statusQuery}&pageSize=50`)).data,
  });

  const { data: counts } = useQuery({
    queryKey: ['contract-counts', profile?.companyId, rentType],
    enabled: Boolean(profile && (tab === 'tenant' || tab === 'landlord')),
    queryFn: async () =>
      (
        await apiRequest<{
          allCount: number;
          toBeSignCount: number;
          signedCount: number;
          willExpireCount: number;
          expiredCount: number;
          renewedCount: number;
        }>(`/api/v1/contracts/summary-counts?rentType=${rentType}`)
      ).data,
  });

  const { data: contractDetail } = useQuery({
    queryKey: ['contract-detail', detailId],
    enabled: Boolean(detailId),
    queryFn: async () => (await apiRequest<ContractDetail>(`/api/v1/contracts/${detailId}`)).data,
  });

  const { data: enterpriseList } = useQuery({
    queryKey: ['enterprise-contracts', profile?.companyId],
    enabled: Boolean(profile && tab === 'enterprise' && hasPermission(AUTH_CODES.CONTRACT_ENTERPRISE_MANAGE)),
    queryFn: async () =>
      (
        await apiRequest<
          { id: string; contractNo: string; enterpriseName: string; bundleCount: number; rentPricePerPeriod: string; customerState: string }[]
        >('/api/v1/enterprise-contracts')
      ).data,
  });

  const { data: templatesList } = useQuery({
    queryKey: ['contract-templates', profile?.companyId],
    enabled: Boolean(profile && tab === 'templates'),
    queryFn: async () =>
      (
        await apiRequest<{ id: string; templateName: string; businessType: string; rentType: string; isActive: boolean }[]>(
          '/api/v1/contract-templates',
        )
      ).data,
  });

  const { data: vacantRooms } = useQuery({
    queryKey: ['vacant-rooms-for-contract', profile?.companyId],
    enabled: Boolean(profile && (createOpen || exchangeTarget)),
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
    await queryClient.invalidateQueries({ queryKey: ['contract-detail'] });
    await queryClient.invalidateQueries({ queryKey: ['rooms'] });
  };

  const switchTab = (next: typeof tab) => {
    setTab(next);
    setStatusFilter('');
    router.replace(`/contracts?tab=${next}`);
  };

  const handleSign = async (c: ContractRow) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/contracts/${c.id}/sign`, {
        method: 'POST',
        withIdempotency: true,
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
        withIdempotency: true,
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
    setModalError(null);
    const chosenRoom = vacantRooms?.find((r) => r.id === form.roomId) || vacantRooms?.[0];
    if (!chosenRoom) {
      setModalError('暂无空置可签约房间');
      return;
    }
    try {
      await apiRequest('/api/v1/contracts', {
        method: 'POST',
        withIdempotency: true,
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
      setModalError((err as Error).message);
    }
  };

  const handleConfirmExchange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exchangeTarget || !exchangeForm.targetRoomId) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/contracts/${exchangeTarget.id}/exchange`, {
        method: 'POST',
        body: { ...exchangeForm, version: exchangeTarget.version },
      });
      setExchangeTarget(null);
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
        withIdempotency: true,
        body: {
          actualCheckoutDate: checkoutDate,
          checkoutTypeCode: 'normal_expire',
          refundAccountName: checkoutBank.accountName || checkoutTarget.counterpartyNameSnapshot,
          refundBankName: checkoutBank.bankName || null,
          refundAccountNo: checkoutBank.accountNo || null,
          version: checkoutTarget.version,
        },
      });
      setCheckoutTarget(null);
      setCheckoutStep(1);
      setDetailId(null);
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  return (
    <AppShell>
      <div className="space-y-4">
        {/* Header */}
        <div className="mw-card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <h1 className="text-[19px] font-semibold text-[#191b2e]">统一双方向合同中心</h1>
            <p className="mt-0.5 text-[12px] text-[#647189]">
              统一 ContractTreaty 契约引擎 · 不可变签约地址/价格快照 · 签前/签后双审核门控
            </p>
          </div>
          {(tab === 'tenant' || tab === 'landlord') && hasPermission(AUTH_CODES.CONTRACT_TREATY_CREATE) && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="mw-btn-primary inline-flex h-[36px] items-center gap-1.5 px-3.5 text-[13px] font-medium"
            >
              <Plus className="h-4 w-4" />
              发起{tab === 'landlord' ? '房东托管' : '租客'}合同
            </button>
          )}
        </div>

        {/* Sub-view Switcher & QFT Status Tabs */}
        <div className="mw-card flex flex-wrap items-center justify-between gap-3 p-3.5">
          <div className="flex flex-wrap rounded-[10px] border border-[#dce4ec] bg-[#f3f6fa] p-0.5 text-[12px] font-medium">
            {[
              { id: 'tenant', label: '租客收款合同' },
              { id: 'landlord', label: '房东托管合同' },
              { id: 'enterprise', label: '企业包租合同' },
              { id: 'templates', label: '电子合同模板' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTab(t.id as typeof tab)}
                className={`rounded-[8px] px-3.5 py-1.5 whitespace-nowrap ${
                  tab === t.id ? 'bg-white text-[#245ce5] shadow-xs font-semibold' : 'text-[#526077]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {(tab === 'tenant' || tab === 'landlord') && (
            <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
              {[
                { key: '', label: `全部 (${counts?.allCount ?? 0})` },
                { key: 'PENDING_BEFORE_AUDIT', label: '待签前审' },
                { key: 'TO_BE_SIGNED', label: `待签署 (${counts?.toBeSignCount ?? 0})` },
                { key: 'PENDING_AFTER_AUDIT', label: '待签后复核' },
                { key: 'ACTIVE', label: '履约中' },
                { key: 'SETTLED_CLOSED', label: '已归档' },
              ].map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setStatusFilter(s.key)}
                  className={`whitespace-nowrap rounded-full border px-3 py-1 transition ${
                    statusFilter === s.key
                      ? 'border-[#245ce5]/40 bg-[#e4eeff] font-semibold text-[#185bb1]'
                      : 'border-[#dce4ec] bg-white text-[#526077] hover:bg-[#f3f6fa]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">
            {errorMsg}
          </div>
        )}

        {/* TENANT / LANDLORD CONTRACT TABLE */}
        {(tab === 'tenant' || tab === 'landlord') && (
          <div className="mw-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#dce4ec] bg-[#f8fbff] text-[12px] font-semibold text-[#596b7d]">
                <tr>
                  <th className="whitespace-nowrap px-2 py-2.5">合同编号 / 物业快照</th>
                  <th className="whitespace-nowrap px-2 py-2.5">签约人</th>
                  <th className="whitespace-nowrap px-2 py-2.5">租期</th>
                  <th className="whitespace-nowrap px-2 py-2.5">月租 / 押金</th>
                  <th className="whitespace-nowrap px-2 py-2.5">状态 / 审核</th>
                  <th className="whitespace-nowrap px-2 py-2.5">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3f6fa]">
                {isLoading && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-[#8b8fa3]">
                      正在加载合同列表...
                    </td>
                  </tr>
                )}
                {contracts?.map((c) => {
                  const statusBadge = CONTRACT_STATUS_BADGES[c.contractStatus] || {
                    label: c.contractStatus,
                    className: 'inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px]',
                  };
                  return (
                    <tr key={c.id} className="hover:bg-[#f8fbff]">
                      <td className="px-2 py-2.5">
                        <button
                          type="button"
                          onClick={() => setDetailId(c.id)}
                          className="whitespace-nowrap font-mono text-[12px] font-semibold text-[#245ce5] hover:underline"
                        >
                          {c.contractNo}
                        </button>
                        <div className="mt-0.5 max-w-[165px] truncate text-[12px] text-[#191b2e]">
                          {c.propertyAddressSnapshot}
                          {c.roomNumberSnapshot ? ` · ${c.roomNumberSnapshot}` : ''}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5">
                        <div className="font-medium text-[#191b2e]">{c.counterpartyNameSnapshot}</div>
                        <div className="text-[11px] text-[#8b8fa3]">{c.counterpartyPhoneMasked}</div>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-[11px] leading-tight text-[#4f5368] tabular-nums">
                        <div>{c.contractStart}</div>
                        <div className="text-[#8b8fa3]">至 {c.contractEnd}</div>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5 font-mono text-[12px] tabular-nums">
                        <div className="font-medium text-[#191b2e]">租 ¥{c.rentPrice}</div>
                        <div className="text-[#8b8fa3]">押 ¥{c.depositMoney}</div>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5">
                        <span className={statusBadge.className}>{statusBadge.label}</span>
                        <div className="mt-1 text-[11px] text-[#8b8fa3]">
                          前:{AUDIT_GATE_LABELS[c.beforeAuditStatus] || c.beforeAuditStatus} · 后:
                          {AUDIT_GATE_LABELS[c.afterAuditStatus] || c.afterAuditStatus}
                        </div>
                      </td>
                      <td className="px-2 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailId(c.id)}
                            className="mw-btn-secondary whitespace-nowrap px-1.5 py-0.5 text-[11px]"
                          >
                            详情
                          </button>
                          {c.contractStatus === 'TO_BE_SIGNED' && hasPermission(AUTH_CODES.CONTRACT_TREATY_SIGN) && (
                            <button
                              type="button"
                              onClick={() => void handleSign(c)}
                              className="mw-btn-primary inline-flex items-center gap-1 whitespace-nowrap px-1.5 py-0.5 text-[11px] font-medium"
                            >
                              <FileSignature className="h-3 w-3" />
                              电子签约
                            </button>
                          )}
                          {c.contractStatus === 'ACTIVE' && hasPermission(AUTH_CODES.CONTRACT_TREATY_CREATE) && (
                            <button
                              type="button"
                              onClick={() => void handleRenew(c)}
                              className="mw-btn-secondary inline-flex items-center gap-1 whitespace-nowrap px-1.5 py-0.5 text-[11px]"
                            >
                              <RefreshCw className="h-3 w-3" />
                              续约
                            </button>
                          )}
                          {c.contractStatus === 'ACTIVE' &&
                            c.rentType === 'TENANT_RECEIVABLE' &&
                            hasPermission(AUTH_CODES.CONTRACT_TREATY_CHECKOUT) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setExchangeForm({
                                    targetRoomId: vacantRooms?.[0]?.id || '',
                                    exchangeDate: new Date().toISOString().slice(0, 10),
                                    newRentPrice: c.rentPrice,
                                    newDepositMoney: c.depositMoney,
                                  });
                                  setExchangeTarget(c);
                                }}
                                className="mw-btn-secondary inline-flex items-center gap-1 whitespace-nowrap px-1.5 py-0.5 text-[11px]"
                              >
                                <ArrowLeftRight className="h-3 w-3" />
                                换房
                              </button>
                            )}
                          {(c.contractStatus === 'ACTIVE' || c.contractStatus === 'PENDING_AFTER_AUDIT') &&
                            hasPermission(AUTH_CODES.CONTRACT_TREATY_CHECKOUT) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCheckoutStep(1);
                                  setCheckoutTarget(c);
                                }}
                                className="inline-flex items-center gap-1 whitespace-nowrap rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] px-1.5 py-0.5 text-[11px] text-[#a43e42]"
                              >
                                <LogOut className="h-3 w-3" />
                                退房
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
        )}

        {/* ENTERPRISE TAB */}
        {tab === 'enterprise' && (
          <div className="mw-card p-5">
            <h2 className="mb-3 text-[15px] font-semibold text-[#191b2e]">企业批量包租合同</h2>
            {!enterpriseList || enterpriseList.length === 0 ? (
              <div className="rounded-[12px] border border-dashed border-[#dce4ec] p-8 text-center text-[13px] text-[#8b8fa3]">
                当前示范企业暂未录入 B2B 企业包租合同（支持按企业批量锁定房源套数与月度统一结算）
              </div>
            ) : (
              <div className="space-y-2">
                {enterpriseList.map((e) => (
                  <div key={e.id} className="flex items-center justify-between rounded-lg border border-[#dce4ec] p-3 text-[13px]">
                    <div>
                      <span className="font-mono text-[#245ce5]">{e.contractNo}</span> · {e.enterpriseName}
                    </div>
                    <div className="font-mono">
                      {e.bundleCount} 间 · ¥{e.rentPricePerPeriod}/期
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TEMPLATES TAB */}
        {tab === 'templates' && (
          <div className="mw-card p-5">
            <h2 className="mb-3 text-[15px] font-semibold text-[#191b2e]">标准电子合同模板库</h2>
            {!templatesList || templatesList.length === 0 ? (
              <div className="rounded-[12px] border border-dashed border-[#dce4ec] p-8 text-center text-[13px] text-[#8b8fa3]">
                暂无自定义合同模板，签章时默认采用平台标准电子契约模版
              </div>
            ) : (
              <div className="space-y-2">
                {templatesList.map((t) => (
                  <div key={t.id} className="rounded-lg border border-[#dce4ec] p-3 text-[13px]">
                    {t.templateName} ({BUSINESS_TYPE_LABELS[t.businessType]})
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Contract Detail Drawer (Snapshots & RentStages) */}
        {contractDetail && (
          <div className="fixed inset-0 z-40 flex justify-end bg-[#191b2e]/20 backdrop-blur-[1px]">
            <div className="flex h-full w-full max-w-lg flex-col border-l border-[#dce4ec] bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#dce4ec] px-5 py-4">
                <div>
                  <h3 className="text-[16px] font-semibold text-[#191b2e]">合同详情 — {contractDetail.contractNo}</h3>
                  <div className="text-[12px] text-[#647189]">{contractDetail.propertyAddressSnapshot}</div>
                </div>
                <button type="button" onClick={() => setDetailId(null)} className="rounded-lg p-1.5 text-[#8b8fa3] hover:bg-[#f3f6fa]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 space-y-4 overflow-y-auto p-5 text-[13px]">
                <div className="grid grid-cols-2 gap-3 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-4">
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">签约对象</div>
                    <div className="font-medium text-[#191b2e]">{contractDetail.counterpartyNameSnapshot}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">联系电话</div>
                    <div className="text-[#191b2e]">{contractDetail.counterpartyPhoneMasked}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">月租金 / 押金</div>
                    <div className="font-mono font-semibold text-[#191b2e]">
                      ¥{contractDetail.rentPrice} / ¥{contractDetail.depositMoney}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">当前状态</div>
                    <div className="mt-0.5">
                      <span className={(CONTRACT_STATUS_BADGES[contractDetail.contractStatus] || CONTRACT_STATUS_BADGES.DRAFT).className}>
                        {(CONTRACT_STATUS_BADGES[contractDetail.contractStatus] || CONTRACT_STATUS_BADGES.DRAFT).label}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-[12px] font-semibold text-[#4f5368]">合同分期账期与免租期拆解 ({contractDetail.rentStages.length} 期)</div>
                  <div className="space-y-2">
                    {contractDetail.rentStages.map((s) => (
                      <div key={s.payCount} className="flex items-center justify-between rounded-lg border border-[#dce4ec] px-3 py-2 text-[12px]">
                        <div>
                          <span className="font-semibold text-[#191b2e]">第 {s.payCount} 期</span>
                          <span className="ml-2 text-[#647189]">
                            {s.startDate} ~ {s.endDate}
                          </span>
                          {s.freeRentDays > 0 && (
                            <span className="ml-2 rounded bg-[#edf8f2] px-1.5 py-0.5 text-[10px] text-[#216c54]">
                              免租 {s.freeRentDays} 天
                            </span>
                          )}
                        </div>
                        <span className="font-mono font-semibold text-[#191b2e]">¥{s.stageAmount}</span>
                      </div>
                    ))}
                    {contractDetail.rentStages.length === 0 && (
                      <div className="text-[12px] text-[#8b8fa3]">按月度周期自动生成账单</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Create Contract Modal */}
        {createOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreate(e)} className="w-full max-w-md space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">发起{rentType === 'TENANT_RECEIVABLE' ? '租客' : '房东托管'}合同</h3>
              {modalError && (
                <div className="flex items-start gap-2 rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] p-3 text-[12px] text-[#a43e42]">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}
              <div>
                <label className="text-[12px] font-medium text-[#526077]">选择空置房间</label>
                <select
                  value={form.roomId || vacantRooms?.[0]?.id || ''}
                  onChange={(e) => setForm({ ...form, roomId: e.target.value })}
                  className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]"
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
                  <label className="text-[12px] font-medium text-[#526077]">签约人姓名</label>
                  <input required value={form.counterpartyName} onChange={(e) => setForm({ ...form, counterpartyName: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">联系电话</label>
                  <input required value={form.counterpartyPhone} onChange={(e) => setForm({ ...form, counterpartyPhone: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">起租日</label>
                  <input type="date" required value={form.contractStart} onChange={(e) => setForm({ ...form, contractStart: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">到期日</label>
                  <input type="date" required value={form.contractEnd} onChange={(e) => setForm({ ...form, contractEnd: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">月租 (元)</label>
                  <input required value={form.rentPrice} onChange={(e) => setForm({ ...form, rentPrice: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px] font-mono" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">押金 (元)</label>
                  <input required value={form.depositMoney} onChange={(e) => setForm({ ...form, depositMoney: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px] font-mono" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                  取消
                </button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">
                  提交并生成分期账单
                </button>
              </div>
            </form>
          </div>
        )}

        {/* 2-Step Checkout Preview & Execute Modal */}
        {checkoutTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <div className="w-full max-w-md space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">
                {checkoutStep === 1 ? '步骤 1/2：退房清算试算' : '步骤 2/2：核对退款银行账户'} — {checkoutTarget.contractNo}
              </h3>
              {checkoutStep === 1 ? (
                <>
                  <div>
                    <label className="text-[12px] font-medium text-[#526077]">实际退房日</label>
                    <input type="date" value={checkoutDate} onChange={(e) => setCheckoutDate(e.target.value)} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                  </div>
                  {preview && (
                    <div className="space-y-1.5 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-4 text-[13px]">
                      <div className="flex justify-between">
                        <span className="text-[#647189]">已持押金：</span>
                        <span className="font-mono font-medium">¥{preview.depositHeld}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#647189]">当期折算租金：</span>
                        <span className="font-mono font-medium">-¥{preview.proratedRentAmount}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#647189]">未结欠费账单：</span>
                        <span className="font-mono font-medium">-¥{preview.unpaidBillsTotal}</span>
                      </div>
                      <div className="flex justify-between border-t border-[#dce4ec] pt-2 font-semibold">
                        <span>最终净退/应收：</span>
                        <span className="font-mono text-[#245ce5]">¥{preview.netRefundOrCollect}</span>
                      </div>
                    </div>
                  )}
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setCheckoutTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                      取消
                    </button>
                    <button type="button" onClick={() => setCheckoutStep(2)} className="mw-btn-primary px-4 py-2 text-[13px] font-medium">
                      下一步：填写退款银行卡
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-2.5">
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">收款人户名</label>
                      <input
                        placeholder={checkoutTarget.counterpartyNameSnapshot}
                        value={checkoutBank.accountName}
                        onChange={(e) => setCheckoutBank({ ...checkoutBank, accountName: e.target.value })}
                        className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]"
                      />
                    </div>
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">开户银行</label>
                      <input
                        value={checkoutBank.bankName}
                        onChange={(e) => setCheckoutBank({ ...checkoutBank, bankName: e.target.value })}
                        className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]"
                      />
                    </div>
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">退款银行卡号</label>
                      <input
                        placeholder="6222..."
                        value={checkoutBank.accountNo}
                        onChange={(e) => setCheckoutBank({ ...checkoutBank, accountNo: e.target.value })}
                        className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setCheckoutStep(1)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                      上一步
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleConfirmCheckout()}
                      className="inline-flex items-center gap-1 rounded-[8px] bg-[#a43e42] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#8d3337]"
                    >
                      <Check className="h-4 w-4" />
                      确认退房平账并释放房源
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Room Exchange Modal */}
        {exchangeTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleConfirmExchange(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">契约换房 — {exchangeTarget.contractNo}</h3>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">选定空置新房间</label>
                <select
                  required
                  value={exchangeForm.targetRoomId || vacantRooms?.[0]?.id || ''}
                  onChange={(e) => setExchangeForm({ ...exchangeForm, targetRoomId: e.target.value })}
                  className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]"
                >
                  {vacantRooms?.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.houseCode} · {r.roomNumber} (¥{r.pricingAmount})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">换房日期</label>
                  <input type="date" required value={exchangeForm.exchangeDate} onChange={(e) => setExchangeForm({ ...exchangeForm, exchangeDate: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 text-[12px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">新月租</label>
                  <input required value={exchangeForm.newRentPrice} onChange={(e) => setExchangeForm({ ...exchangeForm, newRentPrice: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">新押金</label>
                  <input required value={exchangeForm.newDepositMoney} onChange={(e) => setExchangeForm({ ...exchangeForm, newDepositMoney: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setExchangeTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">确认换房并重签</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function ContractsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-[#647189]">正在加载合同中心...</div>}>
      <ContractsContent />
    </Suspense>
  );
}
