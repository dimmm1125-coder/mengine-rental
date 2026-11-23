'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Ban,
  CalendarPlus,
  Check,
  Download,
  FileSignature,
  FileUp,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import {
  ContractBillPreviewStep,
  ContractExtrasFields,
  type ContractBillPreviewResponse,
  type ContractCohabitantDraft,
  type ContractMeterReadingsDraft,
} from '@/components/contract-bill-preview-panel';
import { MwSelect } from '@/components/mw-select';
import { apiDownloadFile, apiRequest } from '@/lib/api';
import { normalizeMoneyInput } from '@/lib/format';
import { AUDIT_GATE_LABELS, BUSINESS_TYPE_LABELS, CONTRACT_STATUS_BADGES } from '@/lib/labels';

interface ContractRow {
  id: string;
  contractNo: string;
  rentType: 'TENANT_RECEIVABLE' | 'LANDLORD_PAYABLE';
  businessType: 'CENTRALIZED' | 'WHOLE' | 'JOINT';
  contractType?: string;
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
  isFrozen?: boolean;
  isRenewed?: boolean;
  version: number;
}

interface ContractDetail extends ContractRow {
  housingId?: string;
  roomId?: string | null;
  contractExtrasJson?: {
    annualEscalationPct?: number;
    cohabitants?: Array<{ name: string; phoneMasked?: string | null; idNumberMasked?: string | null }>;
    meterReadings?: { coldWater?: string; hotWater?: string; electricity?: string; gas?: string; remark?: string } | null;
    remark?: string | null;
  };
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
  extraDeductTotal?: string;
  extraRefundTotal?: string;
  netRefundOrCollect: string;
  unpaidBills?: Array<{
    id: string;
    billCode: string;
    billTerm: string;
    tradeDirection: string;
    debtAmount: string;
    tradeDate: string;
  }>;
  latestWechatCheckout?: {
    id: string;
    requestType: string;
    expectedDate: string;
    reason: string | null;
    refundAccountName: string | null;
    refundBankName: string | null;
    refundBranchName: string | null;
    refundAccountMasked: string | null;
  } | null;
  checkoutAuditRequired?: boolean;
}

interface CheckoutAdjustmentInput {
  label: string;
  direction: 'DEDUCT' | 'REFUND';
  amount: string;
}

interface OtherFeeInput {
  feeSubjectId: string;
  amount: string;
  remark: string;
}

function addOneYear(dateStr: string): string {
  const yr = Number(dateStr.slice(0, 4)) + 1;
  return `${yr}${dateStr.slice(4)}`;
}

function ContractsContent() {
  const { profile, hasPermission } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const urlTab = (searchParams.get('tab') || 'tenant') as 'tenant' | 'landlord' | 'enterprise' | 'templates';
  const checkoutContractIdParam = searchParams.get('checkoutContractId');
  const [tab, setTab] = useState<'tenant' | 'landlord' | 'enterprise' | 'templates'>(urlTab);
  useEffect(() => {
    setTab(urlTab);
  }, [urlTab]);

  const [statusFilter, setStatusFilter] = useState('');
  const [keyword, setKeyword] = useState('');
  const [businessTypeFilter, setBusinessTypeFilter] = useState('');
  const [contractTypeFilter, setContractTypeFilter] = useState('');
  const [contractNatureFilter, setContractNatureFilter] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [checkoutTarget, setCheckoutTarget] = useState<ContractRow | null>(null);
  const [checkoutDate, setCheckoutDate] = useState(new Date().toISOString().slice(0, 10));
  const [checkoutTypeCode, setCheckoutTypeCode] = useState('normal_expire');
  const [checkoutStep, setCheckoutStep] = useState<1 | 2>(1);
  const [checkoutBank, setCheckoutBank] = useState({ accountName: '', bankName: '中国工商银行', accountNo: '' });
  const [checkoutAdjustments, setCheckoutAdjustments] = useState<CheckoutAdjustmentInput[]>([]);
  const handledCheckoutIdRef = useRef<string | null>(null);

  const [exchangeTarget, setExchangeTarget] = useState<ContractRow | null>(null);
  const [exchangeForm, setExchangeForm] = useState({
    targetRoomId: '',
    exchangeDate: new Date().toISOString().slice(0, 10),
    mode: 'RE_SIGN' as 'RE_SIGN' | 'ORIGINAL_TERMS',
    newRentPrice: '2800.00',
    newDepositMoney: '2800.00',
    paymentMethodCode: 'monthly',
    serviceFee: '0.00',
  });

  const [renewTarget, setRenewTarget] = useState<ContractRow | null>(null);
  const [renewForm, setRenewForm] = useState({
    newContractEnd: '',
    newRentPrice: '',
    newDepositMoney: '',
    paymentMethodCode: 'monthly',
    freeRentDays: 0,
  });

  const [extendTarget, setExtendTarget] = useState<ContractRow | null>(null);
  const [extendForm, setExtendForm] = useState({
    newContractEnd: '',
    extendRentPrice: '',
    remark: '到期后延长租期',
  });

  const [paperSignTarget, setPaperSignTarget] = useState<ContractRow | null>(null);
  const [paperFileUrlsText, setPaperFileUrlsText] = useState('https://oss.example.com/contracts/signed-paper-001.pdf');

  const [enterpriseCreateOpen, setEnterpriseCreateOpen] = useState(false);
  const [enterpriseForm, setEnterpriseForm] = useState({
    enterpriseName: '',
    bundleCount: 5,
    rentPricePerPeriod: '12000.00',
    depositMoney: '12000.00',
    contractStart: new Date().toISOString().slice(0, 10),
    contractEnd: addOneYear(new Date().toISOString().slice(0, 10)),
    contactName: '',
    contactPhone: '13800008888',
  });

  const [templateCreateOpen, setTemplateCreateOpen] = useState(false);
  const [templateForm, setTemplateForm] = useState({
    templateName: '',
    businessType: 'CENTRALIZED' as 'CENTRALIZED' | 'WHOLE' | 'JOINT',
    rentType: 'TENANT_RECEIVABLE' as 'TENANT_RECEIVABLE' | 'LANDLORD_PAYABLE',
    contractType: 'STANDARD_ELECTRONIC' as 'STANDARD_ELECTRONIC' | 'PAPER_ARCHIVE' | 'ENTRUST_MANAGED',
  });

  const [modalError, setModalError] = useState<string | null>(null);
  const [createStep, setCreateStep] = useState<1 | 2>(1);
  const [billPreview, setBillPreview] = useState<ContractBillPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [submittingContract, setSubmittingContract] = useState(false);
  const [form, setForm] = useState({
    roomId: '',
    housingId: '',
    contractType: 'STANDARD_ELECTRONIC' as 'STANDARD_ELECTRONIC' | 'PAPER_ARCHIVE',
    counterpartyName: '',
    counterpartyPhone: '',
    contractStart: '2026-12-01',
    contractEnd: '2027-11-30',
    rentPrice: '',
    depositMoney: '',
    paymentMethodCode: 'monthly',
    freeRentDays: 0,
    annualEscalationPct: 0,
    cohabitants: [] as ContractCohabitantDraft[],
    meterReadings: { coldWater: '', hotWater: '', electricity: '', gas: '' } as ContractMeterReadingsDraft,
    remark: '',
    couponAmount: '0.00',
    applyEarnestDeduction: true,
    generateAllStageBills: true,
    otherFees: [] as OtherFeeInput[],
  });

  const rentType = tab === 'landlord' ? 'LANDLORD_PAYABLE' : 'TENANT_RECEIVABLE';
  const contractSearchParams = new URLSearchParams({ rentType });
  if (statusFilter) contractSearchParams.set('contractStatus', statusFilter);
  if (businessTypeFilter) contractSearchParams.set('businessType', businessTypeFilter);
  if (contractTypeFilter) contractSearchParams.set('contractType', contractTypeFilter);
  if (contractNatureFilter) contractSearchParams.set('contractNature', contractNatureFilter);
  if (keyword.trim()) contractSearchParams.set('keyword', keyword.trim());
  const contractQueryString = contractSearchParams.toString();

  const { data: contracts, isLoading } = useQuery({
    queryKey: [
      'contracts',
      profile?.companyId,
      rentType,
      statusFilter,
      businessTypeFilter,
      contractTypeFilter,
      contractNatureFilter,
      keyword.trim(),
    ],
    enabled: Boolean(profile && (tab === 'tenant' || tab === 'landlord')),
    queryFn: async () =>
      (await apiRequest<ContractRow[]>(`/api/v1/contracts?${contractQueryString}&pageSize=50`)).data,
  });

  const handleExportContractsExcel = async () => {
    setErrorMsg(null);
    const today = new Date().toISOString().slice(0, 10);
    try {
      const fallback = tab === 'landlord' ? `房东合同_${today}.xlsx` : `租客合同_${today}.xlsx`;
      const fname = await apiDownloadFile(`/api/v1/contracts/export?${contractQueryString}`, fallback);
      setStatusNotice(`已导出与全房通对齐的合同 Excel：${fname}`);
    } catch (err) {
      setErrorMsg((err as Error).message || '导出合同 Excel 失败');
    }
  };

  useEffect(() => {
    if (!profile || !checkoutContractIdParam || handledCheckoutIdRef.current === checkoutContractIdParam) return;
    const found = contracts?.find((c) => c.id === checkoutContractIdParam);
    if (found) {
      handledCheckoutIdRef.current = checkoutContractIdParam;
      setCheckoutStep(1);
      setCheckoutAdjustments([]);
      setCheckoutTarget(found);
      return;
    }
    handledCheckoutIdRef.current = checkoutContractIdParam;
    void apiRequest<ContractDetail>(`/api/v1/contracts/${checkoutContractIdParam}`)
      .then((res) => {
        setCheckoutStep(1);
        setCheckoutAdjustments([]);
        setCheckoutTarget(res.data);
      })
      .catch(() => undefined);
  }, [profile, checkoutContractIdParam, contracts]);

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
          {
            id: string;
            contractNo: string;
            enterpriseName: string;
            bundleCount: number;
            rentPricePerPeriod: string;
            depositMoney: string;
            customerState: string;
            contractStart: string;
            contractEnd: string;
            contactName: string;
          }[]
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

  const { data: housingsList } = useQuery({
    queryKey: ['housings-for-landlord-contract', profile?.companyId],
    enabled: Boolean(profile && createOpen && rentType === 'LANDLORD_PAYABLE'),
    queryFn: async () =>
      (
        await apiRequest<
          { id: string; businessType: string; houseCode: string; communityName: string; doorNumber: string }[]
        >('/api/v1/housings?pageSize=50')
      ).data,
  });

  const { data: feeSubjects } = useQuery({
    queryKey: ['fee-subjects', profile?.companyId],
    enabled: Boolean(profile && createOpen),
    queryFn: async () =>
      (
        await apiRequest<{ id: string; groupCode: string; subjectCode: string; subjectName: string }[]>(
          '/api/v1/finance/fee-subjects',
        )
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
    await queryClient.invalidateQueries({ queryKey: ['enterprise-contracts'] });
    await queryClient.invalidateQueries({ queryKey: ['contract-templates'] });
    await queryClient.invalidateQueries({ queryKey: ['approvals'] });
  };

  const switchTab = (next: typeof tab) => {
    setTab(next);
    setStatusFilter('');
    router.replace(`/contracts?tab=${next}`);
  };

  const handleSign = async (c: ContractRow, signMode: 'ELECTRONIC_CA' | 'PAPER_UPLOAD' = 'ELECTRONIC_CA', paperFileUrls: string[] = []) => {
    setErrorMsg(null);
    setModalError(null);
    setStatusNotice(null);
    try {
      await apiRequest(`/api/v1/contracts/${c.id}/sign`, {
        method: 'POST',
        withIdempotency: true,
        body: { signMode, paperFileUrls },
      });
      setPaperSignTarget(null);
      setStatusNotice(signMode === 'PAPER_UPLOAD' ? `合同 ${c.contractNo} 已完成纸质归档签约` : `合同 ${c.contractNo} 已触发电子签章生效`);
      await refresh();
    } catch (err) {
      if (signMode === 'PAPER_UPLOAD') {
        setModalError((err as Error).message);
      } else {
        setErrorMsg((err as Error).message);
      }
    }
  };

  const openRenewModal = (c: ContractRow) => {
    setModalError(null);
    setRenewForm({
      newContractEnd: addOneYear(c.contractEnd),
      newRentPrice: c.rentPrice,
      newDepositMoney: c.depositMoney,
      paymentMethodCode: 'monthly',
      freeRentDays: 0,
    });
    setRenewTarget(c);
  };

  const handleConfirmRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewTarget) return;
    setErrorMsg(null);
    setModalError(null);
    setStatusNotice(null);
    try {
      await apiRequest(`/api/v1/contracts/${renewTarget.id}/renew`, {
        method: 'POST',
        withIdempotency: true,
        body: {
          newContractEnd: renewForm.newContractEnd,
          newRentPrice: normalizeMoneyInput(renewForm.newRentPrice),
          newDepositMoney: normalizeMoneyInput(renewForm.newDepositMoney),
          paymentMethodCode: renewForm.paymentMethodCode,
          freeRentDays: Number(renewForm.freeRentDays || 0),
          version: renewTarget.version,
        },
      });
      setStatusNotice(`合同 ${renewTarget.contractNo} 已续约生成新期次账单`);
      setRenewTarget(null);
      setDetailId(null);
      await refresh();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const openExtendModal = (c: ContractRow) => {
    setModalError(null);
    setExtendForm({
      newContractEnd: addOneYear(c.contractEnd),
      extendRentPrice: c.rentPrice,
      remark: '到期后延长租期',
    });
    setExtendTarget(c);
  };

  const handleConfirmExtend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendTarget) return;
    setModalError(null);
    setStatusNotice(null);
    try {
      await apiRequest(`/api/v1/contracts/${extendTarget.id}/extend`, {
        method: 'POST',
        withIdempotency: true,
        body: {
          newContractEnd: extendForm.newContractEnd,
          extendRentPrice: normalizeMoneyInput(extendForm.extendRentPrice),
          remark: extendForm.remark || undefined,
          version: extendTarget.version,
        },
      });
      setStatusNotice(`合同 ${extendTarget.contractNo} 已办理延期至 ${extendForm.newContractEnd}`);
      setExtendTarget(null);
      await refresh();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleToggleFreeze = async (c: ContractRow) => {
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const res = await apiRequest<ContractDetail>(`/api/v1/contracts/${c.id}/toggle-freeze`, {
        method: 'POST',
      });
      setStatusNotice(res.data.isFrozen ? `合同 ${c.contractNo} 已冻结（关联房间同步锁定）` : `合同 ${c.contractNo} 已解冻恢复`);
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleTerminate = async (c: ContractRow) => {
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      await apiRequest(`/api/v1/contracts/${c.id}/terminate`, {
        method: 'POST',
      });
      setStatusNotice(`合同 ${c.contractNo} 已作废终止，未收/付挂起账单已自动作废并释放房源`);
      setDetailId(null);
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const buildCreateContractPayload = () => {
    const chosenRoom = vacantRooms?.find((r) => r.id === form.roomId) || vacantRooms?.[0];
    const chosenHousing = housingsList?.find((h) => h.id === form.housingId) || housingsList?.[0];

    if (rentType === 'TENANT_RECEIVABLE' && !chosenRoom) {
      throw new Error('暂无空置可签约房间');
    }
    if (rentType === 'LANDLORD_PAYABLE' && !chosenHousing && !chosenRoom) {
      throw new Error('暂无可签约房源，请先在房态中心录入房源');
    }

    const meter = form.meterReadings;
    const hasMeter = Boolean(meter.coldWater.trim() || meter.hotWater.trim() || meter.electricity.trim() || meter.gas.trim());
    return {
      rentType,
      businessType: rentType === 'LANDLORD_PAYABLE' ? chosenHousing?.businessType || chosenRoom!.businessType : chosenRoom!.businessType,
      contractType: form.contractType,
      housingId: rentType === 'LANDLORD_PAYABLE' ? chosenHousing?.id || chosenRoom!.housingId : chosenRoom!.housingId,
      roomId: rentType === 'TENANT_RECEIVABLE' ? chosenRoom!.id : null,
      counterpartyName: form.counterpartyName.trim(),
      counterpartyPhone: form.counterpartyPhone.trim(),
      contractStart: form.contractStart,
      contractEnd: form.contractEnd,
      rentPrice: normalizeMoneyInput(form.rentPrice || chosenRoom?.pricingAmount || '0.00'),
      depositMoney: normalizeMoneyInput(form.depositMoney || form.rentPrice || chosenRoom?.pricingAmount || '0.00'),
      paymentMethodCode: form.paymentMethodCode,
      freeRentDays: Number(form.freeRentDays || 0),
      annualEscalationPct: Number(form.annualEscalationPct || 0),
      cohabitants:
        rentType === 'TENANT_RECEIVABLE'
          ? form.cohabitants
              .filter((c) => c.name.trim())
              .map((c) => ({
                name: c.name.trim(),
                phone: c.phone.trim() || undefined,
                idNumber: c.idNumber.trim() || undefined,
              }))
          : [],
      meterReadings: hasMeter
        ? {
            coldWater: meter.coldWater.trim() || undefined,
            hotWater: meter.hotWater.trim() || undefined,
            electricity: meter.electricity.trim() || undefined,
            gas: meter.gas.trim() || undefined,
          }
        : undefined,
      remark: form.remark.trim() || undefined,
      couponAmount: normalizeMoneyInput(form.couponAmount, '0.00'),
      applyEarnestDeduction: form.applyEarnestDeduction,
      generateAllStageBills: form.generateAllStageBills,
      otherFees: form.otherFees
        .filter((f) => f.feeSubjectId && Number(f.amount) > 0)
        .map((f) => ({
          feeSubjectId: f.feeSubjectId,
          amount: normalizeMoneyInput(f.amount),
          remark: f.remark || undefined,
        })),
    };
  };

  const handlePreviewBills = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    try {
      const payload = buildCreateContractPayload();
      setPreviewLoading(true);
      const res = await apiRequest<ContractBillPreviewResponse>('/api/v1/contracts/preview-bills', {
        method: 'POST',
        body: payload,
      });
      setBillPreview(res.data);
      setCreateStep(2);
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCreate = async () => {
    setErrorMsg(null);
    setModalError(null);
    setStatusNotice(null);
    try {
      const payload = buildCreateContractPayload();
      setSubmittingContract(true);
      await apiRequest('/api/v1/contracts', {
        method: 'POST',
        withIdempotency: true,
        body: payload,
      });
      setCreateOpen(false);
      setCreateStep(1);
      setBillPreview(null);
      setStatusNotice('已发起合同并按交费方式自动生成分期账单');
      await refresh();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setSubmittingContract(false);
    }
  };

  const handleConfirmExchange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exchangeTarget || !exchangeForm.targetRoomId) return;
    setModalError(null);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      await apiRequest(`/api/v1/contracts/${exchangeTarget.id}/exchange`, {
        method: 'POST',
        body: {
          targetRoomId: exchangeForm.targetRoomId,
          exchangeDate: exchangeForm.exchangeDate,
          mode: exchangeForm.mode,
          newRentPrice: normalizeMoneyInput(exchangeForm.mode === 'ORIGINAL_TERMS' ? exchangeTarget.rentPrice : exchangeForm.newRentPrice),
          newDepositMoney: normalizeMoneyInput(exchangeForm.mode === 'ORIGINAL_TERMS' ? exchangeTarget.depositMoney : exchangeForm.newDepositMoney),
          paymentMethodCode: exchangeForm.paymentMethodCode,
          serviceFee: normalizeMoneyInput(exchangeForm.serviceFee || '0.00'),
          version: exchangeTarget.version,
        },
      });
      setStatusNotice(
        exchangeForm.mode === 'ORIGINAL_TERMS'
          ? `合同 ${exchangeTarget.contractNo} 已按原条件完成换房并迁移门锁权限`
          : `合同 ${exchangeTarget.contractNo} 已完成重签换房清算`,
      );
      setExchangeTarget(null);
      setDetailId(null);
      await refresh();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleConfirmCheckout = async () => {
    if (!checkoutTarget) return;
    setModalError(null);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const res = await apiRequest<ContractDetail>(`/api/v1/contracts/${checkoutTarget.id}/checkout`, {
        method: 'POST',
        withIdempotency: true,
        body: {
          actualCheckoutDate: checkoutDate,
          checkoutTypeCode,
          refundAccountName: checkoutBank.accountName || checkoutTarget.counterpartyNameSnapshot,
          refundBankName: checkoutBank.bankName || null,
          refundAccountNo: checkoutBank.accountNo || null,
          adjustments: checkoutAdjustments
            .filter((a) => a.label.trim() && Number(a.amount) > 0)
            .map((a) => ({
              label: a.label.trim(),
              direction: a.direction,
              amount: normalizeMoneyInput(a.amount),
            })),
          version: checkoutTarget.version,
        },
      });
      setStatusNotice(
        res.data.contractStatus === 'CHECKING_OUT'
          ? `合同 ${checkoutTarget.contractNo} 已提交退房审批单，请在「审批中心」通过后自动平账释放房源`
          : `合同 ${checkoutTarget.contractNo} 已完成退房平账并自动冻结旧门锁密码、置房源为待保洁`,
      );
      setCheckoutTarget(null);
      setCheckoutStep(1);
      setCheckoutAdjustments([]);
      setDetailId(null);
      await refresh();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleCreateEnterprise = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    try {
      await apiRequest('/api/v1/enterprise-contracts', {
        method: 'POST',
        body: {
          ...enterpriseForm,
          rentPricePerPeriod: normalizeMoneyInput(enterpriseForm.rentPricePerPeriod),
          depositMoney: normalizeMoneyInput(enterpriseForm.depositMoney),
          bundleCount: Number(enterpriseForm.bundleCount),
        },
      });
      setEnterpriseCreateOpen(false);
      setStatusNotice(`已录入企业包租合同：${enterpriseForm.enterpriseName}`);
      await refresh();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleUpdateEnterpriseStatus = async (id: string, customerState: 'IN_CONTRACT' | 'CHECKED_OUT' | 'VOIDED') => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/enterprise-contracts/${id}/status`, {
        method: 'PATCH',
        body: { customerState },
      });
      setStatusNotice(`已更新企业包租客户状态为 ${customerState}`);
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    try {
      await apiRequest('/api/v1/contract-templates', {
        method: 'POST',
        body: templateForm,
      });
      setTemplateCreateOpen(false);
      setStatusNotice(`已新建合同模板：${templateForm.templateName}`);
      await refresh();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const adjDeductTotal = checkoutAdjustments
    .filter((a) => a.direction === 'DEDUCT' && Number(a.amount) > 0)
    .reduce((acc, a) => acc + Number(a.amount), 0);
  const adjRefundTotal = checkoutAdjustments
    .filter((a) => a.direction === 'REFUND' && Number(a.amount) > 0)
    .reduce((acc, a) => acc + Number(a.amount), 0);
  const computedCheckoutNet = preview
    ? (Number(preview.netRefundOrCollect) - adjDeductTotal + adjRefundTotal).toFixed(2)
    : '0.00';

  return (
    <AppShell>
      <div className="space-y-3">
        <h1 className="sr-only">合同中心</h1>

        <div className="mw-saas-sheet">
          {/* QFT VToolbar */}
          <div className="mw-saas-sheet-toolbar">
            <div className="flex flex-wrap rounded-[10px] border border-[#dce4ec] bg-[#f2f5fb] p-0.5 text-[12px] font-medium">
              {[
                { id: 'tenant', label: '租客合同' },
                { id: 'landlord', label: '房东合同' },
                { id: 'enterprise', label: '企业包租' },
                { id: 'templates', label: '电子合同模板' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => switchTab(t.id as typeof tab)}
                  className={`rounded-[8px] px-3.5 py-1.5 whitespace-nowrap transition ${
                    tab === t.id ? 'bg-white text-[#245ce5] shadow-xs font-semibold' : 'text-[#526077] hover:text-[#191b2e]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(tab === 'tenant' || tab === 'landlord') && (
                <button
                  type="button"
                  onClick={() => void handleExportContractsExcel()}
                  className="mw-btn-secondary inline-flex h-[32px] items-center gap-1.5 px-2.5 text-[12px]"
                >
                  <Download className="h-3.5 w-3.5" />
                  导出 Excel
                </button>
              )}
              {(tab === 'tenant' || tab === 'landlord') && hasPermission(AUTH_CODES.CONTRACT_TREATY_CREATE) && (
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setCreateStep(1);
                    setBillPreview(null);
                    setCreateOpen(true);
                  }}
                  className="mw-btn-primary inline-flex h-[32px] items-center gap-1.5 px-3 text-[12px] font-medium"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {tab === 'landlord' ? '登记房东' : '登记租客'}
                </button>
              )}
              {tab === 'enterprise' && hasPermission(AUTH_CODES.CONTRACT_ENTERPRISE_MANAGE) && (
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setEnterpriseCreateOpen(true);
                  }}
                  className="mw-btn-primary inline-flex h-[32px] items-center gap-1.5 px-3 text-[12px] font-medium"
                >
                  <Plus className="h-3.5 w-3.5" />
                  包租配租
                </button>
              )}
              {tab === 'templates' && hasPermission(AUTH_CODES.CONTRACT_TREATY_CREATE) && (
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setTemplateCreateOpen(true);
                  }}
                  className="mw-btn-primary inline-flex h-[32px] items-center gap-1.5 px-3 text-[12px] font-medium"
                >
                  <Plus className="h-3.5 w-3.5" />
                  新建模板
                </button>
              )}
            </div>
          </div>

          {/* QFT Compact Status Count + Multi-dimension Filter Strip */}
          {(tab === 'tenant' || tab === 'landlord') && (
            <div className="mw-saas-sheet-filters">
              <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                {[
                  { key: '', label: `全部 (${counts?.allCount ?? 0})` },
                  { key: 'PENDING_BEFORE_AUDIT', label: '待签前审' },
                  { key: 'TO_BE_SIGNED', label: `待签署 (${counts?.toBeSignCount ?? 0})` },
                  { key: 'PENDING_AFTER_AUDIT', label: '待签后复核' },
                  { key: 'ACTIVE', label: '履约中' },
                  { key: 'CHECKING_OUT', label: '退房待批' },
                  { key: 'SETTLED_CLOSED', label: '已归档' },
                ].map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setStatusFilter(s.key)}
                    className={`whitespace-nowrap rounded-full border px-2.5 py-1 transition ${
                      statusFilter === s.key
                        ? 'border-[#245ce5]/45 bg-[#e4eeff] font-semibold text-[#185bb1]'
                        : 'border-[#dce4ec] bg-white text-[#526077] hover:border-[#c7d3e3]'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#8b8fa3]" />
                  <input
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    placeholder="搜合同编号 / 房源 / 签约人"
                    className="h-[30px] w-48 rounded-[8px] border border-[#dce4ec] bg-white pl-8 pr-2.5 text-[12px] focus:border-[#245ce5] focus:outline-none"
                  />
                </div>
                <MwSelect
                  aria-label="业务类型筛选"
                  size="sm"
                  value={businessTypeFilter}
                  onChange={(e) => setBusinessTypeFilter(e.target.value)}
                  className="min-w-[104px]"
                >
                  <option value="">全部业务类型</option>
                  <option value="CENTRALIZED">集中式</option>
                  <option value="WHOLE">整租</option>
                  <option value="JOINT">合租</option>
                </MwSelect>
                <MwSelect
                  aria-label="合同类型筛选"
                  size="sm"
                  value={contractTypeFilter}
                  onChange={(e) => setContractTypeFilter(e.target.value)}
                  className="min-w-[104px]"
                >
                  <option value="">全部合同类型</option>
                  <option value="STANDARD_ELECTRONIC">电子合同</option>
                  <option value="PAPER_ARCHIVE">纸质合同</option>
                  <option value="ENTRUST_MANAGED">托管代办</option>
                </MwSelect>
                <MwSelect
                  aria-label="合同性质筛选"
                  size="sm"
                  value={contractNatureFilter}
                  onChange={(e) => setContractNatureFilter(e.target.value)}
                  className="min-w-[104px]"
                >
                  <option value="">全部合同性质</option>
                  <option value="NEW_SIGN">新签合同</option>
                  <option value="RENEWAL">续签合同</option>
                  <option value="SUBLEASE">转租合同</option>
                  <option value="ROOM_EXCHANGE">换房合同</option>
                </MwSelect>
              </div>
            </div>
          )}

          {statusNotice && (
            <div className="mw-toast-enter mx-4 mt-2.5 flex items-center justify-between rounded-[12px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">
              <span>{statusNotice}</span>
              <button type="button" onClick={() => setStatusNotice(null)} className="text-[#216c54]/70 hover:text-[#216c54]">
                关闭
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="mw-toast-enter mx-4 mt-2.5 rounded-[12px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">
              {errorMsg}
            </div>
          )}

          {/* TENANT / LANDLORD CONTRACT TABLE */}
          {(tab === 'tenant' || tab === 'landlord') && (
            <>
              <div className="mw-saas-sheet-body">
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
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailId(c.id)}
                            className="whitespace-nowrap font-mono text-[12px] font-semibold text-[#245ce5] hover:underline"
                          >
                            {c.contractNo}
                          </button>
                          {c.isFrozen && (
                            <span className="rounded bg-[#fff6f5] px-1 py-0.5 text-[10px] font-medium text-[#a43e42]">冻结</span>
                          )}
                        </div>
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
                              onClick={() => void handleSign(c, 'ELECTRONIC_CA')}
                              className="mw-btn-primary inline-flex items-center gap-1 whitespace-nowrap px-1.5 py-0.5 text-[11px] font-medium"
                            >
                              <FileSignature className="h-3 w-3" />
                              电子签约
                            </button>
                          )}
                          {c.contractStatus === 'ACTIVE' && hasPermission(AUTH_CODES.CONTRACT_TREATY_CREATE) && (
                            <button
                              type="button"
                              onClick={() => openRenewModal(c)}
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
                                    mode: 'RE_SIGN',
                                    newRentPrice: c.rentPrice,
                                    newDepositMoney: c.depositMoney,
                                    paymentMethodCode: 'monthly',
                                    serviceFee: '0.00',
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
                                  setModalError(null);
                                  setCheckoutStep(1);
                                  setCheckoutAdjustments([]);
                                  setCheckoutTypeCode('normal_expire');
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
              {contracts && contracts.length > 0 && (
                <div className="mw-saas-sheet-footer">
                  <div className="tabular-nums">
                    共 <strong className="font-semibold text-[#191b2e]">{contracts.length}</strong> 份合同
                  </div>
                  <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                    <span>
                      月租合计：
                      <strong className="font-semibold text-[#191b2e]">
                        ¥{contracts.reduce((acc, c) => acc + Number(c.rentPrice || 0), 0).toFixed(2)}
                      </strong>
                    </span>
                    <span>
                      押金合计：
                      <strong className="font-semibold text-[#191b2e]">
                        ¥{contracts.reduce((acc, c) => acc + Number(c.depositMoney || 0), 0).toFixed(2)}
                      </strong>
                    </span>
                  </div>
                </div>
              )}
            </>
          )}

          {/* ENTERPRISE TAB */}
          {tab === 'enterprise' && (
            <div className="flex-1 bg-[#f9fbfd] p-5">
              <div className="mw-card p-5">
            <h2 className="mb-3 text-[15px] font-semibold text-[#191b2e]">企业批量包租合同</h2>
            {!enterpriseList || enterpriseList.length === 0 ? (
              <div className="rounded-[12px] border border-dashed border-[#dce4ec] p-8 text-center text-[13px] text-[#8b8fa3]">
                暂未录入企业包租合同（支持按企业批量锁定房源套数与月度统一结算）
              </div>
            ) : (
              <div className="space-y-2">
                {enterpriseList.map((e) => (
                  <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#dce4ec] p-3 text-[13px]">
                    <div>
                      <span className="font-mono font-semibold text-[#245ce5]">{e.contractNo}</span> · {e.enterpriseName}
                      <span className="ml-2 text-[11px] text-[#8b8fa3]">
                        {e.contractStart} ~ {e.contractEnd} · 联系人 {e.contactName}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[12px]">
                        {e.bundleCount} 间 · ¥{e.rentPricePerPeriod}/期
                      </span>
                      <span className="rounded-full border border-[#dce4ec] bg-[#f3f6fa] px-2 py-0.5 text-[11px] text-[#4f5368]">
                        {e.customerState === 'IN_CONTRACT' ? '履约中' : e.customerState === 'CHECKED_OUT' ? '已退租' : '已作废'}
                      </span>
                      {e.customerState === 'IN_CONTRACT' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleUpdateEnterpriseStatus(e.id, 'CHECKED_OUT')}
                            className="mw-btn-secondary px-2 py-1 text-[11px]"
                          >
                            办理退租
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleUpdateEnterpriseStatus(e.id, 'VOIDED')}
                            className="rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] px-2 py-1 text-[11px] text-[#a43e42]"
                          >
                            作废
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
              </div>
            </div>
          )}

          {/* TEMPLATES TAB */}
          {tab === 'templates' && (
            <div className="flex-1 bg-[#f9fbfd] p-5">
              <div className="mw-card p-5">
            <h2 className="mb-3 text-[15px] font-semibold text-[#191b2e]">标准电子合同模板库</h2>
            {!templatesList || templatesList.length === 0 ? (
              <div className="rounded-[12px] border border-dashed border-[#dce4ec] p-8 text-center text-[13px] text-[#8b8fa3]">
                暂无自定义合同模板，签章时默认采用平台标准电子契约模版
              </div>
            ) : (
              <div className="space-y-2">
                {templatesList.map((t) => (
                  <div key={t.id} className="flex items-center justify-between rounded-lg border border-[#dce4ec] p-3 text-[13px]">
                    <div>
                      <span className="font-medium text-[#191b2e]">{t.templateName}</span>
                      <span className="ml-2 text-[12px] text-[#647189]">
                        ({BUSINESS_TYPE_LABELS[t.businessType]} · {t.rentType === 'LANDLORD_PAYABLE' ? '房东托管' : '租客收款'})
                      </span>
                    </div>
                    <span className="rounded-full border border-[#bfe5d2] bg-[#edf8f2] px-2.5 py-0.5 text-[11px] text-[#216c54]">
                      {t.isActive ? '启用中' : '停用'}
                    </span>
                  </div>
                ))}
              </div>
            )}
              </div>
            </div>
          )}
        </div>

        {/* Contract Detail Drawer (Snapshots & RentStages + Strict QFT Toolbar) */}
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
                {/* Full QFT Drawer Toolbar */}
                <div className="flex flex-wrap gap-1.5 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-3">
                  {contractDetail.contractStatus === 'TO_BE_SIGNED' && hasPermission(AUTH_CODES.CONTRACT_TREATY_SIGN) && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleSign(contractDetail, 'ELECTRONIC_CA')}
                        className="mw-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] font-medium"
                      >
                        <FileSignature className="h-3.5 w-3.5" />
                        电子 CA 签约
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setModalError(null);
                          setPaperSignTarget(contractDetail);
                        }}
                        className="mw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px]"
                      >
                        <FileUp className="h-3.5 w-3.5" />
                        纸质归档签约
                      </button>
                    </>
                  )}
                  {contractDetail.contractStatus === 'ACTIVE' && hasPermission(AUTH_CODES.CONTRACT_TREATY_CREATE) && (
                    <>
                      <button
                        type="button"
                        onClick={() => openRenewModal(contractDetail)}
                        className="mw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        续约重签
                      </button>
                      <button
                        type="button"
                        onClick={() => openExtendModal(contractDetail)}
                        className="mw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px]"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        合同延期
                      </button>
                    </>
                  )}
                  {(contractDetail.contractStatus === 'ACTIVE' || contractDetail.contractStatus === 'PENDING_AFTER_AUDIT') &&
                    hasPermission(AUTH_CODES.CONTRACT_TREATY_CHECKOUT) && (
                      <button
                        type="button"
                        onClick={() => {
                          setModalError(null);
                          setCheckoutStep(1);
                          setCheckoutAdjustments([]);
                          setCheckoutTypeCode('normal_expire');
                          setCheckoutTarget(contractDetail);
                        }}
                        className="inline-flex items-center gap-1 rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] px-2.5 py-1.5 text-[12px] text-[#a43e42]"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        退房结算
                      </button>
                    )}
                  {contractDetail.contractStatus !== 'SETTLED_CLOSED' &&
                    contractDetail.contractStatus !== 'TERMINATED' &&
                    hasPermission(AUTH_CODES.CONTRACT_TREATY_CHECKOUT) && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleToggleFreeze(contractDetail)}
                          className="mw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px]"
                        >
                          {contractDetail.isFrozen ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                          {contractDetail.isFrozen ? '解冻合同' : '冻结锁定'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleTerminate(contractDetail)}
                          className="inline-flex items-center gap-1 rounded-[8px] border border-[#f3c9cb] bg-white px-2.5 py-1.5 text-[12px] text-[#a43e42] hover:bg-[#fff6f5]"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          作废终止
                        </button>
                      </>
                    )}
                </div>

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
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <span className={(CONTRACT_STATUS_BADGES[contractDetail.contractStatus] || CONTRACT_STATUS_BADGES.DRAFT).className}>
                        {(CONTRACT_STATUS_BADGES[contractDetail.contractStatus] || CONTRACT_STATUS_BADGES.DRAFT).label}
                      </span>
                      {contractDetail.isFrozen && (
                        <span className="rounded bg-[#fff6f5] px-1.5 py-0.5 text-[10px] text-[#a43e42]">已冻结</span>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">合同形式 / 递增</div>
                    <div className="text-[#191b2e]">
                      {contractDetail.contractType === 'PAPER_ARCHIVE' ? '纸质合同' : '电子合同'} · 年递增 {contractDetail.contractExtrasJson?.annualEscalationPct ?? 0}%
                    </div>
                  </div>
                  {contractDetail.contractExtrasJson?.cohabitants && contractDetail.contractExtrasJson.cohabitants.length > 0 && (
                    <div className="col-span-2">
                      <div className="text-[11px] text-[#8b8fa3]">同住人 ({contractDetail.contractExtrasJson.cohabitants.length} 人)</div>
                      <div className="mt-0.5 flex flex-wrap gap-2 text-[12px] text-[#4f5368]">
                        {contractDetail.contractExtrasJson.cohabitants.map((ch, idx) => (
                          <span key={idx} className="rounded bg-white px-2 py-0.5 border border-[#dce4ec]">
                            {ch.name}{ch.phoneMasked ? ` · ${ch.phoneMasked}` : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {contractDetail.contractExtrasJson?.meterReadings && (
                    <div className="col-span-2">
                      <div className="text-[11px] text-[#8b8fa3]">交割初始表底数</div>
                      <div className="mt-0.5 font-mono text-[11.5px] text-[#4f5368]">
                        冷水:{contractDetail.contractExtrasJson.meterReadings.coldWater || '—'} · 热水:{contractDetail.contractExtrasJson.meterReadings.hotWater || '—'} · 电:{contractDetail.contractExtrasJson.meterReadings.electricity || '—'} · 气:{contractDetail.contractExtrasJson.meterReadings.gas || '—'}
                      </div>
                    </div>
                  )}
                  {contractDetail.contractExtrasJson?.remark && (
                    <div className="col-span-2">
                      <div className="text-[11px] text-[#8b8fa3]">合同备注</div>
                      <div className="mt-0.5 text-[12px] text-[#4f5368]">{contractDetail.contractExtrasJson.remark}</div>
                    </div>
                  )}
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

        {/* Create Contract Modal (2-Step: Clauses -> Preview Bills) */}
        {createOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <div className="max-h-[92vh] w-full max-w-2xl space-y-3.5 overflow-y-auto rounded-[20px] bg-white p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-semibold text-[#191b2e]">
                  发起{rentType === 'TENANT_RECEIVABLE' ? '租客' : '房东托管'}合同
                </h3>
                <div className="flex items-center gap-1.5 text-[11.5px]">
                  <span className={`rounded-full px-2.5 py-0.5 ${createStep === 1 ? 'bg-[#e4eeff] font-semibold text-[#245ce5]' : 'bg-[#f3f6fa] text-[#647189]'}`}>
                    1. 录入签约条款
                  </span>
                  <span className="text-[#8b8fa3]">→</span>
                  <span className={`rounded-full px-2.5 py-0.5 ${createStep === 2 ? 'bg-[#e4eeff] font-semibold text-[#245ce5]' : 'bg-[#f3f6fa] text-[#647189]'}`}>
                    2. 核对分期账单
                  </span>
                </div>
              </div>

              {createStep === 1 ? (
                <form onSubmit={(e) => void handlePreviewBills(e)} className="space-y-3.5">
                  {modalError && (
                    <div className="flex items-start gap-2 rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] p-3 text-[12px] text-[#a43e42]">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{modalError}</span>
                    </div>
                  )}
                  {rentType === 'TENANT_RECEIVABLE' ? (
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">选择空置房间</label>
                      <MwSelect
                        size="md"
                        value={form.roomId || vacantRooms?.[0]?.id || ''}
                        onChange={(e) => {
                          const picked = vacantRooms?.find((r) => r.id === e.target.value);
                          setForm({
                            ...form,
                            roomId: e.target.value,
                            rentPrice: form.rentPrice || picked?.pricingAmount || '',
                            depositMoney: form.depositMoney || picked?.pricingAmount || '',
                          });
                        }}
                        className="mt-1 w-full"
                      >
                        {vacantRooms?.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.houseCode} · {r.roomNumber} (¥{r.pricingAmount})
                          </option>
                        ))}
                      </MwSelect>
                    </div>
                  ) : (
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">选择托管房源</label>
                      <MwSelect
                        size="md"
                        value={form.housingId || housingsList?.[0]?.id || ''}
                        onChange={(e) => setForm({ ...form, housingId: e.target.value })}
                        className="mt-1 w-full"
                      >
                        {housingsList?.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.communityName} · {h.houseCode} ({h.doorNumber})
                          </option>
                        ))}
                      </MwSelect>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">签约人姓名</label>
                      <input required placeholder="请输入姓名" value={form.counterpartyName} onChange={(e) => setForm({ ...form, counterpartyName: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                    </div>
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">联系电话</label>
                      <input required placeholder="11位手机号" value={form.counterpartyPhone} onChange={(e) => setForm({ ...form, counterpartyPhone: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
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
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">月租 (元)</label>
                      <input required placeholder={vacantRooms?.[0]?.pricingAmount || '如 2600'} value={form.rentPrice} onChange={(e) => setForm({ ...form, rentPrice: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
                    </div>
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">押金 (元)</label>
                      <input required placeholder="如 2600" value={form.depositMoney} onChange={(e) => setForm({ ...form, depositMoney: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
                    </div>
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">付款周期</label>
                      <MwSelect
                        size="md"
                        value={form.paymentMethodCode}
                        onChange={(e) => setForm({ ...form, paymentMethodCode: e.target.value })}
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
                      <label className="text-[12px] font-medium text-[#526077]">首期免租期天数</label>
                      <input type="number" min={0} value={form.freeRentDays} onChange={(e) => setForm({ ...form, freeRentDays: Number(e.target.value) })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
                    </div>
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">代金券抵扣金额 (元)</label>
                      <input value={form.couponAmount} onChange={(e) => setForm({ ...form, couponAmount: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
                    </div>
                  </div>
                  <ContractExtrasFields
                    showCohabitants={rentType === 'TENANT_RECEIVABLE'}
                    contractType={form.contractType}
                    onContractTypeChange={(contractType) => setForm({ ...form, contractType })}
                    annualEscalationPct={form.annualEscalationPct}
                    onAnnualEscalationChange={(annualEscalationPct) => setForm({ ...form, annualEscalationPct })}
                    cohabitants={form.cohabitants}
                    onCohabitantsChange={(cohabitants) => setForm({ ...form, cohabitants })}
                    meterReadings={form.meterReadings}
                    onMeterReadingsChange={(meterReadings) => setForm({ ...form, meterReadings })}
                    remark={form.remark}
                    onRemarkChange={(remark) => setForm({ ...form, remark })}
                  />
                  <div className="flex flex-wrap gap-4 text-[12px] text-[#4f5368]">
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={form.applyEarnestDeduction} onChange={(e) => setForm({ ...form, applyEarnestDeduction: e.target.checked })} />
                      自动冲抵房源已收定金
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={form.generateAllStageBills} onChange={(e) => setForm({ ...form, generateAllStageBills: e.target.checked })} />
                      签约即生成全租期账单
                    </label>
                  </div>
                  <div className="rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-3">
                    <div className="mb-2 flex items-center justify-between text-[12px] font-medium text-[#4f5368]">
                      <span>合同其他一次性杂费 ({form.otherFees.length} 项)</span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            otherFees: [
                              ...form.otherFees,
                              { feeSubjectId: feeSubjects?.[0]?.id || '', amount: '100.00', remark: '一次性杂费' },
                            ],
                          })
                        }
                        className="text-[#245ce5] hover:underline"
                      >
                        + 添加杂费
                      </button>
                    </div>
                    {form.otherFees.map((fee, idx) => (
                      <div key={idx} className="mb-1.5 flex items-center gap-1.5">
                        <MwSelect
                          size="xs"
                          value={fee.feeSubjectId}
                          onChange={(e) => {
                            const next = [...form.otherFees];
                            next[idx] = { ...fee, feeSubjectId: e.target.value };
                            setForm({ ...form, otherFees: next });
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
                          value={fee.amount}
                          onChange={(e) => {
                            const next = [...form.otherFees];
                            next[idx] = { ...fee, amount: e.target.value };
                            setForm({ ...form, otherFees: next });
                          }}
                          className="h-[32px] w-24 rounded border border-[#dce4ec] bg-white px-2 font-mono text-[12px]"
                        />
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, otherFees: form.otherFees.filter((_, i) => i !== idx) })}
                          className="text-[#a43e42]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setCreateOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                      取消
                    </button>
                    <button type="submit" disabled={previewLoading} className="mw-btn-primary px-4 py-2 text-[13px] font-medium disabled:opacity-50">
                      {previewLoading ? '计算账单排期中...' : '下一步：核对账单'}
                    </button>
                  </div>
                </form>
              ) : (
                billPreview && (
                  <ContractBillPreviewStep
                    preview={billPreview}
                    submitting={submittingContract}
                    error={modalError}
                    onBack={() => {
                      setModalError(null);
                      setCreateStep(1);
                    }}
                    onCancel={() => setCreateOpen(false)}
                    onConfirmSubmit={handleCreate}
                  />
                )
              )}
            </div>
          </div>
        )}

        {/* Renew Contract Modal */}
        {renewTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleConfirmRenew(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">合同续约 — {renewTarget.contractNo}</h3>
              {modalError && (
                <div className="rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] p-2.5 text-[12px] text-[#a43e42]">{modalError}</div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">新到期日期</label>
                  <input type="date" required value={renewForm.newContractEnd} onChange={(e) => setRenewForm({ ...renewForm, newContractEnd: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">新周期付款方式</label>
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
                  <label className="text-[12px] font-medium text-[#526077]">新押金 (含差额)</label>
                  <input required value={renewForm.newDepositMoney} onChange={(e) => setRenewForm({ ...renewForm, newDepositMoney: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">免租期 (天)</label>
                  <input type="number" min={0} value={renewForm.freeRentDays} onChange={(e) => setRenewForm({ ...renewForm, freeRentDays: Number(e.target.value) })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRenewTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">确认续约生成账单</button>
              </div>
            </form>
          </div>
        )}

        {/* Extend Contract Modal */}
        {extendTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleConfirmExtend(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">合同延期 — {extendTarget.contractNo}</h3>
              {modalError && (
                <div className="rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] p-2.5 text-[12px] text-[#a43e42]">{modalError}</div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">延期至新到期日</label>
                  <input type="date" required value={extendForm.newContractEnd} onChange={(e) => setExtendForm({ ...extendForm, newContractEnd: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">延期月租金 (元)</label>
                  <input required value={extendForm.extendRentPrice} onChange={(e) => setExtendForm({ ...extendForm, extendRentPrice: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
                </div>
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">延期说明</label>
                <input value={extendForm.remark} onChange={(e) => setExtendForm({ ...extendForm, remark: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setExtendTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">确认延期并顺延门锁权限</button>
              </div>
            </form>
          </div>
        )}

        {/* Paper Upload Sign Modal */}
        {paperSignTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const urls = paperFileUrlsText
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
                void handleSign(paperSignTarget, 'PAPER_UPLOAD', urls);
              }}
              className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl"
            >
              <h3 className="text-[16px] font-semibold text-[#191b2e]">纸质合同归档签约 — {paperSignTarget.contractNo}</h3>
              {modalError && <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{modalError}</div>}
              <div>
                <label className="text-[12px] font-medium text-[#526077]">纸质扫描件附件 URL（多个以逗号分隔）</label>
                <textarea
                  rows={3}
                  required
                  value={paperFileUrlsText}
                  onChange={(e) => setPaperFileUrlsText(e.target.value)}
                  className="mt-1 w-full rounded-[8px] border border-[#dce4ec] p-2.5 text-[12px]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPaperSignTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">确认归档生效</button>
              </div>
            </form>
          </div>
        )}

        {/* 2-Step Checkout Preview & Execute Modal */}
        {checkoutTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <div className="max-h-[92vh] w-full max-w-lg space-y-3.5 overflow-y-auto rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">
                {checkoutStep === 1 ? '步骤 1/2：退房清算试算' : '步骤 2/2：核对退款银行账户'} — {checkoutTarget.contractNo}
              </h3>
              {modalError && <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{modalError}</div>}
              {checkoutStep === 1 ? (
                <>
                  {preview?.latestWechatCheckout && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#bfd6ff] bg-[#e4eeff] p-3 text-[12px] text-[#185bb1]">
                      <div>
                        <div className="font-semibold">已关联租客小程序退房申请</div>
                        <div>期望退房日：{preview.latestWechatCheckout.expectedDate} · 收款户名：{preview.latestWechatCheckout.refundAccountName || '待核对'}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCheckoutDate(preview.latestWechatCheckout!.expectedDate);
                          setCheckoutBank({
                            accountName: preview.latestWechatCheckout!.refundAccountName || checkoutTarget.counterpartyNameSnapshot,
                            bankName: preview.latestWechatCheckout!.refundBankName || '中国工商银行',
                            accountNo: preview.latestWechatCheckout!.refundAccountMasked || '',
                          });
                        }}
                        className="rounded bg-white px-2.5 py-1 font-medium text-[#245ce5] shadow-xs"
                      >
                        带入申请日期与账户
                      </button>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">实际退房日</label>
                      <input type="date" value={checkoutDate} onChange={(e) => setCheckoutDate(e.target.value)} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                    </div>
                    <div>
                      <label className="text-[12px] font-medium text-[#526077]">退租原因</label>
                      <MwSelect
                        size="md"
                        value={checkoutTypeCode}
                        onChange={(e) => setCheckoutTypeCode(e.target.value)}
                        className="mt-1 w-full"
                      >
                        <option value="normal_expire">正常到期退房</option>
                        <option value="early_tenant">租客提前退房</option>
                        <option value="breach">违约清退</option>
                        <option value="agreement">双方协商解约</option>
                      </MwSelect>
                    </div>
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
                        <span className="text-[#647189]">已到期未结欠费账单 ({preview.unpaidBills?.length ?? 0} 笔)：</span>
                        <span className="font-mono font-medium">-¥{preview.unpaidBillsTotal}</span>
                      </div>
                      {adjDeductTotal > 0 && (
                        <div className="flex justify-between text-[#a43e42]">
                          <span>手工扣款调整：</span>
                          <span className="font-mono">-¥{adjDeductTotal.toFixed(2)}</span>
                        </div>
                      )}
                      {adjRefundTotal > 0 && (
                        <div className="flex justify-between text-[#216c54]">
                          <span>手工退费补贴：</span>
                          <span className="font-mono">+¥{adjRefundTotal.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="flex justify-between border-t border-[#dce4ec] pt-2 font-semibold">
                        <span>最终净退/应收：</span>
                        <span className="font-mono text-[#245ce5]">¥{computedCheckoutNet}</span>
                      </div>
                    </div>
                  )}
                  <div className="rounded-[12px] border border-[#dce4ec] p-3">
                    <div className="mb-2 flex items-center justify-between text-[12px] font-medium text-[#4f5368]">
                      <span>退房清算加减项（卫生/水电/违约金）</span>
                      <button
                        type="button"
                        onClick={() =>
                          setCheckoutAdjustments([...checkoutAdjustments, { label: '保洁损坏扣款', direction: 'DEDUCT', amount: '100.00' }])
                        }
                        className="text-[#245ce5] hover:underline"
                      >
                        + 添加调整项
                      </button>
                    </div>
                    {checkoutAdjustments.map((adj, idx) => (
                      <div key={idx} className="mb-1.5 flex items-center gap-1.5">
                        <input
                          value={adj.label}
                          onChange={(e) => {
                            const next = [...checkoutAdjustments];
                            next[idx] = { ...adj, label: e.target.value };
                            setCheckoutAdjustments(next);
                          }}
                          className="h-[32px] flex-1 rounded border border-[#dce4ec] px-2 text-[12px]"
                        />
                        <MwSelect
                          size="xs"
                          value={adj.direction}
                          onChange={(e) => {
                            const next = [...checkoutAdjustments];
                            next[idx] = { ...adj, direction: e.target.value as 'DEDUCT' | 'REFUND' };
                            setCheckoutAdjustments(next);
                          }}
                          className="w-[94px]"
                        >
                          <option value="DEDUCT">扣款 (-)</option>
                          <option value="REFUND">退费 (+)</option>
                        </MwSelect>
                        <input
                          value={adj.amount}
                          onChange={(e) => {
                            const next = [...checkoutAdjustments];
                            next[idx] = { ...adj, amount: e.target.value };
                            setCheckoutAdjustments(next);
                          }}
                          className="h-[32px] w-24 rounded border border-[#dce4ec] px-2 font-mono text-[12px]"
                        />
                        <button
                          type="button"
                          onClick={() => setCheckoutAdjustments(checkoutAdjustments.filter((_, i) => i !== idx))}
                          className="text-[#a43e42]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  {preview?.checkoutAuditRequired && (
                    <div className="rounded-[8px] border border-[#f3d9a8] bg-[#fef7ec] px-3 py-2 text-[11px] text-[#9a5b10]">
                      ⚠️ 当前租户已启用退房审批门控：提交后合同进入「退房清算中」，需在审批中心通过后自动结清。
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
                      {preview?.checkoutAuditRequired ? '提交退房审批' : '确认退房平账并释放房源'}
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
              {modalError && <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{modalError}</div>}
              <div>
                <label className="text-[12px] font-medium text-[#526077]">换房模式</label>
                <div className="mt-1 grid grid-cols-2 gap-2 text-[12px]">
                  <button
                    type="button"
                    onClick={() => setExchangeForm({ ...exchangeForm, mode: 'RE_SIGN' })}
                    className={`rounded-[8px] border py-2 font-medium ${
                      exchangeForm.mode === 'RE_SIGN' ? 'border-[#245ce5] bg-[#e4eeff] text-[#185bb1]' : 'border-[#dce4ec] text-[#526077]'
                    }`}
                  >
                    重签新租金合同
                  </button>
                  <button
                    type="button"
                    onClick={() => setExchangeForm({ ...exchangeForm, mode: 'ORIGINAL_TERMS' })}
                    className={`rounded-[8px] border py-2 font-medium ${
                      exchangeForm.mode === 'ORIGINAL_TERMS' ? 'border-[#245ce5] bg-[#e4eeff] text-[#185bb1]' : 'border-[#dce4ec] text-[#526077]'
                    }`}
                  >
                    按原合同条件平移换房
                  </button>
                </div>
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">选定空置新房间</label>
                <MwSelect
                  required
                  size="md"
                  value={exchangeForm.targetRoomId || vacantRooms?.[0]?.id || ''}
                  onChange={(e) => setExchangeForm({ ...exchangeForm, targetRoomId: e.target.value })}
                  className="mt-1 w-full"
                >
                  {vacantRooms?.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.houseCode} · {r.roomNumber} (¥{r.pricingAmount})
                    </option>
                  ))}
                </MwSelect>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">换房生效日期</label>
                  <input type="date" required value={exchangeForm.exchangeDate} onChange={(e) => setExchangeForm({ ...exchangeForm, exchangeDate: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 text-[12px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">换房手续费 (元)</label>
                  <input value={exchangeForm.serviceFee} onChange={(e) => setExchangeForm({ ...exchangeForm, serviceFee: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
              </div>
              {exchangeForm.mode === 'RE_SIGN' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[12px] font-medium text-[#526077]">新月租</label>
                    <input required value={exchangeForm.newRentPrice} onChange={(e) => setExchangeForm({ ...exchangeForm, newRentPrice: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                  </div>
                  <div>
                    <label className="text-[12px] font-medium text-[#526077]">新押金</label>
                    <input required value={exchangeForm.newDepositMoney} onChange={(e) => setExchangeForm({ ...exchangeForm, newDepositMoney: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setExchangeTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">
                  {exchangeForm.mode === 'ORIGINAL_TERMS' ? '原条件迁移房间并重设门锁' : '确认换房并重签'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Enterprise Create Modal */}
        {enterpriseCreateOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreateEnterprise(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">录入企业批量包租合同</h3>
              {modalError && <div className="rounded bg-[#fff6f5] p-2 text-[12px] text-[#a43e42]">{modalError}</div>}
              <div>
                <label className="text-[12px] font-medium text-[#526077]">企业名称</label>
                <input required value={enterpriseForm.enterpriseName} onChange={(e) => setEnterpriseForm({ ...enterpriseForm, enterpriseName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">包租间数</label>
                  <input type="number" min={1} required value={enterpriseForm.bundleCount} onChange={(e) => setEnterpriseForm({ ...enterpriseForm, bundleCount: Number(e.target.value) })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">每期总租金</label>
                  <input required value={enterpriseForm.rentPricePerPeriod} onChange={(e) => setEnterpriseForm({ ...enterpriseForm, rentPricePerPeriod: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">总押金</label>
                  <input required value={enterpriseForm.depositMoney} onChange={(e) => setEnterpriseForm({ ...enterpriseForm, depositMoney: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 font-mono text-[12px]" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">联系人</label>
                  <input required value={enterpriseForm.contactName} onChange={(e) => setEnterpriseForm({ ...enterpriseForm, contactName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">联系电话</label>
                  <input value={enterpriseForm.contactPhone} onChange={(e) => setEnterpriseForm({ ...enterpriseForm, contactPhone: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">开始日期</label>
                  <input type="date" required value={enterpriseForm.contractStart} onChange={(e) => setEnterpriseForm({ ...enterpriseForm, contractStart: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">结束日期</label>
                  <input type="date" required value={enterpriseForm.contractEnd} onChange={(e) => setEnterpriseForm({ ...enterpriseForm, contractEnd: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEnterpriseCreateOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">确认录入</button>
              </div>
            </form>
          </div>
        )}

        {/* Template Create Modal */}
        {templateCreateOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreateTemplate(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">新建标准电子合同模板</h3>
              {modalError && <div className="rounded bg-[#fff6f5] p-2 text-[12px] text-[#a43e42]">{modalError}</div>}
              <div>
                <label className="text-[12px] font-medium text-[#526077]">模板名称</label>
                <input required placeholder="如：长租标准合租电子版 V2" value={templateForm.templateName} onChange={(e) => setTemplateForm({ ...templateForm, templateName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">业态</label>
                  <MwSelect
                    size="md"
                    value={templateForm.businessType}
                    onChange={(e) => setTemplateForm({ ...templateForm, businessType: e.target.value as 'CENTRALIZED' | 'WHOLE' | 'JOINT' })}
                    className="mt-1 w-full"
                  >
                    <option value="CENTRALIZED">集中式</option>
                    <option value="WHOLE">整租</option>
                    <option value="JOINT">合租</option>
                  </MwSelect>
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">合同方向</label>
                  <MwSelect
                    size="md"
                    value={templateForm.rentType}
                    onChange={(e) => setTemplateForm({ ...templateForm, rentType: e.target.value as 'TENANT_RECEIVABLE' | 'LANDLORD_PAYABLE' })}
                    className="mt-1 w-full"
                  >
                    <option value="TENANT_RECEIVABLE">租客合同</option>
                    <option value="LANDLORD_PAYABLE">房东合同</option>
                  </MwSelect>
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">契约类型</label>
                  <MwSelect
                    size="md"
                    value={templateForm.contractType}
                    onChange={(e) => setTemplateForm({ ...templateForm, contractType: e.target.value as 'STANDARD_ELECTRONIC' | 'PAPER_ARCHIVE' | 'ENTRUST_MANAGED' })}
                    className="mt-1 w-full"
                  >
                    <option value="STANDARD_ELECTRONIC">电子签署</option>
                    <option value="PAPER_ARCHIVE">纸质归档</option>
                    <option value="ENTRUST_MANAGED">房东托管</option>
                  </MwSelect>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setTemplateCreateOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">保存模板</button>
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
