'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';
import {
  APPROVAL_SCENE_LABELS,
  APPROVAL_STATUS_BADGES,
  SNAPSHOT_KEY_LABELS,
} from '@/lib/labels';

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
  const [sceneFilter, setSceneFilter] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const params = new URLSearchParams({ pageSize: '50' });
  if (statusFilter) params.set('auditStatus', statusFilter);
  if (sceneFilter) params.set('bizScene', sceneFilter);

  const { data: approvals, isLoading } = useQuery({
    queryKey: ['approvals', profile?.companyId, statusFilter, sceneFilter],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<ApprovalRow[]>(`/api/v1/approvals?${params.toString()}`)).data,
  });

  const handleDecision = async (a: ApprovalRow, decision: 'APPROVE' | 'REJECT') => {
    setErrorMsg(null);
    setStatusNotice(null);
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
      setStatusNotice(`审批单 ${a.approvalNo} 已完成${decision === 'APPROVE' ? '通过' : '驳回'}并联动关联实体状态`);
      await queryClient.invalidateQueries({ queryKey: ['approvals'] });
      await queryClient.invalidateQueries({ queryKey: ['contracts'] });
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="mw-card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <h1 className="text-[19px] font-semibold text-[#191b2e]">统一业务审批中心 (13 场景单引擎)</h1>
            <p className="mt-0.5 text-[12px] text-[#647189]">
              合流原全房通 10 大业务审批页签与储备/工单前置审核 · 审批结果实时联动变更契约状态
            </p>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-[36px] rounded-[8px] border border-[#dce4ec] bg-white px-3 text-[13px] font-medium text-[#191b2e]"
          >
            <option value="PENDING">待我审批</option>
            <option value="APPROVED">已通过</option>
            <option value="REJECTED">已驳回</option>
            <option value="">全部状态</option>
          </select>
        </div>

        {/* QFT Scene Tabs */}
        <div className="mw-card flex flex-wrap gap-1.5 p-3 text-[12px]">
          {[
            { code: '', label: '全部场景' },
            { code: 'TENANT_BEFORE_SIGN', label: '租客租前审' },
            { code: 'TENANT_AFTER_SIGN', label: '租客租后审' },
            { code: 'LANDLORD_BEFORE_SIGN', label: '房东租前审' },
            { code: 'LANDLORD_AFTER_SIGN', label: '房东租后审' },
            { code: 'TENANT_CHECKOUT', label: '租客退房审' },
            { code: 'LANDLORD_CHECKOUT', label: '房东退房审' },
            { code: 'EARNEST_REFUND', label: '定金退款审' },
            { code: 'RESERVE_HOUSING', label: '储备拿房审' },
          ].map((sc) => (
            <button
              key={sc.code}
              type="button"
              onClick={() => setSceneFilter(sc.code)}
              className={`whitespace-nowrap rounded-full border px-3 py-1 transition ${
                sceneFilter === sc.code
                  ? 'border-[#245ce5]/40 bg-[#e4eeff] font-semibold text-[#185bb1]'
                  : 'border-[#dce4ec] bg-white text-[#526077] hover:bg-[#f3f6fa]'
              }`}
            >
              {sc.label}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">
            {errorMsg}
          </div>
        )}
        {statusNotice && (
          <div className="rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">
            {statusNotice}
          </div>
        )}

        <div className="space-y-3">
          {isLoading && <div className="mw-card p-8 text-center text-[13px] text-[#8b8fa3]">正在加载审批队列...</div>}
          {!isLoading && (!approvals || approvals.length === 0) && (
            <div className="mw-card p-10 text-center text-[13px] text-[#8b8fa3]">
              当前筛选条件下暂无审批单
            </div>
          )}

          {approvals?.map((a) => {
            const statusBadge = APPROVAL_STATUS_BADGES[a.auditStatus] || APPROVAL_STATUS_BADGES.PENDING;
            const entries = Object.entries(a.payloadSnapshot || {});
            return (
              <div key={a.id} className="mw-card flex flex-wrap items-start justify-between gap-4 p-5">
                <div className="min-w-0 flex-1 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[13px] font-semibold text-[#245ce5]">{a.approvalNo}</span>
                    <span className="rounded-full border border-[#bfd6ff] bg-[#e4eeff] px-2.5 py-0.5 text-[11px] font-medium text-[#185bb1]">
                      {APPROVAL_SCENE_LABELS[a.bizScene] || a.bizScene}
                    </span>
                    <span className={statusBadge.className}>{statusBadge.label}</span>
                    <span className="text-[11px] text-[#8b8fa3] tabular-nums">
                      提交时间：{a.submittedAt.slice(0, 19).replace('T', ' ')}
                    </span>
                  </div>

                  {/* Structured responsive key-value snapshot grid (prevents horizontal overflow) */}
                  <div className="grid grid-cols-1 gap-2.5 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-3.5 sm:grid-cols-2 lg:grid-cols-3">
                    {entries.map(([k, v]) => (
                      <div key={k} className="min-w-0">
                        <div className="text-[11px] text-[#8b8fa3]">{SNAPSHOT_KEY_LABELS[k] || k}</div>
                        <div className="mt-0.5 break-words text-[13px] font-medium text-[#191b2e]">
                          {typeof v === 'string' || typeof v === 'number' ? String(v) : JSON.stringify(v)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {a.auditStatus === 'PENDING' && hasPermission(AUTH_CODES.APPROVAL_BUSINESS_DECIDE) && (
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDecision(a, 'REJECT')}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] px-3.5 py-2 text-[12px] font-medium text-[#a43e42] hover:bg-[#feeceb]"
                    >
                      <X className="h-3.5 w-3.5" />
                      驳回
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDecision(a, 'APPROVE')}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-[8px] bg-[#216c54] px-4 py-2 text-[12px] font-medium text-white hover:bg-[#195441]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      审批通过
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
