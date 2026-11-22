'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus, UserMinus, Users, Wallet } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';
import { DATA_RANGE_LABELS, FLOW_STAGE_BADGES } from '@/lib/labels';

interface HrOverview {
  totalMembers: number;
  statusCounts: { ACTIVE: number; PROBATION: number; RESIGNED: number; TRANSFERRED: number };
  byStore: Array<{ storeName: string; activeCount: number }>;
  members: Array<{
    id: string;
    userNumber: string;
    displayName: string;
    storeId: string;
    storeName: string;
    positionName: string;
    dataRange: string;
    employmentStatus: string;
    joinedAt: string;
  }>;
}

interface PayrollRow {
  id: string;
  memberId: string;
  displayName: string;
  userNumber: string;
  storeName: string;
  positionName: string;
  salaryMonth: string;
  baseSalary: string;
  commissionPay: string;
  deductAmount: string;
  insuranceAmount: string;
  taxAmount: string;
  netPayAmount: string;
  payoutSplits: Array<{ batchNo: number; ratioPct: number; amount: string; debtDeduct: string; payDate: string }>;
  auditStatus: string;
  reviewStatus: string;
}

function HrContent() {
  const { profile } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const urlTab = searchParams.get('tab') === 'payroll' ? 'payroll' : 'staff';
  const [tab, setTab] = useState<'staff' | 'payroll'>(urlTab);
  useEffect(() => {
    setTab(urlTab);
  }, [urlTab]);

  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [resignMember, setResignMember] = useState<HrOverview['members'][number] | null>(null);
  const [successorId, setSuccessorId] = useState('');
  const [payrollModalOpen, setPayrollModalOpen] = useState(false);
  const [pForm, setPForm] = useState({
    memberId: '',
    salaryMonth: new Date().toISOString().slice(0, 7),
    baseSalary: '8000.00',
    commissionPay: '3500.00',
    deductAmount: '0.00',
    insuranceAmount: '1100.00',
    taxAmount: '320.00',
  });

  const { data: overview } = useQuery({
    queryKey: ['hr-overview', profile?.companyId],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<HrOverview>('/api/v1/hr/overview')).data,
  });

  const { data: payrolls } = useQuery({
    queryKey: ['hr-payrolls', profile?.companyId],
    enabled: Boolean(profile && tab === 'payroll'),
    queryFn: async () => (await apiRequest<PayrollRow[]>('/api/v1/hr/payrolls')).data,
  });

  const refreshHr = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['hr-overview'] }),
      queryClient.invalidateQueries({ queryKey: ['hr-payrolls'] }),
    ]);
  };

  const switchTab = (next: 'staff' | 'payroll') => {
    setTab(next);
    router.replace(`/hr?tab=${next}`);
  };

  const handleAuditPayroll = async (p: PayrollRow, stage: 'AUDIT' | 'REVIEW') => {
    await apiRequest(`/api/v1/hr/payrolls/${p.id}/audit`, {
      method: 'POST',
      body: { stage, decision: 'APPROVED' },
    });
    setStatusNotice(`已完成 ${p.displayName} ${p.salaryMonth} 薪资批次 ${stage === 'AUDIT' ? '初审' : '复核'}`);
    await refreshHr();
  };

  const handleCreatePayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = pForm.memberId || overview?.members?.[0]?.id;
    if (!targetId) return;
    const net = (
      Number(pForm.baseSalary) +
      Number(pForm.commissionPay) -
      Number(pForm.deductAmount) -
      Number(pForm.insuranceAmount) -
      Number(pForm.taxAmount)
    ).toFixed(2);
    const half = (Number(net) * 0.6).toFixed(2);
    const rem = (Number(net) - Number(half)).toFixed(2);
    await apiRequest('/api/v1/hr/payrolls', {
      method: 'POST',
      body: {
        ...pForm,
        memberId: targetId,
        payoutSplits: [
          { batchNo: 1, ratioPct: 60, amount: half, debtDeduct: '0.00', payDate: `${pForm.salaryMonth}-10` },
          { batchNo: 2, ratioPct: 40, amount: rem, debtDeduct: '0.00', payDate: `${pForm.salaryMonth}-25` },
        ],
      },
    });
    setPayrollModalOpen(false);
    setStatusNotice('已生成/更新月度多批次发薪结算单');
    await refreshHr();
  };

  const handleConfirmResign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resignMember) return;
    const succ = successorId || overview?.members.find((m) => m.id !== resignMember.id)?.id;
    if (!succ) return;
    const res = await apiRequest<{ transferredRooms: number; transferredContracts: number }>(
      `/api/v1/org/members/${resignMember.id}/resign-transfer`,
      {
        method: 'POST',
        body: { successorMemberId: succ, leaveDate: new Date().toISOString().slice(0, 10), leaveReason: '正常离职交接' },
      },
    );
    setResignMember(null);
    setStatusNotice(
      `员工 ${resignMember.displayName} 已离职封停，原子交接房源 ${res.data.transferredRooms} 间及合同 ${res.data.transferredContracts} 份`,
    );
    await refreshHr();
  };

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="mw-card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <h1 className="text-[19px] font-semibold text-[#191b2e]">人事档案与三批分段发薪中心</h1>
            <p className="mt-0.5 text-[12px] text-[#647189]">
              全房通组织人效分布、离职资产原子一键交接与薪资扣款欠款抵扣三批次审复发薪引擎
            </p>
          </div>
          {tab === 'payroll' && (
            <button type="button" onClick={() => setPayrollModalOpen(true)} className="mw-btn-primary inline-flex h-[36px] items-center gap-1.5 px-3.5 text-[13px] font-medium">
              <Plus className="h-4 w-4" />
              生成薪资批次单
            </button>
          )}
        </div>

        <div className="mw-card flex items-center justify-between p-3">
          <div className="flex rounded-[10px] border border-[#dce4ec] bg-[#f3f6fa] p-0.5 text-[12px] font-medium">
            <button
              type="button"
              onClick={() => switchTab('staff')}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 ${tab === 'staff' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077]'}`}
            >
              <Users className="h-3.5 w-3.5" /> 人事档案管理
            </button>
            <button
              type="button"
              onClick={() => switchTab('payroll')}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 ${tab === 'payroll' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077]'}`}
            >
              <Wallet className="h-3.5 w-3.5" /> 薪资分段结算
            </button>
          </div>

          <div className="flex gap-3 text-[12px] text-[#4f5368]">
            <span>在职 <strong>{overview?.statusCounts.ACTIVE ?? 0}</strong></span>
            <span>试用 <strong>{overview?.statusCounts.PROBATION ?? 0}</strong></span>
            <span>已离职 <strong>{overview?.statusCounts.RESIGNED ?? 0}</strong></span>
          </div>
        </div>

        {statusNotice && <div className="rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">{statusNotice}</div>}

        {tab === 'staff' && (
          <div className="mw-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                <tr>
                  <th className="px-3 py-2.5">工号 / 姓名</th>
                  <th className="px-3 py-2.5">门店 / 职位</th>
                  <th className="px-3 py-2.5">房态数据域</th>
                  <th className="px-3 py-2.5">入职日 / 状态</th>
                  <th className="px-3 py-2.5">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3f6fa]">
                {overview?.members.map((m) => (
                  <tr key={m.id} className="hover:bg-[#f8fbff]">
                    <td className="whitespace-nowrap px-3 py-2.5 font-medium text-[#191b2e]">
                      {m.displayName} <span className="font-mono text-[11px] text-[#8b8fa3]">({m.userNumber})</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[#4f5368]">
                      {m.storeName} · {m.positionName}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span className="rounded-full bg-[#e4eeff] px-2.5 py-0.5 text-[11px] font-medium text-[#185bb1]">
                        {DATA_RANGE_LABELS[m.dataRange] || m.dataRange}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[#647189]">
                      {m.joinedAt} · {m.employmentStatus === 'ACTIVE' ? '在职' : '已离职'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {m.employmentStatus === 'ACTIVE' && m.id !== profile?.memberId && (
                        <button type="button" onClick={() => setResignMember(m)} className="inline-flex items-center gap-1 rounded border border-[#f3c9cb] bg-[#fff6f5] px-2 py-1 text-[11px] text-[#a43e42]">
                          <UserMinus className="h-3 w-3" /> 离职资产交接
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'payroll' && (
          <div className="space-y-3">
            {payrolls?.map((p) => {
              const aBadge = FLOW_STAGE_BADGES[p.auditStatus] || FLOW_STAGE_BADGES.PENDING;
              const rBadge = FLOW_STAGE_BADGES[p.reviewStatus] || FLOW_STAGE_BADGES.PENDING;
              return (
                <div key={p.id} className="mw-card space-y-3 p-4 text-[12px]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="font-mono font-semibold text-[#245ce5]">{p.salaryMonth}</span> ·{' '}
                      <span className="text-[14px] font-semibold text-[#191b2e]">{p.displayName}</span> ({p.storeName} · {p.positionName})
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={aBadge.className}>初审: {aBadge.label}</span>
                      <span className={rBadge.className}>复核: {rBadge.label}</span>
                      {p.auditStatus === 'PENDING' && (
                        <button type="button" onClick={() => void handleAuditPayroll(p, 'AUDIT')} className="mw-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]">
                          <Check className="h-3 w-3" /> 薪资初审通过
                        </button>
                      )}
                      {p.auditStatus === 'APPROVED' && p.reviewStatus === 'PENDING' && (
                        <button type="button" onClick={() => void handleAuditPayroll(p, 'REVIEW')} className="mw-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]">
                          <Check className="h-3 w-3" /> 薪资终局复核
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-3 font-mono md:grid-cols-6">
                    <div>底薪: ¥{p.baseSalary}</div>
                    <div>提成: ¥{p.commissionPay}</div>
                    <div>扣款: -¥{p.deductAmount}</div>
                    <div>社保: -¥{p.insuranceAmount}</div>
                    <div>个税: -¥{p.taxAmount}</div>
                    <div className="font-semibold text-[#245ce5]">实发: ¥{p.netPayAmount}</div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {Array.isArray(p.payoutSplits) &&
                      p.payoutSplits.map((sp) => (
                        <span key={sp.batchNo} className="rounded-lg border border-[#dce4ec] bg-white px-2.5 py-1 text-[11px] text-[#4f5368]">
                          第 {sp.batchNo} 批 ({sp.ratioPct}% · {sp.payDate})：<strong className="font-mono text-[#191b2e]">¥{sp.amount}</strong>
                          {Number(sp.debtDeduct) > 0 && <span className="ml-1 text-[#a43e42]">(扣欠款 ¥{sp.debtDeduct})</span>}
                        </span>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Modals */}
        {resignMember && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleConfirmResign(e)} className="w-full max-w-md space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">离职资产交接 — {resignMember.displayName}</h3>
              <select value={successorId || overview?.members.find((m) => m.id !== resignMember.id)?.id || ''} onChange={(e) => setSuccessorId(e.target.value)} className="h-[38px] w-full rounded border border-[#dce4ec] px-2.5 text-[13px]">
                {overview?.members.filter((m) => m.id !== resignMember.id && m.employmentStatus === 'ACTIVE').map((m) => (
                  <option key={m.id} value={m.id}>{m.displayName} ({m.storeName})</option>
                ))}
              </select>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setResignMember(null)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
                <button type="submit" className="rounded-[8px] bg-[#a43e42] px-4 py-2 text-[12px] font-medium text-white">确认离职交接</button>
              </div>
            </form>
          </div>
        )}

        {payrollModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreatePayroll(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">生成月度两段/三段式薪资单</h3>
              <div className="grid grid-cols-2 gap-2">
                <select value={pForm.memberId || overview?.members?.[0]?.id || ''} onChange={(e) => setPForm({ ...pForm, memberId: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 text-[12px]">
                  {overview?.members.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
                </select>
                <input required value={pForm.salaryMonth} onChange={(e) => setPForm({ ...pForm, salaryMonth: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="基本工资" value={pForm.baseSalary} onChange={(e) => setPForm({ ...pForm, baseSalary: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
                <input required placeholder="业绩提成" value={pForm.commissionPay} onChange={(e) => setPForm({ ...pForm, commissionPay: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPayrollModalOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px]">保存并计算分批</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function HrPage() {
  return (
    <Suspense fallback={<div className="mw-workspace-bg min-h-screen p-8 text-sm text-[#647189]">正在加载人事薪资中心...</div>}>
      <HrContent />
    </Suspense>
  );
}
