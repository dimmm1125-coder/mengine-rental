'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Check,
  Columns3,
  EyeOff,
  FilePlus2,
  LayoutGrid,
  List,
  Lock,
  LogOut,
  Plus,
  Receipt,
  Search,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';
import { BUSINESS_TYPE_LABELS, ROOM_LEASE_BADGES } from '@/lib/labels';

interface RoomRow {
  id: string;
  housingId: string;
  storeId: string;
  storeName?: string;
  communityName?: string;
  doorNumber?: string;
  businessType: 'CENTRALIZED' | 'WHOLE' | 'JOINT';
  houseCode: string;
  roomNumber: string;
  leaseState: 'VACANT' | 'RESERVED' | 'LEASED' | 'EXPIRED';
  isDirty: boolean;
  isConfiguring: boolean;
  isFrozen: boolean;
  treatCheckOut: boolean;
  treatSublease: boolean;
  treatBarter: boolean;
  pricingAmount: string;
  ownerFloorPrice: string | null;
  activeTenantNameMasked: string | null;
  activeTenantPhoneMasked: string | null;
  vacantDays: number;
  availableActions: string[];
  _fieldPermissions: Record<string, boolean>;
  version: number;
}

interface RoomStats {
  totalRooms: number;
  vacantRooms: number;
  reservedRooms: number;
  leasedRooms: number;
  expiredRooms: number;
  frozenRooms: number;
  dirtyRooms: number;
  expectedMonthlyRentTotal: string;
}

const DEFAULT_COLUMNS = [
  { key: 'address', label: '门店 / 小区房号', visible: true },
  { key: 'businessType', label: '业态', visible: true },
  { key: 'leaseState', label: '主出租态', visible: true },
  { key: 'pricingAmount', label: '挂牌月租', visible: true },
  { key: 'ownerFloorPrice', label: '收房底价', visible: true },
  { key: 'tenant', label: '在租租客', visible: true },
  { key: 'flags', label: '运营控制标', visible: true },
];

const CARD_ACCENT_STYLES: Record<RoomRow['leaseState'], { bar: string; cardBg: string; border: string }> = {
  VACANT: { bar: 'bg-[#216c54]', cardBg: 'bg-[#edf8f2]/55 hover:bg-[#edf8f2]', border: 'border-[#bfe5d2]' },
  RESERVED: { bar: 'bg-[#9a5b10]', cardBg: 'bg-[#fef7ec]/65 hover:bg-[#fef7ec]', border: 'border-[#f3d9a8]' },
  LEASED: { bar: 'bg-[#245ce5]', cardBg: 'bg-[#e4eeff]/55 hover:bg-[#e4eeff]/85', border: 'border-[#bfd6ff]' },
  EXPIRED: { bar: 'bg-[#a43e42]', cardBg: 'bg-[#fff6f5]/75 hover:bg-[#fff6f5]', border: 'border-[#f3c9cb]' },
};

function PropertyContent() {
  const { profile, hasPermission } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const urlMode = searchParams.get('mode') || '';
  const [businessType, setBusinessType] = useState<string>(urlMode);
  useEffect(() => {
    setBusinessType(urlMode);
  }, [urlMode]);

  const [leaseState, setLeaseState] = useState<string>('');
  const [opFilter, setOpFilter] = useState<'ALL' | 'FROZEN' | 'DIRTY' | 'CONFIG'>('ALL');
  const [storeFilter, setStoreFilter] = useState<string>('');
  const [keyword, setKeyword] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [selectedRoom, setSelectedRoom] = useState<RoomRow | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Column visibility preferences synced with /api/v1/views/:viewCode
  const viewCode = `ROOM_${businessType || 'ALL'}`;
  const [columns, setColumns] = useState(DEFAULT_COLUMNS);
  const [columnModalOpen, setColumnModalOpen] = useState(false);

  const { data: savedViews } = useQuery({
    queryKey: ['views', profile?.companyId, viewCode],
    enabled: Boolean(profile),
    queryFn: async () =>
      (await apiRequest<{ id: string; isDefault: boolean; columnConfig: typeof DEFAULT_COLUMNS }[]>(`/api/v1/views/${viewCode}`)).data,
  });

  useEffect(() => {
    const def = savedViews?.find((v) => v.isDefault) || savedViews?.[0];
    if (def && Array.isArray(def.columnConfig) && def.columnConfig.length > 0) {
      setColumns(def.columnConfig);
    } else {
      setColumns(DEFAULT_COLUMNS);
    }
  }, [savedViews]);

  // Modals: New Housing, Quick Contract, Quick Bill, Quick Checkout
  const [createHousingOpen, setCreateHousingOpen] = useState(false);
  const [housingForm, setHousingForm] = useState({
    storeId: '',
    communityId: '',
    businessType: 'WHOLE' as 'CENTRALIZED' | 'WHOLE' | 'JOINT',
    houseCode: `FY-${Date.now().toString().slice(-5)}`,
    doorNumber: '1001室',
    roomCount: 1,
    defaultPricingAmount: '3600.00',
    ownerFloorPrice: '2800.00',
  });

  const [contractModalRoom, setContractModalRoom] = useState<RoomRow | null>(null);
  const [contractForm, setContractForm] = useState({
    counterpartyName: '张新签（示例）',
    counterpartyPhone: '13988887777',
    contractStart: new Date().toISOString().slice(0, 10),
    contractEnd: `${new Date().getFullYear() + 1}${new Date().toISOString().slice(4, 10)}`,
    rentPrice: '2800.00',
    depositMoney: '2800.00',
  });

  const [billModalRoom, setBillModalRoom] = useState<RoomRow | null>(null);
  const [billForm, setBillForm] = useState({
    counterpartyName: '',
    amount: '200.00',
    remark: '水电杂费快速记账',
  });

  const [checkoutRoom, setCheckoutRoom] = useState<RoomRow | null>(null);
  const [checkoutDate, setCheckoutDate] = useState(new Date().toISOString().slice(0, 10));

  const queryParams = new URLSearchParams({ pageSize: '100' });
  if (businessType) queryParams.set('businessType', businessType);
  if (leaseState) queryParams.set('leaseState', leaseState);
  if (storeFilter) queryParams.set('storeId', storeFilter);
  if (keyword.trim()) queryParams.set('keyword', keyword.trim());

  const statsParams = new URLSearchParams();
  if (businessType) statsParams.set('businessType', businessType);
  if (storeFilter) statsParams.set('storeId', storeFilter);

  const { data: roomsRaw, isLoading } = useQuery({
    queryKey: ['rooms', profile?.companyId, businessType, leaseState, storeFilter, keyword],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<RoomRow[]>(`/api/v1/rooms?${queryParams.toString()}`)).data,
  });

  const rooms = useMemo(() => {
    const base = roomsRaw || [];
    if (opFilter === 'FROZEN') return base.filter((r) => r.isFrozen);
    if (opFilter === 'DIRTY') return base.filter((r) => r.isDirty);
    if (opFilter === 'CONFIG') return base.filter((r) => r.isConfiguring);
    return base;
  }, [roomsRaw, opFilter]);

  // Keep selectedRoom fresh after mutations
  useEffect(() => {
    if (selectedRoom && roomsRaw) {
      const fresh = roomsRaw.find((r) => r.id === selectedRoom.id);
      if (fresh) setSelectedRoom(fresh);
    }
  }, [roomsRaw, selectedRoom]);

  const groupedHousings = useMemo(() => {
    const groups = new Map<
      string,
      { housingId: string; title: string; subtitle: string; businessType: string; rooms: RoomRow[] }
    >();
    for (const r of rooms) {
      const existing = groups.get(r.housingId);
      if (existing) {
        existing.rooms.push(r);
      } else {
        groups.set(r.housingId, {
          housingId: r.housingId,
          title: `${r.communityName || '未命名小区'} · ${r.doorNumber || ''}`,
          subtitle: `${r.storeName || ''} · ${r.houseCode} · ${BUSINESS_TYPE_LABELS[r.businessType] || r.businessType}`,
          businessType: r.businessType,
          rooms: [r],
        });
      }
    }
    return Array.from(groups.values());
  }, [rooms]);

  const { data: stats } = useQuery({
    queryKey: ['room-stats', profile?.companyId, businessType, storeFilter],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<RoomStats>(`/api/v1/rooms/statistics?${statsParams.toString()}`)).data,
  });

  const canManageOrg = hasPermission(AUTH_CODES.SYSTEM_ORG_MANAGE);
  const { data: stores } = useQuery({
    queryKey: ['stores', profile?.companyId],
    enabled: Boolean(profile && canManageOrg),
    queryFn: async () => (await apiRequest<{ id: string; storeName: string }[]>('/api/v1/org/stores')).data,
  });

  const { data: communities } = useQuery({
    queryKey: ['communities', profile?.companyId],
    enabled: Boolean(profile && createHousingOpen),
    queryFn: async () =>
      (await apiRequest<{ id: string; communityName: string }[]>('/api/v1/properties/communities')).data,
  });

  const { data: feeSubjects } = useQuery({
    queryKey: ['fee-subjects', profile?.companyId],
    enabled: Boolean(profile && billModalRoom),
    queryFn: async () =>
      (await apiRequest<{ id: string; groupCode: string; subjectCode: string; subjectName: string }[]>('/api/v1/finance/fee-subjects')).data,
  });

  // Lookup active contract for checkout from room drawer
  const { data: tenantContracts } = useQuery({
    queryKey: ['room-active-contract', profile?.companyId, checkoutRoom?.id],
    enabled: Boolean(profile && checkoutRoom),
    queryFn: async () =>
      (
        await apiRequest<{ id: string; contractNo: string; version: number; counterpartyNameSnapshot: string; propertyAddressSnapshot: string; roomNumberSnapshot: string | null }[]>(
          '/api/v1/contracts?rentType=TENANT_RECEIVABLE&pageSize=100',
        )
      ).data,
  });

  const matchedContract = useMemo(() => {
    if (!checkoutRoom || !tenantContracts) return null;
    return (
      tenantContracts.find(
        (c) => c.roomNumberSnapshot === checkoutRoom.roomNumber && c.propertyAddressSnapshot.includes(checkoutRoom.communityName || ''),
      ) || tenantContracts[0] || null
    );
  }, [checkoutRoom, tenantContracts]);

  const { data: checkoutPreview } = useQuery({
    queryKey: ['room-checkout-preview', matchedContract?.id, checkoutDate],
    enabled: Boolean(checkoutRoom && matchedContract),
    queryFn: async () =>
      (
        await apiRequest<{
          depositHeld: string;
          proratedRentAmount: string;
          unpaidBillsTotal: string;
          netRefundOrCollect: string;
        }>(`/api/v1/contracts/${matchedContract!.id}/checkout-preview?actualCheckoutDate=${checkoutDate}`)
      ).data,
  });

  const refreshRooms = async () => {
    await queryClient.invalidateQueries({ queryKey: ['rooms'] });
    await queryClient.invalidateQueries({ queryKey: ['room-stats'] });
  };

  const handleModeSelect = (nextMode: string) => {
    setBusinessType(nextMode);
    router.replace(nextMode ? `/property?mode=${nextMode}` : '/property');
  };

  const toggleFlag = async (room: RoomRow, field: 'isDirty' | 'isConfiguring' | 'isFrozen') => {
    setActionError(null);
    setStatusNotice(null);
    try {
      await apiRequest(`/api/v1/rooms/${room.id}/operational-flags`, {
        method: 'POST',
        body: { [field]: !room[field], version: room.version },
      });
      await refreshRooms();
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  const saveColumnsPreference = async () => {
    const existing = savedViews?.[0];
    if (existing) {
      await apiRequest(`/api/v1/views/${viewCode}/${existing.id}`, {
        method: 'PUT',
        body: { scope: 'PERSONAL', viewName: '默认房态列', isDefault: true, rowHeight: 'DEFAULT', filterConfig: {}, columnConfig: columns },
      });
    } else {
      await apiRequest(`/api/v1/views/${viewCode}`, {
        method: 'POST',
        body: { scope: 'PERSONAL', viewName: '默认房态列', isDefault: true, rowHeight: 'DEFAULT', filterConfig: {}, columnConfig: columns },
      });
    }
    setColumnModalOpen(false);
    setStatusNotice('已保存个人列显示配置');
    await queryClient.invalidateQueries({ queryKey: ['views'] });
  };

  const handleCreateHousing = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    try {
      await apiRequest('/api/v1/housings', {
        method: 'POST',
        body: {
          ...housingForm,
          storeId: housingForm.storeId || stores?.[0]?.id || profile?.storeId,
          communityId: housingForm.communityId || communities?.[0]?.id,
          roomCount: Number(housingForm.roomCount),
        },
      });
      setCreateHousingOpen(false);
      setStatusNotice('已录入新房源并更新配额账本');
      await refreshRooms();
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  const handleQuickContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contractModalRoom) return;
    setActionError(null);
    try {
      await apiRequest('/api/v1/contracts', {
        method: 'POST',
        withIdempotency: true,
        body: {
          rentType: 'TENANT_RECEIVABLE',
          businessType: contractModalRoom.businessType,
          housingId: contractModalRoom.housingId,
          roomId: contractModalRoom.id,
          counterpartyName: contractForm.counterpartyName,
          counterpartyPhone: contractForm.counterpartyPhone,
          contractStart: contractForm.contractStart,
          contractEnd: contractForm.contractEnd,
          rentPrice: contractForm.rentPrice,
          depositMoney: contractForm.depositMoney,
        },
      });
      setContractModalRoom(null);
      setSelectedRoom(null);
      setStatusNotice('已为该房间生成租客合同及首期账单，请前往合同中心或审批中心继续签署');
      await refreshRooms();
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  const handleQuickBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billModalRoom) return;
    const subj = feeSubjects?.find((s) => s.groupCode === '104' || s.subjectCode === 'electricity_fee') || feeSubjects?.[0];
    if (!subj) return;
    setActionError(null);
    try {
      await apiRequest('/api/v1/finance/bills', {
        method: 'POST',
        withIdempotency: true,
        body: {
          storeId: billModalRoom.storeId,
          housingId: billModalRoom.housingId,
          roomId: billModalRoom.id,
          tradeDirection: 'RECEIVABLE',
          sourceType: 'MANUAL_ENTRY',
          counterpartyType: 'TENANT',
          counterpartyName: billForm.counterpartyName || billModalRoom.activeTenantNameMasked || '房间账单对象',
          tradeDate: new Date().toISOString().slice(0, 10),
          items: [
            {
              feeSubjectId: subj.id,
              itemTradeDate: new Date().toISOString().slice(0, 10),
              amount: billForm.amount,
              costBearingParty: 'TENANT',
              remark: billForm.remark,
            },
          ],
        },
      });
      setBillModalRoom(null);
      setStatusNotice('已为房间生成快速应收账单');
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  const handleConfirmRoomCheckout = async () => {
    if (!matchedContract) return;
    setActionError(null);
    try {
      await apiRequest(`/api/v1/contracts/${matchedContract.id}/checkout`, {
        method: 'POST',
        withIdempotency: true,
        body: {
          actualCheckoutDate: checkoutDate,
          checkoutTypeCode: 'normal_expire',
          refundAccountName: matchedContract.counterpartyNameSnapshot,
          version: matchedContract.version,
        },
      });
      setCheckoutRoom(null);
      setSelectedRoom(null);
      setStatusNotice('已完成退房结算并释放房间为空置脏房状态');
      await refreshRooms();
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  const colVisible = (key: string) => columns.find((c) => c.key === key)?.visible !== false;

  return (
    <AppShell>
      <div className="space-y-4">
        {/* Header Card */}
        <div className="mw-card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <h1 className="text-[19px] font-semibold text-[#191b2e]">统一多业态房态看板</h1>
            <p className="mt-0.5 text-[12px] text-[#647189]">
              全房通运营房态交互 × MengineWork 视觉规范 · 点击任意房间卡片可直接发起签约、退房、快速记账或切换房态
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setColumnModalOpen(true)}
              className="mw-btn-secondary inline-flex h-[36px] items-center gap-1.5 px-3 text-[12px] font-medium"
            >
              <Columns3 className="h-3.5 w-3.5" />
              列配置
            </button>
            {hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE) && (
              <button
                type="button"
                onClick={() => setCreateHousingOpen(true)}
                className="mw-btn-primary inline-flex h-[36px] items-center gap-1.5 px-3.5 text-[13px] font-medium"
              >
                <Plus className="h-4 w-4" />
                录入新房源
              </button>
            )}
          </div>
        </div>

        {/* Clickable QFT KPI Filter Strip */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-[repeat(7,minmax(0,1fr))_1.5fr]">
          {[
            { label: '可见总数', val: stats?.totalRooms ?? 0, active: !leaseState && opFilter === 'ALL', onClick: () => { setLeaseState(''); setOpFilter('ALL'); } },
            { label: '空置可租', val: stats?.vacantRooms ?? 0, active: leaseState === 'VACANT', dot: 'bg-[#216c54]', onClick: () => { setLeaseState('VACANT'); setOpFilter('ALL'); } },
            { label: '已定房源', val: stats?.reservedRooms ?? 0, active: leaseState === 'RESERVED', dot: 'bg-[#9a5b10]', onClick: () => { setLeaseState('RESERVED'); setOpFilter('ALL'); } },
            { label: '在租中', val: stats?.leasedRooms ?? 0, active: leaseState === 'LEASED', dot: 'bg-[#245ce5]', onClick: () => { setLeaseState('LEASED'); setOpFilter('ALL'); } },
            { label: '合同到期', val: stats?.expiredRooms ?? 0, active: leaseState === 'EXPIRED', dot: 'bg-[#a43e42]', onClick: () => { setLeaseState('EXPIRED'); setOpFilter('ALL'); } },
            { label: '冻结管控', val: stats?.frozenRooms ?? 0, active: opFilter === 'FROZEN', onClick: () => { setLeaseState(''); setOpFilter(opFilter === 'FROZEN' ? 'ALL' : 'FROZEN'); } },
            { label: '脏房待洁', val: stats?.dirtyRooms ?? 0, active: opFilter === 'DIRTY', onClick: () => { setLeaseState(''); setOpFilter(opFilter === 'DIRTY' ? 'ALL' : 'DIRTY'); } },
            { label: '月租盘口', val: `¥${stats?.expectedMonthlyRentTotal ?? '0.00'}`, active: false, onClick: () => {} },
          ].map((k) => (
            <button
              key={k.label}
              type="button"
              onClick={k.onClick}
              className={`rounded-[12px] border px-3 py-2.5 text-left transition ${
                k.active
                  ? 'border-[#245ce5]/50 bg-[#e4eeff]/75 shadow-[0_2px_10px_rgba(36,92,229,0.08)]'
                  : 'border-[#dce4ec] bg-white hover:border-[#3a7af0]/40'
              }`}
            >
              <div className="flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-[#647189]">
                {k.dot && <span className={`h-2 w-2 shrink-0 rounded-full ${k.dot}`} />}
                {k.label}
              </div>
              <div className="mt-1 whitespace-nowrap text-[15px] font-semibold text-[#191b2e] tabular-nums">{k.val}</div>
            </button>
          ))}
        </div>

        {/* Unified Toolbar: Mode Tabs + Status Filter + Search + Grid/Table View Switcher */}
        <div className="mw-card flex flex-wrap items-center justify-between gap-3 p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-[10px] border border-[#dce4ec] bg-[#f3f6fa] p-0.5 text-[12px] font-medium">
              {[
                { code: '', label: '全部业态' },
                { code: 'JOINT', label: '合租' },
                { code: 'WHOLE', label: '整租' },
                { code: 'CENTRALIZED', label: '集中式' },
              ].map((t) => (
                <button
                  key={t.code}
                  type="button"
                  onClick={() => handleModeSelect(t.code)}
                  className={`rounded-[8px] px-3 py-1.5 transition ${
                    businessType === t.code ? 'bg-white text-[#245ce5] shadow-xs font-semibold' : 'text-[#526077] hover:text-[#191b2e]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {canManageOrg && stores && (
              <select
                value={storeFilter}
                onChange={(e) => setStoreFilter(e.target.value)}
                className="h-[34px] rounded-[8px] border border-[#dce4ec] bg-white px-2.5 text-[12px] text-[#293746]"
              >
                <option value="">全部可见门店</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.storeName}
                  </option>
                ))}
              </select>
            )}

            <div className="relative min-w-[210px]">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#8b8fa3]" />
              <input
                type="text"
                placeholder="搜房源编号 / 小区 / 门牌房号"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                className="h-[34px] w-full rounded-[8px] border border-[#dce4ec] bg-[#fbfcfe] pl-8 pr-3 text-[12px] text-[#191b2e] focus:border-[#245ce5] focus:outline-none"
              />
            </div>
          </div>

          {/* Grid vs High-Density Table Switcher */}
          <div className="flex rounded-[10px] border border-[#dce4ec] bg-[#f3f6fa] p-0.5 text-[12px] font-medium">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 whitespace-nowrap ${
                viewMode === 'grid' ? 'bg-white text-[#245ce5] shadow-xs font-semibold' : 'text-[#526077]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              房态图
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 whitespace-nowrap ${
                viewMode === 'table' ? 'bg-white text-[#245ce5] shadow-xs font-semibold' : 'text-[#526077]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              列表模式
            </button>
          </div>
        </div>

        {actionError && (
          <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">
            {actionError}
          </div>
        )}
        {statusNotice && (
          <div className="rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">
            {statusNotice}
          </div>
        )}

        {/* VIEW 1: QFT COLOR-CODED ROOM GRID BOARD */}
        {viewMode === 'grid' && (
          <div className="space-y-4">
            {isLoading && <div className="mw-card p-10 text-center text-[13px] text-[#8b8fa3]">正在加载房态图...</div>}
            {!isLoading && groupedHousings.length === 0 && (
              <div className="mw-card p-10 text-center text-[13px] text-[#8b8fa3]">当前筛选条件与数据范围下暂无可见房源</div>
            )}
            {groupedHousings.map((hg) => (
              <div key={hg.housingId} className="mw-card overflow-hidden p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#f3f6fa] pb-2.5">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-[#245ce5]" />
                    <span className="text-[14px] font-semibold text-[#191b2e]">{hg.title}</span>
                    <span className="text-[12px] text-[#8b8fa3]">{hg.subtitle}</span>
                  </div>
                  <div className="text-[11px] text-[#647189] tabular-nums">
                    共 {hg.rooms.length} 间 · 可租 {hg.rooms.filter((r) => r.leaseState === 'VACANT' && !r.isFrozen).length} 间
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {hg.rooms.map((r) => {
                    const accent = CARD_ACCENT_STYLES[r.leaseState];
                    const badge = ROOM_LEASE_BADGES[r.leaseState];
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setSelectedRoom(r)}
                        className={`group relative flex h-full flex-col overflow-hidden rounded-[12px] border text-left transition ${accent.border} ${accent.cardBg} ${
                          selectedRoom?.id === r.id ? 'ring-2 ring-[#245ce5]' : ''
                        }`}
                      >
                        <div className={`h-1 w-full shrink-0 ${r.isFrozen ? 'bg-[#a43e42]' : accent.bar}`} />
                        <div className="flex flex-1 flex-col justify-between p-3.5">
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[14px] font-semibold text-[#191b2e]">{r.roomNumber}</span>
                              <span className={badge.className}>{badge.label}</span>
                            </div>

                            <div className="mt-2 flex items-baseline justify-between">
                              <span className="font-mono text-[15px] font-semibold text-[#191b2e] tabular-nums">
                                ¥{r.pricingAmount}
                                <span className="text-[11px] font-normal text-[#8b8fa3]">/月</span>
                              </span>
                              {r.ownerFloorPrice !== null ? (
                                <span className="text-[11px] text-[#647189] tabular-nums">底价 ¥{r.ownerFloorPrice}</span>
                              ) : (
                                <span className="inline-flex items-center gap-0.5 text-[11px] text-[#8b8fa3]">
                                  <EyeOff className="h-3 w-3" /> 底价脱敏
                                </span>
                              )}
                            </div>

                            <div className="mt-2 truncate text-[12px] text-[#4f5368]">
                              {r.activeTenantNameMasked
                                ? `租客：${r.activeTenantNameMasked} (${r.activeTenantPhoneMasked || ''})`
                                : r.leaseState === 'VACANT'
                                  ? `已空置 ${r.vacantDays} 天`
                                  : '点击查看房源详情与快捷动作'}
                            </div>
                          </div>

                          <div className="mt-2.5 flex min-h-[20px] flex-wrap items-center gap-1">
                            {r.isDirty && (
                              <span className="rounded bg-[#fef7ec] px-1.5 py-0.5 text-[10px] font-medium text-[#9a5b10]">
                                脏房
                              </span>
                            )}
                            {r.isConfiguring && (
                              <span className="rounded bg-[#f3f6fa] px-1.5 py-0.5 text-[10px] font-medium text-[#526077]">
                                配置中
                              </span>
                            )}
                            {r.isFrozen && (
                              <span className="rounded bg-[#fff6f5] px-1.5 py-0.5 text-[10px] font-medium text-[#a43e42]">
                                已冻结
                              </span>
                            )}
                            {r.treatCheckOut && (
                              <span className="rounded bg-[#fff6f5] px-1.5 py-0.5 text-[10px] font-medium text-[#a43e42]">
                                待退房
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* VIEW 2: HIGH-DENSITY TABLE VIEW (ZERO WRAP, FITS 1280PX DESKTOP) */}
        {viewMode === 'table' && (
          <div className="mw-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#dce4ec] bg-[#f8fbff] text-[12px] font-semibold text-[#596b7d]">
                <tr>
                  {colVisible('address') && <th className="whitespace-nowrap px-2.5 py-2.5">房源 / 门牌</th>}
                  {colVisible('businessType') && <th className="whitespace-nowrap px-2.5 py-2.5">业态</th>}
                  {colVisible('leaseState') && <th className="whitespace-nowrap px-2.5 py-2.5">状态</th>}
                  {colVisible('pricingAmount') && <th className="whitespace-nowrap px-2.5 py-2.5">挂牌月租</th>}
                  {colVisible('ownerFloorPrice') && <th className="whitespace-nowrap px-2.5 py-2.5">收房底价</th>}
                  {colVisible('tenant') && <th className="whitespace-nowrap px-2.5 py-2.5">在租租客</th>}
                  {colVisible('flags') && <th className="whitespace-nowrap px-2.5 py-2.5">房态标签</th>}
                  <th className="whitespace-nowrap px-2.5 py-2.5">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3f6fa]">
                {rooms.map((r) => {
                  const badge = ROOM_LEASE_BADGES[r.leaseState];
                  return (
                    <tr key={r.id} className="hover:bg-[#f8fbff]">
                      {colVisible('address') && (
                        <td className="px-2.5 py-2.5">
                          <div className="font-medium text-[#191b2e]">
                            {r.communityName} · {r.doorNumber} · {r.roomNumber}
                          </div>
                          <div className="text-[11px] text-[#8b8fa3]">
                            {r.storeName} · {r.houseCode}
                          </div>
                        </td>
                      )}
                      {colVisible('businessType') && (
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-[12px] text-[#4f5368]">
                          {BUSINESS_TYPE_LABELS[r.businessType] || r.businessType}
                        </td>
                      )}
                      {colVisible('leaseState') && (
                        <td className="whitespace-nowrap px-2.5 py-2.5">
                          <span className={badge.className}>{badge.label}</span>
                        </td>
                      )}
                      {colVisible('pricingAmount') && (
                        <td className="whitespace-nowrap px-2.5 py-2.5 font-mono font-medium text-[#191b2e] tabular-nums">
                          ¥{r.pricingAmount}
                        </td>
                      )}
                      {colVisible('ownerFloorPrice') && (
                        <td className="whitespace-nowrap px-2.5 py-2.5">
                          {r.ownerFloorPrice !== null ? (
                            <span className="font-mono text-[#4f5368] tabular-nums">¥{r.ownerFloorPrice}</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#dce4ec] bg-[#f3f6fa] px-2 py-0.5 text-[11px] text-[#647189]">
                              <EyeOff className="h-3 w-3" /> 无权查看
                            </span>
                          )}
                        </td>
                      )}
                      {colVisible('tenant') && (
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-[12px] text-[#4f5368]">
                          {r.activeTenantNameMasked ? (
                            <span>
                              {r.activeTenantNameMasked} · {r.activeTenantPhoneMasked}
                            </span>
                          ) : (
                            <span className="text-[#8b8fa3]">—</span>
                          )}
                        </td>
                      )}
                      {colVisible('flags') && (
                        <td className="whitespace-nowrap px-2.5 py-2.5">
                          <div className="flex flex-nowrap gap-1">
                            <button
                              type="button"
                              onClick={() => void toggleFlag(r, 'isDirty')}
                              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] ${
                                r.isDirty ? 'border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]' : 'border-[#dce4ec] text-[#8b8fa3]'
                              }`}
                            >
                              <Sparkles className="h-3 w-3" /> {r.isDirty ? '脏房' : '洁净'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void toggleFlag(r, 'isConfiguring')}
                              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] ${
                                r.isConfiguring ? 'border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]' : 'border-[#dce4ec] text-[#8b8fa3]'
                              }`}
                            >
                              <Wrench className="h-3 w-3" /> {r.isConfiguring ? '配置中' : '已配'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void toggleFlag(r, 'isFrozen')}
                              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] ${
                                r.isFrozen ? 'border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]' : 'border-[#dce4ec] text-[#8b8fa3]'
                              }`}
                            >
                              <Lock className="h-3 w-3" /> {r.isFrozen ? '冻结' : '正常'}
                            </button>
                          </div>
                        </td>
                      )}
                      <td className="whitespace-nowrap px-2.5 py-2.5">
                        <button
                          type="button"
                          onClick={() => setSelectedRoom(r)}
                          className="mw-btn-secondary whitespace-nowrap px-2 py-1 text-[12px] font-medium text-[#245ce5]"
                        >
                          操作
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* RIGHT-SIDE QFT ROOM OPERATION DRAWER */}
        {selectedRoom && (
          <div className="fixed inset-0 z-40 flex justify-end bg-[#191b2e]/20 backdrop-blur-[1px]">
            <div className="flex h-full w-full max-w-md flex-col border-l border-[#dce4ec] bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#dce4ec] px-5 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-[16px] font-semibold text-[#191b2e]">
                      {selectedRoom.communityName} · {selectedRoom.doorNumber} · {selectedRoom.roomNumber}
                    </h3>
                    <span className={ROOM_LEASE_BADGES[selectedRoom.leaseState].className}>
                      {ROOM_LEASE_BADGES[selectedRoom.leaseState].label}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[12px] text-[#8b8fa3]">
                    {selectedRoom.storeName} · {selectedRoom.houseCode} · {BUSINESS_TYPE_LABELS[selectedRoom.businessType]}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRoom(null)}
                  className="rounded-lg p-1.5 text-[#8b8fa3] hover:bg-[#f3f6fa]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto p-5 text-[13px]">
                <div className="grid grid-cols-2 gap-3 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-4">
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">对外挂牌价</div>
                    <div className="mt-0.5 font-mono text-[16px] font-semibold text-[#191b2e]">
                      ¥{selectedRoom.pricingAmount}/月
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">收房底价</div>
                    <div className="mt-0.5 font-mono text-[15px] font-medium text-[#4f5368]">
                      {selectedRoom.ownerFloorPrice !== null ? `¥${selectedRoom.ownerFloorPrice}/月` : '无权查看'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">在租人</div>
                    <div className="mt-0.5 text-[#191b2e]">{selectedRoom.activeTenantNameMasked || '—'}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">空置天数</div>
                    <div className="mt-0.5 tabular-nums text-[#191b2e]">{selectedRoom.vacantDays} 天</div>
                  </div>
                </div>

                {/* QFT State-Driven AvailableActions */}
                <div>
                  <div className="mb-2 text-[12px] font-semibold text-[#4f5368]">全房通快捷业务动作（按当前状态与权限裁决）</div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {selectedRoom.availableActions.includes('register_tenant') && (
                      <button
                        type="button"
                        onClick={() => {
                          setContractForm({
                            ...contractForm,
                            rentPrice: selectedRoom.pricingAmount,
                            depositMoney: selectedRoom.pricingAmount,
                          });
                          setContractModalRoom(selectedRoom);
                        }}
                        className="mw-btn-primary inline-flex items-center justify-center gap-1.5 py-2.5 text-[13px] font-medium"
                      >
                        <FilePlus2 className="h-4 w-4" />
                        登记租客签约
                      </button>
                    )}

                    {selectedRoom.availableActions.includes('checkout') && (
                      <button
                        type="button"
                        onClick={() => setCheckoutRoom(selectedRoom)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] py-2.5 text-[13px] font-medium text-[#a43e42] hover:bg-[#feeceb]"
                      >
                        <LogOut className="h-4 w-4" />
                        办理退房结算
                      </button>
                    )}

                    {selectedRoom.availableActions.includes('quick_bill') && (
                      <button
                        type="button"
                        onClick={() => {
                          setBillForm({
                            counterpartyName: selectedRoom.activeTenantNameMasked || '测试记账对象',
                            amount: '180.00',
                            remark: `${selectedRoom.houseCode}-${selectedRoom.roomNumber} 杂费记账`,
                          });
                          setBillModalRoom(selectedRoom);
                        }}
                        className="mw-btn-secondary inline-flex items-center justify-center gap-1.5 py-2.5 text-[13px] font-medium"
                      >
                        <Receipt className="h-4 w-4 text-[#245ce5]" />
                        快速记账
                      </button>
                    )}
                  </div>
                </div>

                {/* Orthogonal Control Flags */}
                <div>
                  <div className="mb-2 text-[12px] font-semibold text-[#4f5368]">房态控制标切换（乐观锁并发校验）</div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void toggleFlag(selectedRoom, 'isDirty')}
                      className={`rounded-lg border px-3 py-1.5 text-[12px] font-medium ${
                        selectedRoom.isDirty ? 'border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]' : 'border-[#dce4ec] bg-white text-[#526077]'
                      }`}
                    >
                      {selectedRoom.isDirty ? '✓ 当前为脏房 (点击恢复洁净)' : '设为脏房'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleFlag(selectedRoom, 'isConfiguring')}
                      className={`rounded-lg border px-3 py-1.5 text-[12px] font-medium ${
                        selectedRoom.isConfiguring ? 'border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]' : 'border-[#dce4ec] bg-white text-[#526077]'
                      }`}
                    >
                      {selectedRoom.isConfiguring ? '✓ 当前配置中 (点击完成)' : '设为配置中'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleFlag(selectedRoom, 'isFrozen')}
                      className={`rounded-lg border px-3 py-1.5 text-[12px] font-medium ${
                        selectedRoom.isFrozen ? 'border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]' : 'border-[#dce4ec] bg-white text-[#526077]'
                      }`}
                    >
                      {selectedRoom.isFrozen ? '✓ 已冻结锁定 (点击解冻)' : '冻结房源'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Column Config Modal (UserViewPreference) */}
        {columnModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/30 p-4">
            <div className="w-full max-w-sm space-y-4 rounded-[18px] bg-white p-5 shadow-xl">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">列表自定义列显示 ({viewCode})</h3>
              <div className="space-y-2">
                {columns.map((col, idx) => (
                  <label key={col.key} className="flex items-center justify-between rounded-lg border border-[#dce4ec] px-3 py-2 text-[13px]">
                    <span>{col.label}</span>
                    <input
                      type="checkbox"
                      checked={col.visible}
                      onChange={(e) => {
                        const next = [...columns];
                        next[idx] = { ...col, visible: e.target.checked };
                        setColumns(next);
                      }}
                    />
                  </label>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setColumnModalOpen(false)} className="mw-btn-secondary px-3 py-1.5 text-[12px]">
                  取消
                </button>
                <button type="button" onClick={() => void saveColumnsPreference()} className="mw-btn-primary px-3.5 py-1.5 text-[12px]">
                  保存列配置
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Create Housing Modal */}
        {createHousingOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreateHousing(e)} className="w-full max-w-md space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">录入新房源（自动扣减 ROOM_COUNT 配额）</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">业态模式</label>
                  <select
                    value={housingForm.businessType}
                    onChange={(e) =>
                      setHousingForm({ ...housingForm, businessType: e.target.value as 'CENTRALIZED' | 'WHOLE' | 'JOINT' })
                    }
                    className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]"
                  >
                    <option value="WHOLE">整租</option>
                    <option value="JOINT">合租</option>
                    <option value="CENTRALIZED">集中式</option>
                  </select>
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">所属门店</label>
                  <select
                    value={housingForm.storeId || stores?.[0]?.id || profile?.storeId || ''}
                    onChange={(e) => setHousingForm({ ...housingForm, storeId: e.target.value })}
                    className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]"
                  >
                    {stores?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.storeName}
                      </option>
                    )) ?? <option value={profile?.storeId}>当前门店</option>}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">所属小区 / 项目</label>
                <select
                  value={housingForm.communityId || communities?.[0]?.id || ''}
                  onChange={(e) => setHousingForm({ ...housingForm, communityId: e.target.value })}
                  className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]"
                >
                  {communities?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.communityName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">房源编号</label>
                  <input required value={housingForm.houseCode} onChange={(e) => setHousingForm({ ...housingForm, houseCode: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">门牌号</label>
                  <input required value={housingForm.doorNumber} onChange={(e) => setHousingForm({ ...housingForm, doorNumber: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">间数</label>
                  <input type="number" min={1} max={20} value={housingForm.roomCount} onChange={(e) => setHousingForm({ ...housingForm, roomCount: Number(e.target.value) })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">挂牌月租</label>
                  <input required value={housingForm.defaultPricingAmount} onChange={(e) => setHousingForm({ ...housingForm, defaultPricingAmount: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px] font-mono" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">收房底价</label>
                  <input required value={housingForm.ownerFloorPrice} onChange={(e) => setHousingForm({ ...housingForm, ownerFloorPrice: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px] font-mono" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateHousingOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                  取消
                </button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">
                  确认录房
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Quick Contract Modal from Room */}
        {contractModalRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleQuickContract(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">
                登记租客签约 — {contractModalRoom.houseCode} · {contractModalRoom.roomNumber}
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">租客姓名</label>
                  <input required value={contractForm.counterpartyName} onChange={(e) => setContractForm({ ...contractForm, counterpartyName: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">租客手机</label>
                  <input required value={contractForm.counterpartyPhone} onChange={(e) => setContractForm({ ...contractForm, counterpartyPhone: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">起租日</label>
                  <input type="date" required value={contractForm.contractStart} onChange={(e) => setContractForm({ ...contractForm, contractStart: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">到期日</label>
                  <input type="date" required value={contractForm.contractEnd} onChange={(e) => setContractForm({ ...contractForm, contractEnd: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">月租 (元)</label>
                  <input required value={contractForm.rentPrice} onChange={(e) => setContractForm({ ...contractForm, rentPrice: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px] font-mono" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">押金 (元)</label>
                  <input required value={contractForm.depositMoney} onChange={(e) => setContractForm({ ...contractForm, depositMoney: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px] font-mono" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setContractModalRoom(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                  取消
                </button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">
                  提交生成合同与账单
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Quick Bill Modal from Room */}
        {billModalRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleQuickBill(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">
                快速做账 — {billModalRoom.houseCode} · {billModalRoom.roomNumber}
              </h3>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">收费对象</label>
                <input required value={billForm.counterpartyName} onChange={(e) => setBillForm({ ...billForm, counterpartyName: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">应收金额 (元)</label>
                <input required value={billForm.amount} onChange={(e) => setBillForm({ ...billForm, amount: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px] font-mono" />
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">摘要备注</label>
                <input required value={billForm.remark} onChange={(e) => setBillForm({ ...billForm, remark: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setBillModalRoom(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                  取消
                </button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">
                  确认入账
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Quick Checkout Modal from Room */}
        {checkoutRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <div className="w-full max-w-md space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">
                办理退房结算 — {checkoutRoom.houseCode} · {checkoutRoom.roomNumber}
              </h3>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">实际退房日</label>
                <input type="date" value={checkoutDate} onChange={(e) => setCheckoutDate(e.target.value)} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              {checkoutPreview && (
                <div className="space-y-1.5 rounded-[12px] bg-[#f8fbff] p-4 text-[13px] border border-[#dce4ec]">
                  <div className="flex justify-between">
                    <span className="text-[#647189]">已持押金</span>
                    <span className="font-mono">¥{checkoutPreview.depositHeld}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#647189]">折算租金</span>
                    <span className="font-mono">-¥{checkoutPreview.proratedRentAmount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#647189]">未结账单</span>
                    <span className="font-mono">-¥{checkoutPreview.unpaidBillsTotal}</span>
                  </div>
                  <div className="flex justify-between border-t border-[#dce4ec] pt-2 font-semibold">
                    <span>最终净退/应收</span>
                    <span className="font-mono text-[#245ce5]">¥{checkoutPreview.netRefundOrCollect}</span>
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCheckoutRoom(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                  取消
                </button>
                <button
                  type="button"
                  disabled={!matchedContract}
                  onClick={() => void handleConfirmRoomCheckout()}
                  className="inline-flex items-center gap-1 rounded-[8px] bg-[#a43e42] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#8d3337] disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  确认退房平账
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function PropertyPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-[#647189]">正在加载房态看板...</div>}>
      <PropertyContent />
    </Suspense>
  );
}
