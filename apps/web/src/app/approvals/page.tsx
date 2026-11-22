'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';

interface ApprovalRow {
  id: string;
  approvalNo: string;
  bizScene: string;
  bizEntityType: string;
  bizEntityId: string;
  auditStatus: string;
  currentStepNo: number;
  payloadSnapshot: Record<string, unknown>;
  submittedAt: string;
  version: number;
}

export default function ApprovalsPage() {
  const { profile, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>('PENDING');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const queryStr = statusFilter ? `?auditStatus=${statusFilter}` : '';
  const { data: approvals, isLoading } = useQuery({
    queryKey: ['approvals', profile?.companyId, statusFilter],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<ApprovalRow[]>(`/api/v1/approvals${queryStr}`)).data,
  });

  const handleDecision = async (a: ApprovalRow, decision: 'APPROVE' | 'REJECT') => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/approvals/${a.id}/decision`, {
        method: 'POST',
        withIdempotency: true,
        body: {
          decision,
          comment: decision === 'APPROVE' ? '审批通过' : '驳回修改',
          version: a.version,
        },
      });
      await queryClient.invalidateQueries({ queryKey: ['approvals'] });
      await queryClient.invalidateQueries({ queryKey: ['contracts'] });
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">统一业务审批中心 (13 场景单状态机引擎)</h1>
            <p className="text-sm text-slate-500">合流原 10 类业务审批、储备房源审核与报修入账审批，通过后自动联动变更合同/房源状态</p>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="PENDING">待我审批 (PENDING)</option>
            <option value="APPROVED">已通过 (APPROVED)</option>
            <option value="REJECTED">已驳回 (REJECTED)</option>
            <option value="">全部状态</option>
          </select>
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        <div className="space-y-3">
          {isLoading && <div className="text-sm text-slate-400">加载审批列表...</div>}
          {!isLoading && (!approvals || approvals.length === 0) && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              当前筛选条件下暂无审批单
            </div>
          )}
          {approvals?.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-indigo-700">{a.approvalNo}</span>
                  <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                    {a.bizScene}
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{a.auditStatus}</span>
                </div>
                <pre className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700">
                  {JSON.stringify(a.payloadSnapshot)}
                </pre>
                <div className="text-xs text-slate-400">提交时间：{a.submittedAt.slice(0, 19).replace('T', ' ')}</div>
              </div>

              {a.auditStatus === 'PENDING' && hasPermission(AUTH_CODES.APPROVAL_BUSINESS_DECIDE) && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDecision(a, 'REJECT')}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100"
                  >
                    <X className="h-3.5 w-3.5" />
                    驳回
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDecision(a, 'APPROVE')}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    审批通过
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
