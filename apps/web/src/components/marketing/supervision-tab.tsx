'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Landmark, Plus, Search, Send, Trash2, Unlock, X } from 'lucide-react';
import { apiDownloadFile, apiRequest } from '@/lib/api';
import { normalizeMoneyInput } from '@/lib/format';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';

interface SupervisionRow {
  id: string;
  supervisionNo: string;
  cityName: string;
  regulatorName: string;
  bankName: string;
  escrowAccountMasked: string;
  contractNo: string | null;
  roomAddress: string;
  tenantName: string;
  supervisedAmount: string;
  releasedAmount: string;
  pendingAmount: string;
  reportStatus: 'PENDING_REPORT' | 'REPORTED' | 'SUPERVISING' | 'RELEASED' | 'EXCEPTION';
  reportedAt: string | null;
  lastReceiptNo: string | null;
  remark: string | null;
}

interface SupervisionPayload {
  summary: {
    totalCount: number;
    pendingReportCount: number;
    supervisingCount: number;
    releasedCount: number;
    totalSupervisedAmount: string;
    totalReleasedAmount: string;
    totalPendingAmount: string;
  };
  items: SupervisionRow[];
}

const REPORT_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  PENDING_REPORT: { label: '待报送监管', cls: 'bg-[#fff7ea] text-[#9a5b10]' },
  REPORTED: { label: '已报送待确认', cls: 'bg-[#e4eeff] text-[#245ce5]' },
  SUPERVISING: { label: '资金监管中', cls: 'bg-[#e4eeff] text-[#245ce5]' },
  RELEASED: { label: '已全额解冻', cls: 'bg-[#edf9f2] text-[#17784d]' },
  EXCEPTION: { label: '报送异常', cls: 'bg-[#fff1f0] text-[#a43e42]' },
};

export function MarketingSupervisionTab({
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
    cityName: '上海市',
    regulatorName: '上海市住房租赁监管平台(沙箱)',
    bankName: '中国建设银行上海张江支行',
    escrowAccountMasked: '6227 **** **** 3810',
    contractNo: '',
    roomAddress: '',
    tenantName: '',
    supervisedAmount: '5000.00',
    remark: '',
  });
  const [releaseTarget, setReleaseTarget] = useState<SupervisionRow | null>(null);
  const [releaseAmount, setReleaseAmount] = useState('');
  const [releaseRemark, setReleaseRemark] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<SupervisionRow | null>(null);
  const [busy, setBusy] = useState(false);

  const qs = new URLSearchParams();
  if (statusFilter) qs.set('reportStatus', statusFilter);
  if (keyword.trim()) qs.set('keyword', keyword.trim());

  const { data } = useQuery({
    queryKey: ['marketing-supervisions', profile?.companyId, statusFilter, keyword],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<SupervisionPayload>(`/api/v1/marketing/supervisions?${qs.toString()}`)).data,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['marketing-supervisions'] });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    setBusy(true);
    try {
      await apiRequest('/api/v1/marketing/supervisions', {
        method: 'POST',
        body: {
          ...form,
          contractNo: form.contractNo.trim() || null,
          remark: form.remark.trim() || null,
          supervisedAmount: normalizeMoneyInput(form.supervisedAmount, '5000.00'),
        },
      });
      setCreateOpen(false);
      onNotify('已创建资金监管备案台账');
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '创建监管台账失败');
    } finally {
      setBusy(false);
    }
  };

  const handleReport = async (row: SupervisionRow) => {
    onError(null);
    try {
      const res = await apiRequest<{ lastReceiptNo: string }>(`/api/v1/marketing/supervisions/${row.id}/report`, {
        method: 'POST',
        body: { remark: '已向地方住建监管专户沙箱报送合同资金备案' },
      });
      onNotify(`监管报送成功：回执编号 ${res.data.lastReceiptNo}`);
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '报送失败');
    }
  };

  const handleRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!releaseTarget) return;
    onError(null);
    setBusy(true);
    try {
      await apiRequest(`/api/v1/marketing/supervisions/${releaseTarget.id}/release`, {
        method: 'POST',
        body: {
          releaseAmount: normalizeMoneyInput(releaseAmount, releaseTarget.pendingAmount),
          remark: releaseRemark.trim() || '履约解冻划转企业账户',
        },
      });
      onNotify(`已解冻释放资金 ¥${normalizeMoneyInput(releaseAmount, releaseTarget.pendingAmount)}`);
      setReleaseTarget(null);
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '解冻释放失败');
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const fname = await apiDownloadFile(`/api/v1/marketing/supervisions/export?${qs.toString()}`, `资金监管台账_${today}.xlsx`);
    onNotify(`已导出 Excel：${fname}`);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">累计监管总额</div>
          <div className="mt-1 text-[20px] font-bold text-[#191b2e] tabular-nums">
            ¥{data?.summary.totalSupervisedAmount ?? '0.00'}
          </div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">当前在管冻结余额</div>
          <div className="mt-1 text-[20px] font-bold text-[#245ce5] tabular-nums">
            ¥{data?.summary.totalPendingAmount ?? '0.00'}
          </div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">累计已解冻释放</div>
          <div className="mt-1 text-[20px] font-bold text-[#17784d] tabular-nums">
            ¥{data?.summary.totalReleasedAmount ?? '0.00'}
          </div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">待报送 / 监管中</div>
          <div className="mt-1 text-[20px] font-bold text-[#9a5b10] tabular-nums">
            {data?.summary.pendingReportCount ?? 0} / {data?.summary.supervisingCount ?? 0}
          </div>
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
                placeholder="搜监管单号 / 房源 / 租客 / 合同号"
                className="mw-input w-56 pl-8 text-[12px]"
              />
            </div>
            <MwSelect
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { value: '', label: '全部监管状态' },
                { value: 'PENDING_REPORT', label: '待报送监管' },
                { value: 'SUPERVISING', label: '资金监管中' },
                { value: 'RELEASED', label: '已全额解冻' },
              ]}
              className="w-36"
            />
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={handleExport} className="mw-btn mw-btn-outline text-[12px]">
              <Download className="h-3.5 w-3.5" /> 导出台账
            </button>
            <button type="button" onClick={() => setCreateOpen(true)} className="mw-btn mw-btn-primary text-[12px]">
              <Plus className="h-3.5 w-3.5" /> 新增监管备案
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="mw-table">
            <thead>
              <tr>
                <th>监管单号 / 城市</th>
                <th>监管平台与托管银行</th>
                <th>房源 / 合同 / 租客</th>
                <th className="text-right">监管总额</th>
                <th className="text-right">已解冻 / 在管余额</th>
                <th>状态 / 回执编号</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {(data?.items || []).map((s) => {
                const st = REPORT_STATUS_MAP[s.reportStatus] ?? REPORT_STATUS_MAP.PENDING_REPORT;
                return (
                  <tr key={s.id}>
                    <td>
                      <div className="font-mono text-[12px] font-semibold text-[#191b2e]">{s.supervisionNo}</div>
                      <div className="text-[11px] text-[#7a8699]">{s.cityName}</div>
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#191b2e]">
                        <Landmark className="h-3.5 w-3.5 text-[#245ce5]" /> {s.regulatorName}
                      </div>
                      <div className="text-[11px] text-[#647189]">
                        {s.bankName} · {s.escrowAccountMasked}
                      </div>
                    </td>
                    <td>
                      <div className="text-[12px] font-medium text-[#191b2e]">{s.roomAddress}</div>
                      <div className="text-[11px] text-[#647189]">
                        {s.tenantName} {s.contractNo ? `· 合同 ${s.contractNo}` : ''}
                      </div>
                    </td>
                    <td className="text-right font-semibold text-[#191b2e] tabular-nums">¥{s.supervisedAmount}</td>
                    <td className="text-right tabular-nums text-[12px]">
                      <div className="text-[#17784d]">已解冻 ¥{s.releasedAmount}</div>
                      <div className="text-[#245ce5]">余 ¥{s.pendingAmount}</div>
                    </td>
                    <td>
                      <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${st.cls}`}>
                        {st.label}
                      </span>
                      {s.lastReceiptNo && <div className="mt-0.5 font-mono text-[11px] text-[#7a8699]">{s.lastReceiptNo}</div>}
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1">
                        {s.reportStatus === 'PENDING_REPORT' && (
                          <button
                            type="button"
                            onClick={() => handleReport(s)}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[#245ce5] hover:bg-[#eff4ff]"
                          >
                            <Send className="h-3.5 w-3.5" /> 报送监管
                          </button>
                        )}
                        {s.reportStatus === 'SUPERVISING' && (
                          <button
                            type="button"
                            onClick={() => {
                              setReleaseTarget(s);
                              setReleaseAmount(s.pendingAmount);
                              setReleaseRemark('');
                            }}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[#17784d] hover:bg-[#edf9f2]"
                          >
                            <Unlock className="h-3.5 w-3.5" /> 解冻划转
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(s)}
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
              <h3 className="text-[15px] font-semibold text-[#191b2e]">新建住建资金监管备案</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-[#7a8699]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-[12px]">
              <div>
                <label className="mb-1 block font-medium text-[#526077]">城市 *</label>
                <input
                  required
                  value={form.cityName}
                  onChange={(e) => setForm((p) => ({ ...p, cityName: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">关联合同编号</label>
                <input
                  value={form.contractNo}
                  onChange={(e) => setForm((p) => ({ ...p, contractNo: e.target.value }))}
                  placeholder="ZK-2026-0001"
                  className="mw-input w-full"
                />
              </div>
              <div className="col-span-2">
                <label className="mb-1 block font-medium text-[#526077]">地方监管平台 *</label>
                <input
                  required
                  value={form.regulatorName}
                  onChange={(e) => setForm((p) => ({ ...p, regulatorName: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">存管银行 *</label>
                <input
                  required
                  value={form.bankName}
                  onChange={(e) => setForm((p) => ({ ...p, bankName: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">监管专户(脱敏) *</label>
                <input
                  required
                  value={form.escrowAccountMasked}
                  onChange={(e) => setForm((p) => ({ ...p, escrowAccountMasked: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div className="col-span-2">
                <label className="mb-1 block font-medium text-[#526077]">监管房源地址 *</label>
                <input
                  required
                  value={form.roomAddress}
                  onChange={(e) => setForm((p) => ({ ...p, roomAddress: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">承租人姓名 *</label>
                <input
                  required
                  value={form.tenantName}
                  onChange={(e) => setForm((p) => ({ ...p, tenantName: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">纳入监管金额(元) *</label>
                <input
                  required
                  value={form.supervisedAmount}
                  onChange={(e) => setForm((p) => ({ ...p, supervisedAmount: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="mw-btn mw-btn-outline text-[12px]">
                取消
              </button>
              <button type="submit" disabled={busy} className="mw-btn mw-btn-primary text-[12px]">
                {busy ? '提交中...' : '保存监管台账'}
              </button>
            </div>
          </form>
        </div>
      )}

      {releaseTarget && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-[#191b2e]/40 p-4" onClick={() => setReleaseTarget(null)}>
          <form
            onSubmit={handleRelease}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-[16px] bg-white p-5 shadow-2xl"
          >
            <h3 className="text-[15px] font-semibold text-[#191b2e]">解冻监管资金 · {releaseTarget.supervisionNo}</h3>
            <p className="text-[12px] text-[#526077]">
              当前剩余在管金额：<strong>¥{releaseTarget.pendingAmount}</strong>（累计解冻不可超过监管总额）。
            </p>
            <div className="space-y-2.5 text-[12px]">
              <div>
                <label className="mb-1 block font-medium text-[#526077]">本次解冻金额(元) *</label>
                <input
                  required
                  value={releaseAmount}
                  onChange={(e) => setReleaseAmount(e.target.value)}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">解冻事由</label>
                <input
                  value={releaseRemark}
                  onChange={(e) => setReleaseRemark(e.target.value)}
                  placeholder="月度租金按期解冻 / 退房清算完毕"
                  className="mw-input w-full"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setReleaseTarget(null)} className="mw-btn mw-btn-outline text-[12px]">
                取消
              </button>
              <button type="submit" disabled={busy} className="mw-btn mw-btn-primary text-[12px]">
                {busy ? '划转中...' : '确认解冻'}
              </button>
            </div>
          </form>
        </div>
      )}

      <MwConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除资金监管台账"
        description={`确认删除监管单 ${deleteTarget?.supervisionNo ?? ''}（${deleteTarget?.roomAddress ?? ''}）？`}
        confirmText="确认删除"
        tone="danger"
        loading={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setBusy(true);
          try {
            await apiRequest(`/api/v1/marketing/supervisions/${deleteTarget.id}`, { method: 'DELETE' });
            onNotify(`已删除监管台账 ${deleteTarget.supervisionNo}`);
            setDeleteTarget(null);
            await refresh();
          } catch (err) {
            onError(err instanceof Error ? err.message : '删除失败');
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
