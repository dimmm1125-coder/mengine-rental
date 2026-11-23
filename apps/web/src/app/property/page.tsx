'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  BookmarkCheck,
  Building2,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  Columns3,
  Download,
  Edit3,
  EyeOff,
  FilePlus2,
  Gift,
  KeyRound,
  LayoutGrid,
  List,
  Lock,
  LogOut,
  PackageCheck,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import {
  ContractBillPreviewResponse,
  ContractBillPreviewStep,
  ContractCohabitantDraft,
  ContractExtrasFields,
  ContractMeterReadingsDraft,
} from '@/components/contract-bill-preview-panel';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';
import { apiRequest } from '@/lib/api';
import { exportToCsv } from '@/lib/csv-export';
import { normalizeMoneyInput } from '@/lib/format';
import {
  BUSINESS_TYPE_LABELS,
  IOT_DEVICE_TYPE_LABELS,
  IOT_METER_EVENT_LABELS,
  ONLINE_STATE_LABELS,
  ROOM_AUDIT_ACTION_LABELS,
  ROOM_LEASE_BADGES,
} from '@/lib/labels';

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
  wegArrearsDays?: number;
  availableActions: string[];
  _fieldPermissions: Record<string, boolean>;
  version: number;
}

interface RoomDetailData extends RoomRow {
  lowPriceAmount?: string | null;
  smartDevices?: Array<{
    id: string;
    deviceType: string;
    deviceSerialNo: string;
    brandName: string;
    onlineState: string;
    relayState: string | null;
    batteryPct: number | null;
    surplusQuantity: string | null;
    abnormalCode: string | null;
  }>;
  earnestSummary?: {
    billCount: number;
    totalAmount: string;
    settledAmount: string;
    latestCounterpartyName: string | null;
  };
  recentMeterRecords?: Array<{
    id: string;
    deviceId: string;
    deviceSerialNo: string;
    deviceName: string | null;
    deviceType: string;
    eventType: string;
    quantityDelta: string | null;
    readingAfter: string | null;
    amountYuan: string | null;
    operatorName: string | null;
    remark: string | null;
    createdAt: string;
  }>;
  recentAuditLogs?: Array<{
    id: string;
    actionCode: string;
    beforeState: Record<string, unknown> | null;
    afterState: Record<string, unknown> | null;
    deltaAmount: string | null;
    createdAt: string;
  }>;
}

interface RoomStats {
  totalRooms: number;
  vacantRooms: number;
  reservedRooms: number;
  leasedRooms: number;
  expiredRooms: number;
  frozenRooms: number;
  dirtyRooms: number;
  configuringRooms?: number;
  treatCheckoutRooms?: number;
  treatBarterRooms?: number;
  treatSubleaseRooms?: number;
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
  const prefillName = searchParams.get('prefillName') || '';
  const prefillPhone = searchParams.get('prefillPhone') || '';
  const [businessType, setBusinessType] = useState<string>(urlMode);
  useEffect(() => {
    setBusinessType(urlMode);
  }, [urlMode]);

  const [leaseState, setLeaseState] = useState<string>('');
  const [opFilter, setOpFilter] = useState<
    'ALL' | 'FROZEN' | 'DIRTY' | 'CONFIGURING' | 'TREAT_CHECKOUT' | 'TREAT_BARTER' | 'TREAT_SUBLEASE'
  >('ALL');
  const [storeFilter, setStoreFilter] = useState<string>('');
  const [keyword, setKeyword] = useState('');
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minVacantDays, setMinVacantDays] = useState('');
  const [onlyDirty, setOnlyDirty] = useState(false);
  const [onlyFrozen, setOnlyFrozen] = useState(false);
  const [onlyWegArrears, setOnlyWegArrears] = useState(false);
  const [selectedRoomIds, setSelectedRoomIds] = useState<string[]>([]);
  const [batchPriceOpen, setBatchPriceOpen] = useState(false);
  const [batchPriceForm, setBatchPriceForm] = useState<{ mode: 'FIXED' | 'DELTA_AMOUNT' | 'DELTA_PCT'; value: string }>({
    mode: 'DELTA_AMOUNT',
    value: '',
  });
  const [viewModeByMode, setViewModeByMode] = useState<Record<string, 'grid' | 'table'>>({
    JOINT: 'table',
    WHOLE: 'table',
    '': 'table',
    CENTRALIZED: 'grid',
  });
  const viewMode: 'grid' | 'table' = viewModeByMode[businessType] ?? (businessType === 'CENTRALIZED' ? 'grid' : 'table');
  const setViewMode = (next: 'grid' | 'table') =>
    setViewModeByMode((prev) => ({ ...prev, [businessType]: next }));
  const [selectedRoom, setSelectedRoom] = useState<RoomRow | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(
    prefillName ? `已从私海客源自动带入意向租客「${prefillName}」，点击任意空房即可一键签约或下定` : null,
  );

  // QFT Property View States
  const [subView, setSubView] = useState<'rooms' | 'landlords'>('rooms');
  const [drawerTab, setDrawerTab] = useState<'overview' | 'actions' | 'iot' | 'items' | 'logs'>('overview');
  const [collapsedHousingIds, setCollapsedHousingIds] = useState<string[]>([]);
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [batchMenuOpen, setBatchMenuOpen] = useState(false);
  const [roomActionMenu, setRoomActionMenu] = useState<{ room: RoomRow; x: number; y: number } | null>(null);
  const [customViews, setCustomViews] = useState<
    Array<{ id: string; name: string; leaseState: string; opFilter: string; businessType: string }>
  >([]);
  const [newViewName, setNewViewName] = useState('');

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
  const [modalError, setModalError] = useState<string | null>(null);
  const [deleteHousingTarget, setDeleteHousingTarget] = useState<{ housingId: string; title: string } | null>(null);
  const [deleteRoomTarget, setDeleteRoomTarget] = useState<RoomRow | null>(null);
  const [deletingTarget, setDeletingTarget] = useState(false);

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
  const [contractStep, setContractStep] = useState<1 | 2>(1);
  const [contractPreview, setContractPreview] = useState<ContractBillPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [submittingContract, setSubmittingContract] = useState(false);
  const [contractForm, setContractForm] = useState({
    contractType: 'STANDARD_ELECTRONIC' as 'STANDARD_ELECTRONIC' | 'PAPER_ARCHIVE',
    counterpartyName: prefillName || '',
    counterpartyPhone: prefillPhone || '',
    contractStart: new Date().toISOString().slice(0, 10),
    contractEnd: `${new Date().getFullYear() + 1}${new Date().toISOString().slice(4, 10)}`,
    rentPrice: '2800.00',
    depositMoney: '2800.00',
    paymentMethodCode: 'monthly',
    freeRentDays: 0,
    annualEscalationPct: 0,
    couponAmount: '0.00',
    applyEarnestDeduction: true,
    generateAllStageBills: true,
    cohabitants: [] as ContractCohabitantDraft[],
    meterReadings: { coldWater: '', hotWater: '', electricity: '', gas: '' } as ContractMeterReadingsDraft,
    remark: '',
    otherFees: [] as Array<{ feeSubjectId: string; amount: string; remark: string }>,
  });

  const [billModalRoom, setBillModalRoom] = useState<RoomRow | null>(null);
  const [billForm, setBillForm] = useState({
    counterpartyName: '',
    amount: '',
    remark: '',
  });

  const [checkoutRoom, setCheckoutRoom] = useState<RoomRow | null>(null);
  const [checkoutDate, setCheckoutDate] = useState(new Date().toISOString().slice(0, 10));
  const [checkoutTypeCode, setCheckoutTypeCode] = useState('normal_expire');
  const [checkoutAdjustments, setCheckoutAdjustments] = useState<Array<{ label: string; direction: 'DEDUCT' | 'REFUND'; amount: string }>>([]);
  const [checkoutStep, setCheckoutStep] = useState<1 | 2>(1);
  const [checkoutBank, setCheckoutBank] = useState({ accountName: '', bankName: '中国工商银行', accountNo: '' });

  // Additional QFT Room Drawer Modals
  const [depositModalRoom, setDepositModalRoom] = useState<RoomRow | null>(null);
  const [depositForm, setDepositForm] = useState({
    counterpartyName: prefillName || '',
    counterpartyPhone: prefillPhone || '',
    depositAmount: '',
    expectedMoveInDate: new Date().toISOString().slice(0, 10),
    remark: '',
  });

  const [refundDepositRoom, setRefundDepositRoom] = useState<RoomRow | null>(null);
  const [refundDepositForm, setRefundDepositForm] = useState({
    refundAmount: '',
    reason: '租客协商退定释放房源',
    refundAccountName: '',
    refundBankName: '中国工商银行',
    refundAccountNo: '',
  });

  const [renewModalRoom, setRenewModalRoom] = useState<RoomRow | null>(null);
  const [renewForm, setRenewForm] = useState({
    newContractEnd: `${new Date().getFullYear() + 1}${new Date().toISOString().slice(4, 10)}`,
    newRentPrice: '2800.00',
    newDepositMoney: '2800.00',
    paymentMethodCode: 'monthly',
    freeRentDays: 0,
  });

  const [extendModalRoom, setExtendModalRoom] = useState<RoomRow | null>(null);
  const [extendForm, setExtendForm] = useState({
    newContractEnd: `${new Date().getFullYear() + 1}${new Date().toISOString().slice(4, 10)}`,
    extendRentPrice: '2800.00',
    remark: '到期延住顺延',
  });

  const [couponModalRoom, setCouponModalRoom] = useState<RoomRow | null>(null);
  const [couponForm, setCouponForm] = useState({
    couponName: '',
    couponType: 'CASH' as 'CASH' | 'FIRST_MONTH',
    amount: '',
    reason: '',
  });

  const [editRoomTarget, setEditRoomTarget] = useState<RoomRow | null>(null);
  const [editRoomForm, setEditRoomForm] = useState({
    pricingAmount: '',
    lowPriceAmount: '',
  });

  const [addRoomHousing, setAddRoomHousing] = useState<{ housingId: string; title: string } | null>(null);
  const [addRoomForm, setAddRoomForm] = useState({
    roomNumber: 'D室',
    pricingAmount: '2500.00',
    floorNumber: 3,
  });

  const [deliveryModalRoom, setDeliveryModalRoom] = useState<RoomRow | null>(null);
  const [deliveryDraft, setDeliveryDraft] = useState<
    Array<{ itemCode: string; itemName: string; quantity: number; unitValue: string; condition: string; isVerified: boolean }>
  >([]);

  const [workOrderModal, setWorkOrderModal] = useState<{ room: RoomRow; kind: 'REPAIR' | 'CLEANING' } | null>(null);
  const [woForm, setWoForm] = useState({
    description: '',
    responsibility: 'COMPANY' as 'COMPANY' | 'TENANT' | 'LANDLORD' | 'THIRD_PARTY',
    directEnterRepair: true,
    collectCost: '0.00',
    partsCost: '0.00',
  });

  const [exchangeModalRoom, setExchangeModalRoom] = useState<RoomRow | null>(null);
  const [exchangeForm, setExchangeForm] = useState({
    targetRoomId: '',
    exchangeDate: new Date().toISOString().slice(0, 10),
    mode: 'RE_SIGN' as 'RE_SIGN' | 'ORIGINAL_TERMS',
    newRentPrice: '2800.00',
    newDepositMoney: '2800.00',
    paymentMethodCode: 'monthly',
    serviceFee: '0.00',
  });

  const [subleaseModalRoom, setSubleaseModalRoom] = useState<RoomRow | null>(null);
  const [subleaseForm, setSubleaseForm] = useState({
    subleaseDate: new Date().toISOString().slice(0, 10),
    markOnly: true,
    newTenantName: '',
    newTenantPhone: '',
  });

  const [billsModalRoom, setBillsModalRoom] = useState<RoomRow | null>(null);

  const queryParams = new URLSearchParams({ pageSize: '100' });
  if (businessType) queryParams.set('businessType', businessType);
  if (leaseState) queryParams.set('leaseState', leaseState);
  if (opFilter !== 'ALL') queryParams.set('subState', opFilter);
  if (storeFilter) queryParams.set('storeId', storeFilter);
  if (keyword.trim()) queryParams.set('keyword', keyword.trim());
  if (minPrice.trim()) queryParams.set('minPrice', minPrice.trim());
  if (maxPrice.trim()) queryParams.set('maxPrice', maxPrice.trim());
  if (minVacantDays.trim()) queryParams.set('minVacantDays', minVacantDays.trim());
  if (onlyDirty) queryParams.set('onlyDirty', 'true');
  if (onlyFrozen) queryParams.set('onlyFrozen', 'true');
  if (onlyWegArrears) queryParams.set('onlyWegArrears', 'true');

  const statsParams = new URLSearchParams();
  if (businessType) statsParams.set('businessType', businessType);
  if (storeFilter) statsParams.set('storeId', storeFilter);

  const { data: roomsRaw, isLoading } = useQuery({
    queryKey: [
      'rooms',
      profile?.companyId,
      businessType,
      leaseState,
      opFilter,
      storeFilter,
      keyword,
      minPrice,
      maxPrice,
      minVacantDays,
      onlyDirty,
      onlyFrozen,
      onlyWegArrears,
    ],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<RoomRow[]>(`/api/v1/rooms?${queryParams.toString()}`)).data,
  });

  const rooms = roomsRaw || [];

  const { data: roomDetail } = useQuery({
    queryKey: ['room-detail', selectedRoom?.id],
    enabled: Boolean(profile && selectedRoom),
    queryFn: async () => (await apiRequest<RoomDetailData>(`/api/v1/rooms/${selectedRoom!.id}`)).data,
  });

  const { data: rentalDefaultRules } = useQuery({
    queryKey: ['rental-default-rules', profile?.storeId],
    enabled: Boolean(profile && contractModalRoom),
    queryFn: async () =>
      (
        await apiRequest<Array<{ ruleKey: string; effectiveValue: Record<string, unknown> }>>(
          `/api/v1/rules/effective?ruleDomain=RENTAL_DEFAULT&scopeType=STORE&scopeId=${profile!.storeId}`,
        )
      ).data,
  });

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

  // Lookup active contract for drawer & inline card/row actions (checkout / exchange / sublease / renew / extend)
  const needsContract =
    Boolean(selectedRoom && (selectedRoom.leaseState === 'LEASED' || selectedRoom.leaseState === 'EXPIRED')) ||
    Boolean(checkoutRoom || renewModalRoom || extendModalRoom || exchangeModalRoom || subleaseModalRoom);
  const { data: tenantContracts } = useQuery({
    queryKey: ['room-active-contract', profile?.companyId, selectedRoom?.id, checkoutRoom?.id, renewModalRoom?.id],
    enabled: Boolean(profile && needsContract),
    queryFn: async () =>
      (
        await apiRequest<
          {
            id: string;
            contractNo: string;
            contractStatus: string;
            contractEnd: string;
            rentPrice: string;
            depositMoney: string;
            version: number;
            counterpartyNameSnapshot: string;
            propertyAddressSnapshot: string;
            roomNumberSnapshot: string | null;
          }[]
        >('/api/v1/contracts?rentType=TENANT_RECEIVABLE&pageSize=100')
      ).data,
  });

  const activeTargetRoom = checkoutRoom || renewModalRoom || extendModalRoom || exchangeModalRoom || subleaseModalRoom || selectedRoom;
  const matchedContract = useMemo(() => {
    if (!activeTargetRoom || !tenantContracts) return null;
    return (
      tenantContracts.find(
        (c) =>
          (c.contractStatus === 'ACTIVE' || c.contractStatus === 'CHECKING_OUT' || c.contractStatus === 'PENDING_AFTER_AUDIT') &&
          c.roomNumberSnapshot === activeTargetRoom.roomNumber &&
          c.propertyAddressSnapshot.includes(activeTargetRoom.communityName || ''),
      ) ||
      tenantContracts.find((c) => c.roomNumberSnapshot === activeTargetRoom.roomNumber) ||
      tenantContracts[0] ||
      null
    );
  }, [activeTargetRoom, tenantContracts]);

  const { data: deliveryAssetsData } = useQuery({
    queryKey: ['room-delivery-assets', deliveryModalRoom?.id],
    enabled: Boolean(profile && deliveryModalRoom),
    queryFn: async () =>
      (
        await apiRequest<
          Array<{ itemCode: string; itemName: string; quantity: number; unitValue: string | null; condition: string; isVerified: boolean }>
        >(`/api/v1/rooms/${deliveryModalRoom!.id}/delivery-assets`)
      ).data,
  });

  useEffect(() => {
    if (deliveryModalRoom && deliveryAssetsData) {
      setDeliveryDraft(
        deliveryAssetsData.map((d) => ({
          itemCode: d.itemCode,
          itemName: d.itemName,
          quantity: d.quantity,
          unitValue: d.unitValue || '0.00',
          condition: d.condition,
          isVerified: d.isVerified,
        })),
      );
    }
  }, [deliveryModalRoom, deliveryAssetsData]);

  const { data: roomBillsData } = useQuery({
    queryKey: ['room-drawer-bills', profile?.companyId, billsModalRoom?.id],
    enabled: Boolean(profile && billsModalRoom),
    queryFn: async () =>
      (
        await apiRequest<
          Array<{ id: string; billCode: string; billTerm: string | null; propertyAddressSnapshot: string | null; tradeDate: string; receivableAmount: string; debtAmount: string; billStatus: string }>
        >('/api/v1/finance/bills?pageSize=100')
      ).data,
  });

  const filteredRoomBills = useMemo(() => {
    if (!billsModalRoom || !roomBillsData) return [];
    const matched = roomBillsData.filter(
      (b) =>
        b.propertyAddressSnapshot?.includes(billsModalRoom.roomNumber) &&
        (!billsModalRoom.communityName || b.propertyAddressSnapshot?.includes(billsModalRoom.communityName)),
    );
    return matched.length > 0 ? matched : roomBillsData.slice(0, 5);
  }, [billsModalRoom, roomBillsData]);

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
          unpaidBills?: Array<{ id: string; billCode: string; debtAmount: string }>;
          latestWechatCheckout?: {
            id: string;
            expectedDate: string;
            refundAccountName: string | null;
            refundBankName: string | null;
            refundAccountMasked: string | null;
          } | null;
          checkoutAuditRequired?: boolean;
        }>(`/api/v1/contracts/${matchedContract!.id}/checkout-preview?actualCheckoutDate=${checkoutDate}`)
      ).data,
  });

  const refreshRooms = async () => {
    await queryClient.invalidateQueries({ queryKey: ['rooms'] });
    await queryClient.invalidateQueries({ queryKey: ['room-stats'] });
    await queryClient.invalidateQueries({ queryKey: ['room-detail'] });
    await queryClient.invalidateQueries({ queryKey: ['room-active-contract'] });
    await queryClient.invalidateQueries({ queryKey: ['approvals'] });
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
    setModalError(null);
    try {
      await apiRequest('/api/v1/housings', {
        method: 'POST',
        body: {
          ...housingForm,
          storeId: housingForm.storeId || stores?.[0]?.id || profile?.storeId,
          communityId: housingForm.communityId || communities?.[0]?.id,
          roomCount: Number(housingForm.roomCount),
          defaultPricingAmount: normalizeMoneyInput(housingForm.defaultPricingAmount),
          ownerFloorPrice: normalizeMoneyInput(housingForm.ownerFloorPrice),
        },
      });
      setCreateHousingOpen(false);
      setStatusNotice('已录入新房源并更新配额账本');
      await refreshRooms();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const buildContractPayload = (room: RoomRow) => {
    const meter = contractForm.meterReadings;
    const hasMeter = Boolean(meter.coldWater.trim() || meter.hotWater.trim() || meter.electricity.trim() || meter.gas.trim());
    return {
      rentType: 'TENANT_RECEIVABLE' as const,
      businessType: room.businessType,
      contractType: contractForm.contractType,
      housingId: room.housingId,
      roomId: room.id,
      counterpartyName: contractForm.counterpartyName.trim(),
      counterpartyPhone: contractForm.counterpartyPhone.trim(),
      contractStart: contractForm.contractStart,
      contractEnd: contractForm.contractEnd,
      rentPrice: normalizeMoneyInput(contractForm.rentPrice || room.pricingAmount),
      depositMoney: normalizeMoneyInput(contractForm.depositMoney || contractForm.rentPrice || room.pricingAmount),
      paymentMethodCode: contractForm.paymentMethodCode,
      freeRentDays: Number(contractForm.freeRentDays || 0),
      annualEscalationPct: Number(contractForm.annualEscalationPct || 0),
      cohabitants: contractForm.cohabitants
        .filter((c) => c.name.trim())
        .map((c) => ({
          name: c.name.trim(),
          phone: c.phone.trim() || undefined,
          idNumber: c.idNumber.trim() || undefined,
        })),
      meterReadings: hasMeter
        ? {
            coldWater: meter.coldWater.trim() || undefined,
            hotWater: meter.hotWater.trim() || undefined,
            electricity: meter.electricity.trim() || undefined,
            gas: meter.gas.trim() || undefined,
          }
        : undefined,
      remark: contractForm.remark.trim() || undefined,
      couponAmount: normalizeMoneyInput(contractForm.couponAmount, '0.00'),
      applyEarnestDeduction: contractForm.applyEarnestDeduction,
      generateAllStageBills: contractForm.generateAllStageBills,
      otherFees: contractForm.otherFees
        .filter((f) => f.feeSubjectId && Number(f.amount) > 0)
        .map((f) => ({
          feeSubjectId: f.feeSubjectId,
          amount: normalizeMoneyInput(f.amount),
          remark: f.remark || undefined,
        })),
    };
  };

  const handlePreviewContractBills = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contractModalRoom) return;
    setModalError(null);
    try {
      const payload = buildContractPayload(contractModalRoom);
      setPreviewLoading(true);
      const res = await apiRequest<ContractBillPreviewResponse>('/api/v1/contracts/preview-bills', {
        method: 'POST',
        body: payload,
      });
      setContractPreview(res.data);
      setContractStep(2);
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleQuickContract = async () => {
    if (!contractModalRoom) return;
    setModalError(null);
    try {
      setSubmittingContract(true);
      await apiRequest('/api/v1/contracts', {
        method: 'POST',
        withIdempotency: true,
        body: buildContractPayload(contractModalRoom),
      });
      setContractModalRoom(null);
      setContractStep(1);
      setContractPreview(null);
      setSelectedRoom(null);
      setStatusNotice('已为该房间生成租客合同及分期账单（已定金抵扣按设置生效）');
      await refreshRooms();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setSubmittingContract(false);
    }
  };

  const handleQuickBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billModalRoom) return;
    const subj = feeSubjects?.find((s) => s.groupCode === '104' || s.subjectCode === 'electricity_fee') || feeSubjects?.[0];
    if (!subj) return;
    setModalError(null);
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
          counterpartyName: billForm.counterpartyName.trim() || billModalRoom.activeTenantNameMasked || '房间账单对象',
          tradeDate: new Date().toISOString().slice(0, 10),
          items: [
            {
              feeSubjectId: subj.id,
              itemTradeDate: new Date().toISOString().slice(0, 10),
              amount: normalizeMoneyInput(billForm.amount),
              costBearingParty: 'TENANT',
              remark: billForm.remark.trim(),
            },
          ],
        },
      });
      setBillModalRoom(null);
      setStatusNotice('已为房间生成快速应收/欠费账单');
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleConfirmRoomCheckout = async () => {
    if (!matchedContract) return;
    setModalError(null);
    try {
      const res = await apiRequest<{ contractStatus: string }>(`/api/v1/contracts/${matchedContract.id}/checkout`, {
        method: 'POST',
        withIdempotency: true,
        body: {
          actualCheckoutDate: checkoutDate,
          checkoutTypeCode,
          refundAccountName: checkoutBank.accountName || matchedContract.counterpartyNameSnapshot,
          refundBankName: checkoutBank.bankName || null,
          refundAccountNo: checkoutBank.accountNo || null,
          adjustments: checkoutAdjustments
            .filter((a) => a.label.trim() && Number(a.amount) > 0)
            .map((a) => ({ label: a.label.trim(), direction: a.direction, amount: normalizeMoneyInput(a.amount) })),
          version: matchedContract.version,
        },
      });
      setCheckoutRoom(null);
      setCheckoutStep(1);
      setCheckoutAdjustments([]);
      setSelectedRoom(null);
      setStatusNotice(
        res.data.contractStatus === 'CHECKING_OUT'
          ? '已提交退房审批单（房间已标注“待退房”），审批通过后将自动结清并释放房源'
          : '已完成退房结算、冻结旧门锁密码并释放房间为空置脏房',
      );
      await refreshRooms();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleRegisterDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!depositModalRoom) return;
    setModalError(null);
    try {
      await apiRequest(`/api/v1/rooms/${depositModalRoom.id}/register-deposit`, {
        method: 'POST',
        body: {
          ...depositForm,
          depositAmount: normalizeMoneyInput(depositForm.depositAmount),
        },
      });
      setDepositModalRoom(null);
      setStatusNotice('已完成定金登记与房间锁定，并同步推送财务应收定金单及定金登记审批');
      await refreshRooms();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleRefundDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundDepositRoom) return;
    setModalError(null);
    try {
      const res = await apiRequest<{ mode: 'PENDING_APPROVAL' | 'DIRECT_REFUNDED'; approvalId?: string | null }>(
        `/api/v1/rooms/${refundDepositRoom.id}/refund-deposit`,
        {
          method: 'POST',
          body: {
            refundAmount: normalizeMoneyInput(refundDepositForm.refundAmount),
            reason: refundDepositForm.reason,
            refundAccountName: refundDepositForm.refundAccountName || undefined,
            refundBankName: refundDepositForm.refundBankName || undefined,
            refundAccountNo: refundDepositForm.refundAccountNo || undefined,
          },
        },
      );
      setRefundDepositRoom(null);
      setSelectedRoom(null);
      setStatusNotice(
        res.data.mode === 'PENDING_APPROVAL'
          ? '已提交退定金审批单，请在「审批中心」通过后自动作废定金单并释放空房'
          : '已确认退定并释放房源为空置可租态',
      );
      await refreshRooms();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleSaveDeliveryAssets = async (e: React.FormEvent, submitApproval = false) => {
    e.preventDefault();
    if (!deliveryModalRoom) return;
    setModalError(null);
    try {
      await apiRequest(`/api/v1/rooms/${deliveryModalRoom.id}/delivery-assets`, {
        method: 'PUT',
        body: {
          items: deliveryDraft.map((item) => ({
            ...item,
            unitValue: normalizeMoneyInput(item.unitValue, '0.00'),
          })),
        },
      });
      if (submitApproval) {
        await apiRequest(`/api/v1/rooms/${deliveryModalRoom.id}/submit-delivery-approval`, { method: 'POST' });
        setStatusNotice('已保存房屋交割清单并提交「交割单审批」');
      } else {
        setStatusNotice('已保存房屋物品交割清单并实时留存核验记录');
      }
      setDeliveryModalRoom(null);
      await queryClient.invalidateQueries({ queryKey: ['room-delivery-assets'] });
      await queryClient.invalidateQueries({ queryKey: ['approvals'] });
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleCreateRoomWorkOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workOrderModal) return;
    setModalError(null);
    try {
      await apiRequest('/api/v1/work-orders', {
        method: 'POST',
        body: {
          storeId: workOrderModal.room.storeId,
          roomId: workOrderModal.room.id,
          kind: workOrderModal.kind,
          source: 'PC',
          description: woForm.description.trim(),
          directEnterRepair: woForm.directEnterRepair,
          responsibility: woForm.responsibility,
          collectCost: normalizeMoneyInput(woForm.collectCost, '0.00'),
          partsCost: normalizeMoneyInput(woForm.partsCost, '0.00'),
        },
      });
      setWorkOrderModal(null);
      setStatusNotice('已创建租后工单，可前往“维修保洁”模块跟踪派单完工与财务入账');
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleConfirmExchange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchedContract || !exchangeForm.targetRoomId) return;
    setModalError(null);
    try {
      await apiRequest(`/api/v1/contracts/${matchedContract.id}/exchange`, {
        method: 'POST',
        body: {
          targetRoomId: exchangeForm.targetRoomId,
          exchangeDate: exchangeForm.exchangeDate,
          mode: exchangeForm.mode,
          newRentPrice:
            exchangeForm.mode === 'ORIGINAL_TERMS'
              ? matchedContract.rentPrice
              : normalizeMoneyInput(exchangeForm.newRentPrice),
          newDepositMoney:
            exchangeForm.mode === 'ORIGINAL_TERMS'
              ? matchedContract.depositMoney
              : normalizeMoneyInput(exchangeForm.newDepositMoney),
          paymentMethodCode: exchangeForm.paymentMethodCode,
          serviceFee: normalizeMoneyInput(exchangeForm.serviceFee, '0.00'),
          version: matchedContract.version,
        },
      });
      setExchangeModalRoom(null);
      setSelectedRoom(null);
      setStatusNotice(
        exchangeForm.mode === 'ORIGINAL_TERMS'
          ? '已完成原条件换房迁移并重设新房门锁密码'
          : '已完成换房重签，原房释放为空置脏房且新房自动置为在租中',
      );
      await refreshRooms();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleConfirmSublease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchedContract) return;
    setModalError(null);
    try {
      await apiRequest(`/api/v1/contracts/${matchedContract.id}/sublease`, {
        method: 'POST',
        body: {
          ...subleaseForm,
          newRentPrice: subleaseModalRoom?.pricingAmount,
          newDepositMoney: subleaseModalRoom?.pricingAmount,
          version: matchedContract.version,
        },
      });
      setSubleaseModalRoom(null);
      setSelectedRoom(null);
      setStatusNotice(subleaseForm.markOnly ? '已为房间标注“待转租”控制状态' : '已完成转租承接换签');
      await refreshRooms();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleConfirmRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchedContract || !renewModalRoom) return;
    setModalError(null);
    try {
      await apiRequest(`/api/v1/contracts/${matchedContract.id}/renew`, {
        method: 'POST',
        withIdempotency: true,
        body: {
          newContractEnd: renewForm.newContractEnd,
          newRentPrice: normalizeMoneyInput(renewForm.newRentPrice),
          newDepositMoney: normalizeMoneyInput(renewForm.newDepositMoney),
          paymentMethodCode: renewForm.paymentMethodCode,
          freeRentDays: Number(renewForm.freeRentDays || 0),
          version: matchedContract.version,
        },
      });
      setRenewModalRoom(null);
      setStatusNotice(`合同 ${matchedContract.contractNo} 已续约至 ${renewForm.newContractEnd}`);
      await refreshRooms();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleConfirmExtend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchedContract) return;
    setModalError(null);
    try {
      await apiRequest(`/api/v1/contracts/${matchedContract.id}/extend`, {
        method: 'POST',
        body: {
          newContractEnd: extendForm.newContractEnd,
          extendRentPrice: normalizeMoneyInput(extendForm.extendRentPrice),
          remark: extendForm.remark || undefined,
          version: matchedContract.version,
        },
      });
      setExtendModalRoom(null);
      setStatusNotice(`合同 ${matchedContract.contractNo} 已延期至 ${extendForm.newContractEnd}（智能门锁同步顺延）`);
      await refreshRooms();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleGrantCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponModalRoom) return;
    setModalError(null);
    try {
      const res = await apiRequest<{ approvalId: string; approvalNo: string }>(`/api/v1/rooms/${couponModalRoom.id}/coupons`, {
        method: 'POST',
        body: {
          roomId: couponModalRoom.id,
          contractId: matchedContract?.id || null,
          couponName: couponForm.couponName.trim(),
          couponType: couponForm.couponType,
          amount: normalizeMoneyInput(couponForm.amount),
          reason: couponForm.reason.trim() || undefined,
        },
      });
      setCouponModalRoom(null);
      setStatusNotice(`已提交租金代金券审批单 (${res.data.approvalNo})，审批通过后可直抵租金账单`);
      await refreshRooms();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleUpdateRoomPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRoomTarget) return;
    setModalError(null);
    try {
      await apiRequest(`/api/v1/rooms/${editRoomTarget.id}`, {
        method: 'PATCH',
        body: {
          pricingAmount: normalizeMoneyInput(editRoomForm.pricingAmount),
          lowPriceAmount: editRoomForm.lowPriceAmount.trim() ? normalizeMoneyInput(editRoomForm.lowPriceAmount) : null,
          version: editRoomTarget.version,
        },
      });
      setEditRoomTarget(null);
      setStatusNotice('已更新房间对外挂牌月租与低价标价');
      await refreshRooms();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleAddRoomToHousing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addRoomHousing) return;
    setModalError(null);
    try {
      await apiRequest('/api/v1/rooms', {
        method: 'POST',
        body: {
          housingId: addRoomHousing.housingId,
          roomNumber: addRoomForm.roomNumber.trim(),
          pricingAmount: normalizeMoneyInput(addRoomForm.pricingAmount),
          floorNumber: Number(addRoomForm.floorNumber || 1),
        },
      });
      setAddRoomHousing(null);
      setStatusNotice(`已在「${addRoomHousing.title}」新增子房间 ${addRoomForm.roomNumber}`);
      await refreshRooms();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleRemoteDeviceCmd = async (deviceId: string, commandType: 'UNLOCK' | 'POWER_OFF' | 'POWER_ON') => {
    setActionError(null);
    try {
      await apiRequest(`/api/v1/iot/devices/${deviceId}/commands`, {
        method: 'POST',
        body: { commandType },
      });
      setStatusNotice(
        commandType === 'UNLOCK' ? '已下发门锁一次性远程开锁指令' : commandType === 'POWER_OFF' ? '已远程断电拉闸' : '已远程通电合闸',
      );
      await queryClient.invalidateQueries({ queryKey: ['room-detail'] });
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  const confirmSoftDeleteHousing = async () => {
    if (!deleteHousingTarget) return;
    setModalError(null);
    setDeletingTarget(true);
    try {
      await apiRequest(`/api/v1/housings/${deleteHousingTarget.housingId}/soft-delete`, { method: 'POST' });
      setStatusNotice('已将该套房源移入回收站并释放配额，可在“设置 → 房源回收站”一键恢复');
      setDeleteHousingTarget(null);
      setSelectedRoom(null);
      await refreshRooms();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setDeletingTarget(false);
    }
  };

  const confirmSoftDeleteRoom = async () => {
    if (!deleteRoomTarget) return;
    setModalError(null);
    setDeletingTarget(true);
    try {
      await apiRequest(`/api/v1/rooms/${deleteRoomTarget.id}/soft-delete`, { method: 'POST' });
      setStatusNotice(
        `已将房间 ${deleteRoomTarget.houseCode}·${deleteRoomTarget.roomNumber} 移入回收站并释放配额，可在“设置 → 房源回收站”一键恢复`,
      );
      setDeleteRoomTarget(null);
      setSelectedRoom(null);
      await refreshRooms();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setDeletingTarget(false);
    }
  };

  const renderModalError = () =>
    modalError ? (
      <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{modalError}</div>
    ) : null;

  const savedViewsStorageKey = `mw_qft_prop_views_${profile?.companyId || 'default'}`;

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(savedViewsStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as typeof customViews;
        if (Array.isArray(parsed)) setCustomViews(parsed);
      }
    } catch {
      // ignore
    }
  }, [savedViewsStorageKey]);

  useEffect(() => {
    setDrawerTab('overview');
  }, [selectedRoom?.id]);

  useEffect(() => {
    const closeAll = () => {
      setViewMenuOpen(false);
      setBatchMenuOpen(false);
      setRoomActionMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAll();
    };
    window.addEventListener('click', closeAll);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', closeAll);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const toggleCollapseHousing = (housingId: string) => {
    setCollapsedHousingIds((prev) =>
      prev.includes(housingId) ? prev.filter((id) => id !== housingId) : [...prev, housingId],
    );
  };

  const toggleCollapseAllHousings = () => {
    if (collapsedHousingIds.length >= groupedHousings.length && groupedHousings.length > 0) {
      setCollapsedHousingIds([]);
    } else {
      setCollapsedHousingIds(groupedHousings.map((g) => g.housingId));
    }
  };

  const saveCurrentFilterView = () => {
    const label = newViewName.trim() || `自定义视图 ${customViews.length + 1}`;
    const next = [
      ...customViews,
      { id: `${Date.now()}`, name: label, leaseState, opFilter, businessType },
    ];
    setCustomViews(next);
    setNewViewName('');
    try {
      window.localStorage.setItem(savedViewsStorageKey, JSON.stringify(next));
    } catch {
      // ignore
    }
    setStatusNotice(`已保存常用筛选视图「${label}」`);
  };

  const deleteCustomView = (id: string) => {
    const next = customViews.filter((v) => v.id !== id);
    setCustomViews(next);
    try {
      window.localStorage.setItem(savedViewsStorageKey, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const exportRoomsCsv = () => {
    exportToCsv(
      `房源台账_${new Date().toISOString().slice(0, 10)}`,
      ['房源编号', '小区', '门牌号', '房间号', '业态', '状态', '挂牌月租', '收房底价', '在租租客', '空置天数', '水电欠费天数'],
      rooms.map((r) => [
        r.houseCode,
        r.communityName || '',
        r.doorNumber || '',
        r.roomNumber,
        BUSINESS_TYPE_LABELS[r.businessType] || r.businessType,
        ROOM_LEASE_BADGES[r.leaseState]?.label || r.leaseState,
        r.pricingAmount,
        r.ownerFloorPrice ?? '脱敏',
        r.activeTenantNameMasked || '',
        r.vacantDays,
        r.wegArrearsDays ?? 0,
      ]),
    );
    setStatusNotice(`已导出 ${rooms.length} 条房源台账 CSV`);
  };

  const handleBatchPricing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedRoomIds.length === 0) return;
    setModalError(null);
    const val = normalizeMoneyInput(batchPriceForm.value);
    try {
      const res = await apiRequest<{ updatedCount: number }>('/api/v1/rooms/batch-pricing', {
        method: 'POST',
        body: {
          roomIds: selectedRoomIds,
          mode: batchPriceForm.mode,
          value: val,
        },
      });
      setBatchPriceOpen(false);
      setSelectedRoomIds([]);
      setStatusNotice(`批量调价成功：已更新 ${res.data.updatedCount} 间房挂牌月租并写入审计日志`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['rooms'] }),
        queryClient.invalidateQueries({ queryKey: ['rooms-stats'] }),
        queryClient.invalidateQueries({ queryKey: ['room-detail'] }),
      ]);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '批量调价失败');
    }
  };

  const ROOM_ACTION_META: Record<
    string,
    { label: string; group: '租客签约' | '退转续换' | '账务与运维'; tone?: 'primary' | 'amber' | 'danger' }
  > = {
    register_tenant: { label: '登记租客签约', group: '租客签约', tone: 'primary' },
    register_deposit: { label: '登记定金锁房', group: '租客签约', tone: 'amber' },
    refund_deposit: { label: '申请退定金', group: '租客签约', tone: 'danger' },
    tenant_bill: { label: '租客账单明细', group: '账务与运维' },
    checkout: { label: '办理退房结算', group: '退转续换', tone: 'danger' },
    renew: { label: '续约重签', group: '退转续换' },
    extend: { label: '合同延期', group: '退转续换' },
    exchange: { label: '办理换房', group: '退转续换' },
    transfer: { label: '转租承接', group: '退转续换', tone: 'amber' },
    cash_coupon: { label: '发放代金券', group: '账务与运维', tone: 'amber' },
    add_arrears: { label: '添欠费', group: '账务与运维', tone: 'danger' },
    edit_room: { label: '房间改价', group: '账务与运维' },
    delivery_assets: { label: '交割物品清单', group: '账务与运维' },
    repair: { label: '登记维修', group: '账务与运维' },
    clean: { label: '登记保洁', group: '账务与运维' },
    quick_bill: { label: '快速做账', group: '账务与运维' },
  };

  const runRoomAction = (targetRoom: RoomRow, action: string) => {
    setRoomActionMenu(null);
    setModalError(null);
    switch (action) {
      case 'register_tenant':
        setContractStep(1);
        setContractPreview(null);
        setContractForm({
          ...contractForm,
          contractType: 'STANDARD_ELECTRONIC',
          rentPrice: targetRoom.pricingAmount,
          depositMoney: targetRoom.pricingAmount,
          annualEscalationPct: 0,
          cohabitants: [],
          meterReadings: { coldWater: '', hotWater: '', electricity: '', gas: '' },
          remark: '',
          otherFees: [],
        });
        setContractModalRoom(targetRoom);
        break;
      case 'register_deposit':
        setDepositForm({
          ...depositForm,
          depositAmount: depositForm.depositAmount || '1000.00',
          expectedMoveInDate: new Date().toISOString().slice(0, 10),
        });
        setDepositModalRoom(targetRoom);
        break;
      case 'refund_deposit':
        setRefundDepositForm({
          refundAmount: roomDetail?.earnestSummary?.settledAmount || roomDetail?.earnestSummary?.totalAmount || '1000.00',
          reason: '租客协商退定释放房源',
          refundAccountName: roomDetail?.earnestSummary?.latestCounterpartyName || '',
          refundBankName: '中国工商银行',
          refundAccountNo: '',
        });
        setRefundDepositRoom(targetRoom);
        break;
      case 'tenant_bill':
        setBillsModalRoom(targetRoom);
        break;
      case 'checkout':
        setCheckoutStep(1);
        setCheckoutAdjustments([]);
        setCheckoutTypeCode('normal_expire');
        setCheckoutRoom(targetRoom);
        break;
      case 'renew': {
        const baseEnd = matchedContract?.contractEnd || new Date().toISOString().slice(0, 10);
        const yr = Number(baseEnd.slice(0, 4)) + 1;
        setRenewForm({
          newContractEnd: `${yr}${baseEnd.slice(4)}`,
          newRentPrice: matchedContract?.rentPrice || targetRoom.pricingAmount,
          newDepositMoney: matchedContract?.depositMoney || targetRoom.pricingAmount,
          paymentMethodCode: 'monthly',
          freeRentDays: 0,
        });
        setRenewModalRoom(targetRoom);
        break;
      }
      case 'extend': {
        const baseEnd = matchedContract?.contractEnd || new Date().toISOString().slice(0, 10);
        const yr = Number(baseEnd.slice(0, 4)) + 1;
        setExtendForm({
          newContractEnd: `${yr}${baseEnd.slice(4)}`,
          extendRentPrice: matchedContract?.rentPrice || targetRoom.pricingAmount,
          remark: '到期延住顺延',
        });
        setExtendModalRoom(targetRoom);
        break;
      }
      case 'exchange': {
        const firstVacant = (roomsRaw || []).find((x) => x.leaseState === 'VACANT' && !x.isFrozen);
        setExchangeForm({
          targetRoomId: firstVacant?.id || '',
          exchangeDate: new Date().toISOString().slice(0, 10),
          mode: 'RE_SIGN',
          newRentPrice: firstVacant?.pricingAmount || targetRoom.pricingAmount,
          newDepositMoney: firstVacant?.pricingAmount || targetRoom.pricingAmount,
          paymentMethodCode: 'monthly',
          serviceFee: '0.00',
        });
        setExchangeModalRoom(targetRoom);
        break;
      }
      case 'transfer':
        setSubleaseModalRoom(targetRoom);
        break;
      case 'cash_coupon':
        setCouponModalRoom(targetRoom);
        break;
      case 'add_arrears':
        setBillForm({
          counterpartyName: targetRoom.activeTenantNameMasked || '',
          amount: '',
          remark: `${targetRoom.houseCode}-${targetRoom.roomNumber} 追加欠费账单`,
        });
        setBillModalRoom(targetRoom);
        break;
      case 'edit_room':
        setEditRoomForm({
          pricingAmount: targetRoom.pricingAmount,
          lowPriceAmount: (selectedRoom?.id === targetRoom.id ? roomDetail?.lowPriceAmount : null) || '',
        });
        setEditRoomTarget(targetRoom);
        break;
      case 'delivery_assets':
        setDeliveryModalRoom(targetRoom);
        break;
      case 'repair':
        setWoForm({
          description: '',
          responsibility: 'COMPANY',
          directEnterRepair: true,
          collectCost: '0.00',
          partsCost: '0.00',
        });
        setWorkOrderModal({ room: targetRoom, kind: 'REPAIR' });
        break;
      case 'clean':
        setWoForm({
          description: '',
          responsibility: 'COMPANY',
          directEnterRepair: true,
          collectCost: '0.00',
          partsCost: '0.00',
        });
        setWorkOrderModal({ room: targetRoom, kind: 'CLEANING' });
        break;
      case 'quick_bill':
        setBillForm({
          counterpartyName: targetRoom.activeTenantNameMasked || '',
          amount: '',
          remark: `${targetRoom.houseCode}-${targetRoom.roomNumber} 杂费记账`,
        });
        setBillModalRoom(targetRoom);
        break;
      default:
        setSelectedRoom(targetRoom);
    }
  };

  const colVisible = (key: string) => columns.find((c) => c.key === key)?.visible !== false;

  return (
    <AppShell>
      <div className="space-y-3">
        <h1 className="sr-only">房态看板</h1>

        {/* QFT VToolbar: Left [房间信息 | 房东信息] + Mode Switch | Right Search + ViewSelector + 批量 + 偏好设置 + 登记房东 */}
        <div className="mw-qft-toolbar mw-page-header">
          <div className="flex flex-wrap items-center gap-2">
            {/* QFT Flat Tabs: 房间信息 | 房东信息 */}
            <div className="flex rounded-[10px] border border-[#dce4ec] bg-[#f2f5fb] p-0.5 text-[12px] font-medium">
              <button
                type="button"
                onClick={() => setSubView('rooms')}
                className={`rounded-[8px] px-3 py-1.5 transition ${
                  subView === 'rooms' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077] hover:text-[#191b2e]'
                }`}
              >
                房间信息
              </button>
              <button
                type="button"
                onClick={() => setSubView('landlords')}
                className={`rounded-[8px] px-3 py-1.5 transition ${
                  subView === 'landlords' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077] hover:text-[#191b2e]'
                }`}
              >
                房东信息
              </button>
            </div>

            {/* Business Type Segment */}
            <div className="flex rounded-[10px] border border-[#dce4ec] bg-[#f2f5fb] p-0.5 text-[12px] font-medium">
              {[
                { code: '', label: '全部' },
                { code: 'JOINT', label: '合租' },
                { code: 'WHOLE', label: '整租' },
                { code: 'CENTRALIZED', label: '集中式' },
              ].map((t) => (
                <button
                  key={t.code}
                  type="button"
                  onClick={() => handleModeSelect(t.code)}
                  className={`rounded-[8px] px-2.5 py-1.5 transition ${
                    businessType === t.code ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077] hover:text-[#191b2e]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-44 sm:w-52">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#8b8fa3]" />
              <input
                type="text"
                placeholder="搜编号 / 小区 / 门牌 / 租客"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                className="h-[34px] w-full rounded-[9px] border border-[#dce4ec] bg-white/95 pl-8 pr-3 text-[12px] text-[#191b2e] focus:border-[#245ce5] focus:outline-none"
              />
            </div>

            {/* ViewSelector Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setViewMenuOpen((v) => !v);
                  setBatchMenuOpen(false);
                }}
                className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium"
              >
                <span>视图</span>
                <ChevronDown className="h-3.5 w-3.5 text-[#647189]" />
              </button>
              {viewMenuOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="mw-popover absolute right-0 top-10 z-50 w-64 p-2.5 text-[12px]"
                >
                  <div className="px-2 py-1 text-[11px] font-medium text-[#8b8fa3]">常用预设视图</div>
                  {[
                    { name: '默认全部视图', ls: '', op: 'ALL' as const },
                    { name: '空置可租房源', ls: 'VACANT', op: 'ALL' as const },
                    { name: '在租履约房源', ls: 'LEASED', op: 'ALL' as const },
                    { name: '到期房源预警', ls: 'EXPIRED', op: 'ALL' as const },
                    { name: '脏房/待退房维护', ls: '', op: 'DIRTY' as const },
                  ].map((pv) => (
                    <button
                      key={pv.name}
                      type="button"
                      onClick={() => {
                        setLeaseState(pv.ls);
                        setOpFilter(pv.op);
                        setSubView('rooms');
                        setViewMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[#4f5368] hover:bg-[#f3f6fa] hover:text-[#185bb1]"
                    >
                      <span>{pv.name}</span>
                      {leaseState === pv.ls && opFilter === pv.op && <Check className="h-3.5 w-3.5 text-[#245ce5]" />}
                    </button>
                  ))}

                  {customViews.length > 0 && (
                    <>
                      <div className="my-1.5 border-t border-[#e8eef5]" />
                      <div className="px-2 py-1 text-[11px] font-medium text-[#8b8fa3]">我的保存视图</div>
                      {customViews.map((cv) => (
                        <div
                          key={cv.id}
                          className="flex items-center justify-between rounded-lg px-2 py-1 hover:bg-[#f3f6fa]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setLeaseState(cv.leaseState);
                              setOpFilter(cv.opFilter as typeof opFilter);
                              if (cv.businessType !== businessType) handleModeSelect(cv.businessType);
                              setViewMenuOpen(false);
                            }}
                            className="flex-1 truncate text-left text-[#191b2e]"
                          >
                            {cv.name}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteCustomView(cv.id)}
                            className="p-0.5 text-[#8b8fa3] hover:text-[#a43e42]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </>
                  )}

                  <div className="my-1.5 border-t border-[#e8eef5]" />
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <input
                      type="text"
                      placeholder="保存当前筛选名称..."
                      value={newViewName}
                      onChange={(e) => setNewViewName(e.target.value)}
                      className="h-7 flex-1 rounded-md border border-[#dce4ec] px-2 text-[11px] focus:border-[#245ce5] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => saveCurrentFilterView()}
                      className="mw-btn-primary h-7 px-2.5 text-[11px] font-medium"
                    >
                      保存
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Batch Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setBatchMenuOpen((v) => !v);
                  setViewMenuOpen(false);
                }}
                className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium"
              >
                <span>批量</span>
                <ChevronDown className="h-3.5 w-3.5 text-[#647189]" />
              </button>
              {batchMenuOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="mw-popover absolute right-0 top-10 z-50 w-44 p-1.5 text-[12px]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setBatchMenuOpen(false);
                      exportRoomsCsv();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[#4f5368] hover:bg-[#f3f6fa]"
                  >
                    <Download className="h-3.5 w-3.5 text-[#245ce5]" />
                    导出当前房源 CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBatchMenuOpen(false);
                      toggleCollapseAllHousings();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[#4f5368] hover:bg-[#f3f6fa]"
                  >
                    <Building2 className="h-3.5 w-3.5 text-[#245ce5]" />
                    {collapsedHousingIds.length > 0 ? '全部展开房源' : '全部折叠房源'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBatchMenuOpen(false);
                      setColumnModalOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[#4f5368] hover:bg-[#f3f6fa]"
                  >
                    <Columns3 className="h-3.5 w-3.5 text-[#245ce5]" />
                    列表列自定义
                  </button>
                  {hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE) && (
                    <button
                      type="button"
                      onClick={() => {
                        setBatchMenuOpen(false);
                        setModalError(null);
                        setCreateHousingOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[#4f5368] hover:bg-[#f3f6fa]"
                    >
                      <Plus className="h-3.5 w-3.5 text-[#245ce5]" />
                      录入新房源
                    </button>
                  )}
                </div>
              )}
            </div>

            <Link
              href="/settings?tab=rules"
              className="mw-btn-secondary hidden h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium xl:inline-flex"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#647189]" />
              <span>偏好设置</span>
            </Link>

            {hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE) && (
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setCreateHousingOpen(true);
                }}
                className="mw-btn-primary inline-flex h-[34px] items-center gap-1 px-3 text-[12px] font-medium"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>登记房东</span>
              </button>
            )}
          </div>
        </div>

        {/* QFT Compact Single-Row Status Radio Strip + Store Filter + Grid/Table Switch */}
        <div className="mw-qft-statusbar">
          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
            {[
              {
                key: 'ALL_RESET',
                label: `全部 (${stats?.totalRooms ?? 0})`,
                active: !leaseState && opFilter === 'ALL',
                onClick: () => {
                  setLeaseState('');
                  setOpFilter('ALL');
                },
              },
              {
                key: 'VACANT',
                label: `可租 (${stats?.vacantRooms ?? 0})`,
                dot: 'bg-[#216c54]',
                active: leaseState === 'VACANT' && opFilter === 'ALL',
                onClick: () => {
                  setLeaseState(leaseState === 'VACANT' ? '' : 'VACANT');
                  setOpFilter('ALL');
                },
              },
              {
                key: 'RESERVED',
                label: `已定 (${stats?.reservedRooms ?? 0})`,
                dot: 'bg-[#9a5b10]',
                active: leaseState === 'RESERVED' && opFilter === 'ALL',
                onClick: () => {
                  setLeaseState(leaseState === 'RESERVED' ? '' : 'RESERVED');
                  setOpFilter('ALL');
                },
              },
              {
                key: 'LEASED',
                label: `已租 (${stats?.leasedRooms ?? 0})`,
                dot: 'bg-[#245ce5]',
                active: leaseState === 'LEASED' && opFilter === 'ALL',
                onClick: () => {
                  setLeaseState(leaseState === 'LEASED' ? '' : 'LEASED');
                  setOpFilter('ALL');
                },
              },
              {
                key: 'EXPIRED',
                label: `已到期 (${stats?.expiredRooms ?? 0})`,
                dot: 'bg-[#a43e42]',
                active: leaseState === 'EXPIRED' && opFilter === 'ALL',
                onClick: () => {
                  setLeaseState(leaseState === 'EXPIRED' ? '' : 'EXPIRED');
                  setOpFilter('ALL');
                },
              },
              {
                key: 'FROZEN',
                label: `冻结 (${stats?.frozenRooms ?? 0})`,
                active: opFilter === 'FROZEN',
                onClick: () => {
                  setLeaseState('');
                  setOpFilter(opFilter === 'FROZEN' ? 'ALL' : 'FROZEN');
                },
              },
              {
                key: 'DIRTY',
                label: `脏房 (${stats?.dirtyRooms ?? 0})`,
                active: opFilter === 'DIRTY',
                onClick: () => {
                  setLeaseState('');
                  setOpFilter(opFilter === 'DIRTY' ? 'ALL' : 'DIRTY');
                },
              },
              {
                key: 'CONFIGURING',
                label: `配置中 (${stats?.configuringRooms ?? 0})`,
                active: opFilter === 'CONFIGURING',
                onClick: () => {
                  setLeaseState('');
                  setOpFilter(opFilter === 'CONFIGURING' ? 'ALL' : 'CONFIGURING');
                },
              },
              {
                key: 'TREAT_CHECKOUT',
                label: `待退房 (${stats?.treatCheckoutRooms ?? 0})`,
                active: opFilter === 'TREAT_CHECKOUT',
                onClick: () => {
                  setLeaseState('');
                  setOpFilter(opFilter === 'TREAT_CHECKOUT' ? 'ALL' : 'TREAT_CHECKOUT');
                },
              },
              {
                key: 'TREAT_BARTER',
                label: `待换房 (${stats?.treatBarterRooms ?? 0})`,
                active: opFilter === 'TREAT_BARTER',
                onClick: () => {
                  setLeaseState('');
                  setOpFilter(opFilter === 'TREAT_BARTER' ? 'ALL' : 'TREAT_BARTER');
                },
              },
              {
                key: 'TREAT_SUBLEASE',
                label: `待转租 (${stats?.treatSubleaseRooms ?? 0})`,
                active: opFilter === 'TREAT_SUBLEASE',
                onClick: () => {
                  setLeaseState('');
                  setOpFilter(opFilter === 'TREAT_SUBLEASE' ? 'ALL' : 'TREAT_SUBLEASE');
                },
              },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={item.onClick}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 transition ${
                  item.active
                    ? 'border-[#245ce5]/45 bg-[#e4eeff] font-semibold text-[#185bb1]'
                    : 'border-white/90 bg-white/85 text-[#526077] hover:border-[#c7d3e3] hover:bg-white'
                }`}
              >
                {item.dot && <span className={`h-1.5 w-1.5 rounded-full ${item.dot}`} />}
                <span>{item.label}</span>
              </button>
            ))}

            {(leaseState ||
              opFilter !== 'ALL' ||
              storeFilter ||
              keyword ||
              minPrice ||
              maxPrice ||
              minVacantDays ||
              onlyDirty ||
              onlyFrozen ||
              onlyWegArrears) && (
              <button
                type="button"
                onClick={() => {
                  setLeaseState('');
                  setOpFilter('ALL');
                  setStoreFilter('');
                  setKeyword('');
                  setMinPrice('');
                  setMaxPrice('');
                  setMinVacantDays('');
                  setOnlyDirty(false);
                  setOnlyFrozen(false);
                  setOnlyWegArrears(false);
                }}
                className="px-1.5 text-[11px] font-medium text-[#245ce5] hover:underline"
              >
                重置
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {canManageOrg && stores && (
              <MwSelect
                aria-label="按门店筛选"
                size="xs"
                value={storeFilter}
                onChange={(e) => setStoreFilter(e.target.value)}
                className="min-w-[116px]"
              >
                <option value="">全部门店</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.storeName}
                  </option>
                ))}
              </MwSelect>
            )}

            {subView === 'rooms' && (
              <button
                type="button"
                onClick={() => setMoreFiltersOpen((v) => !v)}
                className={`inline-flex h-[30px] items-center gap-1 rounded-[8px] border px-2.5 text-[11.5px] font-medium transition ${
                  moreFiltersOpen || minPrice || maxPrice || minVacantDays || onlyDirty || onlyFrozen || onlyWegArrears
                    ? 'border-[#245ce5]/45 bg-[#e4eeff] text-[#185bb1]'
                    : 'mw-btn-secondary'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#245ce5]" />
                更多筛选
              </button>
            )}

            {subView === 'rooms' && viewMode === 'table' && (
              <button
                type="button"
                onClick={() => setColumnModalOpen(true)}
                className="mw-btn-secondary inline-flex h-[30px] items-center gap-1 px-2.5 text-[11.5px]"
              >
                <Columns3 className="h-3.5 w-3.5 text-[#245ce5]" />
                列配置
              </button>
            )}

            {subView === 'rooms' && (
              <div className="flex rounded-[8px] border border-[#dce4ec] bg-[#f2f5fb] p-0.5 text-[11.5px] font-medium">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 whitespace-nowrap transition ${
                    viewMode === 'table' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077]'
                  }`}
                >
                  <List className="h-3 w-3" />
                  列表
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 whitespace-nowrap transition ${
                    viewMode === 'grid' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077]'
                  }`}
                >
                  <LayoutGrid className="h-3 w-3" />
                  房态图
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Collapsible QFT More Filters Panel */}
        {subView === 'rooms' && moreFiltersOpen && (
          <div className="mw-card flex flex-wrap items-center gap-3 p-3 text-[12px]">
            <div className="flex items-center gap-1.5">
              <span className="text-[#526077]">月租区间:</span>
              <input
                type="number"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                placeholder="最低价"
                className="h-[30px] w-24 rounded-[7px] border border-[#dce4ec] px-2 font-mono"
              />
              <span className="text-[#8b8fa3]">—</span>
              <input
                type="number"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="最高价"
                className="h-[30px] w-24 rounded-[7px] border border-[#dce4ec] px-2 font-mono"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[#526077]">空置满(天):</span>
              <input
                type="number"
                min={0}
                value={minVacantDays}
                onChange={(e) => setMinVacantDays(e.target.value)}
                placeholder="≥ 天数"
                className="h-[30px] w-20 rounded-[7px] border border-[#dce4ec] px-2 font-mono"
              />
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#4f5368]">
              <input type="checkbox" checked={onlyDirty} onChange={(e) => setOnlyDirty(e.target.checked)} />
              仅脏房
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#4f5368]">
              <input type="checkbox" checked={onlyFrozen} onChange={(e) => setOnlyFrozen(e.target.checked)} />
              仅锁房冻结
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#a43e42]">
              <input type="checkbox" checked={onlyWegArrears} onChange={(e) => setOnlyWegArrears(e.target.checked)} />
              仅水电欠费房
            </label>
          </div>
        )}

        {actionError && (
          <div className="mw-toast-enter rounded-[12px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2.5 text-[12px] text-[#a43e42]">
            {actionError}
          </div>
        )}
        {statusNotice && (
          <div className="mw-toast-enter flex items-center justify-between rounded-[12px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2.5 text-[12px] text-[#216c54]">
            <span>{statusNotice}</span>
            <button type="button" onClick={() => setStatusNotice(null)} className="text-[#216c54]/70 hover:text-[#216c54]">
              关闭
            </button>
          </div>
        )}

        {/* LANDLORD / HOUSING GROUP VIEW (房东信息) */}
        {subView === 'landlords' && (
          <div className="mw-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#dce4ec] bg-[#f8fbff] text-[12px] font-semibold text-[#596b7d]">
                <tr>
                  <th className="whitespace-nowrap px-3 py-2.5">房源 / 门牌地址</th>
                  <th className="whitespace-nowrap px-3 py-2.5">业态</th>
                  <th className="whitespace-nowrap px-3 py-2.5">房间与出租率</th>
                  <th className="whitespace-nowrap px-3 py-2.5">挂牌合计(月)</th>
                  <th className="whitespace-nowrap px-3 py-2.5">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3f6fa]">
                {groupedHousings.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-[#8b8fa3]">
                      暂无匹配的套房/楼栋资产记录
                    </td>
                  </tr>
                )}
                {groupedHousings.map((hg) => {
                  const leasedCnt = hg.rooms.filter((r) => r.leaseState === 'LEASED').length;
                  const vacantCnt = hg.rooms.filter((r) => r.leaseState === 'VACANT' && !r.isFrozen).length;
                  const totalPricing = hg.rooms.reduce((acc, r) => acc + Number(r.pricingAmount || 0), 0);
                  const canTrash =
                    hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE) &&
                    hg.rooms.every((r) => r.leaseState === 'VACANT' || r.leaseState === 'EXPIRED');
                  return (
                    <tr key={hg.housingId} className="hover:bg-[#f8fbff]">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-[#191b2e]">{hg.title}</div>
                        <div className="text-[11px] text-[#8b8fa3]">{hg.subtitle}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[#4f5368]">
                        {BUSINESS_TYPE_LABELS[hg.businessType] || hg.businessType}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-[#4f5368]">
                        共 {hg.rooms.length} 间 · 已租 {leasedCnt} · 可租 {vacantCnt}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-[#191b2e] tabular-nums">
                        ¥{totalPricing.toFixed(2)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <Link
                            href="/contracts?tab=landlord"
                            className="mw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] text-[#245ce5]"
                          >
                            房东合同
                          </Link>
                          {hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE) && (
                            <button
                              type="button"
                              onClick={() => {
                                setModalError(null);
                                setAddRoomForm({
                                  roomNumber: `${String.fromCharCode(65 + hg.rooms.length)}室`,
                                  pricingAmount: hg.rooms[0]?.pricingAmount || '2500.00',
                                  floorNumber: 3,
                                });
                                setAddRoomHousing({ housingId: hg.housingId, title: hg.title });
                              }}
                              className="mw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]"
                            >
                              <Plus className="h-3 w-3" />
                              加房间
                            </button>
                          )}
                          {canTrash && (
                            <button
                              type="button"
                              onClick={() => {
                                setModalError(null);
                                setDeleteHousingTarget({ housingId: hg.housingId, title: hg.title });
                              }}
                              className="inline-flex items-center gap-1 rounded border border-[#dce4ec] px-2 py-1 text-[11px] text-[#647189] hover:border-[#f3c9cb] hover:text-[#a43e42]"
                            >
                              <Trash2 className="h-3 w-3" />
                              回收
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

        {/* VIEW 1: ROOM GRID BOARD (房态图) */}
        {subView === 'rooms' && viewMode === 'grid' && (
          <div className="space-y-4">
            {isLoading && (
              <div className="mw-card space-y-3 p-5">
                <div className="mw-skeleton h-5 w-48 rounded-md" />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="mw-skeleton h-28 rounded-[12px]" />
                  ))}
                </div>
              </div>
            )}
            {!isLoading && groupedHousings.length === 0 && (
              <div className="mw-card p-10 text-center text-[13px] text-[#8b8fa3]">当前筛选条件与数据范围下暂无可见房源</div>
            )}
            {groupedHousings.map((hg) => {
              const leasedCount = hg.rooms.filter((r) => r.leaseState === 'LEASED').length;
              const occupancyPct = hg.rooms.length > 0 ? Math.round((leasedCount / hg.rooms.length) * 100) : 0;
              const isCollapsed = collapsedHousingIds.includes(hg.housingId);
              return (
              <div key={hg.housingId} className="mw-card p-4">
                <div className={`${isCollapsed ? '' : 'mb-3 border-b border-[#f3f6fa] pb-2.5'} flex flex-wrap items-center justify-between gap-2`}>
                  <button
                    type="button"
                    onClick={() => toggleCollapseHousing(hg.housingId)}
                    className="flex items-center gap-2 text-left transition hover:text-[#245ce5]"
                  >
                    <ChevronRight
                      className={`h-4 w-4 shrink-0 text-[#8b8fa3] transition-transform duration-150 ${isCollapsed ? '' : 'rotate-90 text-[#245ce5]'}`}
                    />
                    <Building2 className="h-4 w-4 shrink-0 text-[#245ce5]" />
                    <span className="text-[14px] font-semibold text-[#191b2e]">{hg.title}</span>
                    <span className="text-[12px] text-[#8b8fa3]">{hg.subtitle}</span>
                  </button>
                  <div className="flex items-center gap-2.5 text-[11px] text-[#647189] tabular-nums">
                    <div className="hidden items-center gap-1.5 sm:flex">
                      <span className="text-[#8b8fa3]">出租率</span>
                      <div className="h-1.5 w-14 overflow-hidden rounded-full bg-[#e6ecf6]">
                        <div className="mw-bar-fill h-full rounded-full bg-[#245ce5]" style={{ width: `${occupancyPct}%` }} />
                      </div>
                      <span className="font-medium text-[#191b2e]">{occupancyPct}%</span>
                    </div>
                    <span>
                      共 {hg.rooms.length} 间 · 可租 {hg.rooms.filter((r) => r.leaseState === 'VACANT' && !r.isFrozen).length} 间
                    </span>
                    {hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE) && (
                      <button
                        type="button"
                        onClick={() => {
                          setModalError(null);
                          setAddRoomForm({
                            roomNumber: `${String.fromCharCode(65 + hg.rooms.length)}室`,
                            pricingAmount: hg.rooms[0]?.pricingAmount || '2500.00',
                            floorNumber: 3,
                          });
                          setAddRoomHousing({ housingId: hg.housingId, title: hg.title });
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-[#bfd6ff] bg-[#e4eeff] px-2 py-0.5 text-[11px] font-medium text-[#185bb1] transition hover:bg-[#d5e4ff]"
                      >
                        <Plus className="h-3 w-3" />
                        加房间
                      </button>
                    )}
                    {hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE) &&
                      hg.rooms.every((r) => r.leaseState === 'VACANT' || r.leaseState === 'EXPIRED') && (
                        <button
                          type="button"
                          onClick={() => {
                            setModalError(null);
                            setDeleteHousingTarget({ housingId: hg.housingId, title: hg.title });
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-[#dce4ec] bg-[#f8fbff] px-2 py-0.5 text-[11px] text-[#647189] transition hover:border-[#f3c9cb] hover:text-[#a43e42]"
                        >
                          <Trash2 className="h-3 w-3" />
                          移入回收站
                        </button>
                      )}
                  </div>
                </div>

                {!isCollapsed && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {hg.rooms.map((r) => {
                      const accent = CARD_ACCENT_STYLES[r.leaseState];
                      const badge = ROOM_LEASE_BADGES[r.leaseState];
                      return (
                        <div
                          key={r.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedRoom(r)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedRoom(r);
                            }
                          }}
                          className={`mw-room-card group relative flex h-full cursor-pointer flex-col overflow-hidden rounded-[12px] border text-left ${accent.border} ${accent.cardBg} ${
                            selectedRoom?.id === r.id ? 'ring-2 ring-[#245ce5]' : ''
                          }`}
                        >
                          <div className={`h-1 w-full shrink-0 ${r.isFrozen ? 'bg-[#a43e42]' : accent.bar}`} />
                          <div className="flex flex-1 flex-col justify-between p-3.5">
                            <div>
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-[14px] font-semibold text-[#191b2e]">{r.roomNumber}</span>
                                <div className="flex items-center gap-1">
                                  <span className={badge.className}>{badge.label}</span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const rect = e.currentTarget.getBoundingClientRect();
                                      setViewMenuOpen(false);
                                      setBatchMenuOpen(false);
                                      setRoomActionMenu((prev) =>
                                        prev?.room.id === r.id
                                          ? null
                                          : {
                                              room: r,
                                              x: Math.min(Math.max(12, rect.right - 220), window.innerWidth - 232),
                                              y: Math.min(rect.bottom + 4, window.innerHeight - 320),
                                            },
                                      );
                                    }}
                                    className="inline-flex items-center gap-0.5 rounded-md border border-[#dce4ec]/90 bg-white/95 px-1.5 py-0.5 text-[10.5px] font-medium text-[#245ce5] transition hover:border-[#245ce5]/40 hover:bg-[#e4eeff]"
                                  >
                                    操作
                                    <ChevronDown className="h-3 w-3" />
                                  </button>
                                </div>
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
                                    : '点击查看详情或右上角办理业务'}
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
                              {r.treatBarter && (
                                <span className="rounded bg-[#fef7ec] px-1.5 py-0.5 text-[10px] font-medium text-[#9a5b10]">
                                  待换房
                                </span>
                              )}
                              {r.treatSublease && (
                                <span className="rounded bg-[#fef7ec] px-1.5 py-0.5 text-[10px] font-medium text-[#9a5b10]">
                                  待转租
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              );
            })}
          </div>
        )}

        {/* VIEW 2: HIGH-DENSITY TABLE VIEW (ZERO WRAP, FITS 1280PX DESKTOP) */}
        {subView === 'rooms' && viewMode === 'table' && (
          <div className="space-y-2">
            {selectedRoomIds.length > 0 && (
              <div className="mw-card flex flex-wrap items-center justify-between gap-2 border-[#bfd6ff] bg-[#f4f8ff] px-3.5 py-2 text-[12px]">
                <span className="font-medium text-[#185bb1]">已勾选 {selectedRoomIds.length} 间房源</span>
                <div className="flex items-center gap-2">
                  {hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE) && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalError(null);
                        setBatchPriceForm({ mode: 'DELTA_AMOUNT', value: '' });
                        setBatchPriceOpen(true);
                      }}
                      className="mw-btn-primary inline-flex items-center gap-1 px-3 py-1 text-[11.5px] font-medium"
                    >
                      <Edit3 className="h-3 w-3" /> 批量调价 ({selectedRoomIds.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedRoomIds([])}
                    className="mw-btn-secondary px-2.5 py-1 text-[11.5px]"
                  >
                    清空选择
                  </button>
                </div>
              </div>
            )}
            <div className="mw-card overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead className="border-b border-[#dce4ec] bg-[#f8fbff] text-[12px] font-semibold text-[#596b7d]">
                  <tr>
                    <th className="w-8 px-2.5 py-2.5">
                      <input
                        type="checkbox"
                        aria-label="全选本页房源"
                        checked={rooms.length > 0 && rooms.every((r) => selectedRoomIds.includes(r.id))}
                        onChange={(e) => setSelectedRoomIds(e.target.checked ? rooms.map((r) => r.id) : [])}
                      />
                    </th>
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
                        <td className="px-2.5 py-2.5">
                          <input
                            type="checkbox"
                            aria-label={`选择 ${r.houseCode}-${r.roomNumber}`}
                            checked={selectedRoomIds.includes(r.id)}
                            onChange={(e) => {
                              setSelectedRoomIds((prev) =>
                                e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id),
                              );
                            }}
                          />
                        </td>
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
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedRoom(r)}
                            className="mw-btn-secondary whitespace-nowrap px-2 py-1 text-[11.5px] font-medium text-[#191b2e]"
                          >
                            详情
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              setViewMenuOpen(false);
                              setBatchMenuOpen(false);
                              setRoomActionMenu((prev) =>
                                prev?.room.id === r.id
                                  ? null
                                  : {
                                      room: r,
                                      x: Math.min(Math.max(12, rect.right - 220), window.innerWidth - 232),
                                      y: Math.min(rect.bottom + 4, window.innerHeight - 320),
                                    },
                              );
                            }}
                            className="inline-flex items-center gap-0.5 whitespace-nowrap rounded-[8px] border border-[#bfd6ff] bg-[#e4eeff] px-2 py-1 text-[11.5px] font-medium text-[#185bb1] hover:bg-[#d5e4ff]"
                          >
                            操作
                            <ChevronDown className="h-3 w-3" />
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
        )}

        {/* QFT Summary Footer Bar (v-table-pro__footer) */}
        <div className="mw-qft-footer">
          <div className="flex flex-wrap items-center gap-3 tabular-nums">
            <span>
              当前展示：<strong className="font-semibold text-[#191b2e]">{groupedHousings.length}</strong> 套 /{' '}
              <strong className="font-semibold text-[#191b2e]">{rooms.length}</strong> 间
            </span>
            <span className="text-[#216c54]">可租 {stats?.vacantRooms ?? 0}</span>
            <span className="text-[#9a5b10]">已定 {stats?.reservedRooms ?? 0}</span>
            <span className="text-[#185bb1]">在租 {stats?.leasedRooms ?? 0}</span>
            <span className="text-[#a43e42]">到期 {stats?.expiredRooms ?? 0}</span>
          </div>
          <div className="flex items-center gap-3 tabular-nums">
            <span>
              月租盘口合计：<strong className="font-mono font-semibold text-[#191b2e]">¥{stats?.expectedMonthlyRentTotal ?? '0.00'}</strong>
            </span>
          </div>
        </div>

        {/* Inline Floating State-Driven Action Menu Popover (Card & Table 操作 ▾) */}
        {roomActionMenu && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: roomActionMenu.x, top: roomActionMenu.y }}
            className="mw-popover fixed z-50 w-[220px] p-2 text-[12px]"
          >
            <div className="border-b border-[#f0f4f9] px-2 pb-1.5 mb-1 flex items-center justify-between">
              <span className="truncate font-semibold text-[#191b2e]">
                {roomActionMenu.room.doorNumber} · {roomActionMenu.room.roomNumber}
              </span>
              <span className="text-[10.5px] text-[#8b8fa3]">
                {ROOM_LEASE_BADGES[roomActionMenu.room.leaseState]?.label}
              </span>
            </div>
            <div className="max-h-60 space-y-0.5 overflow-y-auto">
              {roomActionMenu.room.availableActions.map((act) => {
                const meta = ROOM_ACTION_META[act];
                if (!meta) return null;
                return (
                  <button
                    key={act}
                    type="button"
                    onClick={() => runRoomAction(roomActionMenu.room, act)}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition ${
                      meta.tone === 'primary'
                        ? 'font-semibold text-[#185bb1] hover:bg-[#e4eeff]'
                        : meta.tone === 'danger'
                          ? 'text-[#a43e42] hover:bg-[#fff6f5]'
                          : 'text-[#3b4459] hover:bg-[#f3f6fa]'
                    }`}
                  >
                    <span>{meta.label}</span>
                    <span className="text-[10px] text-[#8b8fa3]">{meta.group}</span>
                  </button>
                );
              })}
              <div className="my-1 border-t border-[#f0f4f9]" />
              <button
                type="button"
                onClick={() => {
                  const target = roomActionMenu.room;
                  setRoomActionMenu(null);
                  void toggleFlag(target, 'isDirty');
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[#526077] hover:bg-[#f3f6fa]"
              >
                <span>{roomActionMenu.room.isDirty ? '取消脏房标记' : '设为脏房'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = roomActionMenu.room;
                  setRoomActionMenu(null);
                  void toggleFlag(target, 'isFrozen');
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[#526077] hover:bg-[#f3f6fa]"
              >
                <span>{roomActionMenu.room.isFrozen ? '解除冻结' : '冻结房源'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = roomActionMenu.room;
                  setRoomActionMenu(null);
                  setSelectedRoom(target);
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left font-medium text-[#245ce5] hover:bg-[#e4eeff]/60"
              >
                <span>打开完整房间档案</span>
              </button>
              {hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE) &&
                (roomActionMenu.room.leaseState === 'VACANT' || roomActionMenu.room.leaseState === 'EXPIRED') && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = roomActionMenu.room;
                      setRoomActionMenu(null);
                      setModalError(null);
                      setDeleteRoomTarget(target);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[#a43e42] hover:bg-[#fff6f5]"
                  >
                    <span>删除房间（移入回收站）</span>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
            </div>
          </div>
        )}

        {/* RIGHT-SIDE QFT TABBED ROOM OPERATION DRAWER */}
        {selectedRoom && (
          <div className="fixed inset-0 z-40 flex justify-end bg-[#191b2e]/20 backdrop-blur-[1px]">
            <div className="flex h-full w-full max-w-md flex-col border-l border-[#dce4ec] bg-white shadow-2xl">
              <div className="flex items-start justify-between gap-2 border-b border-[#dce4ec] px-5 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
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
                <div className="flex shrink-0 items-center gap-1.5">
                  {selectedRoom.availableActions.includes('register_tenant') && (
                    <button
                      type="button"
                      onClick={() => runRoomAction(selectedRoom, 'register_tenant')}
                      className="mw-btn-primary px-2.5 py-1.5 text-[11.5px] font-medium"
                    >
                      登记租客
                    </button>
                  )}
                  {selectedRoom.availableActions.includes('checkout') && (
                    <button
                      type="button"
                      onClick={() => runRoomAction(selectedRoom, 'checkout')}
                      className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-2.5 py-1.5 text-[11.5px] font-medium text-[#a43e42] hover:bg-[#feeceb]"
                    >
                      办理退房
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedRoom(null)}
                    className="rounded-lg p-1.5 text-[#8b8fa3] hover:bg-[#f3f6fa]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* 5 QFT Drawer Tabs */}
              <div className="flex overflow-x-auto border-b border-[#dce4ec] bg-[#f8fbff] px-5 pt-2 text-[12px] font-medium">
                {[
                  { id: 'overview' as const, label: '房间概况' },
                  { id: 'actions' as const, label: '业务办理' },
                  { id: 'iot' as const, label: `智能硬件 (${roomDetail?.smartDevices?.length ?? 0})` },
                  { id: 'items' as const, label: '交割与状态' },
                  { id: 'logs' as const, label: '水电与日志' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDrawerTab(t.id)}
                    className={`border-b-2 px-3 pb-2.5 pt-1 transition ${
                      drawerTab === t.id
                        ? 'border-[#245ce5] font-semibold text-[#185bb1]'
                        : 'border-transparent text-[#647189] hover:text-[#191b2e]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto p-5 text-[13px]">
                {/* TAB 1: OVERVIEW */}
                {drawerTab === 'overview' && (
                  <>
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
                        <div className="mt-0.5 text-[#191b2e]">
                          {selectedRoom.activeTenantNameMasked
                            ? `${selectedRoom.activeTenantNameMasked} (${selectedRoom.activeTenantPhoneMasked || ''})`
                            : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#8b8fa3]">空置天数</div>
                        <div className="mt-0.5 tabular-nums text-[#191b2e]">{selectedRoom.vacantDays} 天</div>
                      </div>
                    </div>

                    {matchedContract && (selectedRoom.leaseState === 'LEASED' || selectedRoom.leaseState === 'EXPIRED') && (
                      <div className="rounded-[12px] border border-[#bfd6ff] bg-[#f4f8ff] p-3.5 text-[12px]">
                        <div className="flex items-center justify-between font-semibold text-[#185bb1]">
                          <span>当前关联履约合同：{matchedContract.contractNo}</span>
                          <Link href="/contracts?tab=tenant" className="text-[11px] underline">
                            合同详情
                          </Link>
                        </div>
                        <div className="mt-1.5 text-[#4f5368] tabular-nums">
                          到期日 {matchedContract.contractEnd} · 月租 ¥{matchedContract.rentPrice} · 押金 ¥{matchedContract.depositMoney}
                        </div>
                      </div>
                    )}

                    {roomDetail?.earnestSummary && roomDetail.earnestSummary.billCount > 0 && (
                      <div className="rounded-[12px] border border-[#f3d9a8] bg-[#fef7ec]/80 p-3.5 text-[12px] text-[#9a5b10]">
                        <div className="font-semibold">当前房源有效定金档案 ({roomDetail.earnestSummary.billCount} 笔)</div>
                        <div className="mt-1 flex justify-between">
                          <span>意向客：{roomDetail.earnestSummary.latestCounterpartyName || '待核对'}</span>
                          <span className="font-mono font-semibold">
                            应收 ¥{roomDetail.earnestSummary.totalAmount} · 已实收 ¥{roomDetail.earnestSummary.settledAmount}
                          </span>
                        </div>
                      </div>
                    )}

                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[12px] font-semibold text-[#4f5368]">常用快捷办理</span>
                        <button
                          type="button"
                          onClick={() => setDrawerTab('actions')}
                          className="text-[11px] font-medium text-[#245ce5] hover:underline"
                        >
                          查看全部 ({selectedRoom.availableActions.length}) →
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {selectedRoom.availableActions.slice(0, 6).map((act) => {
                          const meta = ROOM_ACTION_META[act];
                          if (!meta) return null;
                          return (
                            <button
                              key={act}
                              type="button"
                              onClick={() => runRoomAction(selectedRoom, act)}
                              className={`inline-flex items-center justify-center gap-1.5 rounded-[8px] py-2 text-[12px] font-medium ${
                                meta.tone === 'primary'
                                  ? 'mw-btn-primary'
                                  : meta.tone === 'danger'
                                    ? 'border border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42] hover:bg-[#feeceb]'
                                    : meta.tone === 'amber'
                                      ? 'border border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10] hover:bg-[#fdf0d8]'
                                      : 'mw-btn-secondary'
                              }`}
                            >
                              {meta.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-[11px] border border-[#dce4ec] bg-[#f8fbff] px-3.5 py-2.5 text-[12px]">
                      <span className="text-[#4f5368]">
                        已绑智能硬件：<strong>{roomDetail?.smartDevices?.length ?? 0}</strong> 台
                      </span>
                      <button
                        type="button"
                        onClick={() => setDrawerTab('iot')}
                        className="font-medium text-[#245ce5] hover:underline"
                      >
                        开门 / 控电 →
                      </button>
                    </div>
                  </>
                )}

                {/* TAB 2: STATE-DRIVEN BUSINESS ACTIONS */}
                {drawerTab === 'actions' && (
                  <div className="space-y-4">
                    <div className="text-[12px] font-semibold text-[#4f5368]">全部可用业务办理</div>
                    <div className="grid grid-cols-2 gap-2">
                      {selectedRoom.availableActions.map((act) => {
                        const meta = ROOM_ACTION_META[act];
                        if (!meta) return null;
                        const iconMap: Record<string, React.ReactNode> = {
                          register_tenant: <FilePlus2 className="h-3.5 w-3.5" />,
                          register_deposit: <BookmarkCheck className="h-3.5 w-3.5" />,
                          refund_deposit: <RotateCcw className="h-3.5 w-3.5" />,
                          tenant_bill: <Receipt className="h-3.5 w-3.5 text-[#245ce5]" />,
                          checkout: <LogOut className="h-3.5 w-3.5" />,
                          renew: <RefreshCw className="h-3.5 w-3.5 text-[#245ce5]" />,
                          extend: <CalendarPlus className="h-3.5 w-3.5 text-[#245ce5]" />,
                          exchange: <ArrowLeftRight className="h-3.5 w-3.5 text-[#245ce5]" />,
                          transfer: <ArrowLeftRight className="h-3.5 w-3.5 text-[#9a5b10]" />,
                          cash_coupon: <Gift className="h-3.5 w-3.5 text-[#9a5b10]" />,
                          add_arrears: <Receipt className="h-3.5 w-3.5 text-[#a43e42]" />,
                          edit_room: <Edit3 className="h-3.5 w-3.5 text-[#526077]" />,
                          delivery_assets: <PackageCheck className="h-3.5 w-3.5 text-[#216c54]" />,
                          repair: <Wrench className="h-3.5 w-3.5 text-[#245ce5]" />,
                          clean: <Sparkles className="h-3.5 w-3.5 text-[#216c54]" />,
                          quick_bill: <Receipt className="h-3.5 w-3.5 text-[#245ce5]" />,
                        };
                        return (
                          <button
                            key={act}
                            type="button"
                            onClick={() => runRoomAction(selectedRoom, act)}
                            className={`inline-flex items-center justify-center gap-1.5 rounded-[8px] py-2 text-[12px] font-medium ${
                              meta.tone === 'primary'
                                ? 'mw-btn-primary'
                                : meta.tone === 'danger'
                                  ? 'border border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42] hover:bg-[#feeceb]'
                                  : meta.tone === 'amber'
                                    ? 'border border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10] hover:bg-[#fdf0d8]'
                                    : 'mw-btn-secondary'
                            }`}
                          >
                            {iconMap[act]}
                            {meta.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* TAB 3: BOUND SMART IOT DEVICES */}
                {drawerTab === 'iot' && (
                  <div>
                    <div className="mb-2.5 text-[12px] font-semibold text-[#4f5368]">
                      绑定智能门锁与水电表 ({roomDetail?.smartDevices?.length ?? 0} 台)
                    </div>
                    {!roomDetail?.smartDevices || roomDetail.smartDevices.length === 0 ? (
                      <div className="rounded-[10px] border border-dashed border-[#dce4ec] p-5 text-center text-[12px] text-[#8b8fa3]">
                        当前房间暂未绑定智能门锁/电表，可在“智能硬件”中绑表
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {roomDetail.smartDevices.map((d) => (
                          <div
                            key={d.id}
                            className="flex items-center justify-between rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] px-3 py-2.5 text-[12px]"
                          >
                            <div>
                              <div className="font-mono font-semibold text-[#191b2e]">
                                {IOT_DEVICE_TYPE_LABELS[d.deviceType] || d.deviceType} · {d.deviceSerialNo}
                              </div>
                              <div className="flex items-center gap-1 text-[11px] text-[#647189]">
                                <span>{d.brandName}</span>
                                <span>·</span>
                                <span className="inline-flex items-center gap-1">
                                  {d.onlineState === 'ONLINE' && <span className="mw-live-dot h-1.5 w-1.5 rounded-full bg-[#216c54]" />}
                                  {ONLINE_STATE_LABELS[d.onlineState] || d.onlineState}
                                </span>
                                {d.relayState ? ` · 继电器 ${d.relayState}` : ''}
                                {d.batteryPct !== null ? ` · 电量 ${d.batteryPct}%` : ''}
                              </div>
                            </div>
                            <div className="flex gap-1">
                              {d.deviceType === 'SMART_LOCK' ? (
                                <button
                                  type="button"
                                  onClick={() => void handleRemoteDeviceCmd(d.id, 'UNLOCK')}
                                  className="mw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]"
                                >
                                  <KeyRound className="h-3 w-3 text-[#245ce5]" />
                                  远程开锁
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleRemoteDeviceCmd(d.id, 'POWER_ON')}
                                    className="mw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px]"
                                  >
                                    <Zap className="h-3 w-3 text-[#216c54]" />
                                    通电
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleRemoteDeviceCmd(d.id, 'POWER_OFF')}
                                    className="inline-flex items-center gap-1 rounded border border-[#f3c9cb] bg-[#fff6f5] px-2 py-1 text-[11px] text-[#a43e42]"
                                  >
                                    断电
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 4: DELIVERY ASSETS & ORTHOGONAL ROOM FLAGS */}
                {drawerTab === 'items' && (
                  <div className="space-y-5">
                    <div>
                      <div className="mb-2 text-[12px] font-semibold text-[#4f5368]">房态标记</div>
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

                    <div className="rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-4">
                      <div className="text-[12px] font-semibold text-[#191b2e]">房间配置与物品交割单</div>
                      <p className="mt-1 text-[11.5px] text-[#647189]">管理当前房间配套家具家电数量、成色与交割核验状态</p>
                      <button
                        type="button"
                        onClick={() => {
                          setModalError(null);
                          setDeliveryModalRoom(selectedRoom);
                        }}
                        className="mw-btn-primary mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium"
                      >
                        <PackageCheck className="h-3.5 w-3.5" />
                        打开交割物品清单
                      </button>
                    </div>

                    {hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE) &&
                      (selectedRoom.leaseState === 'VACANT' || selectedRoom.leaseState === 'EXPIRED') && (
                        <div className="rounded-[12px] border border-[#f3c9cb] bg-[#fff6f5] p-4">
                          <div className="text-[12px] font-semibold text-[#a43e42]">删除房间 / 移入回收站</div>
                          <p className="mt-1 text-[11.5px] text-[#7a3f42]">
                            支持单间下架并释放配额；如后续需重新出租，可在「设置 → 房源回收站 → 已删房间」一键恢复。
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null);
                              setDeleteRoomTarget(selectedRoom);
                            }}
                            className="mt-3 inline-flex items-center gap-1.5 rounded-[8px] border border-[#e7b4b7] bg-white px-3 py-1.5 text-[12px] font-medium text-[#a43e42] hover:bg-[#fff1f0]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            删除房间（移入回收站）
                          </button>
                        </div>
                      )}
                  </div>
                )}

                {/* TAB 5: METER RECORDS & AUDIT LOGS */}
                {drawerTab === 'logs' && (
                  <div className="space-y-4">
                    <div>
                      <div className="mb-2 flex items-center justify-between text-[12px] font-semibold text-[#4f5368]">
                        <span>智能表计充值/抄表日志 ({roomDetail?.recentMeterRecords?.length ?? 0})</span>
                        <Link href="/iot" className="text-[11px] font-medium text-[#245ce5] hover:underline">
                          前往智能硬件 →
                        </Link>
                      </div>
                      <div className="space-y-2">
                        {(roomDetail?.recentMeterRecords || []).map((rec) => (
                          <div key={rec.id} className="rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-2.5 text-[12px]">
                            <div className="flex items-center justify-between font-medium text-[#191b2e]">
                              <span>
                                {rec.deviceSerialNo} · {IOT_METER_EVENT_LABELS[rec.eventType] || rec.eventType}
                              </span>
                              {rec.amountYuan && <span className="font-mono text-[#245ce5]">¥{rec.amountYuan}</span>}
                            </div>
                            <div className="mt-0.5 flex justify-between font-mono text-[11px] text-[#647189]">
                              <span>变动 {rec.quantityDelta ?? '-'} / 余 {rec.readingAfter ?? '-'}</span>
                              <span>{rec.createdAt.slice(0, 16).replace('T', ' ')}</span>
                            </div>
                            {rec.remark && <div className="mt-1 text-[11px] text-[#4f5368]">{rec.remark}</div>}
                          </div>
                        ))}
                        {(!roomDetail?.recentMeterRecords || roomDetail.recentMeterRecords.length === 0) && (
                          <div className="rounded-[10px] border border-dashed border-[#dce4ec] py-5 text-center text-[12px] text-[#8b8fa3]">
                            暂无房间水电表计流水
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="mb-2 text-[12px] font-semibold text-[#4f5368]">
                        房源调价与状态变更审计 ({roomDetail?.recentAuditLogs?.length ?? 0})
                      </div>
                      <div className="space-y-2">
                        {(roomDetail?.recentAuditLogs || []).map((log) => (
                          <div key={log.id} className="rounded-[10px] border border-[#dce4ec] bg-white p-2.5 text-[12px]">
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-[#191b2e]">
                                {ROOM_AUDIT_ACTION_LABELS[log.actionCode] || log.actionCode}
                              </span>
                              {log.deltaAmount && (
                                <span className={`font-mono text-[11.5px] font-semibold ${Number(log.deltaAmount) >= 0 ? 'text-[#216c54]' : 'text-[#a43e42]'}`}>
                                  {Number(log.deltaAmount) >= 0 ? '+' : ''}¥{log.deltaAmount}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 font-mono text-[11px] text-[#647189]">
                              {log.beforeState?.pricingAmount !== undefined && log.afterState?.pricingAmount !== undefined
                                ? `定价：¥${String(log.beforeState.pricingAmount)} → ¥${String(log.afterState.pricingAmount)}`
                                : JSON.stringify(log.afterState || {})}
                            </div>
                            <div className="mt-0.5 font-mono text-[10.5px] text-[#8b8fa3]">{log.createdAt.slice(0, 19).replace('T', ' ')}</div>
                          </div>
                        ))}
                        {(!roomDetail?.recentAuditLogs || roomDetail.recentAuditLogs.length === 0) && (
                          <div className="rounded-[10px] border border-dashed border-[#dce4ec] py-5 text-center text-[12px] text-[#8b8fa3]">
                            暂无房态及调价审计日志
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Batch Pricing Modal */}
        {batchPriceOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleBatchPricing(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl text-[12px]">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">批量调整挂牌月租 ({selectedRoomIds.length} 间)</h3>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[#a43e42]">{modalError}</div>}
              <div>
                <label className="mb-1 block text-[#526077]">调价方式</label>
                <MwSelect
                  size="md"
                  value={batchPriceForm.mode}
                  onChange={(e) => setBatchPriceForm({ ...batchPriceForm, mode: e.target.value as typeof batchPriceForm.mode })}
                  className="w-full"
                >
                  <option value="DELTA_AMOUNT">统一加价 / 降价 (按固定金额 ± 元)</option>
                  <option value="DELTA_PCT">按百分比上浮 / 下调 (%)</option>
                  <option value="FIXED">统一设置为指定月租 (元)</option>
                </MwSelect>
              </div>
              <div>
                <label className="mb-1 block text-[#526077]">
                  {batchPriceForm.mode === 'FIXED'
                    ? '统一新月租金额 (元)'
                    : batchPriceForm.mode === 'DELTA_AMOUNT'
                      ? '增减金额 (正数涨价，负数降价如 -100)'
                      : '调整百分比 (正数上调，负数下调如 -5)'}
                </label>
                <input
                  required
                  placeholder={batchPriceForm.mode === 'FIXED' ? '如 2900' : batchPriceForm.mode === 'DELTA_AMOUNT' ? '如 100 或 -100' : '如 5 或 -5'}
                  value={batchPriceForm.value}
                  onChange={(e) => setBatchPriceForm({ ...batchPriceForm, value: e.target.value })}
                  className="h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setBatchPriceOpen(false)} className="mw-btn-secondary px-3.5 py-2">
                  取消
                </button>
                <button type="submit" className="mw-btn-primary px-4 py-2 font-medium">
                  确认批量调价
                </button>
              </div>
            </form>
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
              {renderModalError()}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">业态模式</label>
                  <MwSelect
                    size="md"
                    value={housingForm.businessType}
                    onChange={(e) =>
                      setHousingForm({ ...housingForm, businessType: e.target.value as 'CENTRALIZED' | 'WHOLE' | 'JOINT' })
                    }
                    className="mt-1 w-full"
                  >
                    <option value="WHOLE">整租</option>
                    <option value="JOINT">合租</option>
                    <option value="CENTRALIZED">集中式</option>
                  </MwSelect>
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">所属门店</label>
                  <MwSelect
                    size="md"
                    value={housingForm.storeId || stores?.[0]?.id || profile?.storeId || ''}
                    onChange={(e) => setHousingForm({ ...housingForm, storeId: e.target.value })}
                    className="mt-1 w-full"
                  >
                    {stores?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.storeName}
                      </option>
                    )) ?? <option value={profile?.storeId}>当前门店</option>}
                  </MwSelect>
                </div>
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">所属小区 / 项目</label>
                <MwSelect
                  size="md"
                  value={housingForm.communityId || communities?.[0]?.id || ''}
                  onChange={(e) => setHousingForm({ ...housingForm, communityId: e.target.value })}
                  className="mt-1 w-full"
                >
                  {communities?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.communityName}
                    </option>
                  ))}
                </MwSelect>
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

        {/* Quick 2-Step Contract Modal from Room */}
        {contractModalRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <div className="max-h-[92vh] w-full max-w-xl space-y-3 overflow-y-auto rounded-[20px] bg-white p-6 shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[16px] font-semibold text-[#191b2e]">
                  {contractStep === 1 ? '步骤 1/2：录入租客签约条款' : '步骤 2/2：核对生成账单明细'} — {contractModalRoom.houseCode} · {contractModalRoom.roomNumber}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setContractModalRoom(null);
                  }}
                  className="rounded p-1 text-[#8b8fa3] hover:bg-[#f3f6fa]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {contractStep === 1 ? (
                <form onSubmit={(e) => void handlePreviewContractBills(e)} className="space-y-3">
                  {renderModalError()}
                  {roomDetail?.earnestSummary && roomDetail.earnestSummary.billCount > 0 && (
                    <div className="rounded-[8px] border border-[#f3d9a8] bg-[#fef7ec] px-3 py-2 text-[12px] text-[#9a5b10]">
                      已检测到该房间存在 ¥{roomDetail.earnestSummary.totalAmount} 有效定金单，签约首期账单将自动扣减定金。
                    </div>
                  )}
                  {rentalDefaultRules && rentalDefaultRules.length > 0 && (
                    <div className="rounded-[8px] bg-[#f8fbff] px-3 py-1.5 text-[11px] text-[#647189]">
                      门店默认租务规则已同步加载（提前催租天数：{String(rentalDefaultRules[0]?.effectiveValue?.advanceDays ?? 15)} 天）
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">租客姓名</label>
                      <input
                        required
                        placeholder="请输入租客真实姓名"
                        value={contractForm.counterpartyName}
                        onChange={(e) => setContractForm({ ...contractForm, counterpartyName: e.target.value })}
                        className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]"
                      />
                    </div>
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">租客手机</label>
                      <input
                        required
                        placeholder="请输入11位手机号"
                        value={contractForm.counterpartyPhone}
                        onChange={(e) => setContractForm({ ...contractForm, counterpartyPhone: e.target.value })}
                        className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">起租日</label>
                      <input type="date" required value={contractForm.contractStart} onChange={(e) => setContractForm({ ...contractForm, contractStart: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                    </div>
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">到期日</label>
                      <input type="date" required value={contractForm.contractEnd} onChange={(e) => setContractForm({ ...contractForm, contractEnd: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">月租 (元)</label>
                      <input required value={contractForm.rentPrice} onChange={(e) => setContractForm({ ...contractForm, rentPrice: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[13px]" />
                    </div>
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">押金 (元)</label>
                      <input required value={contractForm.depositMoney} onChange={(e) => setContractForm({ ...contractForm, depositMoney: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[13px]" />
                    </div>
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">付款周期</label>
                      <MwSelect
                        size="md"
                        value={contractForm.paymentMethodCode}
                        onChange={(e) => setContractForm({ ...contractForm, paymentMethodCode: e.target.value })}
                        className="mt-1 w-full"
                      >
                        <option value="monthly">按月付</option>
                        <option value="quarterly">按季付</option>
                        <option value="half_yearly">半年付</option>
                        <option value="yearly">年付</option>
                      </MwSelect>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">免租期 (天)</label>
                      <input type="number" min={0} value={contractForm.freeRentDays} onChange={(e) => setContractForm({ ...contractForm, freeRentDays: Number(e.target.value) })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
                    </div>
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">代金券抵扣 (元)</label>
                      <input value={contractForm.couponAmount} onChange={(e) => setContractForm({ ...contractForm, couponAmount: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-4 text-[12px] text-[#4f5368]">
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={contractForm.applyEarnestDeduction} onChange={(e) => setContractForm({ ...contractForm, applyEarnestDeduction: e.target.checked })} />
                      定金自动冲抵首期账单
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={contractForm.generateAllStageBills} onChange={(e) => setContractForm({ ...contractForm, generateAllStageBills: e.target.checked })} />
                      生成全周期分期账单
                    </label>
                  </div>
                  <div className="rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-2.5">
                    <div className="mb-1.5 flex items-center justify-between text-[12px] font-medium text-[#4f5368]">
                      <span>一次性杂费 ({contractForm.otherFees.length} 项)</span>
                      <button
                        type="button"
                        onClick={() =>
                          setContractForm({
                            ...contractForm,
                            otherFees: [...contractForm.otherFees, { feeSubjectId: feeSubjects?.[0]?.id || '', amount: '100.00', remark: '房屋杂费' }],
                          })
                        }
                        className="text-[#245ce5] hover:underline"
                      >
                        + 添加杂费
                      </button>
                    </div>
                    {contractForm.otherFees.map((f, idx) => (
                      <div key={idx} className="mb-1 flex items-center gap-1.5">
                        <MwSelect
                          size="xs"
                          value={f.feeSubjectId}
                          onChange={(e) => {
                            const next = [...contractForm.otherFees];
                            next[idx] = { ...f, feeSubjectId: e.target.value };
                            setContractForm({ ...contractForm, otherFees: next });
                          }}
                          className="flex-1"
                        >
                          {feeSubjects?.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.subjectName}
                            </option>
                          ))}
                        </MwSelect>
                        <input
                          value={f.amount}
                          onChange={(e) => {
                            const next = [...contractForm.otherFees];
                            next[idx] = { ...f, amount: e.target.value };
                            setContractForm({ ...contractForm, otherFees: next });
                          }}
                          className="h-[30px] w-24 rounded border border-[#dce4ec] bg-white px-2 font-mono text-[12px]"
                        />
                        <button
                          type="button"
                          onClick={() => setContractForm({ ...contractForm, otherFees: contractForm.otherFees.filter((_, i) => i !== idx) })}
                          className="text-[#a43e42]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <ContractExtrasFields
                    showCohabitants
                    contractType={contractForm.contractType}
                    onContractTypeChange={(next) => setContractForm({ ...contractForm, contractType: next })}
                    annualEscalationPct={contractForm.annualEscalationPct}
                    onAnnualEscalationChange={(next) => setContractForm({ ...contractForm, annualEscalationPct: next })}
                    cohabitants={contractForm.cohabitants}
                    onCohabitantsChange={(next) => setContractForm({ ...contractForm, cohabitants: next })}
                    meterReadings={contractForm.meterReadings}
                    onMeterReadingsChange={(next) => setContractForm({ ...contractForm, meterReadings: next })}
                    remark={contractForm.remark}
                    onRemarkChange={(next) => setContractForm({ ...contractForm, remark: next })}
                  />
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setModalError(null);
                        setContractModalRoom(null);
                      }}
                      className="mw-btn-secondary px-3.5 py-2 text-[13px]"
                    >
                      取消
                    </button>
                    <button type="submit" disabled={previewLoading} className="mw-btn-primary px-4 py-2 text-[13px] font-medium disabled:opacity-60">
                      {previewLoading ? '正在试算账单...' : '下一步：核对账单'}
                    </button>
                  </div>
                </form>
              ) : (
                contractPreview && (
                  <ContractBillPreviewStep
                    preview={contractPreview}
                    submitting={submittingContract}
                    error={modalError}
                    onBack={() => {
                      setModalError(null);
                      setContractStep(1);
                    }}
                    onCancel={() => {
                      setModalError(null);
                      setContractModalRoom(null);
                    }}
                    onConfirmSubmit={handleQuickContract}
                  />
                )
              )}
            </div>
          </div>
        )}

        {/* Quick Bill Modal from Room */}
        {billModalRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleQuickBill(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">
                快速做账 — {billModalRoom.houseCode} · {billModalRoom.roomNumber}
              </h3>
              {renderModalError()}
              <div>
                <label className="text-[12px] font-medium text-[#526077]">收费对象</label>
                <input required placeholder="请输入收费对象姓名" value={billForm.counterpartyName} onChange={(e) => setBillForm({ ...billForm, counterpartyName: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">应收金额 (元)</label>
                <input required placeholder="例如 200 或 200.50" value={billForm.amount} onChange={(e) => setBillForm({ ...billForm, amount: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px] font-mono" />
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

        {/* Quick 2-Step Checkout Modal from Room */}
        {checkoutRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <div className="w-full max-w-md space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-semibold text-[#191b2e]">
                  {checkoutStep === 1 ? '步骤 1/2：退房清算试算' : '步骤 2/2：确认退款银行账户'} — {checkoutRoom.houseCode} · {checkoutRoom.roomNumber}
                </h3>
              </div>
              {renderModalError()}
              {checkoutStep === 1 ? (
                <>
                  {checkoutPreview?.latestWechatCheckout && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#bfd6ff] bg-[#e4eeff] p-2.5 text-[12px] text-[#185bb1]">
                      <span>小程序退房申请：{checkoutPreview.latestWechatCheckout.expectedDate}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setCheckoutDate(checkoutPreview.latestWechatCheckout!.expectedDate);
                          setCheckoutBank({
                            accountName: checkoutPreview.latestWechatCheckout!.refundAccountName || matchedContract?.counterpartyNameSnapshot || '',
                            bankName: checkoutPreview.latestWechatCheckout!.refundBankName || '中国工商银行',
                            accountNo: checkoutPreview.latestWechatCheckout!.refundAccountMasked || '',
                          });
                        }}
                        className="rounded bg-white px-2 py-0.5 font-medium text-[#245ce5]"
                      >
                        带入申请信息
                      </button>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">实际退房日</label>
                      <input type="date" value={checkoutDate} onChange={(e) => setCheckoutDate(e.target.value)} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                    </div>
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">退房原因</label>
                      <MwSelect
                        size="md"
                        value={checkoutTypeCode}
                        onChange={(e) => setCheckoutTypeCode(e.target.value)}
                        className="mt-1 w-full"
                      >
                        <option value="normal_expire">正常到期</option>
                        <option value="early_tenant">提前退房</option>
                        <option value="breach">违约退房</option>
                      </MwSelect>
                    </div>
                  </div>
                  {checkoutPreview && (
                    <div className="space-y-1.5 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-3.5 text-[13px]">
                      <div className="flex justify-between">
                        <span className="text-[#647189]">已持押金</span>
                        <span className="font-mono">¥{checkoutPreview.depositHeld}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#647189]">折算租金</span>
                        <span className="font-mono">-¥{checkoutPreview.proratedRentAmount}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#647189]">未结账单 ({checkoutPreview.unpaidBills?.length ?? 0} 笔)</span>
                        <span className="font-mono">-¥{checkoutPreview.unpaidBillsTotal}</span>
                      </div>
                      <div className="flex justify-between border-t border-[#dce4ec] pt-2 font-semibold">
                        <span>最终净退/应收 (含调整项)</span>
                        <span className="font-mono text-[#245ce5]">
                          ¥
                          {(
                            Number(checkoutPreview.netRefundOrCollect) -
                            checkoutAdjustments.filter((a) => a.direction === 'DEDUCT').reduce((s, a) => s + Number(a.amount || 0), 0) +
                            checkoutAdjustments.filter((a) => a.direction === 'REFUND').reduce((s, a) => s + Number(a.amount || 0), 0)
                          ).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  )}
                  <div className="rounded-[10px] border border-[#dce4ec] p-2.5 text-[12px]">
                    <div className="mb-1.5 flex items-center justify-between font-medium text-[#4f5368]">
                      <span>退房扣款 / 退费调整</span>
                      <button
                        type="button"
                        onClick={() => setCheckoutAdjustments([...checkoutAdjustments, { label: '水电杂费结算', direction: 'DEDUCT', amount: '50.00' }])}
                        className="text-[#245ce5] hover:underline"
                      >
                        + 添加加减项
                      </button>
                    </div>
                    {checkoutAdjustments.map((adj, idx) => (
                      <div key={idx} className="mb-1 flex items-center gap-1.5">
                        <input
                          value={adj.label}
                          onChange={(e) => {
                            const next = [...checkoutAdjustments];
                            next[idx] = { ...adj, label: e.target.value };
                            setCheckoutAdjustments(next);
                          }}
                          className="h-[30px] flex-1 rounded border border-[#dce4ec] px-2 text-[12px]"
                        />
                        <MwSelect
                          size="xs"
                          value={adj.direction}
                          onChange={(e) => {
                            const next = [...checkoutAdjustments];
                            next[idx] = { ...adj, direction: e.target.value as 'DEDUCT' | 'REFUND' };
                            setCheckoutAdjustments(next);
                          }}
                          className="w-[84px]"
                        >
                          <option value="DEDUCT">扣(-)</option>
                          <option value="REFUND">退(+)</option>
                        </MwSelect>
                        <input
                          value={adj.amount}
                          onChange={(e) => {
                            const next = [...checkoutAdjustments];
                            next[idx] = { ...adj, amount: e.target.value };
                            setCheckoutAdjustments(next);
                          }}
                          className="h-[30px] w-20 rounded border border-[#dce4ec] px-2 font-mono text-[12px]"
                        />
                      </div>
                    ))}
                  </div>
                  {checkoutPreview?.checkoutAuditRequired && (
                    <div className="rounded bg-[#fef7ec] px-2.5 py-1.5 text-[11px] text-[#9a5b10]">
                      ⚠️ 当前租户开启了退房审批门控，确认后需在审批中心批准释放房源
                    </div>
                  )}
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setCheckoutRoom(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                      取消
                    </button>
                    <button
                      type="button"
                      disabled={!matchedContract}
                      onClick={() => setCheckoutStep(2)}
                      className="mw-btn-primary px-4 py-2 text-[13px] font-medium"
                    >
                      下一步：核对退款账户
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-2.5">
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">收款人户名</label>
                      <input
                        placeholder={matchedContract?.counterpartyNameSnapshot || '租客姓名'}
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
                      <label className="text-[12px] font-medium text-[#526077]">银行卡号 (密文归档)</label>
                      <input
                        placeholder="6222..."
                        value={checkoutBank.accountNo}
                        onChange={(e) => setCheckoutBank({ ...checkoutBank, accountNo: e.target.value })}
                        className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px] font-mono"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setCheckoutStep(1)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                      上一步
                    </button>
                    <button
                      type="button"
                      disabled={!matchedContract}
                      onClick={() => void handleConfirmRoomCheckout()}
                      className="inline-flex items-center gap-1 rounded-[8px] bg-[#a43e42] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#8d3337] disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" />
                      确认退房平账并释放房间
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Register Deposit Lock Modal */}
        {depositModalRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleRegisterDeposit(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">
                登记定金锁房 — {depositModalRoom.houseCode} · {depositModalRoom.roomNumber}
              </h3>
              {renderModalError()}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">交定人姓名</label>
                  <input required placeholder="请输入交定人姓名" value={depositForm.counterpartyName} onChange={(e) => setDepositForm({ ...depositForm, counterpartyName: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">联系电话</label>
                  <input required placeholder="请输入11位手机号" value={depositForm.counterpartyPhone} onChange={(e) => setDepositForm({ ...depositForm, counterpartyPhone: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">定金金额 (元)</label>
                  <input required placeholder="例如 1000" value={depositForm.depositAmount} onChange={(e) => setDepositForm({ ...depositForm, depositAmount: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">预计签约入住日</label>
                  <input type="date" required value={depositForm.expectedMoveInDate} onChange={(e) => setDepositForm({ ...depositForm, expectedMoveInDate: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">定金条款备注</label>
                <input value={depositForm.remark} onChange={(e) => setDepositForm({ ...depositForm, remark: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setDepositModalRoom(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">锁定房源并生成定金账单</button>
              </div>
            </form>
          </div>
        )}

        {/* Delivery Assets Editor Modal */}
        {deliveryModalRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleSaveDeliveryAssets(e)} className="w-full max-w-lg space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-semibold text-[#191b2e]">
                  房屋交割物品清单 — {deliveryModalRoom.houseCode} · {deliveryModalRoom.roomNumber}
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setDeliveryDraft((prev) => [
                      ...prev,
                      { itemCode: `ITEM_${prev.length + 1}`, itemName: '新增交割物品', quantity: 1, unitValue: '500.00', condition: 'GOOD', isVerified: true },
                    ])
                  }
                  className="mw-btn-secondary px-2.5 py-1 text-[12px]"
                >
                  + 添加配置项
                </button>
              </div>
              {renderModalError()}
              <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {deliveryDraft.length === 0 && (
                  <div className="rounded-lg border border-dashed border-[#dce4ec] p-6 text-center text-[12px] text-[#8b8fa3]">
                    暂无已核验物品，点击右上角“+ 添加配置项”录入清单
                  </div>
                )}
                {deliveryDraft.map((item, idx) => (
                  <div key={`${item.itemCode}-${idx}`} className="grid grid-cols-12 items-center gap-2 rounded-lg border border-[#dce4ec] bg-[#f8fbff] p-2 text-[12px]">
                    <input
                      value={item.itemName}
                      onChange={(e) => {
                        const next = [...deliveryDraft];
                        next[idx] = { ...item, itemName: e.target.value };
                        setDeliveryDraft(next);
                      }}
                      className="col-span-5 h-[32px] rounded border border-[#dce4ec] bg-white px-2"
                    />
                    <input
                      type="number"
                      min={1}
                      value={item.quantity}
                      onChange={(e) => {
                        const next = [...deliveryDraft];
                        next[idx] = { ...item, quantity: Number(e.target.value) };
                        setDeliveryDraft(next);
                      }}
                      className="col-span-2 h-[32px] rounded border border-[#dce4ec] bg-white px-2"
                    />
                    <input
                      value={item.unitValue}
                      onChange={(e) => {
                        const next = [...deliveryDraft];
                        next[idx] = { ...item, unitValue: e.target.value };
                        setDeliveryDraft(next);
                      }}
                      className="col-span-3 h-[32px] rounded border border-[#dce4ec] bg-white px-2 font-mono"
                    />
                    <label className="col-span-2 flex items-center gap-1 text-[11px]">
                      <input
                        type="checkbox"
                        checked={item.isVerified}
                        onChange={(e) => {
                          const next = [...deliveryDraft];
                          next[idx] = { ...item, isVerified: e.target.checked };
                          setDeliveryDraft(next);
                        }}
                      />
                      核验
                    </label>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setDeliveryModalRoom(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="mw-btn-secondary px-3.5 py-2 text-[13px] font-medium">仅保存交割单</button>
                <button
                  type="button"
                  onClick={(e) => void handleSaveDeliveryAssets(e as unknown as React.FormEvent, true)}
                  className="mw-btn-primary px-4 py-2 text-[13px] font-medium"
                >
                  保存并提交交割单审批
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Quick Repair/Clean Work Order Modal */}
        {workOrderModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreateRoomWorkOrder(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">
                {workOrderModal.kind === 'CLEANING' ? '登记保洁工单' : '登记维修工单'} — {workOrderModal.room.houseCode} · {workOrderModal.room.roomNumber}
              </h3>
              {renderModalError()}
              <div>
                <label className="text-[12px] font-medium text-[#526077]">工单问题描述</label>
                <textarea required rows={3} placeholder="请描述故障或保洁需求" value={woForm.description} onChange={(e) => setWoForm({ ...woForm, description: e.target.value })} className="mt-1 w-full rounded-[8px] border border-[#dce4ec] p-2.5 text-[13px]" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">费用归属</label>
                  <MwSelect
                    size="md"
                    value={woForm.responsibility}
                    onChange={(e) => setWoForm({ ...woForm, responsibility: e.target.value as typeof woForm.responsibility })}
                    className="mt-1 w-full"
                  >
                    <option value="COMPANY">公司承担</option>
                    <option value="TENANT">租客承担</option>
                    <option value="LANDLORD">房东承担</option>
                  </MwSelect>
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">向租客收费</label>
                  <input value={woForm.collectCost} onChange={(e) => setWoForm({ ...woForm, collectCost: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">配件成本</label>
                  <input value={woForm.partsCost} onChange={(e) => setWoForm({ ...woForm, partsCost: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
              </div>
              <label className="flex items-center gap-2 text-[12px] text-[#4f5368]">
                <input type="checkbox" checked={woForm.directEnterRepair} onChange={(e) => setWoForm({ ...woForm, directEnterRepair: e.target.checked })} />
                允许师傅直接进门施工（无须租客在场，可下发一次性门锁密码）
              </label>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setWorkOrderModal(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">派发工单</button>
              </div>
            </form>
          </div>
        )}

        {/* Room Exchange Modal */}
        {exchangeModalRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleConfirmExchange(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">
                租客换房办理 — {exchangeModalRoom.houseCode} · {exchangeModalRoom.roomNumber}
              </h3>
              {renderModalError()}
              <div className="grid grid-cols-2 gap-2 text-[12px]">
                <button
                  type="button"
                  onClick={() => setExchangeForm({ ...exchangeForm, mode: 'RE_SIGN' })}
                  className={`rounded-[8px] border py-2 font-medium ${exchangeForm.mode === 'RE_SIGN' ? 'border-[#245ce5] bg-[#e4eeff] text-[#185bb1]' : 'border-[#dce4ec] text-[#526077]'}`}
                >
                  重签新租金合同
                </button>
                <button
                  type="button"
                  onClick={() => setExchangeForm({ ...exchangeForm, mode: 'ORIGINAL_TERMS' })}
                  className={`rounded-[8px] border py-2 font-medium ${exchangeForm.mode === 'ORIGINAL_TERMS' ? 'border-[#245ce5] bg-[#e4eeff] text-[#185bb1]' : 'border-[#dce4ec] text-[#526077]'}`}
                >
                  按原条件平移换房
                </button>
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">迁入新空置房间</label>
                <MwSelect
                  required
                  size="md"
                  value={exchangeForm.targetRoomId}
                  onChange={(e) => setExchangeForm({ ...exchangeForm, targetRoomId: e.target.value })}
                  className="mt-1 w-full"
                >
                  {(roomsRaw || [])
                    .filter((x) => x.leaseState === 'VACANT' && !x.isFrozen && x.id !== exchangeModalRoom.id)
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.communityName} · {v.doorNumber} · {v.roomNumber} (¥{v.pricingAmount}/月)
                      </option>
                    ))}
                </MwSelect>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">换房日期</label>
                  <input type="date" required value={exchangeForm.exchangeDate} onChange={(e) => setExchangeForm({ ...exchangeForm, exchangeDate: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 text-[12px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">换房服务费 (元)</label>
                  <input value={exchangeForm.serviceFee} onChange={(e) => setExchangeForm({ ...exchangeForm, serviceFee: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
              </div>
              {exchangeForm.mode === 'RE_SIGN' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[12px] font-medium text-[#526077]">新房月租</label>
                    <input required value={exchangeForm.newRentPrice} onChange={(e) => setExchangeForm({ ...exchangeForm, newRentPrice: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                  </div>
                  <div>
                    <label className="text-[12px] font-medium text-[#526077]">新房押金</label>
                    <input required value={exchangeForm.newDepositMoney} onChange={(e) => setExchangeForm({ ...exchangeForm, newDepositMoney: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setExchangeModalRoom(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" disabled={!matchedContract} className="mw-btn-primary px-4 py-2 text-[13px] font-medium">
                  {exchangeForm.mode === 'ORIGINAL_TERMS' ? '原条件平移换房' : '确认换房并重签'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Sublease Modal */}
        {subleaseModalRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleConfirmSublease(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">
                转租办理 — {subleaseModalRoom.houseCode} · {subleaseModalRoom.roomNumber}
              </h3>
              {renderModalError()}
              <label className="flex items-center gap-2 text-[13px] text-[#293746]">
                <input type="checkbox" checked={subleaseForm.markOnly} onChange={(e) => setSubleaseForm({ ...subleaseForm, markOnly: e.target.checked })} />
                仅标为“待转租”房态，暂不录入新承租人
              </label>
              {!subleaseForm.markOnly && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[12px] font-medium text-[#526077]">新承租人姓名</label>
                    <input required value={subleaseForm.newTenantName} onChange={(e) => setSubleaseForm({ ...subleaseForm, newTenantName: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                  </div>
                  <div>
                    <label className="text-[12px] font-medium text-[#526077]">新承租人手机</label>
                    <input required value={subleaseForm.newTenantPhone} onChange={(e) => setSubleaseForm({ ...subleaseForm, newTenantPhone: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setSubleaseModalRoom(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" disabled={!matchedContract} className="mw-btn-primary px-4 py-2 text-[13px] font-medium">提交转租处理</button>
              </div>
            </form>
          </div>
        )}

        {/* Inline Room Tenant Bills Modal */}
        {billsModalRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <div className="w-full max-w-lg space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-semibold text-[#191b2e]">
                  租客账单明细 — {billsModalRoom.houseCode} · {billsModalRoom.roomNumber}
                </h3>
                <button type="button" onClick={() => setBillsModalRoom(null)} className="rounded p-1 text-[#8b8fa3]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {filteredRoomBills.map((b) => (
                  <div key={b.id} className="flex items-center justify-between rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-3 text-[12px]">
                    <div>
                      <div className="font-mono font-semibold text-[#245ce5]">{b.billCode} · {b.billTerm || '周期账单'}</div>
                      <div className="text-[#647189]">{b.propertyAddressSnapshot} · 应收日 {b.tradeDate}</div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="text-[#191b2e]">应 ¥{b.receivableAmount}</div>
                      <div className={Number(b.debtAmount) > 0 ? 'font-semibold text-[#a43e42]' : 'text-[#8b8fa3]'}>
                        欠 ¥{b.debtAmount}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Refund Deposit Modal */}
        {refundDepositRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleRefundDeposit(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">
                退定释放房源 — {refundDepositRoom.houseCode} · {refundDepositRoom.roomNumber}
              </h3>
              {renderModalError()}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">应退定金金额 (元)</label>
                  <input required value={refundDepositForm.refundAmount} onChange={(e) => setRefundDepositForm({ ...refundDepositForm, refundAmount: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">收款户名</label>
                  <input value={refundDepositForm.refundAccountName} onChange={(e) => setRefundDepositForm({ ...refundDepositForm, refundAccountName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">开户行</label>
                  <input value={refundDepositForm.refundBankName} onChange={(e) => setRefundDepositForm({ ...refundDepositForm, refundBankName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">退款账号</label>
                  <input value={refundDepositForm.refundAccountNo} onChange={(e) => setRefundDepositForm({ ...refundDepositForm, refundAccountNo: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
                </div>
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">退定原因</label>
                <input required value={refundDepositForm.reason} onChange={(e) => setRefundDepositForm({ ...refundDepositForm, reason: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRefundDepositRoom(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="rounded-[8px] bg-[#a43e42] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#8d3337]">确认退定释放</button>
              </div>
            </form>
          </div>
        )}

        {/* Drawer Renew Modal */}
        {renewModalRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleConfirmRenew(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">
                办理续约重签 — {renewModalRoom.houseCode} · {renewModalRoom.roomNumber}
              </h3>
              {renderModalError()}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">新到期日</label>
                  <input type="date" required value={renewForm.newContractEnd} onChange={(e) => setRenewForm({ ...renewForm, newContractEnd: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">付款周期</label>
                  <MwSelect
                    size="md"
                    value={renewForm.paymentMethodCode}
                    onChange={(e) => setRenewForm({ ...renewForm, paymentMethodCode: e.target.value })}
                    className="mt-1 w-full"
                  >
                    <option value="monthly">按月付</option>
                    <option value="quarterly">按季付</option>
                    <option value="half_yearly">半年付</option>
                    <option value="yearly">年付</option>
                  </MwSelect>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">新月租金</label>
                  <input required value={renewForm.newRentPrice} onChange={(e) => setRenewForm({ ...renewForm, newRentPrice: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">新押金</label>
                  <input required value={renewForm.newDepositMoney} onChange={(e) => setRenewForm({ ...renewForm, newDepositMoney: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">免租(天)</label>
                  <input type="number" min={0} value={renewForm.freeRentDays} onChange={(e) => setRenewForm({ ...renewForm, freeRentDays: Number(e.target.value) })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRenewModalRoom(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" disabled={!matchedContract} className="mw-btn-primary px-4 py-2 text-[13px] font-medium">确认续约生成账单</button>
              </div>
            </form>
          </div>
        )}

        {/* Drawer Extend Modal */}
        {extendModalRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleConfirmExtend(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">
                合同延期 — {extendModalRoom.houseCode} · {extendModalRoom.roomNumber}
              </h3>
              {renderModalError()}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">延期新到期日</label>
                  <input type="date" required value={extendForm.newContractEnd} onChange={(e) => setExtendForm({ ...extendForm, newContractEnd: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">延期租金 (元/月)</label>
                  <input required value={extendForm.extendRentPrice} onChange={(e) => setExtendForm({ ...extendForm, extendRentPrice: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
                </div>
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">延期备注</label>
                <input value={extendForm.remark} onChange={(e) => setExtendForm({ ...extendForm, remark: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setExtendModalRoom(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" disabled={!matchedContract} className="mw-btn-primary px-4 py-2 text-[13px] font-medium">确认延期并顺延门锁</button>
              </div>
            </form>
          </div>
        )}

        {/* Grant Cash Coupon Modal */}
        {couponModalRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleGrantCoupon(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">
                发放租金代金券 — {couponModalRoom.houseCode} · {couponModalRoom.roomNumber}
              </h3>
              {renderModalError()}
              <div>
                <label className="text-[12px] font-medium text-[#526077]">券名称</label>
                <input required placeholder="例如：新签租金立减券" value={couponForm.couponName} onChange={(e) => setCouponForm({ ...couponForm, couponName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">优惠类型</label>
                  <MwSelect
                    size="md"
                    value={couponForm.couponType}
                    onChange={(e) => setCouponForm({ ...couponForm, couponType: e.target.value as 'CASH' | 'FIRST_MONTH' })}
                    className="mt-1 w-full"
                  >
                    <option value="CASH">现金券直抵账单</option>
                    <option value="FIRST_MONTH">首月特惠券</option>
                  </MwSelect>
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">面额 (元)</label>
                  <input required value={couponForm.amount} onChange={(e) => setCouponForm({ ...couponForm, amount: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
                </div>
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">发放原因</label>
                <input value={couponForm.reason} onChange={(e) => setCouponForm({ ...couponForm, reason: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCouponModalRoom(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">确认发放抵扣券</button>
              </div>
            </form>
          </div>
        )}

        {/* Edit Room Price Modal */}
        {editRoomTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleUpdateRoomPrice(e)} className="w-full max-w-sm space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">
                房间调价 — {editRoomTarget.houseCode} · {editRoomTarget.roomNumber}
              </h3>
              {renderModalError()}
              <div>
                <label className="text-[12px] font-medium text-[#526077]">对外挂牌月租 (元)</label>
                <input required value={editRoomForm.pricingAmount} onChange={(e) => setEditRoomForm({ ...editRoomForm, pricingAmount: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">最低底价标价 (可选)</label>
                <input value={editRoomForm.lowPriceAmount} onChange={(e) => setEditRoomForm({ ...editRoomForm, lowPriceAmount: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditRoomTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">保存挂牌价</button>
              </div>
            </form>
          </div>
        )}

        {/* Add Sub-Room to Housing Modal */}
        {addRoomHousing && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleAddRoomToHousing(e)} className="w-full max-w-sm space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">追加合租子房间</h3>
              {renderModalError()}
              <div className="text-[12px] text-[#647189]">{addRoomHousing.title}</div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">房号 / 室号</label>
                <input required value={addRoomForm.roomNumber} onChange={(e) => setAddRoomForm({ ...addRoomForm, roomNumber: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">挂牌月租 (元)</label>
                  <input required value={addRoomForm.pricingAmount} onChange={(e) => setAddRoomForm({ ...addRoomForm, pricingAmount: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">楼层</label>
                  <input type="number" value={addRoomForm.floorNumber} onChange={(e) => setAddRoomForm({ ...addRoomForm, floorNumber: Number(e.target.value) })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAddRoomHousing(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">确认添加房间</button>
              </div>
            </form>
          </div>
        )}

        <MwConfirmDialog
          open={Boolean(deleteHousingTarget)}
          title="移入房源回收站"
          description={
            deleteHousingTarget
              ? `确认将整套房源「${deleteHousingTarget.title}」移入回收站并释放配额吗？可在「设置 → 房源回收站」一键恢复。`
              : ''
          }
          confirmText="确认移入回收站"
          tone="danger"
          loading={deletingTarget}
          error={modalError}
          onConfirm={() => void confirmSoftDeleteHousing()}
          onCancel={() => {
            setModalError(null);
            setDeleteHousingTarget(null);
          }}
        />

        <MwConfirmDialog
          open={Boolean(deleteRoomTarget)}
          title="删除房间并移入回收站"
          description={
            deleteRoomTarget
              ? `确认将房间「${deleteRoomTarget.houseCode} · ${deleteRoomTarget.roomNumber}」移入回收站并释放配额吗？仅空置或到期房间可执行，之后可在「设置 → 房源回收站 → 已删房间」恢复或彻底删除。`
              : ''
          }
          confirmText="确认删除房间"
          tone="danger"
          loading={deletingTarget}
          error={modalError}
          onConfirm={() => void confirmSoftDeleteRoom()}
          onCancel={() => {
            setModalError(null);
            setDeleteRoomTarget(null);
          }}
        />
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
