'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, Building2, CheckCircle2, PhoneCall, Plus, Send, Users } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';
import {
  AUDIT_GATE_LABELS,
  BUSINESS_TYPE_LABELS,
  CLIENT_STATE_BADGES,
  RESERVE_PLATE_BADGES,
  URGENCY_LABELS,
} from '@/lib/labels';

interface ReserveHousingRow {
  id: string;
  storeId: string;
  storeName: string;
  businessType: 'CENTRALIZED' | 'WHOLE' | 'JOINT';
  plateType: 'PRIVATE' | 'PUBLIC';
  auditStatus: string;
  propertyAddress: string;
  ownerSurname: string | null;
  ownerPhoneMasked: string | null;
  sourceChannelCode: string | null;
  renovationState: string | null;
  expectedPrice: string | null;
  followUpAt: string | null;
}

interface ReserveCustomerRow {
  id: string;
  storeId: string;
  storeName: string;
  clientSurname: string;
  salutation: string | null;
  phoneMasked: string | null;
  seekRentAddress: string | null;
  businessType: string | null;
  minMoney: string | null;
  maxMoney: string | null;
  urgencyLevel: string | null;
  clientState: string;
  publicOrPrivate: number;
  followUpAt: string | null;
}

function CrmContent() {
  const { profile } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const urlTab = searchParams.get('tab') === 'customers' ? 'customers' : 'housings';
  const [tab, setTab] = useState<'housings' | 'customers'>(urlTab);
  useEffect(() => {
    setTab(urlTab);
  }, [urlTab]);

  const [plateFilter, setPlateFilter] = useState<string>('');
  const [poolFilter, setPoolFilter] = useState<string>('');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [newHousingOpen, setNewHousingOpen] = useState(false);
  const [rhForm, setRhForm] = useState({
    storeId: '',
    businessType: 'JOINT' as 'CENTRALIZED' | 'WHOLE' | 'JOINT',
    plateType: 'PRIVATE' as 'PRIVATE' | 'PUBLIC',
    propertyAddress: '张江示范路 88 弄 5 栋 402 室',
    ownerSurname: '周先生',
    ownerPhone: '13766668888',
    renovationState: '精装修拎包',
    expectedPrice: '5200.00',
  });

  const [convertTarget, setConvertTarget] = useState<ReserveHousingRow | null>(null);
  const [convertForm, setConvertForm] = useState({
    communityId: '',
    doorNumber: '402室',
    roomNumber: '整套',
    pricingAmount: '5800.00',
    ownerFloorPrice: '4800.00',
  });

  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [rcForm, setRcForm] = useState({
    storeId: '',
    clientSurname: '孙',
    salutation: '女士',
    phone: '13655557777',
    seekRentAddress: '张江地铁站 1km 内',
    businessType: 'JOINT' as 'CENTRALIZED' | 'WHOLE' | 'JOINT',
    minMoney: '2200.00',
    maxMoney: '2900.00',
    urgencyLevel: 'HIGH',
    publicOrPrivate: 1 as 1 | 2,
  });

  const { data: housings } = useQuery({
    queryKey: ['reserve-housings', profile?.companyId, plateFilter],
    enabled: Boolean(profile && tab === 'housings'),
    queryFn: async () =>
      (
        await apiRequest<ReserveHousingRow[]>(
          `/api/v1/crm/reserve-housings?pageSize=50${plateFilter ? `&plateType=${plateFilter}` : ''}`,
        )
      ).data,
  });

  const { data: customers } = useQuery({
    queryKey: ['reserve-customers', profile?.companyId, poolFilter],
    enabled: Boolean(profile && tab === 'customers'),
    queryFn: async () =>
      (
        await apiRequest<ReserveCustomerRow[]>(
          `/api/v1/crm/reserve-customers?pageSize=50${poolFilter ? `&publicOrPrivate=${poolFilter}` : ''}`,
        )
      ).data,
  });

  const { data: stores } = useQuery({
    queryKey: ['crm-stores', profile?.companyId],
    enabled: Boolean(profile && (newHousingOpen || newCustomerOpen)),
    queryFn: async () => (await apiRequest<{ id: string; storeName: string }[]>('/api/v1/org/stores')).data,
  });

  const { data: communities } = useQuery({
    queryKey: ['crm-communities', profile?.companyId],
    enabled: Boolean(profile && convertTarget),
    queryFn: async () => (await apiRequest<{ id: string; communityName: string }[]>('/api/v1/properties/communities')).data,
  });

  const refreshCrm = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['reserve-housings'] }),
      queryClient.invalidateQueries({ queryKey: ['reserve-customers'] }),
      queryClient.invalidateQueries({ queryKey: ['approvals'] }),
      queryClient.invalidateQueries({ queryKey: ['rooms'] }),
    ]);
  };

  const switchTab = (next: 'housings' | 'customers') => {
    setTab(next);
    router.replace(`/crm?tab=${next}`);
  };

  const handleCreateReserveHousing = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiRequest('/api/v1/crm/reserve-housings', {
        method: 'POST',
        body: { ...rhForm, storeId: rhForm.storeId || stores?.[0]?.id || profile?.storeId },
      });
      setNewHousingOpen(false);
      setStatusNotice('已录入储备收房线索，默认置于私盘保护期');
      await refreshCrm();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleSubmitApproval = async (rh: ReserveHousingRow) => {
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ approvalNo: string }>(`/api/v1/crm/reserve-housings/${rh.id}/submit-approval`, {
        method: 'POST',
      });
      setStatusNotice(`已发起储备拿房审批 (${res.data.approvalNo})，请前往“审批中心 → 储备审批”完成审核`);
      await refreshCrm();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleTogglePlate = async (rh: ReserveHousingRow) => {
    await apiRequest(`/api/v1/crm/reserve-housings/${rh.id}`, {
      method: 'PATCH',
      body: { plateType: rh.plateType === 'PRIVATE' ? 'PUBLIC' : 'PRIVATE', followUpNow: true },
    });
    setStatusNotice(`已切换盘源为${rh.plateType === 'PRIVATE' ? '公盘共享' : '私盘保护'}`);
    await refreshCrm();
  };

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertTarget) return;
    setErrorMsg(null);
    try {
      const commId = convertForm.communityId || communities?.[0]?.id;
      const res = await apiRequest<{ houseCode: string }>(`/api/v1/crm/reserve-housings/${convertTarget.id}/convert`, {
        method: 'POST',
        body: { ...convertForm, communityId: commId },
      });
      setConvertTarget(null);
      setStatusNotice(`储备房源已成功转为正式房源 (${res.data.houseCode})，已同步扣减配额并上架房态图`);
      await refreshCrm();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiRequest('/api/v1/crm/reserve-customers', {
        method: 'POST',
        body: { ...rcForm, storeId: rcForm.storeId || stores?.[0]?.id || profile?.storeId },
      });
      setNewCustomerOpen(false);
      setStatusNotice('已录入储备租客求租线索');
      await refreshCrm();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleCustomerTransition = async (rc: ReserveCustomerRow, patch: { clientState?: string; publicOrPrivate?: number; followUpNow?: boolean }) => {
    await apiRequest(`/api/v1/crm/reserve-customers/${rc.id}`, { method: 'PATCH', body: patch });
    setStatusNotice(`已更新客源 ${rc.clientSurname}${rc.salutation || ''} 跟进状态`);
    await refreshCrm();
  };

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="mw-card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <h1 className="text-[19px] font-semibold text-[#191b2e]">收房储备盘与客源 CRM 中心</h1>
            <p className="mt-0.5 text-[12px] text-[#647189]">
              全房通公私盘保护机制、门牌脱敏储备拿房审批与正式房源一键转化 · 租客求租急切度分级与公私客池流转
            </p>
          </div>
          <div>
            {tab === 'housings' ? (
              <button type="button" onClick={() => setNewHousingOpen(true)} className="mw-btn-primary inline-flex h-[36px] items-center gap-1.5 px-3.5 text-[13px] font-medium">
                <Plus className="h-4 w-4" />
                录入储备房源
              </button>
            ) : (
              <button type="button" onClick={() => setNewCustomerOpen(true)} className="mw-btn-primary inline-flex h-[36px] items-center gap-1.5 px-3.5 text-[13px] font-medium">
                <Plus className="h-4 w-4" />
                新增储备客源
              </button>
            )}
          </div>
        </div>

        <div className="mw-card flex flex-wrap items-center justify-between gap-3 p-3.5">
          <div className="flex rounded-[10px] border border-[#dce4ec] bg-[#f3f6fa] p-0.5 text-[12px] font-medium">
            <button
              type="button"
              onClick={() => switchTab('housings')}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 ${tab === 'housings' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077]'}`}
            >
              <Building2 className="h-3.5 w-3.5" />
              储备房源 ({housings?.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => switchTab('customers')}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 ${tab === 'customers' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077]'}`}
            >
              <Users className="h-3.5 w-3.5" />
              储备客源 ({customers?.length ?? 0})
            </button>
          </div>

          {tab === 'housings' ? (
            <div className="flex gap-1.5 text-[12px]">
              {[
                { k: '', l: '全部盘源' },
                { k: 'PRIVATE', l: '私盘保护' },
                { k: 'PUBLIC', l: '公盘共享' },
              ].map((p) => (
                <button
                  key={p.k}
                  type="button"
                  onClick={() => setPlateFilter(p.k)}
                  className={`rounded-full border px-3 py-1 ${plateFilter === p.k ? 'border-[#245ce5]/40 bg-[#e4eeff] font-semibold text-[#185bb1]' : 'border-[#dce4ec] bg-white text-[#526077]'}`}
                >
                  {p.l}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex gap-1.5 text-[12px]">
              {[
                { k: '', l: '全部客源' },
                { k: '1', l: '私客池' },
                { k: '2', l: '公客池' },
              ].map((p) => (
                <button
                  key={p.k}
                  type="button"
                  onClick={() => setPoolFilter(p.k)}
                  className={`rounded-full border px-3 py-1 ${poolFilter === p.k ? 'border-[#245ce5]/40 bg-[#e4eeff] font-semibold text-[#185bb1]' : 'border-[#dce4ec] bg-white text-[#526077]'}`}
                >
                  {p.l}
                </button>
              ))}
            </div>
          )}
        </div>

        {errorMsg && <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">{errorMsg}</div>}
        {statusNotice && <div className="rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">{statusNotice}</div>}

        {/* TAB 1: RESERVE HOUSINGS */}
        {tab === 'housings' && (
          <div className="mw-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                <tr>
                  <th className="whitespace-nowrap px-3 py-2.5">门店 / 业态</th>
                  <th className="whitespace-nowrap px-3 py-2.5">拟收物业地址 (私盘脱敏)</th>
                  <th className="whitespace-nowrap px-3 py-2.5">业主 / 装修</th>
                  <th className="whitespace-nowrap px-3 py-2.5">预期拿房价</th>
                  <th className="whitespace-nowrap px-3 py-2.5">公私盘 / 拿房审核</th>
                  <th className="whitespace-nowrap px-3 py-2.5">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3f6fa]">
                {housings?.map((rh) => {
                  const plate = RESERVE_PLATE_BADGES[rh.plateType] || RESERVE_PLATE_BADGES.PRIVATE;
                  return (
                    <tr key={rh.id} className="hover:bg-[#f8fbff]">
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <div className="font-medium text-[#191b2e]">{rh.storeName}</div>
                        <div className="text-[11px] text-[#8b8fa3]">{BUSINESS_TYPE_LABELS[rh.businessType]}</div>
                      </td>
                      <td className="px-3 py-2.5 font-medium text-[#191b2e]">{rh.propertyAddress}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[#4f5368]">
                        <div>{rh.ownerSurname || '—'} · {rh.ownerPhoneMasked || ''}</div>
                        <div className="text-[11px] text-[#8b8fa3]">{rh.renovationState || '未填装修态'}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-[#191b2e]">¥{rh.expectedPrice || '—'}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span className={plate.className}>{plate.label}</span>
                        <span className="ml-1.5 rounded-full border border-[#dce4ec] bg-[#f8fbff] px-2 py-0.5 text-[11px] text-[#526077]">
                          {AUDIT_GATE_LABELS[rh.auditStatus] || rh.auditStatus}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <div className="flex flex-nowrap gap-1">
                          <button type="button" onClick={() => void handleTogglePlate(rh)} className="mw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]">
                            <ArrowRightLeft className="h-3 w-3" />
                            转{rh.plateType === 'PRIVATE' ? '公盘' : '私盘'}
                          </button>
                          {rh.auditStatus === 'PENDING' && (
                            <button type="button" onClick={() => void handleSubmitApproval(rh)} className="mw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] text-[#245ce5]">
                              <Send className="h-3 w-3" />
                              发起审批
                            </button>
                          )}
                          {rh.auditStatus === 'APPROVED' && (
                            <button
                              type="button"
                              onClick={() => {
                                setConvertForm({
                                  communityId: '',
                                  doorNumber: '608室',
                                  roomNumber: rh.businessType === 'JOINT' ? 'A卧' : '整套',
                                  pricingAmount: rh.expectedPrice || '5000.00',
                                  ownerFloorPrice: rh.expectedPrice || '4000.00',
                                });
                                setConvertTarget(rh);
                              }}
                              className="mw-btn-primary inline-flex items-center gap-1 px-2 py-1 text-[11px]"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              转为正式房源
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

        {/* TAB 2: RESERVE CUSTOMERS */}
        {tab === 'customers' && (
          <div className="mw-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                <tr>
                  <th className="whitespace-nowrap px-3 py-2.5">客户称谓 / 电话</th>
                  <th className="whitespace-nowrap px-3 py-2.5">意向商圈与业态</th>
                  <th className="whitespace-nowrap px-3 py-2.5">租金预算</th>
                  <th className="whitespace-nowrap px-3 py-2.5">急切度 / 客池状态</th>
                  <th className="whitespace-nowrap px-3 py-2.5">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3f6fa]">
                {customers?.map((rc) => {
                  const stBadge = CLIENT_STATE_BADGES[rc.clientState] || CLIENT_STATE_BADGES.FOLLOWING;
                  return (
                    <tr key={rc.id} className="hover:bg-[#f8fbff]">
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <div className="font-semibold text-[#191b2e]">{rc.clientSurname}{rc.salutation || ''}</div>
                        <div className="font-mono text-[11px] text-[#647189]">{rc.phoneMasked}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="text-[#191b2e]">{rc.seekRentAddress || '不限商圈'}</div>
                        <div className="text-[11px] text-[#8b8fa3]">{rc.storeName} · {rc.businessType ? BUSINESS_TYPE_LABELS[rc.businessType] : '全业态'}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[#191b2e]">
                        ¥{rc.minMoney || '0'} ~ ¥{rc.maxMoney || '不限'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span className={stBadge.className}>{stBadge.label}</span>
                        <span className="ml-1.5 rounded bg-[#f3f6fa] px-2 py-0.5 text-[11px] text-[#526077]">
                          {rc.publicOrPrivate === 1 ? '私客' : '公客'} · {rc.urgencyLevel ? URGENCY_LABELS[rc.urgencyLevel] || rc.urgencyLevel : '一般'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          <button type="button" onClick={() => void handleCustomerTransition(rc, { followUpNow: true })} className="mw-btn-secondary inline-flex items-center gap-1 whitespace-nowrap px-1.5 py-0.5 text-[11px]">
                            <PhoneCall className="h-3 w-3" />
                            记跟进
                          </button>
                          <button type="button" onClick={() => void handleCustomerTransition(rc, { publicOrPrivate: rc.publicOrPrivate === 1 ? 2 : 1 })} className="mw-btn-secondary whitespace-nowrap px-1.5 py-0.5 text-[11px]">
                            转{rc.publicOrPrivate === 1 ? '公客' : '私客'}
                          </button>
                          <Link href="/wechat?tab=viewing" className="mw-btn-secondary whitespace-nowrap px-1.5 py-0.5 text-[11px]">
                            约看房
                          </Link>
                          <Link
                            href={`/property?prefillName=${encodeURIComponent(rc.clientSurname + (rc.salutation || ''))}`}
                            className="mw-btn-primary whitespace-nowrap px-1.5 py-0.5 text-[11px]"
                          >
                            选房签约
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Modals */}
        {newHousingOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreateReserveHousing(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">录入收房储备线索</h3>
              <div className="grid grid-cols-2 gap-3">
                <select value={rhForm.businessType} onChange={(e) => setRhForm({ ...rhForm, businessType: e.target.value as typeof rhForm.businessType })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]">
                  <option value="JOINT">合租</option>
                  <option value="WHOLE">整租</option>
                  <option value="CENTRALIZED">集中式</option>
                </select>
                <select value={rhForm.plateType} onChange={(e) => setRhForm({ ...rhForm, plateType: e.target.value as typeof rhForm.plateType })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]">
                  <option value="PRIVATE">私盘保护</option>
                  <option value="PUBLIC">公盘共享</option>
                </select>
              </div>
              <input required placeholder="物业地址（门牌可脱敏）" value={rhForm.propertyAddress} onChange={(e) => setRhForm({ ...rhForm, propertyAddress: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2.5 text-[13px]" />
              <div className="grid grid-cols-3 gap-2">
                <input placeholder="业主姓氏" value={rhForm.ownerSurname} onChange={(e) => setRhForm({ ...rhForm, ownerSurname: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]" />
                <input placeholder="业主手机" value={rhForm.ownerPhone} onChange={(e) => setRhForm({ ...rhForm, ownerPhone: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]" />
                <input placeholder="预期底价" value={rhForm.expectedPrice} onChange={(e) => setRhForm({ ...rhForm, expectedPrice: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setNewHousingOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px]">保存线索</button>
              </div>
            </form>
          </div>
        )}

        {convertTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleConvert(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">储备房源转正 — {convertTarget.propertyAddress}</h3>
              <select value={convertForm.communityId || communities?.[0]?.id || ''} onChange={(e) => setConvertForm({ ...convertForm, communityId: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2.5 text-[12px]">
                {communities?.map((c) => <option key={c.id} value={c.id}>{c.communityName}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <input required placeholder="门牌号" value={convertForm.doorNumber} onChange={(e) => setConvertForm({ ...convertForm, doorNumber: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2.5 text-[12px]" />
                <input required placeholder="房间号" value={convertForm.roomNumber} onChange={(e) => setConvertForm({ ...convertForm, roomNumber: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2.5 text-[12px]" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input required placeholder="挂牌月租" value={convertForm.pricingAmount} onChange={(e) => setConvertForm({ ...convertForm, pricingAmount: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2.5 font-mono text-[12px]" />
                <input required placeholder="收房底价" value={convertForm.ownerFloorPrice} onChange={(e) => setConvertForm({ ...convertForm, ownerFloorPrice: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2.5 font-mono text-[12px]" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setConvertTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px]">确认转正式房源</button>
              </div>
            </form>
          </div>
        )}

        {newCustomerOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreateCustomer(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">录入租客求租客源</h3>
              <div className="grid grid-cols-3 gap-2">
                <input required placeholder="姓氏" value={rcForm.clientSurname} onChange={(e) => setRcForm({ ...rcForm, clientSurname: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]" />
                <input placeholder="称谓" value={rcForm.salutation} onChange={(e) => setRcForm({ ...rcForm, salutation: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]" />
                <input required placeholder="手机号" value={rcForm.phone} onChange={(e) => setRcForm({ ...rcForm, phone: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]" />
              </div>
              <input placeholder="意向区域地址" value={rcForm.seekRentAddress} onChange={(e) => setRcForm({ ...rcForm, seekRentAddress: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2.5 text-[12px]" />
              <div className="grid grid-cols-3 gap-2">
                <input placeholder="最低预算" value={rcForm.minMoney} onChange={(e) => setRcForm({ ...rcForm, minMoney: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
                <input placeholder="最高预算" value={rcForm.maxMoney} onChange={(e) => setRcForm({ ...rcForm, maxMoney: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
                <select value={rcForm.urgencyLevel} onChange={(e) => setRcForm({ ...rcForm, urgencyLevel: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]">
                  <option value="HIGH">紧急入住</option>
                  <option value="MEDIUM">一般需求</option>
                  <option value="LOW">长期观望</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setNewCustomerOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px]">保存客源</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function CrmPage() {
  return (
    <Suspense fallback={<div className="mw-workspace-bg min-h-screen p-8 text-sm text-[#647189]">正在加载储备与客源 CRM...</div>}>
      <CrmContent />
    </Suspense>
  );
}
