'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronDown,
  Download,
  Edit3,
  FileCheck2,
  Hammer,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Send,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';
import { QftDetailModal } from '@/components/qft-detail-modal';
import { QftPagination } from '@/components/qft-pagination';
import { apiDownloadFile, apiRequest } from '@/lib/api';
import { normalizeMoneyInput } from '@/lib/format';
import {
  BUSINESS_TYPE_LABELS,
  DECORATE_AUDIT_BADGES,
  DECORATE_LEDGER_BADGES,
  DECORATE_STATUS_LABELS,
} from '@/lib/labels';

interface PlanItem {
  itemName: string;
  amount: string;
  remark?: string;
}

interface DecorateReportRow {
  id: string;
  reportNo: string;
  storeId: string | null;
  storeName: string | null;
  housingId: string | null;
  roomId: string | null;
  businessType: string | null;
  houseCode: string | null;
  roomAddress: string;
  decorateStatus: string;
  auditStatus: string;
  ledgerStatus: string;
  foremanName: string | null;
  supplierId: string | null;
  supplierName: string | null;
  startDate: string | null;
  endDate: string | null;
  decorateTotalAmount: string;
  planCount: number;
  planItems: PlanItem[];
  attachmentUrls: string[];
  remark: string | null;
  creatorMemberId: string | null;
  creatorName: string | null;
  auditorMemberId: string | null;
  auditorName: string | null;
  reviewerMemberId: string | null;
  reviewerName: string | null;
  auditedAt: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface DecorateSummary {
  total: number;
  decoratedCount: number;
  pendingCount: number;
  unneededCount: number;
  pendingSubmitCount: number;
  pendingAuditCount: number;
  pendingRecheckCount: number;
  approvedCount: number;
  rejectedCount: number;
  pendingLedgerCount: number;
  postedLedgerCount: number;
  totalAmount: string;
}

interface RoomOption {
  id: string;
  storeId: string;
  housingId: string;
  businessType: string;
  houseCode: string;
  communityName?: string;
  doorNumber?: string;
  roomNumber?: string;
}

interface SupplierOption {
  id: string;
  supplierCode: string;
  supplierName: string;
  supplierType: string;
}

export default function DecorateReportPage() {
  const { profile, hasPermission } = useAuth();
  const queryClient = useQueryClient();

  const [storeFilter, setStoreFilter] = useState('');
  const [bizFilter, setBizFilter] = useState('');
  const [decorateStatusFilter, setDecorateStatusFilter] = useState('');
  const [auditFilter, setAuditFilter] = useState('');
  const [ledgerFilter, setLedgerFilter] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const [detailTarget, setDetailTarget] = useState<DecorateReportRow | null>(null);
  const [detailTab, setDetailTab] = useState<'info' | 'plans' | 'audit'>('info');
  const [rowMenu, setRowMenu] = useState<{ row: DecorateReportRow; x: number; y: number } | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<DecorateReportRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    roomId: '',
    storeId: '',
    housingId: '',
    businessType: 'JOINT' as 'JOINT' | 'WHOLE' | 'CENTRALIZED' | '',
    houseCode: '',
    roomAddress: '',
    decorateStatus: 'DECORATED' as 'DECORATED' | 'NO_DECORATION_PENDING' | 'NO_DECORATION_UNNEEDED',
    foremanName: '',
    supplierId: '',
    startDate: '',
    endDate: '',
    decorateTotalAmount: '0.00',
    remark: '',
    planItems: [{ itemName: '墙面粉刷与基础整修', amount: '1500.00', remark: '' }] as PlanItem[],
  });

  const [auditModal, setAuditModal] = useState<{
    row: DecorateReportRow;
    stage: 'SUBMIT' | 'AUDIT' | 'RECHECK' | 'LEDGER_POST';
    decision: 'APPROVE' | 'REJECT';
  } | null>(null);
  const [auditComment, setAuditComment] = useState('');
  const [auditing, setAuditing] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<DecorateReportRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canOperate =
    hasPermission(AUTH_CODES.DECORATE_REPORT_OPERATE) || hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE);
  const canAudit =
    hasPermission(AUTH_CODES.DECORATE_REPORT_AUDIT) || hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE);

  const queryParams = new URLSearchParams({
    page: String(Math.max(1, page)),
    pageSize: String(Math.min(100, Math.max(1, pageSize))),
  });
  if (storeFilter) queryParams.set('storeId', storeFilter);
  if (bizFilter) queryParams.set('businessType', bizFilter);
  if (decorateStatusFilter) queryParams.set('decorateStatus', decorateStatusFilter);
  if (auditFilter) queryParams.set('auditStatus', auditFilter);
  if (ledgerFilter) queryParams.set('ledgerStatus', ledgerFilter);
  if (keyword.trim()) queryParams.set('keyword', keyword.trim());

  const exportParams = new URLSearchParams();
  if (storeFilter) exportParams.set('storeId', storeFilter);
  if (bizFilter) exportParams.set('businessType', bizFilter);
  if (decorateStatusFilter) exportParams.set('decorateStatus', decorateStatusFilter);
  if (auditFilter) exportParams.set('auditStatus', auditFilter);
  if (ledgerFilter) exportParams.set('ledgerStatus', ledgerFilter);
  if (keyword.trim()) exportParams.set('keyword', keyword.trim());

  const { data: summary } = useQuery({
    queryKey: ['decorate-reports-summary', profile?.companyId, storeFilter, bizFilter],
    enabled: Boolean(profile),
    queryFn: async () => {
      const sp = new URLSearchParams();
      if (storeFilter) sp.set('storeId', storeFilter);
      if (bizFilter) sp.set('businessType', bizFilter);
      return (await apiRequest<DecorateSummary>(`/api/v1/decorate-reports/summary?${sp.toString()}`)).data;
    },
  });

  const { data: listRes, isLoading } = useQuery({
    queryKey: [
      'decorate-reports-list',
      profile?.companyId,
      storeFilter,
      bizFilter,
      decorateStatusFilter,
      auditFilter,
      ledgerFilter,
      keyword,
      page,
      pageSize,
    ],
    enabled: Boolean(profile),
    queryFn: async () => apiRequest<DecorateReportRow[]>(`/api/v1/decorate-reports?${queryParams.toString()}`),
  });

  const { data: stores } = useQuery({
    queryKey: ['decorate-stores', profile?.companyId],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<Array<{ id: string; storeName: string }>>('/api/v1/org/stores?pageSize=100')).data,
  });

  const { data: rooms } = useQuery({
    queryKey: ['decorate-rooms', profile?.companyId],
    enabled: Boolean(profile && formOpen),
    queryFn: async () => (await apiRequest<RoomOption[]>('/api/v1/rooms?pageSize=100')).data,
  });

  const { data: suppliers } = useQuery({
    queryKey: ['decorate-suppliers', profile?.companyId],
    enabled: Boolean(profile && formOpen),
    queryFn: async () =>
      (await apiRequest<SupplierOption[]>('/api/v1/suppliers?isEnabled=true&pageSize=100')).data,
  });

  const items = listRes?.data ?? [];
  const paginationTotal = listRes?.meta?.pagination?.total ?? items.length;

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['decorate-reports-list'] }),
      queryClient.invalidateQueries({ queryKey: ['decorate-reports-summary'] }),
    ]);
  };

  const openCreateModal = () => {
    setEditingRow(null);
    setModalError(null);
    setForm({
      roomId: '',
      storeId: stores?.[0]?.id || '',
      housingId: '',
      businessType: 'JOINT',
      houseCode: '',
      roomAddress: '',
      decorateStatus: 'DECORATED',
      foremanName: '',
      supplierId: '',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: '',
      decorateTotalAmount: '1500.00',
      remark: '',
      planItems: [{ itemName: '基础改造与软装配置', amount: '1500.00', remark: '' }],
    });
    setFormOpen(true);
  };

  const openEditModal = (row: DecorateReportRow) => {
    setEditingRow(row);
    setModalError(null);
    setForm({
      roomId: row.roomId || '',
      storeId: row.storeId || '',
      housingId: row.housingId || '',
      businessType: (row.businessType as 'JOINT' | 'WHOLE' | 'CENTRALIZED') || '',
      houseCode: row.houseCode || '',
      roomAddress: row.roomAddress,
      decorateStatus: (row.decorateStatus as typeof form.decorateStatus) || 'DECORATED',
      foremanName: row.foremanName || '',
      supplierId: row.supplierId || '',
      startDate: row.startDate ? row.startDate.slice(0, 10) : '',
      endDate: row.endDate ? row.endDate.slice(0, 10) : '',
      decorateTotalAmount: row.decorateTotalAmount || '0.00',
      remark: row.remark || '',
      planItems:
        row.planItems && row.planItems.length > 0
          ? row.planItems.map((p) => ({ itemName: p.itemName, amount: p.amount, remark: p.remark || '' }))
          : [],
    });
    setFormOpen(true);
  };

  const handleRoomPick = (roomId: string) => {
    const r = rooms?.find((item) => item.id === roomId);
    if (!r) {
      setForm((prev) => ({ ...prev, roomId: '' }));
      return;
    }
    const addr = [r.communityName, r.doorNumber, r.roomNumber].filter(Boolean).join(' ');
    setForm((prev) => ({
      ...prev,
      roomId: r.id,
      housingId: r.housingId,
      storeId: r.storeId || prev.storeId,
      businessType: (r.businessType as 'JOINT' | 'WHOLE' | 'CENTRALIZED') || prev.businessType,
      houseCode: r.houseCode || prev.houseCode,
      roomAddress: addr || prev.roomAddress,
    }));
  };

  const calcPlanSum = (rows: PlanItem[]): string => {
    const total = rows.reduce((sum, item) => {
      const val = Number(item.amount);
      return sum + (Number.isFinite(val) ? val : 0);
    }, 0);
    return total.toFixed(2);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!form.roomAddress.trim()) {
      setModalError('请填写或选择房间物业地址');
      return;
    }
    if (form.startDate && form.endDate && form.endDate < form.startDate) {
      setModalError('竣工日期不能早于开工日期');
      return;
    }
    setSaving(true);
    try {
      const cleanPlans = form.planItems
        .filter((p) => p.itemName.trim())
        .map((p) => ({
          itemName: p.itemName.trim(),
          amount: normalizeMoneyInput(p.amount),
          ...(p.remark?.trim() ? { remark: p.remark.trim() } : {}),
        }));
      const totalAmount = form.decorateTotalAmount.trim()
        ? normalizeMoneyInput(form.decorateTotalAmount)
        : calcPlanSum(cleanPlans);

      const payload = {
        storeId: form.storeId || null,
        housingId: form.housingId || null,
        roomId: form.roomId || null,
        businessType: form.businessType || null,
        houseCode: form.houseCode.trim() || null,
        roomAddress: form.roomAddress.trim(),
        decorateStatus: form.decorateStatus,
        foremanName: form.foremanName.trim() || null,
        supplierId: form.supplierId || null,
        startDate: form.startDate || null,
        endDate: form.endDate || null,
        decorateTotalAmount: totalAmount,
        planCount: cleanPlans.length,
        planItems: cleanPlans,
        attachmentUrls: [],
        remark: form.remark.trim() || null,
      };

      if (editingRow) {
        await apiRequest(`/api/v1/decorate-reports/${editingRow.id}`, {
          method: 'PATCH',
          body: payload,
        });
        setNotice(`已更新装修报表 ${editingRow.reportNo}`);
      } else {
        const res = await apiRequest<DecorateReportRow>('/api/v1/decorate-reports', {
          method: 'POST',
          body: payload,
        });
        setNotice(`已新增装修报表 ${res.data.reportNo}`);
      }
      setFormOpen(false);
      await refreshAll();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auditModal) return;
    setModalError(null);
    setAuditing(true);
    try {
      await apiRequest(`/api/v1/decorate-reports/${auditModal.row.id}/audit`, {
        method: 'POST',
        body: {
          stage: auditModal.stage,
          decision: auditModal.decision,
          ...(auditComment.trim() ? { comment: auditComment.trim() } : {}),
        },
      });
      const actionLabel =
        auditModal.stage === 'SUBMIT'
          ? '已发起审核'
          : auditModal.stage === 'AUDIT'
            ? auditModal.decision === 'APPROVE'
              ? '一审已通过，流转至待复核'
              : '一审已驳回'
            : auditModal.stage === 'RECHECK'
              ? auditModal.decision === 'APPROVE'
                ? '复核已通过，可进行财务入账'
                : '复核已驳回'
              : '已完成财务入账确认';
      setNotice(`装修报表 ${auditModal.row.reportNo}：${actionLabel}`);
      setAuditModal(null);
      setAuditComment('');
      setDetailTarget(null);
      await refreshAll();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setAuditing(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setModalError(null);
    setDeleting(true);
    try {
      await apiRequest(`/api/v1/decorate-reports/${deleteTarget.id}`, { method: 'DELETE' });
      setNotice(`已删除装修报表 ${deleteTarget.reportNo}`);
      setDeleteTarget(null);
      setDetailTarget(null);
      await refreshAll();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  const quickStatusPills = useMemo(
    () => [
      { key: '', label: `全部 (${summary?.total ?? 0})`, type: 'all' as const },
      { key: 'PENDING_SUBMIT', label: `待发起审核 (${summary?.pendingSubmitCount ?? 0})`, type: 'audit' as const },
      { key: 'PENDING_AUDIT', label: `待审核 (${summary?.pendingAuditCount ?? 0})`, type: 'audit' as const },
      { key: 'PENDING_RECHECK', label: `待复核 (${summary?.pendingRecheckCount ?? 0})`, type: 'audit' as const },
      { key: 'APPROVED', label: `已通过 (${summary?.approvedCount ?? 0})`, type: 'audit' as const },
      { key: 'PENDING_LEDGER', label: `待入账 (${summary?.pendingLedgerCount ?? 0})`, type: 'ledger' as const },
      { key: 'POSTED', label: `已入账 (${summary?.postedLedgerCount ?? 0})`, type: 'ledger' as const },
    ],
    [summary],
  );

  const resetFilters = () => {
    setStoreFilter('');
    setBizFilter('');
    setDecorateStatusFilter('');
    setAuditFilter('');
    setLedgerFilter('');
    setKeyword('');
    setPage(1);
  };

  return (
    <AppShell>
      <div className="mw-saas-sheet" onClick={() => setRowMenu(null)}>
        <h1 className="sr-only">装修报表</h1>

        {/* Top Toolbar */}
        <div className="mw-saas-sheet-toolbar">
          <div className="flex items-center gap-5">
            <span className="relative whitespace-nowrap py-1.5 text-[13.5px] font-semibold text-[#245ce5] after:absolute after:inset-x-0 after:-bottom-[10px] after:h-[2px] after:bg-[#245ce5]">
              装修报表
            </span>
            <div className="hidden items-center gap-3 text-[12px] text-[#526077] tabular-nums md:flex">
              <span>
                已装修 <strong className="text-[#216c54]">{summary?.decoratedCount ?? 0}</strong>
              </span>
              <span>
                无装修待处理 <strong className="text-[#9a5b10]">{summary?.pendingCount ?? 0}</strong>
              </span>
              <span>
                驳回待修改 <strong className="text-[#a43e42]">{summary?.rejectedCount ?? 0}</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                void apiDownloadFile(
                  `/api/v1/decorate-reports/export?${exportParams.toString()}`,
                  '装修报表.xlsx',
                ).catch((err) => setErrorMsg((err as Error).message));
              }}
              className="mw-btn mw-btn-outline"
            >
              <Download className="h-3.5 w-3.5 text-[#245ce5]" />
              导出
            </button>
            {canOperate && (
              <button type="button" onClick={openCreateModal} className="mw-btn mw-btn-primary">
                <Plus className="h-3.5 w-3.5" />
                添加装修
              </button>
            )}
          </div>
        </div>

        {/* Status Pills & Filter Strip (QFT 90600) */}
        <div className="mw-saas-sheet-filters flex-col items-stretch">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
            <div className="flex flex-wrap items-center gap-1.5">
              {quickStatusPills.map((pill) => {
                const isActive =
                  pill.type === 'all'
                    ? !auditFilter && !ledgerFilter
                    : pill.type === 'audit'
                      ? auditFilter === pill.key
                      : ledgerFilter === pill.key;
                return (
                  <button
                    key={`${pill.type}-${pill.key || 'ALL'}`}
                    type="button"
                    onClick={() => {
                      if (pill.type === 'all') {
                        setAuditFilter('');
                        setLedgerFilter('');
                      } else if (pill.type === 'audit') {
                        setLedgerFilter('');
                        setAuditFilter(auditFilter === pill.key ? '' : pill.key);
                      } else {
                        setAuditFilter('');
                        setLedgerFilter(ledgerFilter === pill.key ? '' : pill.key);
                      }
                      setPage(1);
                    }}
                    className={`rounded-full border px-2.5 py-0.5 transition tabular-nums ${
                      isActive
                        ? 'border-[#245ce5]/45 bg-[#e4eeff] font-semibold text-[#185bb1]'
                        : 'border-[#dce4ec] bg-white text-[#526077] hover:bg-[#f2f5fb]'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            <div className="font-mono text-[12px] text-[#526077] tabular-nums">
              总金额：<strong className="text-[#185bb1]">¥{summary?.totalAmount ?? '0.00'}</strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <MwSelect
              aria-label="所属店面"
              size="xs"
              value={storeFilter}
              onChange={(e) => {
                setStoreFilter(e.target.value);
                setPage(1);
              }}
              className="w-36"
            >
              <option value="">所属店面</option>
              {(stores ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.storeName}
                </option>
              ))}
            </MwSelect>

            <MwSelect
              aria-label="业务类型"
              size="xs"
              value={bizFilter}
              onChange={(e) => {
                setBizFilter(e.target.value);
                setPage(1);
              }}
              className="w-28"
            >
              <option value="">业务类型</option>
              <option value="CENTRALIZED">集中</option>
              <option value="WHOLE">整租</option>
              <option value="JOINT">合租</option>
            </MwSelect>

            <MwSelect
              aria-label="装修状态"
              size="xs"
              value={decorateStatusFilter}
              onChange={(e) => {
                setDecorateStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-36"
            >
              <option value="">装修状态</option>
              <option value="DECORATED">已装修</option>
              <option value="NO_DECORATION_PENDING">无装修-待处理</option>
              <option value="NO_DECORATION_UNNEEDED">无装修-无需装修</option>
            </MwSelect>

            <MwSelect
              aria-label="审核状态"
              size="xs"
              value={auditFilter}
              onChange={(e) => {
                setAuditFilter(e.target.value);
                setPage(1);
              }}
              className="w-32"
            >
              <option value="">审核状态</option>
              <option value="PENDING_SUBMIT">待发起审核</option>
              <option value="PENDING_AUDIT">待审核</option>
              <option value="AUDIT_REJECTED">审核驳回</option>
              <option value="PENDING_RECHECK">待复核</option>
              <option value="RECHECK_REJECTED">复核驳回</option>
              <option value="APPROVED">已通过</option>
            </MwSelect>

            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#8b8fa3]" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value);
                  setPage(1);
                }}
                placeholder="请输入关键字：房源编号 / 物业地址 / 工头姓名"
                className="mw-input w-64 pl-8"
              />
            </div>

            <button type="button" onClick={resetFilters} className="mw-btn mw-btn-outline">
              <RotateCcw className="h-3 w-3" />
              重置
            </button>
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

        {/* Data Table (QFT 90600 exact column titles) */}
        <div className="mw-saas-sheet-body">
          <table className="mw-qft-table">
            <thead>
              <tr>
                <th>房源编号</th>
                <th>物业地址</th>
                <th>所属店面</th>
                <th>业务类型</th>
                <th>装修状态</th>
                <th>工头</th>
                <th>开工日期</th>
                <th>完工日期</th>
                <th>总金额</th>
                <th>审核状态</th>
                <th>入账状态</th>
                <th className="mw-qft-sticky-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-[#8b8fa3]">
                    正在加载...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-[#8b8fa3]">
                    暂无数据
                  </td>
                </tr>
              ) : (
                items.map((row) => {
                  const auditBadge = DECORATE_AUDIT_BADGES[row.auditStatus] || DECORATE_AUDIT_BADGES.PENDING_SUBMIT;
                  const ledgerBadge = DECORATE_LEDGER_BADGES[row.ledgerStatus] || DECORATE_LEDGER_BADGES.PENDING_LEDGER;
                  return (
                    <tr key={row.id}>
                      <td className="font-mono font-semibold text-[#245ce5] tabular-nums">
                        <button
                          type="button"
                          onClick={() => {
                            setDetailTab('info');
                            setDetailTarget(row);
                          }}
                          className="hover:underline"
                        >
                          {row.houseCode || row.reportNo}
                        </button>
                      </td>
                      <td className="max-w-[200px] truncate font-medium text-[#191b2e]" title={row.roomAddress}>
                        {row.roomAddress}
                      </td>
                      <td className="whitespace-nowrap text-[#4f5368]">{row.storeName || '—'}</td>
                      <td className="whitespace-nowrap text-[#4f5368]">
                        {row.businessType ? BUSINESS_TYPE_LABELS[row.businessType] || row.businessType : '—'}
                      </td>
                      <td className="whitespace-nowrap text-[#4f5368]">
                        {DECORATE_STATUS_LABELS[row.decorateStatus] || row.decorateStatus}
                      </td>
                      <td className="max-w-[140px] truncate text-[#4f5368]">
                        {row.foremanName || row.supplierName || '—'}
                      </td>
                      <td className="whitespace-nowrap font-mono text-[#647189] tabular-nums">
                        {row.startDate ? row.startDate.slice(0, 10) : '—'}
                      </td>
                      <td className="whitespace-nowrap font-mono text-[#647189] tabular-nums">
                        {row.endDate ? row.endDate.slice(0, 10) : '—'}
                      </td>
                      <td className="whitespace-nowrap font-mono font-semibold text-[#191b2e] tabular-nums">
                        ¥{row.decorateTotalAmount}
                      </td>
                      <td className="whitespace-nowrap">
                        <span className={auditBadge.className}>{auditBadge.label}</span>
                      </td>
                      <td className="whitespace-nowrap">
                        <span className={ledgerBadge.className}>{ledgerBadge.label}</span>
                      </td>
                      <td className="mw-qft-sticky-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setDetailTab('info');
                              setDetailTarget(row);
                            }}
                            className="mw-qft-btn-view"
                          >
                            查看
                          </button>

                          {canAudit &&
                            (row.auditStatus === 'PENDING_SUBMIT' ||
                              row.auditStatus === 'AUDIT_REJECTED' ||
                              row.auditStatus === 'RECHECK_REJECTED') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setModalError(null);
                                  setAuditComment('');
                                  setAuditModal({ row, stage: 'SUBMIT', decision: 'APPROVE' });
                                }}
                                className="mw-qft-btn-more"
                              >
                                <Send className="h-3 w-3" />
                                发起审核
                              </button>
                            )}

                          {canAudit && row.auditStatus === 'PENDING_AUDIT' && (
                            <button
                              type="button"
                              onClick={() => {
                                setModalError(null);
                                setAuditComment('');
                                setAuditModal({ row, stage: 'AUDIT', decision: 'APPROVE' });
                              }}
                              className="mw-qft-btn-more"
                            >
                              <FileCheck2 className="h-3 w-3" />
                              装修审核
                            </button>
                          )}

                          {canAudit && row.auditStatus === 'PENDING_RECHECK' && (
                            <button
                              type="button"
                              onClick={() => {
                                setModalError(null);
                                setAuditComment('');
                                setAuditModal({ row, stage: 'RECHECK', decision: 'APPROVE' });
                              }}
                              className="mw-qft-btn-more"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              装修复核
                            </button>
                          )}

                          {canAudit &&
                            row.auditStatus === 'APPROVED' &&
                            row.ledgerStatus === 'PENDING_LEDGER' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setModalError(null);
                                  setAuditComment('');
                                  setAuditModal({ row, stage: 'LEDGER_POST', decision: 'APPROVE' });
                                }}
                                className="mw-qft-btn-more"
                              >
                                <Receipt className="h-3 w-3" />
                                记账
                              </button>
                            )}

                          {(canOperate || canAudit) && row.ledgerStatus !== 'POSTED' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const rect = e.currentTarget.getBoundingClientRect();
                                setRowMenu({
                                  row,
                                  x: Math.min(rect.right - 132, window.innerWidth - 144),
                                  y: Math.min(rect.bottom + 6, window.innerHeight - 150),
                                });
                              }}
                              className="mw-qft-btn-more"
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

        <QftPagination
          page={page}
          pageSize={pageSize}
          total={paginationTotal}
          onPageChange={setPage}
          onPageSizeChange={(n) => {
            setPageSize(n);
            setPage(1);
          }}
          leftSummary={
            <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#526077] tabular-nums">
              <span>
                共 <strong className="text-[#191b2e]">{paginationTotal}</strong> 条装修记录
              </span>
              <span>
                待财务入账 <strong className="text-[#9a5b10]">{summary?.pendingLedgerCount ?? 0}</strong> 笔
              </span>
              <span>
                已入账 <strong className="text-[#216c54]">{summary?.postedLedgerCount ?? 0}</strong> 笔
              </span>
            </div>
          }
        />

        {/* Row More Popover */}
        {rowMenu && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: rowMenu.x, top: rowMenu.y }}
            className="mw-popover fixed z-50 w-36 p-1.5 text-[12px]"
          >
            {canOperate && rowMenu.row.ledgerStatus !== 'POSTED' && (
              <button
                type="button"
                onClick={() => {
                  const target = rowMenu.row;
                  setRowMenu(null);
                  openEditModal(target);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[#3b4459] hover:bg-[#f3f6fa]"
              >
                <Edit3 className="h-3.5 w-3.5 text-[#245ce5]" />
                修改
              </button>
            )}
            {canAudit && rowMenu.row.auditStatus === 'PENDING_AUDIT' && (
              <button
                type="button"
                onClick={() => {
                  const target = rowMenu.row;
                  setRowMenu(null);
                  setModalError(null);
                  setAuditComment('');
                  setAuditModal({ row: target, stage: 'AUDIT', decision: 'REJECT' });
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[#9a5b10] hover:bg-[#fef7ec]"
              >
                <XCircle className="h-3.5 w-3.5" />
                审核驳回
              </button>
            )}
            {canAudit && rowMenu.row.auditStatus === 'PENDING_RECHECK' && (
              <button
                type="button"
                onClick={() => {
                  const target = rowMenu.row;
                  setRowMenu(null);
                  setModalError(null);
                  setAuditComment('');
                  setAuditModal({ row: target, stage: 'RECHECK', decision: 'REJECT' });
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[#9a5b10] hover:bg-[#fef7ec]"
              >
                <XCircle className="h-3.5 w-3.5" />
                复核驳回
              </button>
            )}
            {canOperate && rowMenu.row.ledgerStatus !== 'POSTED' && (
              <button
                type="button"
                onClick={() => {
                  const target = rowMenu.row;
                  setRowMenu(null);
                  setModalError(null);
                  setDeleteTarget(target);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[#a43e42] hover:bg-[#fff6f5]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                删除
              </button>
            )}
          </div>
        )}

        {/* Create / Edit Modal */}
        {formOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form
              onSubmit={(e) => void handleSaveForm(e)}
              className="max-h-[90vh] w-full max-w-2xl space-y-3.5 overflow-y-auto rounded-[16px] border border-[#dce4ec] bg-white p-6 text-[12.5px] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[#edf1f7] pb-2.5">
                <div className="flex items-center gap-2">
                  <Hammer className="h-4 w-4 text-[#245ce5]" />
                  <h3 className="text-[15.5px] font-semibold text-[#191b2e]">
                    {editingRow ? `修改装修 · ${editingRow.houseCode || editingRow.reportNo}` : '添加装修'}
                  </h3>
                </div>
                <button type="button" onClick={() => setFormOpen(false)} className="rounded p-1 text-[#8b8fa3]">
                  <X className="h-4 w-4" />
                </button>
              </div>

              {modalError && (
                <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">
                  {modalError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">快速关联房源房间（自动填充门店/地址）</span>
                  <MwSelect
                    size="sm"
                    value={form.roomId}
                    onChange={(e) => handleRoomPick(e.target.value)}
                    className="w-full"
                  >
                    <option value="">手动录入房间地址</option>
                    {(rooms ?? []).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.houseCode} · {r.communityName || ''} {r.doorNumber || ''} {r.roomNumber || ''}
                      </option>
                    ))}
                  </MwSelect>
                </label>

                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">所属门店</span>
                  <MwSelect
                    size="sm"
                    value={form.storeId}
                    onChange={(e) => setForm({ ...form, storeId: e.target.value })}
                    className="w-full"
                  >
                    <option value="">暂不指定门店</option>
                    {(stores ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.storeName}
                      </option>
                    ))}
                  </MwSelect>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="col-span-2 space-y-1">
                  <span className="text-[11.5px] text-[#526077]">房间物业地址 *</span>
                  <input
                    required
                    placeholder="例：浦东张江示范社区 18号楼 601室"
                    value={form.roomAddress}
                    onChange={(e) => setForm({ ...form, roomAddress: e.target.value })}
                    className="mw-input w-full"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">业务业态</span>
                  <MwSelect
                    size="sm"
                    value={form.businessType}
                    onChange={(e) => setForm({ ...form, businessType: e.target.value as typeof form.businessType })}
                    className="w-full"
                  >
                    <option value="JOINT">合租</option>
                    <option value="WHOLE">整租</option>
                    <option value="CENTRALIZED">集中</option>
                  </MwSelect>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">装修状态</span>
                  <MwSelect
                    size="sm"
                    value={form.decorateStatus}
                    onChange={(e) => setForm({ ...form, decorateStatus: e.target.value as typeof form.decorateStatus })}
                    className="w-full"
                  >
                    <option value="DECORATED">已装修</option>
                    <option value="NO_DECORATION_PENDING">无装修-待处理</option>
                    <option value="NO_DECORATION_UNNEEDED">无装修-无需装修</option>
                  </MwSelect>
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">关联供应商</span>
                  <MwSelect
                    size="sm"
                    value={form.supplierId}
                    onChange={(e) => setForm({ ...form, supplierId: e.target.value })}
                    className="w-full"
                  >
                    <option value="">暂不关联供应商</option>
                    {(suppliers ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.supplierName}
                      </option>
                    ))}
                  </MwSelect>
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">工长 / 施工负责人</span>
                  <input
                    placeholder="如：张工长"
                    value={form.foremanName}
                    onChange={(e) => setForm({ ...form, foremanName: e.target.value })}
                    className="mw-input w-full"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">开工日期</span>
                  <input
                    type="date"
                    value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                    className="mw-input w-full"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">竣工日期</span>
                  <input
                    type="date"
                    value={form.endDate}
                    onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                    className="mw-input w-full"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">装修总金额 (元)</span>
                  <input
                    value={form.decorateTotalAmount}
                    onChange={(e) => setForm({ ...form, decorateTotalAmount: e.target.value })}
                    className="mw-input w-full font-mono tabular-nums"
                  />
                </label>
              </div>

              {/* Dynamic Plan Items */}
              <div className="space-y-2 rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#191b2e]">
                    装修方案明细 ({form.planItems.length} 项)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = [...form.planItems, { itemName: '', amount: '0.00', remark: '' }];
                      setForm({ ...form, planItems: next });
                    }}
                    className="mw-qft-btn-view"
                  >
                    + 添加明细行
                  </button>
                </div>

                {form.planItems.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-2">
                    <input
                      placeholder="工程/采购项目名称"
                      value={item.itemName}
                      onChange={(e) => {
                        const next = form.planItems.map((p, i) =>
                          i === idx ? { ...p, itemName: e.target.value } : p,
                        );
                        setForm({ ...form, planItems: next });
                      }}
                      className="mw-input col-span-5"
                    />
                    <input
                      placeholder="金额"
                      value={item.amount}
                      onChange={(e) => {
                        const next = form.planItems.map((p, i) =>
                          i === idx ? { ...p, amount: e.target.value } : p,
                        );
                        setForm({
                          ...form,
                          planItems: next,
                          decorateTotalAmount: calcPlanSum(next),
                        });
                      }}
                      className="mw-input col-span-3 font-mono tabular-nums"
                    />
                    <input
                      placeholder="备注"
                      value={item.remark || ''}
                      onChange={(e) => {
                        const next = form.planItems.map((p, i) =>
                          i === idx ? { ...p, remark: e.target.value } : p,
                        );
                        setForm({ ...form, planItems: next });
                      }}
                      className="mw-input col-span-3"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = form.planItems.filter((_, i) => i !== idx);
                        setForm({
                          ...form,
                          planItems: next,
                          decorateTotalAmount: calcPlanSum(next),
                        });
                      }}
                      className="col-span-1 flex h-8 items-center justify-center rounded text-[#8b8fa3] hover:text-[#a43e42]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <label className="block space-y-1">
                <span className="text-[11.5px] text-[#526077]">备注说明</span>
                <textarea
                  rows={2}
                  value={form.remark}
                  onChange={(e) => setForm({ ...form, remark: e.target.value })}
                  placeholder="填写装修施工要求、材料标准或验收说明..."
                  className="w-full rounded-[8px] border border-[#dce4ec] p-2.5 text-[12px] focus:border-[#245ce5] focus:outline-none"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFormOpen(false)} className="mw-btn mw-btn-outline">
                  取消
                </button>
                <button type="submit" disabled={saving} className="mw-btn mw-btn-primary">
                  {saving ? '保存中...' : '保存装修报表'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* 4-Stage Audit Modal */}
        {auditModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form
              onSubmit={(e) => void handleConfirmAudit(e)}
              className="w-full max-w-md space-y-3 rounded-[16px] border border-[#dce4ec] bg-white p-6 text-[12.5px] shadow-2xl"
            >
              <h3 className="text-[15.5px] font-semibold text-[#191b2e]">
                {auditModal.stage === 'SUBMIT'
                  ? '发起装修审核'
                  : auditModal.stage === 'AUDIT'
                    ? '装修一审审批'
                    : auditModal.stage === 'RECHECK'
                      ? '装修复核审批'
                      : '确认装修财务入账'}
              </h3>
              <div className="rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-3 text-[12px]">
                <div className="font-semibold text-[#191b2e]">
                  {auditModal.row.reportNo} · {auditModal.row.roomAddress}
                </div>
                <div className="mt-1 font-mono text-[#245ce5] tabular-nums">
                  装修总额：¥{auditModal.row.decorateTotalAmount}
                </div>
              </div>
              {modalError && (
                <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">
                  {modalError}
                </div>
              )}

              {(auditModal.stage === 'AUDIT' || auditModal.stage === 'RECHECK') && (
                <div className="flex items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      name="auditDecision"
                      checked={auditModal.decision === 'APPROVE'}
                      onChange={() => setAuditModal({ ...auditModal, decision: 'APPROVE' })}
                    />
                    <span className="font-medium text-[#216c54]">审批通过</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      name="auditDecision"
                      checked={auditModal.decision === 'REJECT'}
                      onChange={() => setAuditModal({ ...auditModal, decision: 'REJECT' })}
                    />
                    <span className="font-medium text-[#a43e42]">驳回修改</span>
                  </label>
                </div>
              )}

              <textarea
                rows={3}
                placeholder="填写审批/入账意见（选填）"
                value={auditComment}
                onChange={(e) => setAuditComment(e.target.value)}
                className="w-full rounded-[8px] border border-[#dce4ec] p-2.5 text-[12px] focus:border-[#245ce5] focus:outline-none"
              />

              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setAuditModal(null)} className="mw-btn mw-btn-outline">
                  取消
                </button>
                <button type="submit" disabled={auditing} className="mw-btn mw-btn-primary">
                  {auditing ? '提交中...' : '确认提交'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Detail Modal */}
        <QftDetailModal
          open={Boolean(detailTarget)}
          title={`装修报表详情 · ${detailTarget?.reportNo || ''}`}
          subtitle={`${detailTarget?.roomAddress || ''}${detailTarget?.storeName ? ` · ${detailTarget.storeName}` : ''}`}
          badges={
            detailTarget
              ? [
                  {
                    label: (DECORATE_AUDIT_BADGES[detailTarget.auditStatus] || DECORATE_AUDIT_BADGES.PENDING_SUBMIT).label,
                    className: (DECORATE_AUDIT_BADGES[detailTarget.auditStatus] || DECORATE_AUDIT_BADGES.PENDING_SUBMIT)
                      .className,
                  },
                  {
                    label: (DECORATE_LEDGER_BADGES[detailTarget.ledgerStatus] || DECORATE_LEDGER_BADGES.PENDING_LEDGER)
                      .label,
                    className: (
                      DECORATE_LEDGER_BADGES[detailTarget.ledgerStatus] || DECORATE_LEDGER_BADGES.PENDING_LEDGER
                    ).className,
                  },
                ]
              : []
          }
          tabs={[
            { key: 'info', label: '装修基本信息' },
            { key: 'plans', label: '方案明细表', count: detailTarget?.planItems?.length ?? 0 },
            { key: 'audit', label: '审批与入账流' },
          ]}
          activeTab={detailTab}
          onTabChange={(k) => setDetailTab(k as typeof detailTab)}
          headerActions={
            detailTarget && (
              <>
                {canAudit &&
                  (detailTarget.auditStatus === 'PENDING_SUBMIT' ||
                    detailTarget.auditStatus === 'AUDIT_REJECTED' ||
                    detailTarget.auditStatus === 'RECHECK_REJECTED') && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalError(null);
                        setAuditComment('');
                        setAuditModal({ row: detailTarget, stage: 'SUBMIT', decision: 'APPROVE' });
                      }}
                      className="mw-btn mw-btn-primary"
                    >
                      发起审核
                    </button>
                  )}
                {canAudit && detailTarget.auditStatus === 'PENDING_AUDIT' && (
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setAuditComment('');
                      setAuditModal({ row: detailTarget, stage: 'AUDIT', decision: 'APPROVE' });
                    }}
                    className="mw-btn mw-btn-primary"
                  >
                    一审处理
                  </button>
                )}
                {canAudit && detailTarget.auditStatus === 'PENDING_RECHECK' && (
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setAuditComment('');
                      setAuditModal({ row: detailTarget, stage: 'RECHECK', decision: 'APPROVE' });
                    }}
                    className="mw-btn mw-btn-primary"
                  >
                    复核处理
                  </button>
                )}
                {canAudit &&
                  detailTarget.auditStatus === 'APPROVED' &&
                  detailTarget.ledgerStatus === 'PENDING_LEDGER' && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalError(null);
                        setAuditComment('');
                        setAuditModal({ row: detailTarget, stage: 'LEDGER_POST', decision: 'APPROVE' });
                      }}
                      className="mw-btn mw-btn-primary"
                    >
                      确认入账
                    </button>
                  )}
                {canOperate && detailTarget.ledgerStatus !== 'POSTED' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailTarget;
                      setDetailTarget(null);
                      openEditModal(target);
                    }}
                    className="mw-btn mw-btn-outline"
                  >
                    编辑
                  </button>
                )}
              </>
            )
          }
          rightRail={
            detailTarget && (
              <div className="space-y-3 text-[12px]">
                <div className="space-y-1.5 rounded-lg border border-[#e2e8f0] bg-white p-3 text-[#475569]">
                  <div className="font-semibold text-[#191b2e]">费用与审批进度</div>
                  <div className="flex justify-between">
                    <span>装修总金额</span>
                    <span className="font-mono font-semibold text-[#185bb1] tabular-nums">
                      ¥{detailTarget.decorateTotalAmount}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>方案项目数</span>
                    <span className="font-mono text-[#191b2e] tabular-nums">{detailTarget.planCount} 项</span>
                  </div>
                  <div className="flex justify-between">
                    <span>制表人</span>
                    <span className="text-[#191b2e]">{detailTarget.creatorName || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>一审人</span>
                    <span className="text-[#191b2e]">{detailTarget.auditorName || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>复核人</span>
                    <span className="text-[#191b2e]">{detailTarget.reviewerName || '—'}</span>
                  </div>
                </div>
              </div>
            )
          }
          onClose={() => setDetailTarget(null)}
        >
          {detailTarget && detailTab === 'info' && (
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-4 text-[12.5px]">
              <div>
                <span className="text-[#647189]">报表编号：</span>
                <strong className="font-mono text-[#191b2e]">{detailTarget.reportNo}</strong>
              </div>
              <div>
                <span className="text-[#647189]">装修状态：</span>
                <span className="text-[#191b2e]">
                  {DECORATE_STATUS_LABELS[detailTarget.decorateStatus] || detailTarget.decorateStatus}
                </span>
              </div>
              <div>
                <span className="text-[#647189]">所属门店：</span>
                <span className="text-[#191b2e]">{detailTarget.storeName || '—'}</span>
              </div>
              <div>
                <span className="text-[#647189]">业务类型：</span>
                <span className="text-[#191b2e]">
                  {detailTarget.businessType
                    ? BUSINESS_TYPE_LABELS[detailTarget.businessType] || detailTarget.businessType
                    : '—'}
                </span>
              </div>
              <div>
                <span className="text-[#647189]">房源编号：</span>
                <span className="font-mono text-[#191b2e]">{detailTarget.houseCode || '—'}</span>
              </div>
              <div>
                <span className="text-[#647189]">房间地址：</span>
                <span className="text-[#191b2e]">{detailTarget.roomAddress}</span>
              </div>
              <div>
                <span className="text-[#647189]">工长 / 负责人：</span>
                <span className="text-[#191b2e]">{detailTarget.foremanName || '—'}</span>
              </div>
              <div>
                <span className="text-[#647189]">关联供应商：</span>
                <span className="text-[#191b2e]">{detailTarget.supplierName || '—'}</span>
              </div>
              <div>
                <span className="text-[#647189]">工期区间：</span>
                <span className="font-mono text-[#191b2e]">
                  {detailTarget.startDate ? detailTarget.startDate.slice(0, 10) : '未定'} ~{' '}
                  {detailTarget.endDate ? detailTarget.endDate.slice(0, 10) : '未定'}
                </span>
              </div>
              <div>
                <span className="text-[#647189]">创建时间：</span>
                <span className="font-mono text-[#191b2e]">
                  {detailTarget.createdAt.slice(0, 16).replace('T', ' ')}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-[#647189]">备注说明：</span>
                <div className="mt-1 rounded border border-[#e2e8f0] bg-white p-2.5 text-[#334155]">
                  {detailTarget.remark || '—'}
                </div>
              </div>
            </div>
          )}

          {detailTarget && detailTab === 'plans' && (
            <div className="overflow-x-auto rounded-lg border border-[#e2e8f0]">
              <table className="mw-qft-table">
                <thead>
                  <tr>
                    <th>序号</th>
                    <th>施工/配置项目</th>
                    <th>预算金额 (¥)</th>
                    <th>说明备注</th>
                  </tr>
                </thead>
                <tbody>
                  {(!detailTarget.planItems || detailTarget.planItems.length === 0) ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-[#8b8fa3]">
                        暂无装修方案明细项
                      </td>
                    </tr>
                  ) : (
                    detailTarget.planItems.map((item, idx) => (
                      <tr key={idx}>
                        <td className="font-mono text-[#647189]">{idx + 1}</td>
                        <td className="font-medium text-[#191b2e]">{item.itemName}</td>
                        <td className="font-mono font-semibold text-[#185bb1] tabular-nums">¥{item.amount}</td>
                        <td className="text-[#526077]">{item.remark || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {detailTarget && detailTab === 'audit' && (
            <div className="space-y-3 text-[12.5px]">
              <div className="rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#191b2e]">1. 发起填报</span>
                  <span className="font-mono text-[#647189]">
                    {detailTarget.creatorName || '—'} · {detailTarget.createdAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#191b2e]">2. 一审审批</span>
                  <span className="font-mono text-[#647189]">
                    {detailTarget.auditorName || '待审核'}
                    {detailTarget.auditedAt ? ` · ${detailTarget.auditedAt.slice(0, 16).replace('T', ' ')}` : ''}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#191b2e]">3. 复核审批</span>
                  <span className="font-mono text-[#647189]">
                    {detailTarget.reviewerName || '待复核'}
                    {detailTarget.reviewedAt ? ` · ${detailTarget.reviewedAt.slice(0, 16).replace('T', ' ')}` : ''}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#191b2e]">4. 财务入账确认</span>
                  <span className="font-semibold text-[#216c54]">
                    {(DECORATE_LEDGER_BADGES[detailTarget.ledgerStatus] || DECORATE_LEDGER_BADGES.PENDING_LEDGER).label}
                  </span>
                </div>
              </div>
            </div>
          )}
        </QftDetailModal>

        <MwConfirmDialog
          open={Boolean(deleteTarget)}
          title="确认删除装修报表"
          description={`确认删除装修报表「${deleteTarget?.reportNo || ''} (${deleteTarget?.roomAddress || ''})」吗？已财务入账的报表不可删除。`}
          confirmText="确认删除"
          loading={deleting}
          error={modalError}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      </div>
    </AppShell>
  );
}
