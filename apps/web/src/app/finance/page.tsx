'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Banknote,
  CheckCircle2,
  ChevronDown,
  Download,
  Edit3,
  FilePlus2,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { MwSelect } from '@/components/mw-select';
import { apiDownloadFile, apiRequest } from '@/lib/api';
import { normalizeMoneyInput } from '@/lib/format';
import {
  BILL_STATUS_BADGES,
  FLOW_STAGE_BADGES,
  INVOICE_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYOUT_STATUS_BADGES,
  READ_SYNC_LABELS,
} from '@/lib/labels';

interface BillRow {
  id: string;
  billCode: string;
  tradeDirection: 'RECEIVABLE' | 'PAYABLE';
  counterpartyName: string;
  propertyAddressSnapshot: string | null;
  billTerm: string | null;
  tradeDate: string;
  receivableAmount: string;
  realAmount: string;
  debtAmount: string;
  lateFeeAmount: string;
  billStatus: string;
  syncStatus: string;
  isOverdue: boolean;
  overdueDays: number;
  isBadDebt?: boolean;
  isFrozen?: boolean;
  remark?: string | null;
  version: number;
}

interface BillDetail extends BillRow {
  items: Array<{
    id: string;
    billItemCode: string;
    level1Code: string;
    level2Code: string;
    amount: string;
    realAmount: string;
    couponMoney: string;
    earnestMoney: string;
    discountMoney: string;
    rentFreeMoney: string;
    lateMoney: string;
    costBearingParty: string;
  }>;
}

interface FlowRow {
  id: string;
  serialNumber: string;
  tradeDirection: 'RECEIVABLE' | 'PAYABLE';
  paymentMethodCode: string;
  natureCode: string;
  tradeAmount: string;
  auditStatus: string;
  reviewStatus: string;
  cashierStatus: string;
  finalAuditStatus: string;
  ledgerStatus: string;
  isReversed: boolean;
  remark?: string | null;
  transactionAt: string;
  linkedBills?: Array<{
    billId: string;
    billCode: string;
    counterpartyName: string;
    propertyAddressSnapshot: string | null;
  }>;
  version: number;
}

interface PayoutRow {
  id: string;
  orderNo: string;
  batchNo: string | null;
  financeFlowId: string;
  shouldAmount: string;
  platformFee: string;
  channelFee: string;
  finalNetAmount: string;
  payeeName: string;
  bankAccountMasked: string;
  orderStatus: string;
}

type BillQuickFilter = 'ALL' | 'RECEIVABLE' | 'PAYABLE' | 'PENDING_RECV' | 'PENDING_PAY' | 'OVERDUE' | 'PAID_RECV' | 'PAID_PAY' | 'UNSETTLED';

function FinanceContent() {
  const { profile, hasPermission } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const urlTab = (searchParams.get('tab') || 'bills') as 'bills' | 'flows' | 'arrears' | 'plan' | 'payouts' | 'wallets';
  const [tab, setTab] = useState<'bills' | 'flows' | 'arrears' | 'plan' | 'payouts' | 'wallets'>(urlTab);
  useEffect(() => {
    setTab(urlTab);
  }, [urlTab]);

  const [quickFilter, setQuickFilter] = useState<BillQuickFilter>('ALL');
  const [keyword, setKeyword] = useState('');
  const [billViewMode, setBillViewMode] = useState<'summary' | 'items'>('summary');
  const [arrearsCounterparty, setArrearsCounterparty] = useState<string>('');
  const [planHousingFilter, setPlanHousingFilter] = useState<string>('');
  const [selectedBillIds, setSelectedBillIds] = useState<string[]>([]);
  const [batchSettleOpen, setBatchSettleOpen] = useState(false);
  const [batchSettleForm, setBatchSettleForm] = useState({
    paymentMethodCode: 'wechat_pay',
    transactionAt: new Date().toISOString().slice(0, 16),
  });
  const [billDetailId, setBillDetailId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [settleTarget, setSettleTarget] = useState<BillRow | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMethod, setSettleMethod] = useState('wechat_pay');
  const [settleEvidenceUrl, setSettleEvidenceUrl] = useState('');

  const [editBillTarget, setEditBillTarget] = useState<BillRow | null>(null);
  const [editBillForm, setEditBillForm] = useState({
    receivableAmount: '',
    tradeDate: '',
    remark: '',
    isBadDebt: false,
    isFrozen: false,
  });
  const [deleteBillTarget, setDeleteBillTarget] = useState<BillRow | null>(null);
  const [deleteBillReason, setDeleteBillReason] = useState('录入重复/费用科目有误');
  const [billActionMenu, setBillActionMenu] = useState<{ bill: BillRow; x: number; y: number } | null>(null);

  useEffect(() => {
    if (!billActionMenu) return;
    const close = () => setBillActionMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [billActionMenu]);

  const [walletOpen, setWalletOpen] = useState(false);
  const [walletForm, setWalletForm] = useState({
    legalSubjectId: '',
    walletName: '',
    motherMerchantNo: 'MCH-MOTHER-001',
    sonMerchantNo: '',
    isLedgerEnabled: true,
  });

  const [createBillOpen, setCreateBillOpen] = useState(false);
  const [billCreateForm, setBillCreateForm] = useState({
    tradeDirection: 'RECEIVABLE' as 'RECEIVABLE' | 'PAYABLE',
    counterpartyType: 'TENANT' as 'TENANT' | 'LANDLORD' | 'OTHER',
    counterpartyName: '手工记账对象',
    propertyAddressSnapshot: '',
    feeSubjectId: '',
    amount: '300.00',
    tradeDate: new Date().toISOString().slice(0, 10),
    billPeriodStart: new Date().toISOString().slice(0, 10),
    billPeriodEnd: new Date().toISOString().slice(0, 10),
    settleImmediately: false,
    paymentMethodCode: 'wechat_pay',
    remark: '物业代垫费用',
  });

  const [importModalKind, setImportModalKind] = useState<null | 'bills' | 'flowRemarks' | 'payouts'>(null);
  const [importUploading, setImportUploading] = useState(false);
  const [importResult, setImportResult] = useState<{
    summary: string;
    errors?: Array<{ rowNo: number; message: string }>;
    notFound?: string[];
  } | null>(null);

  const [reverseTarget, setReverseTarget] = useState<FlowRow | null>(null);
  const [reverseReason, setReverseReason] = useState('收付方式录入错误，需红冲重核');

  const [payoutOpen, setPayoutOpen] = useState(false);
  const [payoutForm, setPayoutForm] = useState({
    financeFlowId: '',
    walletId: '',
    shouldAmount: '1000.00',
    platformFee: '5.00',
    channelFee: '3.00',
    payeeName: '示例房东收款人',
    bankAccountNo: '6222021001112228888',
    bankName: '中国工商银行',
  });

  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [invoiceForm, setInvoiceForm] = useState({
    buyerTitle: '示例科技有限公司',
    buyerTaxNo: '91310000MA1DEMO001',
    invoiceType: '电子普通发票',
    invoiceAmount: '2800.00',
  });

  const { data: billsRaw } = useQuery({
    queryKey: ['finance-bills', profile?.companyId],
    enabled: Boolean(profile && tab === 'bills'),
    queryFn: async () => (await apiRequest<BillRow[]>('/api/v1/finance/bills?pageSize=100')).data,
  });

  const bills = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const base = (billsRaw || []).filter((b) => {
      if (!kw) return true;
      return (
        b.billCode.toLowerCase().includes(kw) ||
        b.counterpartyName.toLowerCase().includes(kw) ||
        (b.propertyAddressSnapshot || '').toLowerCase().includes(kw)
      );
    });
    if (quickFilter === 'RECEIVABLE') return base.filter((b) => b.tradeDirection === 'RECEIVABLE');
    if (quickFilter === 'PAYABLE') return base.filter((b) => b.tradeDirection === 'PAYABLE');
    if (quickFilter === 'PENDING_RECV') return base.filter((b) => b.tradeDirection === 'RECEIVABLE' && Number(b.debtAmount) > 0);
    if (quickFilter === 'PENDING_PAY') return base.filter((b) => b.tradeDirection === 'PAYABLE' && Number(b.debtAmount) > 0);
    if (quickFilter === 'OVERDUE') return base.filter((b) => b.billStatus === 'OVERDUE' || b.isOverdue);
    if (quickFilter === 'PAID_RECV') return base.filter((b) => b.tradeDirection === 'RECEIVABLE' && b.billStatus === 'SETTLED');
    if (quickFilter === 'PAID_PAY') return base.filter((b) => b.tradeDirection === 'PAYABLE' && b.billStatus === 'SETTLED');
    if (quickFilter === 'UNSETTLED') return base.filter((b) => Number(b.debtAmount) > 0 && b.billStatus !== 'CANCELLED');
    return base;
  }, [billsRaw, quickFilter, keyword]);

  const { data: billDetail } = useQuery({
    queryKey: ['finance-bill-detail', billDetailId],
    enabled: Boolean(billDetailId),
    queryFn: async () => (await apiRequest<BillDetail>(`/api/v1/finance/bills/${billDetailId}`)).data,
  });

  const { data: feeSubjects } = useQuery({
    queryKey: ['fee-subjects', profile?.companyId],
    enabled: Boolean(profile && createBillOpen),
    queryFn: async () =>
      (await apiRequest<{ id: string; groupCode: string; subjectCode: string; subjectName: string }[]>('/api/v1/finance/fee-subjects')).data,
  });

  const { data: flows } = useQuery({
    queryKey: ['finance-flows', profile?.companyId],
    enabled: Boolean(profile && (tab === 'flows' || payoutOpen) && hasPermission(AUTH_CODES.FINANCE_FLOW_VIEW)),
    queryFn: async () => (await apiRequest<FlowRow[]>('/api/v1/finance/flows?pageSize=50')).data,
  });

  const { data: payouts } = useQuery({
    queryKey: ['finance-payouts', profile?.companyId],
    enabled: Boolean(profile && tab === 'payouts' && hasPermission(AUTH_CODES.FINANCE_PAYOUT_MANAGE)),
    queryFn: async () => (await apiRequest<PayoutRow[]>('/api/v1/finance/payouts?pageSize=50')).data,
  });

  const { data: payoutSummary } = useQuery({
    queryKey: ['finance-payout-summary', profile?.companyId],
    enabled: Boolean(profile && tab === 'payouts' && hasPermission(AUTH_CODES.FINANCE_PAYOUT_MANAGE)),
    queryFn: async () =>
      (
        await apiRequest<{
          totalCount: number;
          totalShouldAmount: string;
          totalPlatformFee: string;
          totalChannelFee: string;
          totalFinalNetAmount: string;
        }>('/api/v1/finance/payouts/summary')
      ).data,
  });

  const { data: wallets } = useQuery({
    queryKey: ['finance-wallets', profile?.companyId],
    enabled: Boolean(profile && (tab === 'wallets' || payoutOpen) && hasPermission(AUTH_CODES.FINANCE_PAYOUT_MANAGE)),
    queryFn: async () =>
      (
        await apiRequest<
          {
            id: string;
            walletName: string;
            isLedgerEnabled: boolean;
            ableBalance: string;
            freezeBalance: string;
            settlingAbleBalance: string;
            settlingFreezeBalance: string;
          }[]
        >('/api/v1/finance/wallets')
      ).data,
  });

  const { data: invoices } = useQuery({
    queryKey: ['finance-invoices', profile?.companyId],
    enabled: Boolean(profile && tab === 'wallets' && hasPermission(AUTH_CODES.FINANCE_INVOICE_MANAGE)),
    queryFn: async () =>
      (
        await apiRequest<{ id: string; invoiceNo: string | null; buyerTitle: string; buyerTaxNo: string; invoiceAmount: string; invoiceStatus: string }[]>(
          '/api/v1/finance/invoices',
        )
      ).data,
  });

  const { data: legalSubjects } = useQuery({
    queryKey: ['legal-subjects', profile?.companyId],
    enabled: Boolean(profile && walletOpen),
    queryFn: async () =>
      (await apiRequest<{ id: string; subjectName: string }[]>('/api/v1/legal-subjects')).data,
  });

  const { data: billItemsData } = useQuery({
    queryKey: ['finance-bill-items', profile?.companyId, quickFilter],
    enabled: Boolean(profile && tab === 'bills' && billViewMode === 'items'),
    queryFn: async () =>
      (
        await apiRequest<
          Array<{
            id: string;
            billId: string;
            billCode: string;
            billItemCode: string;
            subjectName: string;
            tradeDirection: string;
            counterpartyName: string;
            propertyAddressSnapshot: string | null;
            billTerm: string | null;
            itemTradeDate: string;
            amount: string;
            realAmount: string;
            billStatus: string;
            costBearingParty: string;
          }>
        >('/api/v1/finance/bill-items?pageSize=100')
      ).data,
  });

  const { data: arrearsData } = useQuery({
    queryKey: ['finance-arrears', profile?.companyId, arrearsCounterparty],
    enabled: Boolean(profile && tab === 'arrears'),
    queryFn: async () =>
      (
        await apiRequest<{
          summary: {
            totalCount: number;
            arrearageMoney: string;
            realPayMoney: string;
            restTotalMoney: string;
            overdueBuckets: { d1_3: number; d4_7: number; d8_15: number; d15plus: number };
          };
          items: Array<BillRow & { counterpartyType: string }>;
        }>(`/api/v1/finance/arrears${arrearsCounterparty ? `?counterpartyType=${arrearsCounterparty}` : ''}`)
      ).data,
  });

  const { data: planData } = useQuery({
    queryKey: ['finance-plan', profile?.companyId, planHousingFilter],
    enabled: Boolean(profile && tab === 'plan'),
    queryFn: async () =>
      (
        await apiRequest<
          Array<{
            month: string;
            receivableTotal: string;
            payableTotal: string;
            settledReceivable: string;
            settledPayable: string;
            openReceivable: string;
            openPayable: string;
            netPlanned: string;
            billCount: number;
          }>
        >(`/api/v1/finance/plan${planHousingFilter ? `?hasHousing=${planHousingFilter}` : ''}`)
      ).data,
  });

  const refreshFinance = async () => {
    await queryClient.invalidateQueries({ queryKey: ['finance-bills'] });
    await queryClient.invalidateQueries({ queryKey: ['finance-bill-items'] });
    await queryClient.invalidateQueries({ queryKey: ['finance-arrears'] });
    await queryClient.invalidateQueries({ queryKey: ['finance-plan'] });
    await queryClient.invalidateQueries({ queryKey: ['finance-bill-detail'] });
    await queryClient.invalidateQueries({ queryKey: ['finance-flows'] });
    await queryClient.invalidateQueries({ queryKey: ['finance-payouts'] });
    await queryClient.invalidateQueries({ queryKey: ['finance-payout-summary'] });
    await queryClient.invalidateQueries({ queryKey: ['finance-invoices'] });
    await queryClient.invalidateQueries({ queryKey: ['audit-alerts'] });
  };

  const handleBatchRemind = async () => {
    if (selectedBillIds.length === 0) return;
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ remindedCount: number }>('/api/v1/finance/bills/batch-remind', {
        method: 'POST',
        body: { billIds: selectedBillIds, channel: 'SMS' },
      });
      setSelectedBillIds([]);
      setStatusNotice(`已向 ${res.data.remindedCount} 笔未结账单发送短信/微信催收提醒并写入审计日志`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const switchTab = (next: typeof tab) => {
    setTab(next);
    router.replace(`/finance?tab=${next}`);
  };

  const handleSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    setModalError(null);
    setStatusNotice(null);
    try {
      await apiRequest(`/api/v1/finance/bills/${settleTarget.id}/settle`, {
        method: 'POST',
        withIdempotency: true,
        body: {
          paymentMethodCode: settleMethod,
          tradeAmount: normalizeMoneyInput(settleAmount || settleTarget.debtAmount),
          transactionAt: new Date().toISOString(),
          evidencePictureUrls: settleEvidenceUrl.trim() ? [settleEvidenceUrl.trim()] : [],
          version: settleTarget.version,
        },
      });
      setSettleTarget(null);
      setSettleEvidenceUrl('');
      setStatusNotice('已生成实收付资金流水并完成账单核销');
      await refreshFinance();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleEditBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editBillTarget) return;
    setModalError(null);
    setStatusNotice(null);
    try {
      await apiRequest(`/api/v1/finance/bills/${editBillTarget.id}`, {
        method: 'PATCH',
        body: {
          receivableAmount: normalizeMoneyInput(editBillForm.receivableAmount),
          tradeDate: editBillForm.tradeDate,
          remark: editBillForm.remark || undefined,
          isBadDebt: editBillForm.isBadDebt,
          isFrozen: editBillForm.isFrozen,
          version: editBillTarget.version,
        },
      });
      setEditBillTarget(null);
      setStatusNotice('已更新账单金额/日期并同步向顶部高敏待办发出变更记录');
      await refreshFinance();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleDeleteBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteBillTarget) return;
    setModalError(null);
    setStatusNotice(null);
    try {
      await apiRequest(`/api/v1/finance/bills/${deleteBillTarget.id}`, {
        method: 'DELETE',
        body: {
          reason: deleteBillReason,
          version: deleteBillTarget.version,
        },
      });
      setDeleteBillTarget(null);
      setStatusNotice('已作废/删除未平账账单并触发审计提醒');
      await refreshFinance();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleCreateWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    const subjectId = walletForm.legalSubjectId || legalSubjects?.[0]?.id;
    if (!subjectId) {
      setModalError('缺少合同主体 (LegalSubject)，请先在合同主体设置中添加');
      return;
    }
    setModalError(null);
    try {
      await apiRequest('/api/v1/finance/wallets', {
        method: 'POST',
        body: {
          legalSubjectId: subjectId,
          walletName: walletForm.walletName,
          motherMerchantNo: walletForm.motherMerchantNo || null,
          sonMerchantNo: walletForm.sonMerchantNo || null,
          isLedgerEnabled: walletForm.isLedgerEnabled,
        },
      });
      setWalletOpen(false);
      setStatusNotice('已创建企业支付商户四维钱包');
      await queryClient.invalidateQueries({ queryKey: ['finance-wallets'] });
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleUpdateInvoiceStatus = async (invoiceId: string, invoiceStatus: 'ISSUED' | 'RED_OFFSET') => {
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      await apiRequest(`/api/v1/finance/invoices/${invoiceId}`, {
        method: 'PATCH',
        body: {
          invoiceStatus,
          invoiceNo: invoiceStatus === 'ISSUED' ? `FP-${Date.now().toString().slice(-8)}` : undefined,
        },
      });
      setStatusNotice(invoiceStatus === 'ISSUED' ? '已确认开票并回填电子发票号码' : '已红冲作废该电子发票');
      await refreshFinance();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleBatchSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedBillIds.length === 0) return;
    setModalError(null);
    setStatusNotice(null);
    try {
      const res = await apiRequest<{ settledCount: number }>('/api/v1/finance/bills/batch-settle', {
        method: 'POST',
        withIdempotency: true,
        body: {
          billIds: selectedBillIds,
          paymentMethodCode: batchSettleForm.paymentMethodCode,
          transactionAt: new Date(batchSettleForm.transactionAt).toISOString(),
        },
      });
      setBatchSettleOpen(false);
      setSelectedBillIds([]);
      setStatusNotice(`已完成批量核销生成流水，共结清 ${res.data.settledCount} 笔账单`);
      await refreshFinance();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleDownloadExcel = async (opts?: { flowViewMode?: 'summary' | 'items' }) => {
    setErrorMsg(null);
    const today = new Date().toISOString().slice(0, 10);
    try {
      if (tab === 'bills') {
        const qs = new URLSearchParams({ viewMode: billViewMode });
        if (quickFilter) qs.set('quickFilter', quickFilter);
        if (keyword.trim()) qs.set('keyword', keyword.trim());
        const fname = await apiDownloadFile(
          `/api/v1/finance/bills/export?${qs.toString()}`,
          `账单${billViewMode === 'items' ? '明细' : '汇总'}报表_${today}.xlsx`,
        );
        setStatusNotice(`已导出与全房通对齐的 Excel 报表：${fname}`);
        return;
      }
      if (tab === 'flows') {
        const vm = opts?.flowViewMode || 'summary';
        const fname = await apiDownloadFile(
          `/api/v1/finance/flows/export?viewMode=${vm}`,
          `流水账${vm === 'items' ? '明细' : '汇总'}列表_${today}.xlsx`,
        );
        setStatusNotice(`已导出实收付流水 Excel：${fname}`);
        return;
      }
      if (tab === 'arrears') {
        const qs = arrearsCounterparty ? `?counterpartyType=${encodeURIComponent(arrearsCounterparty)}` : '';
        const fname = await apiDownloadFile(`/api/v1/finance/arrears/export${qs}`, `欠款统计明细_${today}.xlsx`);
        setStatusNotice(`已导出欠款统计 Excel：${fname}`);
        return;
      }
      if (tab === 'plan') {
        const qs = planHousingFilter ? `?hasHousing=${encodeURIComponent(planHousingFilter)}` : '';
        const fname = await apiDownloadFile(`/api/v1/finance/plan/export${qs}`, `收支计划汇总_${today}.xlsx`);
        setStatusNotice(`已导出收支计划 Excel：${fname}`);
        return;
      }
      if (tab === 'payouts') {
        const fname = await apiDownloadFile('/api/v1/finance/payouts/export', `代付清分报表_${today}.xlsx`);
        setStatusNotice(`已导出代付报表 Excel：${fname}`);
      }
    } catch (err) {
      setErrorMsg((err as Error).message || '导出 Excel 失败');
    }
  };

  const handleImportExcelFile = async (file: File) => {
    if (!importModalKind) return;
    setModalError(null);
    setImportResult(null);
    setImportUploading(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('文件读取失败')));
        reader.onerror = () => reject(new Error('文件读取失败'));
        reader.readAsDataURL(file);
      });

      if (importModalKind === 'bills') {
        const res = await apiRequest<{
          totalRows: number;
          successCount: number;
          failedCount: number;
          errors: Array<{ rowNo: number; message: string }>;
        }>('/api/v1/finance/bills/import', {
          method: 'POST',
          body: { fileName: file.name, dataBase64 },
        });
        setImportResult({
          summary: `共解析 ${res.data.totalRows} 行：成功导入 ${res.data.successCount} 笔账单，失败 ${res.data.failedCount} 笔`,
          errors: res.data.errors,
        });
      } else if (importModalKind === 'flowRemarks') {
        const res = await apiRequest<{
          totalRows: number;
          updatedCount: number;
          notFoundSerials: string[];
        }>('/api/v1/finance/flows/import-remarks', {
          method: 'POST',
          body: { fileName: file.name, dataBase64 },
        });
        setImportResult({
          summary: `共解析 ${res.data.totalRows} 行：成功更新 ${res.data.updatedCount} 笔流水备注，未匹配流水号 ${res.data.notFoundSerials.length} 条`,
          notFound: res.data.notFoundSerials,
        });
      } else if (importModalKind === 'payouts') {
        const res = await apiRequest<{
          totalRows: number;
          successCount: number;
          failedCount: number;
          errors: Array<{ rowNo: number; message: string }>;
        }>('/api/v1/finance/payouts/import', {
          method: 'POST',
          body: { fileName: file.name, dataBase64 },
        });
        setImportResult({
          summary: `共解析 ${res.data.totalRows} 行：成功提交 ${res.data.successCount} 笔代付，失败 ${res.data.failedCount} 笔`,
          errors: res.data.errors,
        });
      }
      await refreshFinance();
    } catch (err) {
      setModalError((err as Error).message || '导入处理失败');
    } finally {
      setImportUploading(false);
    }
  };

  const handleCreateManualBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const subjId = billCreateForm.feeSubjectId || feeSubjects?.[0]?.id;
    if (!subjId) return;
    setModalError(null);
    try {
      await apiRequest('/api/v1/finance/bills', {
        method: 'POST',
        withIdempotency: true,
        body: {
          storeId: profile.storeId,
          tradeDirection: billCreateForm.tradeDirection,
          sourceType: 'MANUAL_ENTRY',
          counterpartyType: billCreateForm.counterpartyType,
          counterpartyName: billCreateForm.counterpartyName.trim(),
          propertyAddressSnapshot: billCreateForm.propertyAddressSnapshot.trim() || null,
          billPeriodStart: billCreateForm.billPeriodStart || null,
          billPeriodEnd: billCreateForm.billPeriodEnd || null,
          tradeDate: billCreateForm.tradeDate,
          settleImmediately: billCreateForm.settleImmediately,
          paymentMethodCode: billCreateForm.paymentMethodCode,
          items: [
            {
              feeSubjectId: subjId,
              itemTradeDate: billCreateForm.tradeDate,
              amount: normalizeMoneyInput(billCreateForm.amount),
              costBearingParty:
                billCreateForm.counterpartyType === 'LANDLORD'
                  ? 'LANDLORD'
                  : billCreateForm.tradeDirection === 'RECEIVABLE'
                    ? 'TENANT'
                    : 'COMPANY',
              remark: billCreateForm.remark,
            },
          ],
        },
      });
      setCreateBillOpen(false);
      setStatusNotice(
        billCreateForm.settleImmediately
          ? '手工记账已入账并自动生成实收付流水'
          : '手工记账已入账并生成待平账账单',
      );
      await refreshFinance();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const advanceFlowStage = async (flow: FlowRow) => {
    setErrorMsg(null);
    const stage =
      flow.auditStatus === 'PENDING'
        ? 'AUDIT'
        : flow.reviewStatus === 'PENDING'
          ? 'REVIEW'
          : flow.cashierStatus === 'PENDING'
            ? 'CASHIER'
            : 'FINAL_AUDIT';
    try {
      await apiRequest(`/api/v1/finance/flows/${flow.id}/audit-transition`, {
        method: 'POST',
        body: { stage, decision: 'APPROVED', version: flow.version },
      });
      setStatusNotice(`流水 ${flow.serialNumber} 已推进审核阶段 (${stage})`);
      await refreshFinance();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleReverseFlow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setModalError(null);
    try {
      await apiRequest(`/api/v1/finance/flows/${reverseTarget.id}/reverse`, {
        method: 'POST',
        withIdempotency: true,
        body: { reverseReason, version: reverseTarget.version },
      });
      setReverseTarget(null);
      setStatusNotice('已完成反平账红冲，并向顶部「高敏待办」派发强制已读提醒');
      await refreshFinance();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleSubmitPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    try {
      const flowId = payoutForm.financeFlowId || flows?.[0]?.id;
      const walletId = payoutForm.walletId || wallets?.[0]?.id;
      await apiRequest('/api/v1/finance/payouts', {
        method: 'POST',
        withIdempotency: true,
        body: {
          ...payoutForm,
          shouldAmount: normalizeMoneyInput(payoutForm.shouldAmount),
          platformFee: normalizeMoneyInput(payoutForm.platformFee),
          channelFee: normalizeMoneyInput(payoutForm.channelFee),
          financeFlowId: flowId,
          walletId,
          storeId: profile?.storeId,
          publicTag: 'PRIVATE_PERSON',
        },
      });
      setPayoutOpen(false);
      setStatusNotice('四段净额守恒代付出款单已入队');
      await refreshFinance();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    try {
      await apiRequest('/api/v1/finance/invoices', {
        method: 'POST',
        body: {
          ...invoiceForm,
          invoiceAmount: normalizeMoneyInput(invoiceForm.invoiceAmount),
        },
      });
      setInvoiceOpen(false);
      setStatusNotice('已提交电子发票开票申请');
      await refreshFinance();
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  const renderModalError = () => {
    if (!modalError) return null;
    const isPolicyLock = modalError.includes('财务风控') || modalError.includes('noUpdateMoney') || modalError.includes('directDeleteFinance');
    return (
      <div className="space-y-1.5 rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">
        <div>{modalError}</div>
        {isPolicyLock && (
          <div>
            <Link
              href="/settings?tab=rules&domain=FINANCE_POLICY"
              className="font-medium text-[#245ce5] underline hover:text-[#185bb1]"
            >
              前往「系统设置 → 业态默认规则（财务强控）」调整开关 →
            </Link>
          </div>
        )}
      </div>
    );
  };

  const computedNet = (
    Number(payoutForm.shouldAmount || 0) -
    Number(payoutForm.platformFee || 0) -
    Number(payoutForm.channelFee || 0)
  ).toFixed(2);

  const settleableBills = useMemo(
    () => bills.filter((b) => Number(b.debtAmount) > 0 && b.billStatus !== 'CANCELLED'),
    [bills],
  );
  const allSettleableSelected =
    settleableBills.length > 0 && settleableBills.every((b) => selectedBillIds.includes(b.id));

  return (
    <AppShell>
      <div className="space-y-3">
        <h1 className="sr-only">财务中心</h1>

        <div className="mw-saas-sheet">
          {/* QFT VToolbar: Left Sub-Tabs | Right Summary/Item Switch + Batch + Create CTA */}
          <div className="mw-saas-sheet-toolbar">
          <div className="flex flex-wrap gap-1 rounded-[10px] border border-[#dce4ec] bg-[#f2f5fb] p-0.5 text-[12px] font-medium">
            {[
              { id: 'bills', label: '日常账目' },
              { id: 'flows', label: '实收付流水' },
              { id: 'arrears', label: '欠款统计' },
              { id: 'plan', label: '收支计划' },
              { id: 'payouts', label: '代付管理' },
              { id: 'wallets', label: '开票与钱包' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTab(t.id as typeof tab)}
                className={`rounded-[8px] px-3 py-1.5 whitespace-nowrap transition ${
                  tab === t.id ? 'bg-white text-[#245ce5] shadow-xs font-semibold' : 'text-[#526077] hover:text-[#191b2e]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tab === 'bills' && (
              <div className="flex rounded-[8px] border border-[#dce4ec] bg-[#f2f5fb] p-0.5 text-[11.5px] font-medium">
                <button
                  type="button"
                  onClick={() => setBillViewMode('summary')}
                  className={`rounded-[6px] px-2.5 py-1 whitespace-nowrap ${
                    billViewMode === 'summary' ? 'bg-white text-[#245ce5] font-semibold shadow-xs' : 'text-[#526077]'
                  }`}
                >
                  汇总
                </button>
                <button
                  type="button"
                  onClick={() => setBillViewMode('items')}
                  className={`rounded-[6px] px-2.5 py-1 whitespace-nowrap ${
                    billViewMode === 'items' ? 'bg-white text-[#245ce5] font-semibold shadow-xs' : 'text-[#526077]'
                  }`}
                >
                  明细
                </button>
              </div>
            )}
            {tab === 'bills' && selectedBillIds.length > 0 && (
              <button
                type="button"
                onClick={() => void handleBatchRemind()}
                className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium"
              >
                <Send className="h-3.5 w-3.5 text-[#245ce5]" />
                批量催收 ({selectedBillIds.length})
              </button>
            )}
            {tab === 'bills' && hasPermission(AUTH_CODES.FINANCE_BILL_CREATE) && (
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setImportResult(null);
                  setImportModalKind('bills');
                }}
                className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium"
              >
                <Upload className="h-3.5 w-3.5 text-[#245ce5]" />
                批量导入
              </button>
            )}
            {tab === 'bills' && (
              <button
                type="button"
                onClick={() => void handleDownloadExcel()}
                className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium"
              >
                <Download className="h-3.5 w-3.5 text-[#245ce5]" />
                {billViewMode === 'items' ? '导出明细' : '导出汇总'}
              </button>
            )}
            {tab === 'flows' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setImportResult(null);
                    setImportModalKind('flowRemarks');
                  }}
                  className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium"
                >
                  <Upload className="h-3.5 w-3.5 text-[#245ce5]" />
                  导入备注
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadExcel({ flowViewMode: 'summary' })}
                  className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium"
                >
                  <Download className="h-3.5 w-3.5 text-[#245ce5]" />
                  导出汇总
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadExcel({ flowViewMode: 'items' })}
                  className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium"
                >
                  <Download className="h-3.5 w-3.5 text-[#245ce5]" />
                  导出明细
                </button>
              </>
            )}
            {tab === 'arrears' && (
              <button
                type="button"
                onClick={() => void handleDownloadExcel()}
                className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium"
              >
                <Download className="h-3.5 w-3.5 text-[#245ce5]" />
                导出欠款
              </button>
            )}
            {tab === 'plan' && (
              <button
                type="button"
                onClick={() => void handleDownloadExcel()}
                className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium"
              >
                <Download className="h-3.5 w-3.5 text-[#245ce5]" />
                导出计划
              </button>
            )}
            {tab === 'payouts' && hasPermission(AUTH_CODES.FINANCE_PAYOUT_MANAGE) && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setImportResult(null);
                    setImportModalKind('payouts');
                  }}
                  className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium"
                >
                  <Upload className="h-3.5 w-3.5 text-[#245ce5]" />
                  批量代付导入
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadExcel()}
                  className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium"
                >
                  <Download className="h-3.5 w-3.5 text-[#245ce5]" />
                  导出报表
                </button>
              </>
            )}
            {tab === 'bills' && hasPermission(AUTH_CODES.FINANCE_BILL_SETTLE) && selectedBillIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setBatchSettleOpen(true);
                }}
                className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 border-[#245ce5]/40 bg-[#e4eeff] px-2.5 text-[12px] font-semibold text-[#185bb1]"
              >
                <Layers className="h-3.5 w-3.5" />
                批量核销 ({selectedBillIds.length})
              </button>
            )}
            {tab === 'bills' && hasPermission(AUTH_CODES.FINANCE_BILL_CREATE) && (
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setCreateBillOpen(true);
                }}
                className="mw-btn-primary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                记账
              </button>
            )}
            {tab === 'payouts' && hasPermission(AUTH_CODES.FINANCE_PAYOUT_MANAGE) && (
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setPayoutOpen(true);
                }}
                className="mw-btn-primary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium"
              >
                <Plus className="h-3.5 w-3.5" />
                发起代付出款单
              </button>
            )}
            {tab === 'wallets' && hasPermission(AUTH_CODES.FINANCE_PAYOUT_MANAGE) && (
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setWalletOpen(true);
                }}
                className="mw-btn-secondary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium"
              >
                <Plus className="h-3.5 w-3.5" />
                新增支付钱包
              </button>
            )}
            {tab === 'wallets' && hasPermission(AUTH_CODES.FINANCE_INVOICE_MANAGE) && (
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setInvoiceOpen(true);
                }}
                className="mw-btn-primary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium"
              >
                <Plus className="h-3.5 w-3.5" />
                申请开票
              </button>
            )}
          </div>
        </div>

        {/* QFT 9-State Bill Radio Strip + Search */}
        {tab === 'bills' && (
          <div className="mw-saas-sheet-filters">
            <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
              {[
                { key: 'ALL', label: '全部' },
                { key: 'UNSETTLED', label: '待平账' },
                { key: 'RECEIVABLE', label: '应收' },
                { key: 'PAYABLE', label: '应付' },
                { key: 'PENDING_RECV', label: '待收' },
                { key: 'PENDING_PAY', label: '待付' },
                { key: 'OVERDUE', label: '逾期' },
                { key: 'PAID_RECV', label: '已收' },
                { key: 'PAID_PAY', label: '已付' },
              ].map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setQuickFilter(s.key as BillQuickFilter)}
                  className={`whitespace-nowrap rounded-full border px-2.5 py-1 transition ${
                    quickFilter === s.key
                      ? 'border-[#245ce5]/45 bg-[#e4eeff] font-semibold text-[#185bb1]'
                      : 'border-[#dce4ec] bg-white text-[#526077] hover:border-[#c7d3e3]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#8b8fa3]" />
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜账单号 / 房源 / 交易对象"
                className="h-[30px] w-52 rounded-[8px] border border-[#dce4ec] bg-white pl-8 pr-2.5 text-[12px] focus:border-[#245ce5] focus:outline-none"
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">
            <span>{errorMsg}</span>
            {(errorMsg.includes('风控规则') || errorMsg.includes('改价') || errorMsg.includes('删除账单')) && (
              <Link href="/settings?tab=rules" className="font-semibold text-[#245ce5] hover:underline">
                前往系统设置调整风控开关 →
              </Link>
            )}
          </div>
        )}
        {statusNotice && (
          <div className="mx-4 mt-3 rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">
            {statusNotice}
          </div>
        )}

        {/* TAB 1: BILLS (SUMMARY VS ITEMS) */}
        {tab === 'bills' && billViewMode === 'summary' && (
          <>
            <div className="mw-saas-sheet-body">
              <table className="w-full text-left text-[12px]">
                <thead className="border-b border-[#e2e8f0] bg-[#f8fafc] text-[12px] font-semibold text-[#475569]">
                  <tr>
                    <th className="w-9 px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label="全选待核销账单"
                        disabled={settleableBills.length === 0}
                        checked={allSettleableSelected}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedBillIds(settleableBills.map((b) => b.id));
                          } else {
                            setSelectedBillIds([]);
                          }
                        }}
                      />
                    </th>
                    <th className="whitespace-nowrap px-3 py-2.5">账单 / 房源</th>
                    <th className="whitespace-nowrap px-3 py-2.5">方向 / 对方</th>
                    <th className="whitespace-nowrap px-3 py-2.5">应收付日</th>
                    <th className="whitespace-nowrap px-3 py-2.5">应 / 实 / 欠金额</th>
                    <th className="whitespace-nowrap px-3 py-2.5">状态</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f5f9]">
                  {bills.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-14 text-center text-[12.5px] text-[#8b8fa3]">
                        当前筛选条件下暂无账单记录
                      </td>
                    </tr>
                  ) : (
                    bills.map((b) => {
                      const statusBadge = BILL_STATUS_BADGES[b.billStatus] || BILL_STATUS_BADGES.PENDING;
                      const hasDebt = Number(b.debtAmount) > 0;
                      const canSettle = hasDebt && b.billStatus !== 'CANCELLED';
                      const canModify =
                        b.billStatus !== 'SETTLED' &&
                        b.billStatus !== 'CANCELLED' &&
                        hasPermission(AUTH_CODES.FINANCE_BILL_CREATE);
                      const subLabel = `${b.propertyAddressSnapshot || '手工记账'}${b.billTerm ? ` (${b.billTerm})` : ''}`;
                      return (
                        <tr key={b.id} className="hover:bg-[#f8fafc]">
                          <td className="px-3 py-2.5">
                            {canSettle ? (
                              <input
                                type="checkbox"
                                checked={selectedBillIds.includes(b.id)}
                                onChange={(e) => {
                                  setSelectedBillIds((prev) =>
                                    e.target.checked ? [...prev, b.id] : prev.filter((id) => id !== b.id),
                                  );
                                }}
                              />
                            ) : (
                              <input
                                type="checkbox"
                                disabled
                                aria-label="已结清或已作废不可勾选"
                                className="cursor-not-allowed opacity-35"
                              />
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() => setBillDetailId(b.id)}
                              className="whitespace-nowrap font-mono text-[12px] font-semibold text-[#245ce5] hover:underline"
                            >
                              {b.billCode}
                            </button>
                            <div className="max-w-[340px] truncate text-[11px] text-[#647189]" title={subLabel}>
                              {subLabel}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-[12px]">
                            <span
                              className={`mr-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                                b.tradeDirection === 'RECEIVABLE'
                                  ? 'border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]'
                                  : 'border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]'
                              }`}
                            >
                              {b.tradeDirection === 'RECEIVABLE' ? '应收' : '应付'}
                            </span>
                            <span className="font-medium text-[#191b2e]">{b.counterpartyName}</span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-[12px] text-[#4f5368] tabular-nums">
                            {b.tradeDate}
                            {b.isOverdue && b.billStatus !== 'SETTLED' && (
                              <span className="ml-1 text-[11px] font-medium text-[#a43e42]">(逾期{b.overdueDays}天)</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[12px] tabular-nums">
                            <div className="text-[#191b2e]">应 ¥{b.receivableAmount}</div>
                            <div className="text-[#647189]">
                              实 ¥{b.realAmount} ·{' '}
                              <span className={hasDebt ? 'font-semibold text-[#a43e42]' : 'text-[#8b8fa3]'}>
                                欠 ¥{b.debtAmount}
                              </span>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <span className={statusBadge.className}>{statusBadge.label}</span>
                            {b.syncStatus && b.syncStatus !== 'SYNCED' && (
                              <div className="mt-0.5 text-[11px] text-[#8b8fa3]">
                                {READ_SYNC_LABELS[b.syncStatus] || b.syncStatus}
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {canSettle && hasPermission(AUTH_CODES.FINANCE_BILL_SETTLE) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalError(null);
                                    setSettleTarget(b);
                                    setSettleAmount(b.debtAmount);
                                  }}
                                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-[7px] border border-[#bfd6ff] bg-[#eef4ff] px-2.5 py-1 text-[11.5px] font-medium text-[#185bb1] transition hover:bg-[#e0ecff]"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  核销
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setBillDetailId(b.id)}
                                className="mw-btn-secondary whitespace-nowrap px-2.5 py-1 text-[11.5px]"
                              >
                                明细
                              </button>
                              {canModify && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    setBillActionMenu({
                                      bill: b,
                                      x: Math.min(rect.right - 132, window.innerWidth - 144),
                                      y: Math.min(rect.bottom + 6, window.innerHeight - 130),
                                    });
                                  }}
                                  className="mw-btn-secondary inline-flex items-center gap-1 whitespace-nowrap px-2 py-1 text-[11.5px]"
                                >
                                  更多
                                  <ChevronDown className="h-3 w-3" />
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
            <div className="mw-saas-sheet-footer">
              <div className="tabular-nums">
                当前页 <strong className="font-semibold text-[#191b2e]">{bills.length}</strong> 笔账单
              </div>
              <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                <span>
                  应收付合计：
                  <strong className="font-semibold text-[#191b2e]">
                    ¥{bills.reduce((acc, b) => acc + Number(b.receivableAmount || 0), 0).toFixed(2)}
                  </strong>
                </span>
                <span className="text-[#216c54]">
                  已实收付：¥{bills.reduce((acc, b) => acc + Number(b.realAmount || 0), 0).toFixed(2)}
                </span>
                <span className="text-[#a43e42]">
                  剩余未结：
                  <strong>¥{bills.reduce((acc, b) => acc + Number(b.debtAmount || 0), 0).toFixed(2)}</strong>
                </span>
              </div>
            </div>
          </>
        )}

        {/* TAB 1B: BILL ITEMS FLATTENED MODE */}
        {tab === 'bills' && billViewMode === 'items' && (
          <div className="mw-saas-sheet-body">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                <tr>
                  <th className="whitespace-nowrap px-2.5 py-2.5">子项编号 / 账单</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5">费用科目</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5">房源 / 交易对象</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5">应收付日</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5">明细金额</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5">状态 / 承担方</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3f6fa]">
                {(billItemsData || []).map((it) => {
                  const badge = BILL_STATUS_BADGES[it.billStatus] || BILL_STATUS_BADGES.PENDING;
                  return (
                    <tr key={it.id} className="hover:bg-[#f8fbff]">
                      <td className="whitespace-nowrap px-2.5 py-2.5">
                        <div className="font-mono font-semibold text-[#191b2e]">{it.billItemCode}</div>
                        <button type="button" onClick={() => setBillDetailId(it.billId)} className="font-mono text-[11px] text-[#245ce5] hover:underline">
                          {it.billCode}
                        </button>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 font-medium text-[#191b2e]">{it.subjectName}</td>
                      <td className="px-2.5 py-2.5">
                        <div className="max-w-[200px] truncate text-[#191b2e]">{it.propertyAddressSnapshot || '综合账目'}</div>
                        <div className="text-[11px] text-[#647189]">{it.counterpartyName}</div>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 font-mono text-[#4f5368] tabular-nums">{it.itemTradeDate}</td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 font-mono tabular-nums">
                        <div className="font-semibold text-[#191b2e]">¥{it.amount}</div>
                        <div className="text-[11px] text-[#647189]">已核销 ¥{it.realAmount}</div>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5">
                        <span className={badge.className}>{badge.label}</span>
                        <div className="mt-0.5 text-[11px] text-[#8b8fa3]">承担方：{it.costBearingParty}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {tab !== 'bills' && (
          <div className="flex-1 space-y-3 bg-[#f9fbfd] p-4">

        {/* TAB 3B: ARREARS STATISTICS */}
        {tab === 'arrears' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="mw-card p-4">
                <div className="text-[11px] text-[#647189]">未结欠款笔数</div>
                <div className="mt-1 text-[22px] font-semibold text-[#191b2e] tabular-nums">{arrearsData?.summary.totalCount ?? 0} 笔</div>
              </div>
              <div className="mw-card p-4">
                <div className="text-[11px] text-[#647189]">账面应收总额</div>
                <div className="mt-1 font-mono text-[20px] font-semibold text-[#191b2e] tabular-nums">¥{arrearsData?.summary.arrearageMoney ?? '0.00'}</div>
              </div>
              <div className="mw-card p-4">
                <div className="text-[11px] text-[#647189]">已补缴金额</div>
                <div className="mt-1 font-mono text-[20px] font-semibold text-[#216c54] tabular-nums">¥{arrearsData?.summary.realPayMoney ?? '0.00'}</div>
              </div>
              <div className="mw-card border-[#f3c9cb] p-4">
                <div className="text-[11px] text-[#a43e42]">剩余未收净欠款</div>
                <div className="mt-1 font-mono text-[20px] font-semibold text-[#a43e42] tabular-nums">¥{arrearsData?.summary.restTotalMoney ?? '0.00'}</div>
              </div>
            </div>

            <div className="mw-card flex flex-wrap items-center justify-between gap-3 p-3.5 text-[12px]">
              <div className="flex flex-wrap gap-2">
                <span className="rounded-full border border-[#f3d9a8] bg-[#fef7ec] px-2.5 py-0.5 text-[#9a5b10]">1-3天: {arrearsData?.summary.overdueBuckets.d1_3 ?? 0}</span>
                <span className="rounded-full border border-[#f3d9a8] bg-[#fef7ec] px-2.5 py-0.5 text-[#9a5b10]">4-7天: {arrearsData?.summary.overdueBuckets.d4_7 ?? 0}</span>
                <span className="rounded-full border border-[#f3c9cb] bg-[#fff6f5] px-2.5 py-0.5 text-[#a43e42]">8-15天: {arrearsData?.summary.overdueBuckets.d8_15 ?? 0}</span>
                <span className="rounded-full border border-[#f3c9cb] bg-[#fff6f5] px-2.5 py-0.5 text-[#a43e42]">15天以上: {arrearsData?.summary.overdueBuckets.d15plus ?? 0}</span>
              </div>
              <MwSelect
                aria-label="欠款人身份筛选"
                size="sm"
                value={arrearsCounterparty}
                onChange={(e) => setArrearsCounterparty(e.target.value)}
                className="min-w-[144px]"
              >
                <option value="">全部欠款人身份</option>
                <option value="TENANT">仅租客欠款</option>
                <option value="LANDLORD">仅房东欠款</option>
              </MwSelect>
            </div>

            <div className="mw-card overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                  <tr>
                    <th className="whitespace-nowrap px-3 py-2.5">账单编号</th>
                    <th className="whitespace-nowrap px-3 py-2.5">房源 / 欠款人</th>
                    <th className="whitespace-nowrap px-3 py-2.5">应收日 / 逾期</th>
                    <th className="whitespace-nowrap px-3 py-2.5">剩余欠款</th>
                    <th className="whitespace-nowrap px-3 py-2.5">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f3f6fa]">
                  {(arrearsData?.items || []).map((b) => (
                    <tr key={b.id} className="hover:bg-[#f8fbff]">
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-[#245ce5]">{b.billCode}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-[#191b2e]">{b.counterpartyName} ({b.counterpartyType === 'TENANT' ? '租客' : '房东/其他'})</div>
                        <div className="text-[11px] text-[#647189]">{b.propertyAddressSnapshot}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[#4f5368]">
                        {b.tradeDate} {b.isOverdue && <span className="ml-1 font-semibold text-[#a43e42]">逾期 {b.overdueDays} 天</span>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-[#a43e42] tabular-nums">¥{b.debtAmount}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSettleTarget(b);
                            setSettleAmount(b.debtAmount);
                          }}
                          className="mw-btn-primary px-2.5 py-1 text-[11px]"
                        >
                          立即补缴平账
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3C: INCOME & EXPENDITURE MONTHLY PLAN */}
        {tab === 'plan' && (
          <div className="space-y-4">
            <div className="mw-card flex items-center justify-between p-3.5 text-[12px]">
              <span className="font-semibold text-[#191b2e]">月度收支现金流计划汇总</span>
              <div className="flex rounded-[8px] border border-[#dce4ec] bg-[#f3f6fa] p-0.5">
                {[
                  { k: '', label: '全部计划' },
                  { k: 'true', label: '房源关联计划' },
                  { k: 'false', label: '无房源收支' },
                ].map((opt) => (
                  <button
                    key={opt.k}
                    type="button"
                    onClick={() => setPlanHousingFilter(opt.k)}
                    className={`rounded-[6px] px-2.5 py-1 ${planHousingFilter === opt.k ? 'bg-white text-[#245ce5] font-semibold shadow-xs' : 'text-[#526077]'}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mw-card overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                  <tr>
                    <th className="whitespace-nowrap px-3 py-2.5">账期月份</th>
                    <th className="whitespace-nowrap px-3 py-2.5">计划应收总额</th>
                    <th className="whitespace-nowrap px-3 py-2.5">已收 / 未收</th>
                    <th className="whitespace-nowrap px-3 py-2.5">计划应付总额</th>
                    <th className="whitespace-nowrap px-3 py-2.5">已付 / 未付</th>
                    <th className="whitespace-nowrap px-3 py-2.5">当期净现金流预算</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f3f6fa]">
                  {(planData || []).map((m) => (
                    <tr key={m.month} className="hover:bg-[#f8fbff]">
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-[#191b2e]">
                        {m.month} <span className="text-[11px] font-normal text-[#8b8fa3]">({m.billCount}笔)</span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[#216c54] tabular-nums">¥{m.receivableTotal}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[#4f5368] tabular-nums">¥{m.settledReceivable} / ¥{m.openReceivable}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[#9a5b10] tabular-nums">¥{m.payableTotal}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[#4f5368] tabular-nums">¥{m.settledPayable} / ¥{m.openPayable}</td>
                      <td className={`whitespace-nowrap px-3 py-2.5 font-mono font-semibold tabular-nums ${Number(m.netPlanned) >= 0 ? 'text-[#245ce5]' : 'text-[#a43e42]'}`}>
                        ¥{m.netPlanned}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: FLOWS */}
        {tab === 'flows' && (
          <div className="mw-card overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[#dce4ec] bg-[#f8fbff] text-[12px] font-semibold text-[#596b7d]">
                <tr>
                  <th className="whitespace-nowrap px-4 py-3">流水编号 / 性质</th>
                  <th className="whitespace-nowrap px-4 py-3">收付方式 / 实收付额</th>
                  <th className="whitespace-nowrap px-4 py-3">四级审核流 (初审 → 复核 → 出纳 → 终审)</th>
                  <th className="whitespace-nowrap px-4 py-3">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3f6fa]">
                {flows?.map((f) => (
                  <tr key={f.id} className="hover:bg-[#f8fbff]">
                    <td className="px-3 py-3">
                      <div className="font-mono text-[12px] font-semibold text-[#191b2e]">{f.serialNumber}</div>
                      <div className="mt-0.5 text-[11px] text-[#647189]">
                        {f.tradeDirection === 'PAYABLE' ? '支出流水' : '收入流水'} ·{' '}
                        {f.natureCode === 'REVERSAL' ? '红冲负向流水' : '正常收付流水'}{' '}
                        {f.isReversed && <span className="font-semibold text-[#a43e42]">(已被冲正)</span>}
                      </div>
                      {f.remark && (
                        <div className="mt-0.5 text-[11px] text-[#245ce5]">
                          备注：{f.remark}
                        </div>
                      )}
                      {f.linkedBills && f.linkedBills.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {f.linkedBills.map((lb) => (
                            <span key={lb.billId} className="rounded bg-[#f3f6fa] px-1.5 py-0.5 text-[10px] text-[#4f5368]">
                              {lb.billCode} · {lb.counterpartyName}
                              {lb.propertyAddressSnapshot ? ` (${lb.propertyAddressSnapshot})` : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <div className="font-mono text-[14px] font-semibold text-[#191b2e] tabular-nums">¥{f.tradeAmount}</div>
                      <div className="text-[11px] text-[#647189]">
                        {PAYMENT_METHOD_LABELS[f.paymentMethodCode] || f.paymentMethodCode}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        {[
                          { label: '初审', val: f.auditStatus },
                          { label: '复核', val: f.reviewStatus },
                          { label: '出纳', val: f.cashierStatus },
                          { label: '终审', val: f.finalAuditStatus },
                        ].map((s) => {
                          const sb = FLOW_STAGE_BADGES[s.val] || FLOW_STAGE_BADGES.PENDING;
                          return (
                            <span key={s.label} className={sb.className}>
                              {s.label}:{sb.label}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        {f.finalAuditStatus === 'PENDING' && !f.isReversed && f.natureCode !== 'REVERSAL' && (
                          <button
                            type="button"
                            onClick={() => void advanceFlowStage(f)}
                            className="mw-btn-primary inline-flex items-center gap-1 whitespace-nowrap px-2 py-1 text-[11px] font-medium"
                          >
                            <Send className="h-3 w-3" />
                            推进审级
                          </button>
                        )}
                        {f.tradeDirection === 'PAYABLE' &&
                          !f.isReversed &&
                          f.natureCode !== 'REVERSAL' &&
                          hasPermission(AUTH_CODES.FINANCE_PAYOUT_MANAGE) && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayoutForm((prev) => ({
                                  ...prev,
                                  financeFlowId: f.id,
                                  shouldAmount: f.tradeAmount,
                                  payeeName: f.linkedBills?.[0]?.counterpartyName || prev.payeeName,
                                }));
                                setPayoutOpen(true);
                              }}
                              className="mw-btn-secondary inline-flex items-center gap-1 whitespace-nowrap px-2 py-1 text-[11px]"
                            >
                              <Banknote className="h-3 w-3 text-[#245ce5]" />
                              发起代付
                            </button>
                          )}
                        {!f.isReversed && f.natureCode !== 'REVERSAL' && hasPermission(AUTH_CODES.FINANCE_FLOW_REVERSE) && (
                          <button
                            type="button"
                            onClick={() => setReverseTarget(f)}
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] px-2 py-1 text-[11px] text-[#a43e42]"
                          >
                            <RotateCcw className="h-3 w-3" />
                            红冲
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {flows && flows.length > 0 && (
              <div className="mw-qft-footer rounded-t-none border-x-0 border-b-0">
                <div className="tabular-nums">
                  共 <strong className="font-semibold text-[#191b2e]">{flows.length}</strong> 笔实收付流水
                </div>
                <div className="font-mono tabular-nums">
                  流水总额合计：
                  <strong className="font-semibold text-[#191b2e]">
                    ¥{flows.reduce((acc, f) => acc + Number(f.tradeAmount || 0), 0).toFixed(2)}
                  </strong>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: PAYOUTS */}
        {tab === 'payouts' && (
          <div className="space-y-4">
            {payoutSummary && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="mw-card p-4">
                  <div className="text-[12px] text-[#647189]">应代付总额 (Should)</div>
                  <div className="mt-1 font-mono text-[18px] font-semibold text-[#191b2e] tabular-nums">
                    ¥{payoutSummary.totalShouldAmount}
                  </div>
                </div>
                <div className="mw-card p-4">
                  <div className="text-[12px] text-[#647189]">平台信息服务费</div>
                  <div className="mt-1 font-mono text-[18px] font-semibold text-[#9a5b10] tabular-nums">
                    -¥{payoutSummary.totalPlatformFee}
                  </div>
                </div>
                <div className="mw-card p-4">
                  <div className="text-[12px] text-[#647189]">支付通道手续费</div>
                  <div className="mt-1 font-mono text-[18px] font-semibold text-[#9a5b10] tabular-nums">
                    -¥{payoutSummary.totalChannelFee}
                  </div>
                </div>
                <div className="mw-card p-4">
                  <div className="text-[12px] text-[#647189]">实际到账净额 (FinalNet)</div>
                  <div className="mt-1 font-mono text-[18px] font-semibold text-[#216c54] tabular-nums">
                    ¥{payoutSummary.totalFinalNetAmount}
                  </div>
                </div>
              </div>
            )}
            <div className="mw-card overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[#dce4ec] bg-[#f8fbff] text-[12px] font-semibold text-[#596b7d]">
                  <tr>
                    <th className="whitespace-nowrap px-4 py-3">代付单号 / 批次</th>
                    <th className="whitespace-nowrap px-4 py-3">收款人 / 掩码银行卡</th>
                    <th className="whitespace-nowrap px-4 py-3">四段金额守恒拆解</th>
                    <th className="whitespace-nowrap px-4 py-3">出款状态</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f3f6fa]">
                  {payouts?.map((p) => {
                    const pb = PAYOUT_STATUS_BADGES[p.orderStatus] || PAYOUT_STATUS_BADGES.QUEUED;
                    return (
                      <tr key={p.id}>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[12px]">
                          <div className="font-semibold text-[#191b2e]">{p.orderNo}</div>
                          <div className="text-[#8b8fa3]">{p.batchNo}</div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-[12px]">
                          <div className="font-medium text-[#191b2e]">{p.payeeName}</div>
                          <div className="font-mono text-[#647189]">{p.bankAccountMasked}</div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[12px] tabular-nums">
                          ¥{p.shouldAmount} - ¥{p.platformFee} - ¥{p.channelFee} ={' '}
                          <strong className="text-[#216c54]">¥{p.finalNetAmount}</strong>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className={pb.className}>{pb.label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: WALLETS & INVOICES */}
        {tab === 'wallets' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="mw-card space-y-3 p-5">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">企业支付商户四维钱包余额</h3>
              {wallets?.map((w) => (
                <div key={w.id} className="space-y-2 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-4 text-[12px]">
                  <div className="flex justify-between font-semibold text-[#191b2e]">
                    <span>{w.walletName}</span>
                    <span className="rounded-full border border-[#bfe5d2] bg-[#edf8f2] px-2.5 py-0.5 text-[11px] text-[#216c54]">
                      {w.isLedgerEnabled ? '已开通多方分账' : '标准直收商户'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-[#4f5368]">
                    <div>可用余额：¥{w.ableBalance}</div>
                    <div>冻结余额：¥{w.freezeBalance}</div>
                    <div>在途可用：¥{w.settlingAbleBalance}</div>
                    <div>在途冻结：¥{w.settlingFreezeBalance}</div>
                  </div>
                </div>
              ))}
            </div>
            <div className="mw-card space-y-3 p-5">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">电子发票开票记录</h3>
              {invoices?.length ? (
                invoices.map((inv) => (
                  <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-3.5 text-[12px]">
                    <div>
                      <div className="font-medium text-[#191b2e]">
                        {inv.buyerTitle} {inv.invoiceNo ? <span className="font-mono text-[#245ce5]">({inv.invoiceNo})</span> : ''}
                      </div>
                      <div className="text-[#8b8fa3]">税号: {inv.buyerTaxNo}</div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="text-right font-mono">
                        <div className="font-semibold text-[#191b2e]">¥{inv.invoiceAmount}</div>
                        <div className="text-[#647189]">{INVOICE_STATUS_LABELS[inv.invoiceStatus] || inv.invoiceStatus}</div>
                      </div>
                      {(inv.invoiceStatus === 'APPLIED' || inv.invoiceStatus === 'ISSUING') && (
                        <button
                          type="button"
                          onClick={() => void handleUpdateInvoiceStatus(inv.id, 'ISSUED')}
                          className="mw-btn-primary px-2 py-1 text-[11px] font-medium"
                        >
                          确认已开票
                        </button>
                      )}
                      {inv.invoiceStatus !== 'RED_OFFSET' && inv.invoiceStatus !== 'CANCELLED' && (
                        <button
                          type="button"
                          onClick={() => void handleUpdateInvoiceStatus(inv.id, 'RED_OFFSET')}
                          className="rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] px-2 py-1 text-[11px] text-[#a43e42]"
                        >
                          红冲作废
                        </button>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <div className="rounded-[12px] border border-dashed border-[#dce4ec] p-6 text-center text-[12px] text-[#8b8fa3]">
                  暂无开票记录，可点击右上角「申请开票」发起电子发票申请
                </div>
              )}
            </div>
          </div>
        )}
          </div>
        )}
        </div>

        {/* Fixed Bill More Actions Popover */}
        {billActionMenu && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: billActionMenu.x, top: billActionMenu.y }}
            className="mw-popover fixed z-50 w-32 p-1.5 text-[12px]"
          >
            <button
              type="button"
              onClick={() => {
                const b = billActionMenu.bill;
                setBillActionMenu(null);
                setModalError(null);
                setEditBillForm({
                  receivableAmount: b.receivableAmount,
                  tradeDate: b.tradeDate,
                  remark: b.remark || '',
                  isBadDebt: Boolean(b.isBadDebt),
                  isFrozen: Boolean(b.isFrozen),
                });
                setEditBillTarget(b);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[#3b4459] hover:bg-[#f3f6fa]"
            >
              <Edit3 className="h-3.5 w-3.5 text-[#526077]" />
              改价调整
            </button>
            <div className="my-1 border-t border-[#e8eef5]" />
            <button
              type="button"
              onClick={() => {
                const b = billActionMenu.bill;
                setBillActionMenu(null);
                setModalError(null);
                setDeleteBillReason('录入重复/费用科目有误');
                setDeleteBillTarget(b);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[#a43e42] hover:bg-[#fff6f5]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              作废账单
            </button>
          </div>
        )}

        {/* Bill Detail Drawer */}
        {billDetail && (
          <div className="fixed inset-0 z-40 flex justify-end bg-[#191b2e]/20 backdrop-blur-[1px]">
            <div className="flex h-full w-full max-w-md flex-col border-l border-[#dce4ec] bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#dce4ec] px-5 py-4">
                <div>
                  <h3 className="text-[16px] font-semibold text-[#191b2e]">账单费用明细 — {billDetail.billCode}</h3>
                  <div className="text-[12px] text-[#647189]">{billDetail.propertyAddressSnapshot || '手工账单'}</div>
                </div>
                <button type="button" onClick={() => setBillDetailId(null)} className="rounded-lg p-1.5 text-[#8b8fa3] hover:bg-[#f3f6fa]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto p-5 text-[13px]">
                {billDetail.items.map((it) => (
                  <div key={it.id} className="rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-3.5 space-y-1.5">
                    <div className="flex justify-between font-semibold text-[#191b2e]">
                      <span>
                        科目 [{it.level1Code}/{it.level2Code}]
                      </span>
                      <span className="font-mono">¥{it.amount}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-[11px] text-[#647189] tabular-nums">
                      <div>实收付：¥{it.realAmount}</div>
                      <div>承担方：{it.costBearingParty}</div>
                      <div>代金券抵扣：¥{it.couponMoney}</div>
                      <div>定金抵扣：¥{it.earnestMoney}</div>
                      <div>优惠减免：¥{it.discountMoney}</div>
                      <div>滞纳金：¥{it.lateMoney}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Settle Modal */}
        {settleTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleSettle(e)} className="w-full max-w-md space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">核销平账 — {settleTarget.billCode}</h3>
              {renderModalError()}
              <div>
                <label className="text-[12px] font-medium text-[#526077]">核销金额 (当前欠款 ¥{settleTarget.debtAmount})</label>
                <input required value={settleAmount} onChange={(e) => setSettleAmount(e.target.value)} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-3 text-[13px] font-mono" />
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">收支方式</label>
                <MwSelect
                  size="md"
                  value={settleMethod}
                  onChange={(e) => setSettleMethod(e.target.value)}
                  className="mt-1 w-full"
                >
                  <option value="wechat_pay">微信线上支付</option>
                  <option value="alipay">支付宝</option>
                  <option value="bank_transfer">银行转账</option>
                </MwSelect>
              </div>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">付款回单 / 凭证图片 URL（开启收款凭证策略时必填）</label>
                <input
                  placeholder="https://oss.example.com/receipts/001.jpg"
                  value={settleEvidenceUrl}
                  onChange={(e) => setSettleEvidenceUrl(e.target.value)}
                  className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-3 text-[12px]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSettleTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                  取消
                </button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">
                  幂等确认入账
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Manual Bill Modal */}
        {createBillOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreateManualBill(e)} className="w-full max-w-lg space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">手工制单记账</h3>
              {renderModalError()}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">收付方向</label>
                  <MwSelect
                    size="md"
                    value={billCreateForm.tradeDirection}
                    onChange={(e) => setBillCreateForm({ ...billCreateForm, tradeDirection: e.target.value as 'RECEIVABLE' | 'PAYABLE' })}
                    className="mt-1 w-full"
                  >
                    <option value="RECEIVABLE">应收账单</option>
                    <option value="PAYABLE">应付账单</option>
                  </MwSelect>
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">对象类型</label>
                  <MwSelect
                    size="md"
                    value={billCreateForm.counterpartyType}
                    onChange={(e) => setBillCreateForm({ ...billCreateForm, counterpartyType: e.target.value as 'TENANT' | 'LANDLORD' | 'OTHER' })}
                    className="mt-1 w-full"
                  >
                    <option value="TENANT">租客</option>
                    <option value="LANDLORD">房东</option>
                    <option value="OTHER">其他</option>
                  </MwSelect>
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">费用科目</label>
                  <MwSelect
                    size="md"
                    value={billCreateForm.feeSubjectId || feeSubjects?.[0]?.id || ''}
                    onChange={(e) => setBillCreateForm({ ...billCreateForm, feeSubjectId: e.target.value })}
                    className="mt-1 w-full"
                  >
                    {feeSubjects?.map((s) => (
                      <option key={s.id} value={s.id}>
                        [{s.groupCode}] {s.subjectName}
                      </option>
                    ))}
                  </MwSelect>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">收付款人姓名</label>
                  <input required value={billCreateForm.counterpartyName} onChange={(e) => setBillCreateForm({ ...billCreateForm, counterpartyName: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">关联房源/地址摘要</label>
                  <input placeholder="如：云栖公馆 1栋302室" value={billCreateForm.propertyAddressSnapshot} onChange={(e) => setBillCreateForm({ ...billCreateForm, propertyAddressSnapshot: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">金额 (元)</label>
                  <input required value={billCreateForm.amount} onChange={(e) => setBillCreateForm({ ...billCreateForm, amount: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px] font-mono" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">应收付日期</label>
                  <input type="date" required value={billCreateForm.tradeDate} onChange={(e) => setBillCreateForm({ ...billCreateForm, tradeDate: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">费用备注</label>
                  <input value={billCreateForm.remark} onChange={(e) => setBillCreateForm({ ...billCreateForm, remark: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">账期开始</label>
                  <input type="date" value={billCreateForm.billPeriodStart} onChange={(e) => setBillCreateForm({ ...billCreateForm, billPeriodStart: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[#526077]">账期结束</label>
                  <input type="date" value={billCreateForm.billPeriodEnd} onChange={(e) => setBillCreateForm({ ...billCreateForm, billPeriodEnd: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
              </div>
              <div className="rounded-[10px] border border-[#e3ebf5] bg-[#f8fbff] p-3">
                <label className="flex cursor-pointer items-center gap-2 text-[12px] font-medium text-[#191b2e]">
                  <input
                    type="checkbox"
                    checked={billCreateForm.settleImmediately}
                    onChange={(e) => setBillCreateForm({ ...billCreateForm, settleImmediately: e.target.checked })}
                  />
                  已收/已付（制单同时平账并自动生成实收付流水）
                </label>
                {billCreateForm.settleImmediately && (
                  <div className="mt-2">
                    <label className="text-[11px] text-[#526077]">收支方式</label>
                    <MwSelect
                      size="sm"
                      value={billCreateForm.paymentMethodCode}
                      onChange={(e) => setBillCreateForm({ ...billCreateForm, paymentMethodCode: e.target.value })}
                      className="mt-1 w-full"
                    >
                      <option value="wechat_pay">微信线上支付</option>
                      <option value="alipay">支付宝</option>
                      <option value="bank_transfer">银行转账</option>
                      <option value="cash">现金</option>
                    </MwSelect>
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateBillOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                  取消
                </button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">
                  确认制单
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Excel Import Modal (Bills / Flow Remarks / Payouts) */}
        {importModalKind && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <div className="w-full max-w-lg space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-semibold text-[#191b2e]">
                  {importModalKind === 'bills'
                    ? '批量导入账单（全房通模板对齐）'
                    : importModalKind === 'flowRemarks'
                      ? '导入实收付流水备注'
                      : '文件批量代付导入'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setImportModalKind(null);
                    setImportResult(null);
                  }}
                  className="rounded-lg p-1.5 text-[#8b8fa3] hover:bg-[#f3f6fa]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {renderModalError()}

              <div className="rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-3.5 text-[12px] text-[#526077]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>第 1 步：下载标准 Excel 模板，按列填报（保留首行表头）。</span>
                  <button
                    type="button"
                    onClick={() => {
                      const path =
                        importModalKind === 'bills'
                          ? '/api/v1/finance/bills/import-template'
                          : importModalKind === 'flowRemarks'
                            ? '/api/v1/finance/flows/remark-template'
                            : '/api/v1/finance/payouts/import-template';
                      const fallback =
                        importModalKind === 'bills'
                          ? '账单批量导入模板.xlsx'
                          : importModalKind === 'flowRemarks'
                            ? '流水备注导入模板.xlsx'
                            : '文件批量代付模板.xlsx';
                      void apiDownloadFile(path, fallback);
                    }}
                    className="mw-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    下载导入模板
                  </button>
                </div>
              </div>

              <div className="rounded-[12px] border border-dashed border-[#c7d3e3] bg-[#fafcff] p-4 text-center">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-[10px] bg-[#245ce5] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1c4bc4]">
                  <Upload className="h-4 w-4" />
                  {importUploading ? '正在解析并入库...' : '选择 Excel 文件并上传导入'}
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    disabled={importUploading}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleImportExcelFile(file);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
                <div className="mt-2 text-[11px] text-[#647189]">支持 `.xlsx` / `.xls` / `.csv`，上传后将自动校验并写入当前企业台账。</div>
              </div>

              {importResult && (
                <div className="space-y-2 rounded-[12px] border border-[#bce3d4] bg-[#f4fbf8] p-3 text-[12px] text-[#1f5c47]">
                  <div className="font-semibold">{importResult.summary}</div>
                  {importResult.errors && importResult.errors.length > 0 && (
                    <div className="max-h-32 space-y-1 overflow-y-auto rounded bg-white/80 p-2 text-[11px] text-[#a43e42]">
                      {importResult.errors.map((errItem, idx) => (
                        <div key={idx}>第 {errItem.rowNo} 行：{errItem.message}</div>
                      ))}
                    </div>
                  )}
                  {importResult.notFound && importResult.notFound.length > 0 && (
                    <div className="max-h-24 overflow-y-auto rounded bg-white/80 p-2 text-[11px] text-[#9a5b10]">
                      未匹配到的财务流水号：{importResult.notFound.join('、')}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setImportModalKind(null);
                    setImportResult(null);
                  }}
                  className="mw-btn-secondary px-4 py-2 text-[13px]"
                >
                  关闭
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Reverse Flow Modal */}
        {reverseTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleReverseFlow(e)} className="w-full max-w-md space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#a43e42]">反平账红冲 — {reverseTarget.serialNumber}</h3>
              {renderModalError()}
              <p className="text-[12px] leading-relaxed text-[#4f5368]">
                红冲将生成不可变负向冲正记录，重新打开关联账单欠款，并向顶部「高敏待办」推送强制已读审计提醒。
              </p>
              <div>
                <label className="text-[12px] font-medium text-[#526077]">红冲原因（必填，至少4字）</label>
                <input required minLength={4} value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-3 text-[13px]" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReverseTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                  取消
                </button>
                <button type="submit" className="rounded-[8px] bg-[#a43e42] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#8d3337]">
                  确认红冲
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Submit 4-stage Payout Modal */}
        {payoutOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleSubmitPayout(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">提交四段净额守恒代付单</h3>
              {renderModalError()}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] text-[#526077]">应付金额</label>
                  <input value={payoutForm.shouldAmount} onChange={(e) => setPayoutForm({ ...payoutForm, shouldAmount: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 text-[13px] font-mono" />
                </div>
                <div>
                  <label className="text-[11px] text-[#526077]">平台费</label>
                  <input value={payoutForm.platformFee} onChange={(e) => setPayoutForm({ ...payoutForm, platformFee: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 text-[13px] font-mono" />
                </div>
                <div>
                  <label className="text-[11px] text-[#526077]">通道费</label>
                  <input value={payoutForm.channelFee} onChange={(e) => setPayoutForm({ ...payoutForm, channelFee: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2 text-[13px] font-mono" />
                </div>
              </div>
              <div className="rounded-[8px] border border-[#bfe5d2] bg-[#edf8f2] px-3 py-2 text-[12px] font-semibold text-[#216c54]">
                实际出款净额校验值：¥{computedNet}
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">收款人姓名</label>
                <input value={payoutForm.payeeName} onChange={(e) => setPayoutForm({ ...payoutForm, payeeName: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">银行卡号 (自动 AES-256-GCM 加密存库)</label>
                <input value={payoutForm.bankAccountNo} onChange={(e) => setPayoutForm({ ...payoutForm, bankAccountNo: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px] font-mono" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPayoutOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                  取消
                </button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">
                  确认代付排队
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Apply Invoice Modal */}
        {invoiceOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreateInvoice(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">申请电子发票</h3>
              {renderModalError()}
              <div>
                <label className="text-[12px] text-[#526077]">发票抬头</label>
                <input required value={invoiceForm.buyerTitle} onChange={(e) => setInvoiceForm({ ...invoiceForm, buyerTitle: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">纳税人识别号</label>
                <input required value={invoiceForm.buyerTaxNo} onChange={(e) => setInvoiceForm({ ...invoiceForm, buyerTaxNo: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px] font-mono" />
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">开票金额 (元)</label>
                <input required value={invoiceForm.invoiceAmount} onChange={(e) => setInvoiceForm({ ...invoiceForm, invoiceAmount: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px] font-mono" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setInvoiceOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">
                  取消
                </button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">
                  提交申请
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Edit Unpaid Bill Modal */}
        {editBillTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleEditBill(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">修改未结账单 — {editBillTarget.billCode}</h3>
              {renderModalError()}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] text-[#526077]">调整后应收/付金额 (元)</label>
                  <input required value={editBillForm.receivableAmount} onChange={(e) => setEditBillForm({ ...editBillForm, receivableAmount: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[13px]" />
                </div>
                <div>
                  <label className="text-[12px] text-[#526077]">应收付日</label>
                  <input type="date" required value={editBillForm.tradeDate} onChange={(e) => setEditBillForm({ ...editBillForm, tradeDate: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
                </div>
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">修改备注（计入高敏变更记录）</label>
                <input value={editBillForm.remark} onChange={(e) => setEditBillForm({ ...editBillForm, remark: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div className="flex gap-4 text-[12px] text-[#4f5368]">
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={editBillForm.isBadDebt} onChange={(e) => setEditBillForm({ ...editBillForm, isBadDebt: e.target.checked })} />
                  标记坏账
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={editBillForm.isFrozen} onChange={(e) => setEditBillForm({ ...editBillForm, isFrozen: e.target.checked })} />
                  冻结账单
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditBillTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">保存账单修改</button>
              </div>
            </form>
          </div>
        )}

        {/* Delete Bill Modal */}
        {deleteBillTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleDeleteBill(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">作废未平账账单 — {deleteBillTarget.billCode}</h3>
              {renderModalError()}
              <p className="text-[12px] text-[#647189]">
                若当前「财务强控」禁止直接删除未结账单，系统将自动拦截；删除后将写入顶部「高敏待办」防吞款提醒。
              </p>
              <div>
                <label className="text-[12px] text-[#526077]">作废原因（必填）</label>
                <input required value={deleteBillReason} onChange={(e) => setDeleteBillReason(e.target.value)} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setDeleteBillTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="rounded-[8px] bg-[#a43e42] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#8d3337]">确认作废删除</button>
              </div>
            </form>
          </div>
        )}

        {/* Create Merchant Wallet Modal */}
        {walletOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreateWallet(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">新增企业支付商户钱包</h3>
              {renderModalError()}
              <div>
                <label className="text-[12px] text-[#526077]">归属签约主体</label>
                <MwSelect
                  size="md"
                  value={walletForm.legalSubjectId || legalSubjects?.[0]?.id || ''}
                  onChange={(e) => setWalletForm({ ...walletForm, legalSubjectId: e.target.value })}
                  className="mt-1 w-full"
                >
                  {legalSubjects?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.subjectName}
                    </option>
                  ))}
                </MwSelect>
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">商户钱包名称</label>
                <input required placeholder="如：浦东长租分账专户" value={walletForm.walletName} onChange={(e) => setWalletForm({ ...walletForm, walletName: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] text-[#526077]">主商户号</label>
                  <input value={walletForm.motherMerchantNo} onChange={(e) => setWalletForm({ ...walletForm, motherMerchantNo: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[12px]" />
                </div>
                <div>
                  <label className="text-[12px] text-[#526077]">子商户号</label>
                  <input value={walletForm.sonMerchantNo} onChange={(e) => setWalletForm({ ...walletForm, sonMerchantNo: e.target.value })} className="mt-1 h-[38px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[12px]" />
                </div>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[12px] text-[#4f5368]">
                <input type="checkbox" checked={walletForm.isLedgerEnabled} onChange={(e) => setWalletForm({ ...walletForm, isLedgerEnabled: e.target.checked })} />
                开通多方清分分账权限
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setWalletOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">确认创建钱包</button>
              </div>
            </form>
          </div>
        )}

        {/* Batch Settle Modal */}
        {batchSettleOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleBatchSettle(e)} className="w-full max-w-md space-y-3.5 rounded-[20px] bg-white p-6 shadow-2xl text-[12px]">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">批量核销并生成流水 ({selectedBillIds.length} 笔账单)</h3>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[#a43e42]">{modalError}</div>}
              <div>
                <label className="mb-1 block text-[#526077]">收付款方式</label>
                <MwSelect
                  size="md"
                  value={batchSettleForm.paymentMethodCode}
                  onChange={(e) => setBatchSettleForm({ ...batchSettleForm, paymentMethodCode: e.target.value })}
                  className="w-full"
                >
                  <option value="wechat_pay">微信线上支付</option>
                  <option value="alipay">支付宝</option>
                  <option value="bank_transfer">银行对公/对私转账</option>
                  <option value="cash">现金收讫</option>
                </MwSelect>
              </div>
              <div>
                <label className="mb-1 block text-[#526077]">实际交易时间</label>
                <input
                  type="datetime-local"
                  required
                  value={batchSettleForm.transactionAt}
                  onChange={(e) => setBatchSettleForm({ ...batchSettleForm, transactionAt: e.target.value })}
                  className="h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setBatchSettleOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[13px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[13px] font-medium">确认批量核销</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function FinancePage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-[#647189]">正在加载财务中心...</div>}>
      <FinanceContent />
    </Suspense>
  );
}
