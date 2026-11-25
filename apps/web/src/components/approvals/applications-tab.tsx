'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';
import { QftDetailModal } from '@/components/qft-detail-modal';
import { QftPagination } from '@/components/qft-pagination';

interface AdminAppItem {
  id: string;
  applicationNo: string;
  category: 'ATTENDANCE' | 'REIMBURSE' | 'PURCHASE' | 'OTHER';
  subType: string;
  title: string;
  reason: string;
  applicantMemberId: string;
  applicantName: string;
  storeName: string | null;
  leaveCategory: string | null;
  startAt: string | null;
  endAt: string | null;
  durationHours: string;
  deductAmount: string;
  amount: string;
  detailItems: Array<{ itemName: string; qty: number; unitPrice: string; subtotal: string; remark?: string }>;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  approverName: string | null;
  decisionComment: string | null;
  decidedAt: string | null;
  stepLogs: Array<{ action: string; actorName: string; comment: string; at: string }>;
  createdAt: string;
}

interface AdminAppListResponse {
  summary: {
    total: number;
    pendingCount: number;
    approvedCount: number;
    rejectedCount: number;
    monthLeaveHours: number;
    monthReimburseAmount: string;
    monthPurchaseAmount: string;
  };
  items: AdminAppItem[];
}

const CATEGORY_META: Record<string, { label: string; cls: string }> = {
  ATTENDANCE: { label: '考勤申请', cls: 'border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]' },
  REIMBURSE: { label: '报销申请', cls: 'border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]' },
  PURCHASE: { label: '采购申请', cls: 'border-[#d6ccf8] bg-[#f4f1fe] text-[#5b3cc4]' },
  OTHER: { label: '其他申请', cls: 'border-[#dce4ec] bg-[#f3f6fa] text-[#526077]' },
};

const LEAVE_LABELS: Record<string, string> = {
  PERSONAL: '事假',
  SICK: '病假',
  ANNUAL: '年假',
  COMP: '调休假',
  MARRIAGE_MATERNITY: '婚产丧假',
};

const STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  PENDING: { label: '待审批', cls: 'border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]' },
  APPROVED: { label: '已通过', cls: 'border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]' },
  REJECTED: { label: '已驳回', cls: 'border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]' },
  WITHDRAWN: { label: '已撤回', cls: 'border-[#dce4ec] bg-[#f3f6fa] text-[#526077]' },
};

export function ApplicationsTab({ onNotify }: { onNotify: (msg: string) => void }) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [category, setCategory] = useState<string>('');
  const [leaveCategoryFilter, setLeaveCategoryFilter] = useState<string>('');
  const [scope, setScope] = useState<'ALL' | 'TODO' | 'MINE' | 'CC'>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Create Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [form, setForm] = useState({
    category: 'ATTENDANCE' as 'ATTENDANCE' | 'REIMBURSE' | 'PURCHASE' | 'OTHER',
    subType: 'LEAVE',
    title: '',
    reason: '',
    leaveCategory: 'PERSONAL' as 'PERSONAL' | 'SICK' | 'ANNUAL' | 'COMP' | 'MARRIAGE_MATERNITY',
    durationHours: '4',
    deductAmount: '150.00',
    amount: '0.00',
  });
  const [detailRows, setDetailRows] = useState<Array<{ itemName: string; qty: string; unitPrice: string; remark: string }>>([
    { itemName: '', qty: '1', unitPrice: '0.00', remark: '' },
  ]);

  // Decide Modal & Detail Modal
  const [decideTarget, setDecideTarget] = useState<{ item: AdminAppItem; decision: 'APPROVE' | 'REJECT' } | null>(null);
  const [decideComment, setDecideComment] = useState('');
  const [decideDeduct, setDecideDeduct] = useState('');
  const [detailItem, setDetailItem] = useState<AdminAppItem | null>(null);
  const [detailTab, setDetailTab] = useState<'info' | 'steps'>('info');
  const [deleteTarget, setDeleteTarget] = useState<AdminAppItem | null>(null);

  const qs = new URLSearchParams();
  if (category) qs.set('category', category);
  if (scope !== 'ALL') qs.set('scope', scope);
  if (statusFilter) qs.set('status', statusFilter);
  if (keyword.trim()) qs.set('keyword', keyword.trim());

  const { data, isLoading } = useQuery({
    queryKey: ['approvals-applications', profile?.companyId, category, scope, statusFilter, keyword],
    enabled: Boolean(profile),
    queryFn: async () =>
      (await apiRequest<AdminAppListResponse>(`/api/v1/approvals/applications?${qs.toString()}`)).data,
  });

  const refreshApps = async () => {
    await queryClient.invalidateQueries({ queryKey: ['approvals-applications'] });
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    setCreating(true);
    try {
      const validDetails =
        form.category === 'REIMBURSE' || form.category === 'PURCHASE'
          ? detailRows
              .filter((r) => r.itemName.trim())
              .map((r) => {
                const q = Math.max(1, Number(r.qty) || 1);
                const p = Math.max(0, Number(r.unitPrice) || 0);
                return {
                  itemName: r.itemName.trim(),
                  qty: q,
                  unitPrice: p.toFixed(2),
                  subtotal: (q * p).toFixed(2),
                  remark: r.remark.trim() || undefined,
                };
              })
          : [];
      const totalAmt =
        validDetails.length > 0
          ? validDetails.reduce((acc, it) => acc + Number(it.subtotal), 0).toFixed(2)
          : (Number(form.amount) || 0).toFixed(2);

      await apiRequest('/api/v1/approvals/applications', {
        method: 'POST',
        body: {
          category: form.category,
          subType:
            form.category === 'ATTENDANCE'
              ? form.subType
              : form.category === 'REIMBURSE'
                ? 'OFFICE_EXPENSE'
                : form.category === 'PURCHASE'
                  ? 'ASSET_PURCHASE'
                  : 'GENERAL',
          title: form.title.trim(),
          reason: form.reason.trim(),
          leaveCategory: form.category === 'ATTENDANCE' && form.subType === 'LEAVE' ? form.leaveCategory : null,
          durationHours: form.category === 'ATTENDANCE' ? Math.max(0, Number(form.durationHours) || 0) : 0,
          deductAmount:
            form.category === 'ATTENDANCE' && form.subType === 'LEAVE'
              ? (Number(form.deductAmount) || 0).toFixed(2)
              : '0.00',
          amount: totalAmt,
          detailItems: validDetails,
        },
      });
      setCreateOpen(false);
      setForm({
        category: 'ATTENDANCE',
        subType: 'LEAVE',
        title: '',
        reason: '',
        leaveCategory: 'PERSONAL',
        durationHours: '4',
        deductAmount: '150.00',
        amount: '0.00',
      });
      setDetailRows([{ itemName: '', qty: '1', unitPrice: '0.00', remark: '' }]);
      onNotify('已提交行政申请单并流转至审批队列');
      await refreshApps();
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : '提交申请失败');
    } finally {
      setCreating(false);
    }
  };

  const handleDecideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decideTarget) return;
    await apiRequest(`/api/v1/approvals/applications/${decideTarget.item.id}/decide`, {
      method: 'POST',
      body: {
        decision: decideTarget.decision,
        comment: decideComment.trim() || undefined,
        ...(decideTarget.item.category === 'ATTENDANCE' && decideTarget.item.subType === 'LEAVE'
          ? { deductAmount: (Number(decideDeduct) || 0).toFixed(2) }
          : {}),
      },
    });
    setDecideTarget(null);
    onNotify(decideTarget.decision === 'APPROVE' ? '申请单已审批通过并核定考勤/费用明细' : '已驳回该申请单');
    await refreshApps();
  };

  const handleWithdraw = async (item: AdminAppItem) => {
    await apiRequest(`/api/v1/approvals/applications/${item.id}/decide`, {
      method: 'POST',
      body: { decision: 'WITHDRAW', comment: '申请人主动撤回' },
    });
    onNotify(`已撤回申请单 ${item.applicationNo}`);
    await refreshApps();
  };

  const summary = data?.summary;

  const filteredItems = useMemo(() => {
    const list = data?.items || [];
    if (category !== 'ATTENDANCE' || !leaveCategoryFilter) return list;
    return list.filter((it) => it.leaveCategory === leaveCategoryFilter);
  }, [data?.items, category, leaveCategoryFilter]);

  const pagedItems = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, page, pageSize]);

  const resetAppsFilter = () => {
    setLeaveCategoryFilter('');
    setScope('ALL');
    setStatusFilter('');
    setKeyword('');
    setPage(1);
  };

  return (
    <div className="flex flex-1 flex-col">
      {/* Sub-Tabs & Action */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5eaf2] bg-[#fafbfd] px-4">
        <div className="flex items-center gap-5">
          {[
            { id: '', label: '全部申请' },
            { id: 'ATTENDANCE', label: '考勤类申请' },
            { id: 'REIMBURSE', label: '报销类申请' },
            { id: 'PURCHASE', label: '采购类申请' },
            { id: 'OTHER', label: '其他申请' },
          ].map((c) => (
            <button
              key={c.id || 'ALL'}
              type="button"
              onClick={() => {
                setCategory(c.id);
                setLeaveCategoryFilter('');
                setPage(1);
              }}
              className={`relative whitespace-nowrap py-2 text-[12.5px] transition ${
                category === c.id
                  ? 'font-semibold text-[#245ce5] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[#245ce5]'
                  : 'text-[#526077] hover:text-[#191b2e]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="py-1.5">
          <button
            type="button"
            onClick={() => {
              setFormErr(null);
              setCreateOpen(true);
            }}
            className="mw-btn-primary inline-flex h-[30px] items-center gap-1.5 px-3 text-[12px] font-medium"
          >
            <Plus className="h-3.5 w-3.5" />
            发起新申请
          </button>
        </div>
      </div>

      {/* Filter Bar & Attendance Leave Pills */}
      <div className="space-y-2 border-b border-[#e5eaf2] bg-[#fafbfd] px-4 py-2 text-[12px]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <span className="text-[#647189]">范围：</span>
            <MwSelect
              size="xs"
              value={scope}
              onChange={(e) => {
                setScope(e.target.value as typeof scope);
                setPage(1);
              }}
              className="w-[108px]"
            >
              <option value="ALL">全部范围</option>
              <option value="TODO">待我审批</option>
              <option value="MINE">我发起的</option>
              <option value="CC">抄送我的</option>
            </MwSelect>
          </div>

          <div className="flex items-center gap-1">
            <span className="text-[#647189]">审批状态：</span>
            <MwSelect
              size="xs"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-[108px]"
            >
              <option value="">全部状态</option>
              <option value="PENDING">待审批</option>
              <option value="APPROVED">已通过</option>
              <option value="REJECTED">已驳回</option>
              <option value="WITHDRAWN">已撤回</option>
            </MwSelect>
          </div>

          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#8b8fa3]" />
            <input
              value={keyword}
              onChange={(e) => {
                setKeyword(e.target.value);
                setPage(1);
              }}
              placeholder="搜申请单号 / 申请人 / 标题"
              className="h-[28px] w-56 rounded-[6px] border border-[#dce4ec] bg-white pl-8 pr-2.5 text-[12px] focus:border-[#245ce5] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={resetAppsFilter}
            className="mw-btn-secondary inline-flex h-[28px] items-center gap-1 px-2.5 text-[12px]"
          >
            <RotateCcw className="h-3 w-3" />
            重置
          </button>
        </div>

        {category === 'ATTENDANCE' && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
            {[
              { k: '', l: '全部请假类型' },
              { k: 'PERSONAL', l: '事假' },
              { k: 'SICK', l: '病假' },
              { k: 'ANNUAL', l: '年假' },
              { k: 'COMP', l: '调休假' },
              { k: 'MARRIAGE_MATERNITY', l: '婚产丧假' },
            ].map((lt) => (
              <button
                key={lt.k || 'ALL'}
                type="button"
                onClick={() => {
                  setLeaveCategoryFilter(lt.k);
                  setPage(1);
                }}
                className={`rounded-full border px-2.5 py-0.5 transition ${
                  leaveCategoryFilter === lt.k
                    ? 'border-[#245ce5]/45 bg-[#e4eeff] font-semibold text-[#185bb1]'
                    : 'border-[#dce4ec] bg-white text-[#526077] hover:border-[#c7d3e3]'
                }`}
              >
                {lt.l}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Applications 10-Col Flat Table + Sticky Action */}
      <div className="mw-saas-sheet-body max-h-[calc(100vh-320px)] overflow-auto">
        <table className="mw-qft-table">
          <thead>
            <tr>
              <th>申请单号</th>
              <th>申请分类</th>
              <th>店面</th>
              <th>申请人</th>
              <th>申请标题</th>
              <th>事由说明</th>
              <th>时长 / 金额</th>
              <th>定性扣款</th>
              <th>提交时间</th>
              <th>审批状态 / 审批人</th>
              <th className="mw-qft-sticky-right">操作</th>
            </tr>
          </thead>
          <tbody>
            {!isLoading && pagedItems.length === 0 && (
              <tr>
                <td colSpan={11} className="px-4 py-12 text-center text-[#8b8fa3]">
                  暂无符合条件的申请单记录
                </td>
              </tr>
            )}
            {pagedItems.map((item) => {
              const catMeta = CATEGORY_META[item.category] || CATEGORY_META.OTHER;
              const stMeta = STATUS_BADGES[item.status] || STATUS_BADGES.PENDING;
              return (
                <tr key={item.id} className="hover:bg-[#f8fbff]">
                  <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-[#245ce5]">
                    {item.applicationNo}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${catMeta.cls}`}>
                      {catMeta.label}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-[#4f5368]">{item.storeName || '总部'}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-medium text-[#191b2e]">{item.applicantName}</td>
                  <td className="max-w-[180px] truncate px-3 py-2 font-medium text-[#191b2e]" title={item.title}>
                    {item.title}
                  </td>
                  <td className="max-w-[220px] truncate px-3 py-2 text-[#647189]" title={item.reason}>
                    {item.reason}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono tabular-nums text-[#191b2e]">
                    {item.category === 'ATTENDANCE' ? (
                      <span>
                        {item.leaveCategory ? `${LEAVE_LABELS[item.leaveCategory] || item.leaveCategory} · ` : ''}
                        {item.durationHours} 小时
                      </span>
                    ) : (
                      <span className="font-semibold">¥{item.amount}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono tabular-nums text-[#a43e42]">
                    {item.category === 'ATTENDANCE' && Number(item.deductAmount) > 0 ? `¥${item.deductAmount}` : '—'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[#647189]">
                    {item.createdAt.slice(0, 16).replace('T', ' ')}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${stMeta.cls}`}>
                      {stMeta.label}
                    </span>
                    {item.approverName && (
                      <span className="ml-1.5 text-[10.5px] text-[#8b8fa3]">{item.approverName}</span>
                    )}
                  </td>
                  <td className="mw-qft-sticky-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setDetailTab('info');
                          setDetailItem(item);
                        }}
                        className="mw-qft-btn-view"
                      >
                        查看
                      </button>
                      {item.status === 'PENDING' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setDecideTarget({ item, decision: 'APPROVE' });
                              setDecideComment('同意通过');
                              setDecideDeduct(item.deductAmount);
                            }}
                            className="mw-qft-btn-more inline-flex items-center gap-0.5"
                          >
                            <Check className="h-3 w-3" /> 通过
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDecideTarget({ item, decision: 'REJECT' });
                              setDecideComment('情况需补充说明，暂予驳回');
                              setDecideDeduct(item.deductAmount);
                            }}
                            className="inline-flex items-center gap-0.5 rounded-[4px] border border-[#f3c9cb] bg-[#fff6f5] px-2 py-0.5 text-[11.5px] text-[#a43e42] hover:bg-[#fee2e2]"
                          >
                            <X className="h-3 w-3" /> 驳回
                          </button>
                          {item.applicantMemberId === profile?.memberId && (
                            <button
                              type="button"
                              onClick={() => void handleWithdraw(item)}
                              className="mw-qft-btn-view inline-flex items-center gap-0.5"
                            >
                              <Undo2 className="h-3 w-3" /> 撤回
                            </button>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        className="inline-flex items-center gap-0.5 rounded-[4px] border border-[#f3c9cb] bg-[#fff6f5] px-2 py-0.5 text-[11.5px] text-[#a43e42] hover:bg-[#fee2e2]"
                      >
                        <Trash2 className="h-3 w-3" /> 删除
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <QftPagination
        page={page}
        pageSize={pageSize}
        total={filteredItems.length}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
        leftSummary={
          <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#526077] tabular-nums">
            <span>待审批 <strong className="text-[#9a5b10]">{summary?.pendingCount ?? 0}</strong> 项</span>
            <span>本月请假 <strong className="text-[#245ce5]">{summary?.monthLeaveHours ?? 0}</strong> 小时</span>
            <span className="font-mono">报销 <strong className="text-[#191b2e]">¥{summary?.monthReimburseAmount ?? '0.00'}</strong></span>
            <span className="font-mono">采购 <strong className="text-[#5b3cc4]">¥{summary?.monthPurchaseAmount ?? '0.00'}</strong></span>
          </div>
        }
      />

      {/* Create Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <form onSubmit={(e) => void handleCreateSubmit(e)} className="max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-[20px] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#f0f4f9] pb-2.5">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">发起员工行政申请</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="rounded p-1 text-[#8b8fa3] hover:bg-[#f3f6fa]">
                <X className="h-4 w-4" />
              </button>
            </div>
            {formErr && <div className="rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{formErr}</div>}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12px] text-[#526077]">申请大类</label>
                <MwSelect
                  size="md"
                  value={form.category}
                  onChange={(e) => {
                    const cat = e.target.value as typeof form.category;
                    setForm({ ...form, category: cat, subType: cat === 'ATTENDANCE' ? 'LEAVE' : 'GENERAL' });
                  }}
                  className="mt-1 w-full"
                >
                  <option value="ATTENDANCE">考勤申请（请假/补卡/加班）</option>
                  <option value="REIMBURSE">报销申请</option>
                  <option value="PURCHASE">采购申请</option>
                  <option value="OTHER">其他申请</option>
                </MwSelect>
              </div>
              {form.category === 'ATTENDANCE' ? (
                <div>
                  <label className="text-[12px] text-[#526077]">考勤子类</label>
                  <MwSelect
                    size="md"
                    value={form.subType}
                    onChange={(e) => setForm({ ...form, subType: e.target.value })}
                    className="mt-1 w-full"
                  >
                    <option value="LEAVE">员工请假</option>
                    <option value="MAKEUP_CLOCK">缺卡补卡</option>
                    <option value="OVERTIME">加班申报</option>
                    <option value="COMP_OFF">调休申请</option>
                  </MwSelect>
                </div>
              ) : (
                <div>
                  <label className="text-[12px] text-[#526077]">申请金额 (元)</label>
                  <input
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]"
                  />
                </div>
              )}
            </div>

            {form.category === 'ATTENDANCE' && form.subType === 'LEAVE' && (
              <div className="grid grid-cols-3 gap-2 rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-3">
                <div>
                  <label className="text-[11px] text-[#526077]">请假性质</label>
                  <MwSelect
                    size="sm"
                    value={form.leaveCategory}
                    onChange={(e) => setForm({ ...form, leaveCategory: e.target.value as typeof form.leaveCategory })}
                    className="mt-1 w-full"
                  >
                    <option value="PERSONAL">事假</option>
                    <option value="SICK">病假</option>
                    <option value="ANNUAL">年假</option>
                    <option value="COMP">调休</option>
                    <option value="MARRIAGE_MATERNITY">婚产丧假</option>
                  </MwSelect>
                </div>
                <div>
                  <label className="text-[11px] text-[#526077]">请假时长 (小时)</label>
                  <input
                    value={form.durationHours}
                    onChange={(e) => setForm({ ...form, durationHours: e.target.value })}
                    className="mt-1 h-[32px] w-full rounded-[8px] border border-[#dce4ec] px-2 text-[12px]"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#526077]">拟定性扣款 (元)</label>
                  <input
                    value={form.deductAmount}
                    onChange={(e) => setForm({ ...form, deductAmount: e.target.value })}
                    className="mt-1 h-[32px] w-full rounded-[8px] border border-[#dce4ec] px-2 text-[12px]"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="text-[12px] text-[#526077]">申请标题</label>
              <input
                required
                placeholder="如：张江门店配钥匙及保洁耗材采购报销"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]"
              />
            </div>

            <div>
              <label className="text-[12px] text-[#526077]">详细原因与说明</label>
              <textarea
                required
                rows={3}
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                className="mt-1 w-full rounded-[8px] border border-[#dce4ec] p-2.5 text-[12px]"
              />
            </div>

            {(form.category === 'REIMBURSE' || form.category === 'PURCHASE') && (
              <div className="space-y-2 rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-3">
                <div className="flex items-center justify-between text-[11.5px] font-medium text-[#191b2e]">
                  <span>报销 / 采购明细行（汇总金额自动覆写申请总额）</span>
                  <button
                    type="button"
                    onClick={() => setDetailRows([...detailRows, { itemName: '', qty: '1', unitPrice: '0.00', remark: '' }])}
                    className="text-[#245ce5] hover:underline"
                  >
                    + 加一行
                  </button>
                </div>
                {detailRows.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 text-[11.5px]">
                    <input
                      placeholder="品名/费用项目"
                      value={row.itemName}
                      onChange={(e) => {
                        const next = [...detailRows];
                        next[idx] = { ...next[idx]!, itemName: e.target.value };
                        setDetailRows(next);
                      }}
                      className="col-span-5 h-[30px] rounded border border-[#dce4ec] px-2"
                    />
                    <input
                      placeholder="数量"
                      value={row.qty}
                      onChange={(e) => {
                        const next = [...detailRows];
                        next[idx] = { ...next[idx]!, qty: e.target.value };
                        setDetailRows(next);
                      }}
                      className="col-span-2 h-[30px] rounded border border-[#dce4ec] px-2"
                    />
                    <input
                      placeholder="单价"
                      value={row.unitPrice}
                      onChange={(e) => {
                        const next = [...detailRows];
                        next[idx] = { ...next[idx]!, unitPrice: e.target.value };
                        setDetailRows(next);
                      }}
                      className="col-span-3 h-[30px] rounded border border-[#dce4ec] px-2"
                    />
                    <button
                      type="button"
                      onClick={() => setDetailRows(detailRows.filter((_, i) => i !== idx))}
                      className="col-span-2 rounded border border-[#dce4ec] bg-white text-[#a43e42]"
                    >
                      删
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">
                取消
              </button>
              <button type="submit" disabled={creating} className="mw-btn-primary px-4 py-2 text-[12px] font-medium">
                {creating ? '提交中...' : '提交审批'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Decide Modal */}
      {decideTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <form onSubmit={(e) => void handleDecideSubmit(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
            <h3 className="text-[15px] font-semibold text-[#191b2e]">
              {decideTarget.decision === 'APPROVE' ? '审批通过申请单' : '驳回申请单'} — {decideTarget.item.applicationNo}
            </h3>
            {decideTarget.item.category === 'ATTENDANCE' && decideTarget.item.subType === 'LEAVE' && (
              <div>
                <label className="text-[12px] text-[#526077]">最终核定请假扣款金额 (元，将同步考勤薪资核扣)</label>
                <input
                  value={decideDeduct}
                  onChange={(e) => setDecideDeduct(e.target.value)}
                  className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]"
                />
              </div>
            )}
            <div>
              <label className="text-[12px] text-[#526077]">审批批注</label>
              <textarea
                rows={3}
                value={decideComment}
                onChange={(e) => setDecideComment(e.target.value)}
                className="mt-1 w-full rounded-[8px] border border-[#dce4ec] p-2.5 text-[12px]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDecideTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">
                取消
              </button>
              <button
                type="submit"
                className={`rounded-[10px] px-4 py-2 text-[12px] font-medium text-white ${
                  decideTarget.decision === 'APPROVE' ? 'bg-[#216c54]' : 'bg-[#a43e42]'
                }`}
              >
                确认提交
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Centered 2-Tab Application Detail Modal */}
      <QftDetailModal
        open={Boolean(detailItem)}
        title={`申请单详情 · ${detailItem?.applicationNo || ''}`}
        subtitle={`${detailItem?.title || ''} · ${detailItem?.applicantName || ''}（${detailItem?.storeName || '总部'}）`}
        badges={
          detailItem
            ? [
                {
                  label: (CATEGORY_META[detailItem.category] || CATEGORY_META.OTHER).label,
                  className: `inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${(CATEGORY_META[detailItem.category] || CATEGORY_META.OTHER).cls}`,
                },
                {
                  label: (STATUS_BADGES[detailItem.status] || STATUS_BADGES.PENDING).label,
                  className: `inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${(STATUS_BADGES[detailItem.status] || STATUS_BADGES.PENDING).cls}`,
                },
              ]
            : []
        }
        headerActions={
          detailItem && (
            <>
              {detailItem.status === 'PENDING' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setDecideTarget({ item: detailItem, decision: 'APPROVE' });
                      setDecideComment('同意通过');
                      setDecideDeduct(detailItem.deductAmount);
                    }}
                    className="mw-btn-primary px-3 py-1.5 text-[12px] font-medium"
                  >
                    审批通过
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDecideTarget({ item: detailItem, decision: 'REJECT' });
                      setDecideComment('情况需补充说明，暂予驳回');
                      setDecideDeduct(detailItem.deductAmount);
                    }}
                    className="rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-1.5 text-[12px] text-[#a43e42]"
                  >
                    驳回申请
                  </button>
                  {detailItem.applicantMemberId === profile?.memberId && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailItem;
                        setDetailItem(null);
                        void handleWithdraw(target);
                      }}
                      className="mw-btn-secondary px-3 py-1.5 text-[12px]"
                    >
                      撤回申请
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => setDeleteTarget(detailItem)}
                className="rounded-[8px] border border-[#f3c9cb] bg-white px-3 py-1.5 text-[12px] text-[#a43e42]"
              >
                删除申请
              </button>
            </>
          )
        }
        tabs={[
          { key: 'info', label: '申请详情与明细' },
          { key: 'steps', label: '审批流轨迹', count: detailItem?.stepLogs?.length ?? 0 },
        ]}
        activeTab={detailTab}
        onTabChange={(k) => setDetailTab(k as typeof detailTab)}
        onClose={() => setDetailItem(null)}
      >
        {detailItem && detailTab === 'info' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-4 text-[12.5px]">
              <div>
                <span className="text-[#647189]">申请标题：</span>
                <strong className="text-[#191b2e]">{detailItem.title}</strong>
              </div>
              <div>
                <span className="text-[#647189]">申请人 / 门店：</span>
                <span className="text-[#191b2e]">{detailItem.applicantName}（{detailItem.storeName || '总部'}）</span>
              </div>
              <div>
                <span className="text-[#647189]">时长 / 金额：</span>
                <span className="font-mono font-semibold text-[#191b2e]">
                  {detailItem.category === 'ATTENDANCE'
                    ? `${detailItem.leaveCategory ? `${LEAVE_LABELS[detailItem.leaveCategory] || detailItem.leaveCategory} · ` : ''}${detailItem.durationHours} 小时`
                    : `¥${detailItem.amount}`}
                </span>
              </div>
              <div>
                <span className="text-[#647189]">定性扣款：</span>
                <span className="font-mono text-[#a43e42]">
                  {detailItem.category === 'ATTENDANCE' && Number(detailItem.deductAmount) > 0 ? `¥${detailItem.deductAmount}` : '—'}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-[#647189]">事由说明：</span>
                <span className="text-[#334155]">{detailItem.reason}</span>
              </div>
            </div>
            {detailItem.detailItems?.length > 0 && (
              <table className="mw-qft-table">
                <thead>
                  <tr>
                    <th>物品 / 费用项目</th>
                    <th>数量</th>
                    <th>单价</th>
                    <th>小计</th>
                    <th>备注</th>
                  </tr>
                </thead>
                <tbody>
                  {detailItem.detailItems.map((d, i) => (
                    <tr key={i}>
                      <td className="font-medium text-[#191b2e]">{d.itemName}</td>
                      <td className="font-mono">{d.qty}</td>
                      <td className="font-mono">¥{d.unitPrice}</td>
                      <td className="font-mono font-semibold text-[#191b2e]">¥{d.subtotal}</td>
                      <td className="text-[#647189]">{d.remark || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
        {detailItem && detailTab === 'steps' && (
          <div className="space-y-2 text-[12px]">
            {(detailItem.stepLogs || []).length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#dce4ec] p-6 text-center text-[#8b8fa3]">
                暂无审批流转日志
              </div>
            ) : (
              (detailItem.stepLogs || []).map((log, i) => (
                <div key={i} className="rounded-lg border border-[#e2e8f0] bg-[#f8fafc] px-3.5 py-2.5">
                  <div className="flex justify-between font-medium text-[#191b2e]">
                    <span>{log.actorName}</span>
                    <span className="font-mono text-[11px] text-[#8b8fa3]">{log.at.slice(0, 16).replace('T', ' ')}</span>
                  </div>
                  <div className="mt-1 text-[#475569]">{log.comment}</div>
                </div>
              ))
            )}
          </div>
        )}
      </QftDetailModal>

      <MwConfirmDialog
        open={Boolean(deleteTarget)}
        title="确认删除该申请单？"
        description={`将物理移除申请单「${deleteTarget?.applicationNo || ''}」，不可恢复。`}
        confirmText="确认删除"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await apiRequest(`/api/v1/approvals/applications/${deleteTarget.id}`, { method: 'DELETE' });
          setDeleteTarget(null);
          onNotify('已删除申请单');
          await refreshApps();
        }}
      />
    </div>
  );
}
