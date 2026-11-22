'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpRight,
  ClipboardCheck,
  Cpu,
  FileText,
  Home,
  Wallet,
  Wrench,
} from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';
import { APPROVAL_SCENE_LABELS, BILL_STATUS_BADGES } from '@/lib/labels';

interface DashboardPayload {
  roomOverview: {
    totalRooms: number;
    leasedRooms: number;
    vacantRooms: number;
    reservedRooms: number;
    expiredRooms: number;
    occupancyRate: number;
    expectedMonthlyRentTotal: string;
    byBusinessType: {
      JOINT: { total: number; leased: number; vacant: number; reserved: number };
      WHOLE: { total: number; leased: number; vacant: number; reserved: number };
      CENTRALIZED: { total: number; leased: number; vacant: number; reserved: number };
    };
    vacancyBuckets: { d0_7: number; d8_15: number; d16_30: number; d30plus: number };
  };
  contractSummary: { total: number; active: number; toBeSigned: number; willExpireIn30Days: number };
  financeSummary: {
    openReceivableDebt: string;
    openPayableDebt: string;
    settledReceivable: string;
    overdueBuckets: { d1_3: number; d4_7: number; d8_15: number; d15plus: number; totalOverdue: number };
  };
  iotSummary: { total: number; onlineTotal: number; offlineTotal: number; offTotal: number; lowBatteryTotal: number };
  operationsSummary: {
    openWorkOrders: number;
    unpostedWorkOrders: number;
    pendingApprovals: number;
    unackedAlerts: number;
    reserveHousingsPending: number;
    reserveCustomersFollowing: number;
  };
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
  auditStatus: string;
  submittedAt: string;
}

export default function DashboardPage() {
  const { profile, hasPermission } = useAuth();

  const { data: dash } = useQuery({
    queryKey: ['qft-boss-dashboard', profile?.companyId],
    enabled: Boolean(profile && hasPermission(AUTH_CODES.LEASE_HOUSING_VIEW)),
    queryFn: async () => (await apiRequest<DashboardPayload>('/api/v1/reports/dashboard')).data,
  });

  const { data: bills } = useQuery({
    queryKey: ['dashboard-bills', profile?.companyId],
    enabled: Boolean(profile && hasPermission(AUTH_CODES.FINANCE_BILL_VIEW)),
    queryFn: async () => (await apiRequest<BillSummary[]>('/api/v1/finance/bills?pageSize=20')).data,
  });

  const { data: approvals } = useQuery({
    queryKey: ['dashboard-approvals', profile?.companyId],
    enabled: Boolean(profile && hasPermission(AUTH_CODES.APPROVAL_BUSINESS_VIEW)),
    queryFn: async () => (await apiRequest<ApprovalSummary[]>('/api/v1/approvals?auditStatus=PENDING')).data,
  });

  const openReceivables = (bills || []).filter(
    (b) => b.tradeDirection === 'RECEIVABLE' && Number(b.debtAmount) > 0 && b.billStatus !== 'CANCELLED',
  );

  const bizCards = [
    { key: 'JOINT' as const, label: '合租公寓', href: '/property?mode=JOINT' },
    { key: 'WHOLE' as const, label: '整租房源', href: '/property?mode=WHOLE' },
    { key: 'CENTRALIZED' as const, label: '集中式整栋', href: '/property?mode=CENTRALIZED' },
  ];

  return (
    <AppShell>
      <div className="space-y-5">
        {/* Open Editorial Header */}
        <div className="mw-page-header">
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight text-[#191b2e]">经营工作台</h1>
            <p className="mt-1 text-[13px] text-[#647189]">
              实时掌握出租率、空置周期、账款逾期与设备运行状态
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/property" className="mw-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium">
              <Home className="h-4 w-4" />
              房态看板
            </Link>
            <Link href="/crm?tab=housings" className="mw-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium">
              储备拿房 ({dash?.operationsSummary.reserveHousingsPending ?? 0})
            </Link>
            <Link href="/work-orders" className="mw-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium">
              <Wrench className="h-3.5 w-3.5" />
              工单 ({dash?.operationsSummary.openWorkOrders ?? 0})
            </Link>
            <Link href="/iot" className="mw-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium">
              <Cpu className="h-3.5 w-3.5" />
              智能硬件
            </Link>
          </div>
        </div>

        {/* Row 1: 4 Primary KPI Cards (Hero Accent + Elevated Interactive Cards) */}
        <div className="mw-stagger grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="mw-hero-panel p-5">
            <div className="flex items-center justify-between text-[#526077]">
              <span className="text-[12px] font-medium">在租出租率</span>
              <span className="rounded-lg bg-[#e4eeff] p-1.5 text-[#185bb1]">
                <Home className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-2">
              <span className="text-[28px] font-semibold tracking-tight text-[#191b2e] tabular-nums">
                {dash?.roomOverview.occupancyRate ?? 0}%
              </span>
              <span className="text-[12px] text-[#647189] tabular-nums">
                ({dash?.roomOverview.leasedRooms ?? 0} / {dash?.roomOverview.totalRooms ?? 0} 间)
              </span>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#dce6f7]">
              <div
                className="mw-bar-fill h-full rounded-full bg-[#245ce5]"
                style={{ width: `${Math.min(100, dash?.roomOverview.occupancyRate ?? 0)}%` }}
              />
            </div>
            <div className="mt-2 whitespace-nowrap text-[11px] text-[#647189] tabular-nums">
              空置 {dash?.roomOverview.vacantRooms ?? 0} · 已定 {dash?.roomOverview.reservedRooms ?? 0} · 到期{' '}
              {dash?.roomOverview.expiredRooms ?? 0}
            </div>
          </div>

          <div className="mw-card-interactive p-5">
            <div className="flex items-center justify-between text-[#647189]">
              <span className="text-[12px] font-medium">租客合同概况</span>
              <span className="rounded-lg bg-[#e4eeff] p-1.5 text-[#185bb1]">
                <FileText className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2.5 text-[28px] font-semibold tracking-tight text-[#191b2e] tabular-nums">
              {dash?.contractSummary.total ?? 0} 份
            </div>
            <div className="mt-3 text-[11px] leading-snug text-[#8b8fa3] tabular-nums">
              履约 {dash?.contractSummary.active ?? 0} · 待签 {dash?.contractSummary.toBeSigned ?? 0} · 30天到期{' '}
              {dash?.contractSummary.willExpireIn30Days ?? 0}
            </div>
          </div>

          <div className="mw-card-interactive p-5">
            <div className="flex items-center justify-between text-[#647189]">
              <span className="text-[12px] font-medium">应收未结欠款</span>
              <span className="rounded-lg bg-[#fef7ec] p-1.5 text-[#9a5b10]">
                <Wallet className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2.5 text-[28px] font-semibold tracking-tight text-[#191b2e] tabular-nums">
              ¥{dash?.financeSummary.openReceivableDebt ?? '0.00'}
            </div>
            <div className="mt-3 text-[11px] leading-snug text-[#8b8fa3] tabular-nums">
              月租盘口 ¥{dash?.roomOverview.expectedMonthlyRentTotal ?? '0.00'} · 已收 ¥
              {dash?.financeSummary.settledReceivable ?? '0.00'}
            </div>
          </div>

          <div className="mw-card-interactive p-5">
            <div className="flex items-center justify-between text-[#647189]">
              <span className="text-[12px] font-medium">智能硬件工况</span>
              <span className="rounded-lg bg-[#edf8f2] p-1.5 text-[#216c54]">
                <Cpu className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-2">
              <span className="text-[28px] font-semibold tracking-tight text-[#191b2e] tabular-nums">
                {dash?.iotSummary.onlineTotal ?? 0}/{dash?.iotSummary.total ?? 0}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#216c54]">
                <span className="mw-live-dot h-2 w-2 rounded-full bg-[#216c54]" />
                在线
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-[#8b8fa3]">
              <span className="truncate">
                断闸 {dash?.iotSummary.offTotal ?? 0} · 低电 {dash?.iotSummary.lowBatteryTotal ?? 0}
              </span>
              <Link href="/iot" className="shrink-0 whitespace-nowrap font-medium text-[#245ce5] hover:underline">
                设备台账 →
              </Link>
            </div>
          </div>
        </div>

        {/* Row 2: Business-Type Occupancy + Vacancy & Overdue Alert Buckets */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="mw-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[#191b2e]">分业态出租率分析</h2>
              <Link href="/reports?tab=operation" className="text-[12px] text-[#245ce5] hover:underline">
                运营报表
              </Link>
            </div>
            <div className="space-y-3">
              {bizCards.map((item) => {
                const stat = dash?.roomOverview.byBusinessType[item.key];
                const pct = stat && stat.total > 0 ? Math.round((stat.leased / stat.total) * 100) : 0;
                return (
                  <Link key={item.key} href={item.href} className="mw-well block rounded-[12px] p-3 transition hover:border-[#3a7af0]/40 hover:bg-white">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-semibold text-[#191b2e]">{item.label}</span>
                      <span className="font-mono text-[#245ce5] tabular-nums">
                        {pct}% ({stat?.leased ?? 0}/{stat?.total ?? 0})
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#dfe7f3]">
                      <div className="mw-bar-fill h-full rounded-full bg-[#245ce5]" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="mt-1.5 text-[11px] text-[#647189]">
                      空置 {stat?.vacant ?? 0} 间 · 已定 {stat?.reserved ?? 0} 间
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="mw-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[#191b2e]">空置天数分段预警</h2>
              <span className="text-[11px] text-[#8b8fa3]">空置总 {dash?.roomOverview.vacantRooms ?? 0} 间</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-[12px]">
              {[
                { label: '0 - 7 天（新空置）', val: dash?.roomOverview.vacancyBuckets.d0_7 ?? 0, tone: 'text-[#216c54]' },
                { label: '8 - 15 天（关注）', val: dash?.roomOverview.vacancyBuckets.d8_15 ?? 0, tone: 'text-[#185bb1]' },
                { label: '16 - 30 天（重点）', val: dash?.roomOverview.vacancyBuckets.d16_30 ?? 0, tone: 'text-[#9a5b10]' },
                { label: '30 天以上（滞销）', val: dash?.roomOverview.vacancyBuckets.d30plus ?? 0, tone: 'text-[#a43e42]' },
              ].map((b) => (
                <div key={b.label} className="mw-well rounded-[12px] p-3 hover:bg-white">
                  <div className="text-[11px] text-[#647189]">{b.label}</div>
                  <div className={`mt-1 text-[20px] font-semibold tabular-nums ${b.tone}`}>{b.val} 间</div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between rounded-[10px] bg-[#f2f5fb] px-3 py-2 text-[11px] text-[#526077]">
              <span>储备客源跟进中：{dash?.operationsSummary.reserveCustomersFollowing ?? 0} 位</span>
              <Link href="/crm?tab=customers" className="font-medium text-[#245ce5] hover:underline">
                客源配房 →
              </Link>
            </div>
          </div>

          <div className="mw-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[#191b2e]">租客欠款逾期分桶</h2>
              <Link href="/finance?tab=arrears" className="inline-flex items-center gap-1 text-[12px] text-[#245ce5] hover:underline">
                欠款统计 <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-[12px]">
              {[
                { label: '逾期 1 - 3 天', val: dash?.financeSummary.overdueBuckets.d1_3 ?? 0 },
                { label: '逾期 4 - 7 天', val: dash?.financeSummary.overdueBuckets.d4_7 ?? 0 },
                { label: '逾期 8 - 15 天', val: dash?.financeSummary.overdueBuckets.d8_15 ?? 0 },
                { label: '逾期 15 天以上', val: dash?.financeSummary.overdueBuckets.d15plus ?? 0 },
              ].map((b) => (
                <div key={b.label} className="rounded-[12px] border border-[#f3c9cb]/65 bg-[#fff8f7] p-3 transition hover:bg-[#fff3f2]">
                  <div className="text-[11px] text-[#647189]">{b.label}</div>
                  <div className="mt-1 text-[20px] font-semibold text-[#a43e42] tabular-nums">{b.val} 笔</div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between rounded-[10px] bg-[#f2f5fb] px-3 py-2 text-[11px] text-[#526077]">
              <span className="flex items-center gap-1">
                <AlertTriangle className="h-3.5 w-3.5 text-[#9a5b10]" />
                待入账维修工单：{dash?.operationsSummary.unpostedWorkOrders ?? 0} 单
              </span>
              <Link href="/work-orders" className="font-medium text-[#245ce5] hover:underline">
                去入账 →
              </Link>
            </div>
          </div>
        </div>

        {/* Row 3: Open Bills & Pending Approvals */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="mw-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-[#191b2e]">近期未结清应收账单</h2>
              <Link href="/finance?tab=bills" className="inline-flex items-center gap-1 text-[12px] font-medium text-[#245ce5]">
                进入财务管理 <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="space-y-2.5">
              {openReceivables.length === 0 && (
                <div className="rounded-[10px] bg-[#f8fbff] p-6 text-center text-[12px] text-[#8b8fa3]">
                  当前授权门店范围内暂无未平账应收单据
                </div>
              )}
              {openReceivables.slice(0, 5).map((b) => {
                const badge = BILL_STATUS_BADGES[b.billStatus] || BILL_STATUS_BADGES.PENDING;
                return (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] px-3.5 py-2.5 text-[12px]"
                  >
                    <div>
                      <div className="font-medium text-[#191b2e]">
                        {b.billCode} · {b.counterpartyName}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#647189]">
                        {b.propertyAddressSnapshot || '综合账目'} · 应收日 {b.tradeDate}
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono font-semibold text-[#a43e42] tabular-nums">¥{b.debtAmount}</span>
                      <span className={badge.className}>{badge.label}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mw-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-[#191b2e]">待审批流程中心</h2>
              <Link href="/approvals?tab=business" className="inline-flex items-center gap-1 text-[12px] font-medium text-[#245ce5]">
                立即处理 ({dash?.operationsSummary.pendingApprovals ?? approvals?.length ?? 0}) <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="space-y-2.5">
              {(!approvals || approvals.length === 0) && (
                <div className="rounded-[10px] bg-[#f8fbff] p-6 text-center text-[12px] text-[#8b8fa3]">
                  暂无待处理业务审批单
                </div>
              )}
              {approvals?.slice(0, 5).map((a) => (
                <Link
                  key={a.id}
                  href="/approvals?tab=business"
                  className="flex items-center justify-between rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] px-3.5 py-2.5 text-[12px] transition hover:border-[#3a7af0]"
                >
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className="h-4 w-4 text-[#245ce5]" />
                    <div>
                      <div className="font-medium text-[#191b2e]">
                        {APPROVAL_SCENE_LABELS[a.bizScene] || a.bizScene} · {a.approvalNo}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#647189]">
                        提交时间：{new Date(a.submittedAt).toLocaleString('zh-CN')}
                      </div>
                    </div>
                  </div>
                  <span className="whitespace-nowrap rounded-full border border-[#f3d9a8] bg-[#fef7ec] px-2.5 py-0.5 text-[11px] font-medium text-[#9a5b10]">
                    待审核
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
