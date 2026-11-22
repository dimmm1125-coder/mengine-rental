'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Building2,
  ClipboardCheck,
  FilePlus2,
  FileText,
  Home,
  PlusCircle,
  Wallet,
} from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';
import { APPROVAL_SCENE_LABELS, BILL_STATUS_BADGES } from '@/lib/labels';

interface RoomStats {
  totalRooms: number;
  vacantRooms: number;
  reservedRooms: number;
  leasedRooms: number;
  expiredRooms: number;
  frozenRooms: number;
  dirtyRooms: number;
  expectedMonthlyRentTotal: string;
}

interface ContractCounts {
  allCount: number;
  toBeSignCount: number;
  signedCount: number;
  willExpireCount: number;
  expiredCount: number;
}

interface BillSummary {
  id: string;
  billCode: string;
  tradeDirection: string;
  counterpartyName: string;
  propertyAddressSnapshot: string | null;
  tradeDate: string;
  debtAmount: string;
  billStatus: string;
}

interface ApprovalSummary {
  id: string;
  approvalNo: string;
  bizScene: string;
  submittedAt: string;
}

export default function DashboardPage() {
  const { profile, hasPermission } = useAuth();

  const { data: roomStats } = useQuery({
    queryKey: ['dashboard-room-stats', profile?.companyId],
    enabled: Boolean(profile && hasPermission(AUTH_CODES.LEASE_HOUSING_VIEW)),
    queryFn: async () => (await apiRequest<RoomStats>('/api/v1/rooms/statistics')).data,
  });

  const { data: contractCounts } = useQuery({
    queryKey: ['dashboard-contract-counts', profile?.companyId],
    enabled: Boolean(profile && hasPermission(AUTH_CODES.CONTRACT_TREATY_VIEW)),
    queryFn: async () =>
      (await apiRequest<ContractCounts>('/api/v1/contracts/summary-counts?rentType=TENANT_RECEIVABLE')).data,
  });

  const { data: bills } = useQuery({
    queryKey: ['dashboard-bills', profile?.companyId],
    enabled: Boolean(profile && hasPermission(AUTH_CODES.FINANCE_BILL_VIEW)),
    queryFn: async () => (await apiRequest<BillSummary[]>('/api/v1/finance/bills?pageSize=20')).data,
  });

  const { data: approvals } = useQuery({
    queryKey: ['dashboard-approvals', profile?.companyId],
    enabled: Boolean(profile && hasPermission(AUTH_CODES.APPROVAL_BUSINESS_VIEW)),
    queryFn: async () =>
      (await apiRequest<ApprovalSummary[]>('/api/v1/approvals?auditStatus=PENDING')).data,
  });

  const openReceivables = (bills || []).filter(
    (b) => b.tradeDirection === 'RECEIVABLE' && Number(b.debtAmount) > 0 && b.billStatus !== 'CANCELLED',
  );
  const receivableDebt = openReceivables
    .reduce((acc, b) => acc + Number(b.debtAmount), 0)
    .toFixed(2);

  const occupancyRate =
    roomStats && roomStats.totalRooms > 0
      ? ((roomStats.leasedRooms / roomStats.totalRooms) * 100).toFixed(1)
      : '0.0';

  return (
    <AppShell>
      <div className="space-y-5">
        {/* Header */}
        <div className="mw-card flex flex-wrap items-center justify-between gap-4 px-6 py-5">
          <div>
            <h1 className="text-[20px] font-semibold text-[#191b2e]">工作台概览</h1>
            <p className="mt-0.5 text-[13px] text-[#647189]">
              实时汇集受权范围内的房源出租率、租约状态、待核销账单与审批待办
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/property"
              className="mw-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium"
            >
              <Home className="h-4 w-4" />
              房态色块看板
            </Link>
            <Link
              href="/contracts?tab=tenant"
              className="mw-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium"
            >
              <FilePlus2 className="h-4 w-4 text-[#245ce5]" />
              发起租客合同
            </Link>
            <Link
              href="/finance?tab=bills"
              className="mw-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium"
            >
              <PlusCircle className="h-4 w-4 text-[#216c54]" />
              日常账目核销
            </Link>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="mw-card p-5">
            <div className="flex items-center justify-between text-[#647189]">
              <span className="text-[12px] font-medium">可见房源与出租率</span>
              <span className="rounded-lg bg-[#e4eeff] p-1.5 text-[#245ce5]">
                <Building2 className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-2.5 tabular-nums">
              <span className="text-[26px] font-semibold text-[#191b2e]">{roomStats?.totalRooms ?? 0} 间</span>
              <span className="rounded-full border border-[#bfe5d2] bg-[#edf8f2] px-2 py-0.5 text-[11px] font-medium text-[#216c54]">
                出租率 {occupancyRate}%
              </span>
            </div>
            <div className="mt-2.5 text-[12px] text-[#8b8fa3] tabular-nums">
              空置 {roomStats?.vacantRooms ?? 0} · 已定 {roomStats?.reservedRooms ?? 0} · 在租{' '}
              {roomStats?.leasedRooms ?? 0} · 到期 {roomStats?.expiredRooms ?? 0}
            </div>
          </div>

          <div className="mw-card p-5">
            <div className="flex items-center justify-between text-[#647189]">
              <span className="text-[12px] font-medium">租客合同概况</span>
              <span className="rounded-lg bg-[#e4eeff] p-1.5 text-[#185bb1]">
                <FileText className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2.5 text-[26px] font-semibold text-[#191b2e] tabular-nums">
              {contractCounts?.allCount ?? 0} 份
            </div>
            <div className="mt-2.5 text-[11px] text-[#8b8fa3] tabular-nums whitespace-nowrap overflow-hidden text-ellipsis">
              待签署 {contractCounts?.toBeSignCount ?? 0} · 已签署 {contractCounts?.signedCount ?? 0} · 30天到期 {contractCounts?.willExpireCount ?? 0}
            </div>
          </div>

          <div className="mw-card p-5">
            <div className="flex items-center justify-between text-[#647189]">
              <span className="text-[12px] font-medium">应收未结欠款</span>
              <span className="rounded-lg bg-[#fef7ec] p-1.5 text-[#9a5b10]">
                <Wallet className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2.5 text-[26px] font-semibold text-[#191b2e] tabular-nums">¥{receivableDebt}</div>
            <div className="mt-2.5 text-[11px] text-[#8b8fa3] tabular-nums whitespace-nowrap overflow-hidden text-ellipsis">
              月租盘口 ¥{roomStats?.expectedMonthlyRentTotal ?? '0.00'}
            </div>
          </div>

          <div className="mw-card p-5">
            <div className="flex items-center justify-between text-[#647189]">
              <span className="text-[12px] font-medium">待审批流程队列</span>
              <span className="rounded-lg bg-[#edf8f2] p-1.5 text-[#216c54]">
                <ClipboardCheck className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2.5 text-[26px] font-semibold text-[#191b2e] tabular-nums">
              {approvals?.length ?? 0} 笔
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[#8b8fa3]">
              <span className="truncate">13 类业务审核流</span>
              <Link href="/approvals" className="shrink-0 whitespace-nowrap font-medium text-[#245ce5] hover:underline">
                去处理 →
              </Link>
            </div>
          </div>
        </div>

        {/* Lower Two-Column Workbench Panels */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="mw-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-[#191b2e]">近期未结清应收账单</h2>
              <Link href="/finance?tab=bills" className="inline-flex items-center gap-1 text-[12px] font-medium text-[#245ce5]">
                全部账单 <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="space-y-2.5">
              {openReceivables.length === 0 && (
                <div className="rounded-[10px] border border-dashed border-[#dce4ec] p-6 text-center text-[12px] text-[#8b8fa3]">
                  暂无待平账应收账单
                </div>
              )}
              {openReceivables.slice(0, 5).map((b) => {
                const badge = BILL_STATUS_BADGES[b.billStatus] || BILL_STATUS_BADGES.PENDING;
                return (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-[10px] border border-[#dce4ec]/75 bg-[#f8fbff] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium text-[#191b2e]">
                        {b.counterpartyName} · {b.propertyAddressSnapshot || b.billCode}
                      </div>
                      <div className="text-[11px] text-[#8b8fa3] tabular-nums">
                        {b.billCode} · 应收日 {b.tradeDate}
                      </div>
                    </div>
                    <div className="ml-3 flex shrink-0 items-center gap-2.5">
                      <span className={badge.className}>{badge.label}</span>
                      <span className="font-mono text-[13px] font-semibold text-[#191b2e] tabular-nums">
                        ¥{b.debtAmount}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mw-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-[#191b2e]">待审批队列摘要</h2>
              <Link href="/approvals" className="inline-flex items-center gap-1 text-[12px] font-medium text-[#245ce5]">
                进入审批中心 <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="space-y-2.5">
              {(!approvals || approvals.length === 0) && (
                <div className="rounded-[10px] border border-dashed border-[#dce4ec] p-6 text-center text-[12px] text-[#8b8fa3]">
                  暂无待处理审批单
                </div>
              )}
              {approvals?.slice(0, 5).map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between rounded-[10px] border border-[#dce4ec]/75 bg-[#f8fbff] px-3.5 py-2.5"
                >
                  <div>
                    <div className="text-[13px] font-medium text-[#191b2e]">
                      {APPROVAL_SCENE_LABELS[a.bizScene] || a.bizScene}
                    </div>
                    <div className="font-mono text-[11px] text-[#8b8fa3]">
                      {a.approvalNo} · {a.submittedAt.slice(0, 16).replace('T', ' ')}
                    </div>
                  </div>
                  <Link
                    href="/approvals"
                    className="mw-btn-secondary whitespace-nowrap px-3 py-1 text-[12px] font-medium"
                  >
                    立即审核
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
