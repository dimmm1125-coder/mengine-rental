'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, CheckCircle2, RotateCcw, Settings2, X } from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { MwSelect } from '@/components/mw-select';
import { ApplicationsTab } from '@/components/approvals/applications-tab';
import { apiRequest } from '@/lib/api';
import {
  APPROVAL_SCENE_LABELS,
  APPROVAL_STATUS_BADGES,
  AUDIT_ALERT_TYPE_LABELS,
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

interface AuditAlertItem {
  id: string;
  alertType: string;
  severity: string;
  entityType: string;
  entityId: string;
  summaryText: string;
  amountInvolved: string | null;
  isAcknowledged: boolean;
  createdAt: string;
}

const QFT_10_SCENES: Array<{ code: string; label: string }> = [
  { code: '', label: '全部场景' },
  { code: 'TENANT_BEFORE_SIGN', label: '租客租前审' },
  { code: 'TENANT_AFTER_SIGN', label: '租客租后审' },
  { code: 'LANDLORD_BEFORE_SIGN', label: '房东租前审' },
  { code: 'LANDLORD_AFTER_SIGN', label: '房东租后审' },
  { code: 'TENANT_CHECKOUT', label: '租客退房审' },
  { code: 'LANDLORD_CHECKOUT', label: '房东退房审' },
  { code: 'DELIVERY_ORDER', label: '交割单审批' },
  { code: 'COUPON_GRANT', label: '代金券审批' },
  { code: 'EARNEST_REFUND', label: '定金退款审' },
  { code: 'EARNEST_REGISTER', label: '定金登记审' },
  { code: 'REPAIR_PRE_AUDIT', label: '报修前置审' },
  { code: 'REPAIR_CREDIT_POST', label: '维修入账审' },
];

const EXTRA_KEYS: Record<string, string> = {
  ...SNAPSHOT_KEY_LABELS,
  businessType: '租赁业态',
  expectedMoveIn: '预计入住日',
  assetCount: '交割核验明细',
  totalValue: '资产总估值',
  orderNo: '关联工单号',
  kind: '工单类型',
  description: '工单摘要',
  billAmount: '拟入账金额',
  direction: '收支方向',
  responsibility: '责任归属',
  refundAmount: '拟退定金金额',
  reason: '申请原因',
  couponName: '代金券名称',
  couponType: '优惠类型',
  amount: '优惠金额',
  actualCheckoutDate: '实际退房日',
  checkoutTypeCode: '退租类型',
  netRefundOrCollect: '净应退(+)/应收(-)',
};

const GATE_LABELS: Array<{ key: string; label: string }> = [
  { key: 'tenantsBefore', label: '租客签前审核' },
  { key: 'tenantsAfter', label: '租客签后复核' },
  { key: 'housingBefore', label: '房东签前审核' },
  { key: 'housingAfter', label: '房东签后复核' },
  { key: 'tenantCheckout', label: '租客退房审批' },
  { key: 'landlordCheckout', label: '房东退房审批' },
  { key: 'earnestRegister', label: '定金登记审批' },
  { key: 'earnestRefund', label: '定金退款审批' },
  { key: 'repairPreAudit', label: '工单报修前置审' },
  { key: 'repairCreditPost', label: '工单入账后置审' },
];

function ApprovalsContent() {
  const { profile, hasPermission } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const tabParam = searchParams.get('tab');
  const tab: 'business' | 'reserve' | 'applications' | 'todos' =
    tabParam === 'reserve' || tabParam === 'applications' || tabParam === 'todos' ? tabParam : 'business';

  const [statusFilter, setStatusFilter] = useState<string>('PENDING');
  const [sceneFilter, setSceneFilter] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [gateModalOpen, setGateModalOpen] = useState(false);
  const [gateConfig, setGateConfig] = useState<Record<string, boolean>>({});
  const [detailId, setDetailId] = useState<string | null>(null);

  const effectiveScene = tab === 'reserve' ? 'RESERVE_HOUSING' : sceneFilter;
  const params = new URLSearchParams({ pageSize: '50' });
  if (statusFilter) params.set('auditStatus', statusFilter);
  if (effectiveScene) params.set('bizScene', effectiveScene);

  const { data: approvals, isLoading } = useQuery({
    queryKey: ['approvals', profile?.companyId, tab, statusFilter, effectiveScene],
    enabled: Boolean(profile && (tab === 'business' || tab === 'reserve')),
    queryFn: async () => (await apiRequest<ApprovalRow[]>(`/api/v1/approvals?${params.toString()}`)).data,
  });

  const { data: approvalDetail } = useQuery({
    queryKey: ['approval-detail', profile?.companyId, detailId],
    enabled: Boolean(profile && detailId),
    queryFn: async () =>
      (
        await apiRequest<{
          id: string;
          approvalNo: string;
          steps: Array<{ id: string; stepNo: number; actorName: string; decision: string; comment: string | null; decidedAt: string }>;
        }>(`/api/v1/approvals/${detailId}`)
      ).data,
  });

  const openGateModal = async () => {
    setErrorMsg(null);
    try {
      const res = await apiRequest<Array<{ ruleKey: string; effectiveValue: Record<string, unknown> }>>(
        '/api/v1/rules/effective?ruleDomain=AUDIT_GATE',
      );
      const gates = res.data.find((r) => r.ruleKey === 'contract_gates')?.effectiveValue || {};
      const next: Record<string, boolean> = {};
      for (const item of GATE_LABELS) {
        next[item.key] = Boolean(gates[item.key]);
      }
      setGateConfig(next);
      setGateModalOpen(true);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleSaveGates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/rules/COMPANY/${profile.companyId}`, {
        method: 'PUT',
        body: { ruleDomain: 'AUDIT_GATE', ruleKey: 'contract_gates', rulePayload: gateConfig },
      });
      setGateModalOpen(false);
      setStatusNotice('已保存企业级 10 场景审批闸口开关配置');
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const { data: sceneCounts } = useQuery({
    queryKey: ['approvals-scene-counts', profile?.companyId],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<Record<string, number>>('/api/v1/approvals/scene-counts')).data,
  });

  const { data: allAlerts } = useQuery({
    queryKey: ['approvals-todos', profile?.companyId],
    enabled: Boolean(profile && tab === 'todos'),
    queryFn: async () => (await apiRequest<AuditAlertItem[]>('/api/v1/audit-alerts')).data,
  });

  const switchTab = (next: 'business' | 'reserve' | 'applications' | 'todos') => {
    router.replace(`/approvals?tab=${next}`);
  };

  const handleDecision = async (a: ApprovalRow, decision: 'APPROVE' | 'REJECT' | 'RETURN_FOR_REVISION') => {
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      await apiRequest(`/api/v1/approvals/${a.id}/decision`, {
        method: 'POST',
        withIdempotency: true,
        body: {
          decision,
          comment: decision === 'APPROVE' ? '审批通过' : decision === 'RETURN_FOR_REVISION' ? '退回补充材料' : '审批驳回',
          version: a.version,
        },
      });
      setStatusNotice(`审批单 ${a.approvalNo} 已完成处置并实时联动关联实体状态`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['approvals'] }),
        queryClient.invalidateQueries({ queryKey: ['approvals-scene-counts'] }),
        queryClient.invalidateQueries({ queryKey: ['contracts'] }),
        queryClient.invalidateQueries({ queryKey: ['reserve-housings'] }),
      ]);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleAckAlert = async (id: string) => {
    await apiRequest(`/api/v1/audit-alerts/${id}/acknowledge`, { method: 'POST' });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['approvals-todos'] }),
      queryClient.invalidateQueries({ queryKey: ['audit-alerts'] }),
    ]);
  };

  const totalPendingCount = Object.values(sceneCounts || {}).reduce((acc, v) => acc + v, 0);

  return (
    <AppShell>
      <div className="space-y-3">
        <h1 className="sr-only">审批中心</h1>

        {/* QFT VToolbar */}
        <div className="mw-qft-toolbar mw-page-header">
          <div className="flex rounded-[10px] border border-[#dce4ec] bg-[#f2f5fb] p-0.5 text-[12px] font-medium">
            {[
              { id: 'business', label: `业务审批 (${totalPendingCount})` },
              { id: 'reserve', label: `储备审批 (${sceneCounts?.RESERVE_HOUSING ?? 0})` },
              { id: 'applications', label: '申请管理' },
              { id: 'todos', label: '我的待办' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTab(t.id as typeof tab)}
                className={`whitespace-nowrap rounded-[8px] px-3.5 py-1.5 transition ${
                  tab === t.id ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077] hover:text-[#191b2e]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {(tab === 'business' || tab === 'reserve') && (
              <MwSelect
                aria-label="审批状态筛选"
                size="sm"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="min-w-[120px]"
              >
                <option value="PENDING">待我审批</option>
                <option value="IN_REVIEW">转交/会签中</option>
                <option value="APPROVED">已通过</option>
                <option value="REJECTED">已驳回</option>
                <option value="">全部状态</option>
              </MwSelect>
            )}
            {hasPermission(AUTH_CODES.SYSTEM_RULES_MANAGE) && (
              <button
                type="button"
                onClick={() => void openGateModal()}
                className="mw-btn-secondary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium"
              >
                <Settings2 className="h-3.5 w-3.5 text-[#245ce5]" />
                审批开关设置
              </button>
            )}
          </div>
        </div>

        {/* QFT 10 Scene Tab Bar */}
        {tab === 'business' && (
          <div className="mw-qft-statusbar">
            <div className="flex flex-wrap gap-1.5 text-[11.5px]">
              {QFT_10_SCENES.map((sc) => {
                const cnt = sc.code === '' ? totalPendingCount : (sceneCounts?.[sc.code] ?? 0);
                return (
                  <button
                    key={sc.code}
                    type="button"
                    onClick={() => setSceneFilter(sc.code)}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 transition ${
                      sceneFilter === sc.code
                        ? 'border-[#245ce5]/45 bg-[#e4eeff] font-semibold text-[#185bb1]'
                        : 'border-white/90 bg-white/85 text-[#526077] hover:border-[#c7d3e3] hover:bg-white'
                    }`}
                  >
                    <span>{sc.label}</span>
                    {cnt > 0 && (
                      <span className="rounded-full bg-[#245ce5] px-1.5 py-0 text-[10px] font-semibold text-white tabular-nums">
                        {cnt}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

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

        {/* TAB 3: AUDIT TODOS */}
        {tab === 'todos' && (
          <div className="space-y-3">
            {(!allAlerts || allAlerts.length === 0) && (
              <div className="mw-card p-10 text-center text-[13px] text-[#8b8fa3]">暂无待确认的高敏操作提醒</div>
            )}
            {allAlerts?.map((al) => (
              <div key={al.id} className="mw-card flex flex-wrap items-center justify-between gap-4 p-4">
                <div className="flex items-start gap-3">
                  <div className={`mt-0.5 rounded-lg p-2 ${al.isAcknowledged ? 'bg-[#f3f6fa] text-[#8b8fa3]' : 'bg-[#fff6f5] text-[#a43e42]'}`}>
                    <Bell className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 text-[12px]">
                      <span className="font-semibold text-[#191b2e]">
                        {AUDIT_ALERT_TYPE_LABELS[al.alertType] || al.alertType}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${al.isAcknowledged ? 'bg-[#edf8f2] text-[#216c54]' : 'bg-[#fff6f5] text-[#a43e42]'}`}>
                        {al.isAcknowledged ? '已确认已读' : '待强制确认'}
                      </span>
                      {al.amountInvolved && (
                        <span className="font-mono font-semibold text-[#a43e42]">涉及金额 ¥{al.amountInvolved}</span>
                      )}
                    </div>
                    <p className="mt-1 text-[13px] text-[#293746]">{al.summaryText}</p>
                    <div className="mt-1 text-[11px] text-[#8b8fa3]">
                      触发时间：{new Date(al.createdAt).toLocaleString('zh-CN')}
                    </div>
                  </div>
                </div>
                {!al.isAcknowledged && hasPermission(AUTH_CODES.APPROVAL_AUDIT_ALERT_ACK) && (
                  <button
                    type="button"
                    onClick={() => void handleAckAlert(al.id)}
                    className="mw-btn-primary inline-flex items-center gap-1 whitespace-nowrap px-3.5 py-2 text-[12px] font-medium"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    确认已知晓
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* TAB: 申请管理 (QFT 考勤/报销/采购/其他行政申请) */}
        {tab === 'applications' && <ApplicationsTab onNotify={(msg) => setStatusNotice(msg)} />}

        {/* TAB 1 & TAB 2: APPROVAL QUEUES */}
        {(tab === 'business' || tab === 'reserve') && (
          <div className="space-y-3">
            {isLoading && <div className="mw-card p-8 text-center text-[13px] text-[#8b8fa3]">正在加载审批队列...</div>}
            {!isLoading && (!approvals || approvals.length === 0) && (
              <div className="mw-card p-10 text-center text-[13px] text-[#8b8fa3]">当前筛选条件下暂无审批单</div>
            )}

            {approvals?.map((a) => {
              const statusBadge = APPROVAL_STATUS_BADGES[a.auditStatus] || APPROVAL_STATUS_BADGES.PENDING;
              const entries = Object.entries(a.payloadSnapshot || {}).filter(([k]) => !k.toLowerCase().includes('hash'));
              return (
                <div key={a.id} className="mw-card flex flex-wrap items-start justify-between gap-4 p-5">
                  <div className="min-w-0 flex-1 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDetailId(a.id)}
                        className="font-mono text-[13px] font-semibold text-[#245ce5] hover:underline"
                      >
                        {a.approvalNo}
                      </button>
                      <span className="rounded-full border border-[#bfd6ff] bg-[#e4eeff] px-2.5 py-0.5 text-[11px] font-medium text-[#185bb1]">
                        {APPROVAL_SCENE_LABELS[a.bizScene] || a.bizScene}
                      </span>
                      <span className={statusBadge.className}>{statusBadge.label}</span>
                      <span className="text-[11px] text-[#8b8fa3] tabular-nums">
                        提交时间：{a.submittedAt.slice(0, 19).replace('T', ' ')}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-3.5 sm:grid-cols-2 lg:grid-cols-3">
                      {entries
                        .filter(([k]) => !k.toLowerCase().includes('encrypted') && k !== 'preview')
                        .map(([k, v]) => (
                          <div key={k} className="min-w-0">
                            <div className="text-[11px] text-[#8b8fa3]">{EXTRA_KEYS[k] || k}</div>
                            <div className="mt-0.5 break-words text-[13px] font-medium text-[#191b2e]">
                              {typeof v === 'string' || typeof v === 'number' ? String(v) : JSON.stringify(v)}
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setDetailId(a.id)}
                      className="mw-btn-secondary whitespace-nowrap px-3 py-2 text-[12px]"
                    >
                      审批轨迹
                    </button>
                    {(a.auditStatus === 'PENDING' || a.auditStatus === 'IN_REVIEW') &&
                      hasPermission(AUTH_CODES.APPROVAL_BUSINESS_DECIDE) && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleDecision(a, 'APPROVE')}
                            className="mw-btn-primary inline-flex items-center gap-1 whitespace-nowrap px-3.5 py-2 text-[12px] font-medium"
                          >
                            <Check className="h-3.5 w-3.5" />
                            通过审批
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDecision(a, 'RETURN_FOR_REVISION')}
                            className="mw-btn-secondary inline-flex items-center gap-1 whitespace-nowrap px-3 py-2 text-[12px] font-medium"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            退回修改
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDecision(a, 'REJECT')}
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] font-medium text-[#a43e42] hover:bg-[#feeae8]"
                          >
                            <X className="h-3.5 w-3.5" />
                            驳回
                          </button>
                        </>
                      )}
                  </div>
                </div>
              );
            })}

            <div className="mw-qft-footer">
              <div className="tabular-nums">
                当前队列：<strong className="font-semibold text-[#191b2e]">{approvals?.length ?? 0}</strong> 项审批单
              </div>
              <div className="tabular-nums">
                全场景待审批合计：<strong className="font-semibold text-[#245ce5]">{totalPendingCount}</strong> 项
              </div>
            </div>
          </div>
        )}

        {/* AUDIT_GATE Settings Modal */}
        {gateModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleSaveGates(e)} className="w-full max-w-lg space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">业务审批开关设置</h3>
              <p className="text-[12px] text-[#647189]">
                开启后，对应签约/退房/退定金/报修单将自动挂起进入审批队列；审批通过后实时联动合同、房态与财务账单。
              </p>
              <div className="grid grid-cols-2 gap-2.5 text-[12px]">
                {GATE_LABELS.map((item) => (
                  <label key={item.key} className="flex items-center justify-between rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] px-3 py-2">
                    <span className="font-medium text-[#191b2e]">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(gateConfig[item.key])}
                      onChange={(e) => setGateConfig({ ...gateConfig, [item.key]: e.target.checked })}
                    />
                  </label>
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setGateModalOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px]">保存审批规则</button>
              </div>
            </form>
          </div>
        )}

        {/* Approval Steps Detail Modal */}
        {detailId && approvalDetail && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <div className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="font-mono text-[15px] font-semibold text-[#191b2e]">审批节点轨迹 — {approvalDetail.approvalNo}</h3>
                <button type="button" onClick={() => setDetailId(null)} className="rounded p-1 text-[#8b8fa3] hover:bg-[#f3f6fa]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-2 text-[12px]">
                {approvalDetail.steps.length === 0 ? (
                  <div className="rounded-[10px] border border-dashed border-[#dce4ec] p-4 text-center text-[#8b8fa3]">暂无已流转审批节点记录（等待首签审定）</div>
                ) : (
                  approvalDetail.steps.map((s) => (
                    <div key={s.id} className="rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-3">
                      <div className="flex justify-between font-medium text-[#191b2e]">
                        <span>第 {s.stepNo} 步 · {s.actorName}</span>
                        <span className="text-[#245ce5]">{s.decision}</span>
                      </div>
                      {s.comment && <div className="mt-1 text-[#526077]">意见：{s.comment}</div>}
                      <div className="mt-1 text-[11px] text-[#8b8fa3]">{s.decidedAt.slice(0, 19).replace('T', ' ')}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function ApprovalsPage() {
  return (
    <Suspense fallback={<div className="mw-workspace-bg min-h-screen p-8 text-sm text-[#647189]">正在加载审批中心...</div>}>
      <ApprovalsContent />
    </Suspense>
  );
}
