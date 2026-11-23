'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  ClipboardCheck,
  Cpu,
  FilePlus2,
  FileText,
  Home,
  LayoutGrid,
  RotateCcw,
  SlidersHorizontal,
  UserCheck,
  Wallet,
  Wrench,
  X,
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

type CardCode =
  | 'occupancy'
  | 'finance_overdue'
  | 'vacancy_alert'
  | 'contracts'
  | 'iot_health'
  | 'open_bills'
  | 'pending_approvals';

const BOSS_CARD_CATALOG: Array<{ code: CardCode; title: string; group: string }> = [
  { code: 'occupancy', title: '在租出租率与分业态分析', group: '房态分析' },
  { code: 'finance_overdue', title: '应收付总额与欠款逾期分桶', group: '财务分析' },
  { code: 'vacancy_alert', title: '空置天数分段预警', group: '房态分析' },
  { code: 'contracts', title: '租客合同签约与到期概况', group: '合同分析' },
  { code: 'iot_health', title: '智能硬件在线与断闸工况', group: '硬件运维' },
  { code: 'open_bills', title: '近期未结清应收账单', group: '财务分析' },
  { code: 'pending_approvals', title: '待审批流程与租后工单', group: '日常待办' },
];

const DEFAULT_VISIBLE_CARDS: CardCode[] = BOSS_CARD_CATALOG.map((c) => c.code);

export default function DashboardPage() {
  const { profile, hasPermission } = useAuth();
  const [homepageType, setHomepageType] = useState<'boss' | 'personal'>('boss');
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [visibleCards, setVisibleCards] = useState<CardCode[]>(DEFAULT_VISIBLE_CARDS);

  const storageKey = `mw_qft_dash_cards_${profile?.companyId || 'default'}`;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as CardCode[];
        if (Array.isArray(parsed)) {
          setVisibleCards(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, [storageKey]);

  const updateVisibleCards = (next: CardCode[]) => {
    setVisibleCards(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const toggleCard = (code: CardCode) => {
    if (visibleCards.includes(code)) {
      updateVisibleCards(visibleCards.filter((c) => c !== code));
    } else {
      updateVisibleCards([...visibleCards, code]);
    }
  };

  const isVisible = (code: CardCode) => visibleCards.includes(code);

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

  const formatDashDateTime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const bizCards = [
    { key: 'JOINT' as const, label: '合租公寓', href: '/property?mode=JOINT' },
    { key: 'WHOLE' as const, label: '整租房源', href: '/property?mode=WHOLE' },
    { key: 'CENTRALIZED' as const, label: '集中式整栋', href: '/property?mode=CENTRALIZED' },
  ];

  return (
    <AppShell>
      <div className="space-y-3.5">
        {/* QFT Configurable Workbench Toolbar */}
        <div className="mw-qft-toolbar mw-page-header">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="sr-only">经营工作台</h1>
            <div className="flex rounded-[10px] border border-[#dce4ec] bg-[#f2f5fb] p-0.5 text-[12px] font-medium">
              <button
                type="button"
                onClick={() => setHomepageType('boss')}
                className={`rounded-[8px] px-3.5 py-1.5 transition ${
                  homepageType === 'boss'
                    ? 'bg-white font-semibold text-[#245ce5] shadow-xs'
                    : 'text-[#526077] hover:text-[#191b2e]'
                }`}
              >
                老板经营视角
              </button>
              <button
                type="button"
                onClick={() => setHomepageType('personal')}
                className={`rounded-[8px] px-3.5 py-1.5 transition ${
                  homepageType === 'personal'
                    ? 'bg-white font-semibold text-[#245ce5] shadow-xs'
                    : 'text-[#526077] hover:text-[#191b2e]'
                }`}
              >
                我的待办视角
              </button>
            </div>

            <span className="hidden text-[12px] text-[#647189] xl:inline">
              月租盘口 ¥<strong className="font-semibold text-[#191b2e] tabular-nums">{dash?.roomOverview.expectedMonthlyRentTotal ?? '0.00'}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {homepageType === 'boss' && (
              <button
                type="button"
                onClick={() => setCustomizeOpen(true)}
                className="mw-btn-secondary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#245ce5]" />
                自定义卡片 ({visibleCards.length}/{BOSS_CARD_CATALOG.length})
              </button>
            )}
            <Link
              href="/property?mode=JOINT"
              className="mw-btn-secondary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium"
            >
              <Home className="h-3.5 w-3.5 text-[#245ce5]" />
              房态看板
            </Link>
            <Link
              href="/property"
              className="mw-btn-primary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              登记房源
            </Link>
            <Link
              href="/finance?tab=bills"
              className="mw-btn-secondary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium"
            >
              <FilePlus2 className="h-3.5 w-3.5 text-[#245ce5]" />
              手工记账
            </Link>
          </div>
        </div>

        {/* VIEW 1: BOSS CONFIGURABLE 12-COLUMN QFT WORKBENCH GRID */}
        {homepageType === 'boss' && (
          <>
            {visibleCards.length === 0 ? (
              <div className="mw-card flex flex-col items-center justify-center p-12 text-center">
                <LayoutGrid className="h-10 w-10 text-[#9db4d8]" />
                <div className="mt-3 text-[15px] font-semibold text-[#191b2e]">当前视图暂无展示卡片</div>
                <p className="mt-1 text-[12px] text-[#647189]">通过勾选业务分析卡片，构建专属于您的数据工作台</p>
                <button
                  type="button"
                  onClick={() => setCustomizeOpen(true)}
                  className="mw-btn-primary mt-4 px-4 py-2 text-[12px] font-medium"
                >
                  开始设置 →
                </button>
              </div>
            ) : (
              <div className="mw-stagger grid grid-cols-1 gap-3.5 lg:grid-cols-12">
                {/* Occupancy + 3 Business-Type Bars (6 cols) */}
                {isVisible('occupancy') && (
                  <div className="mw-hero-panel p-4 lg:col-span-6">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-[#e4eeff] p-1.5 text-[#185bb1]">
                          <Home className="h-4 w-4" />
                        </span>
                        <div>
                          <div className="text-[13px] font-semibold text-[#191b2e]">在租出租率与业态分布</div>
                          <div className="text-[11px] text-[#647189]">点击任意状态或业态直达对应房态视图</div>
                        </div>
                      </div>
                      <Link href="/reports?tab=operation" className="text-[12px] font-medium text-[#245ce5] hover:underline">
                        运营报表 →
                      </Link>
                    </div>

                    <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
                      <div>
                        <div className="flex items-baseline gap-2">
                          <span className="text-[30px] font-semibold tracking-tight text-[#191b2e] tabular-nums">
                            {dash?.roomOverview.occupancyRate ?? 0}%
                          </span>
                          <span className="text-[12px] text-[#647189] tabular-nums">
                            ({dash?.roomOverview.leasedRooms ?? 0} / {dash?.roomOverview.totalRooms ?? 0} 间)
                          </span>
                        </div>
                        <div className="mt-2 h-2 w-48 overflow-hidden rounded-full bg-[#dce6f7]">
                          <div
                            className="mw-bar-fill h-full rounded-full bg-[#245ce5]"
                            style={{ width: `${Math.min(100, dash?.roomOverview.occupancyRate ?? 0)}%` }}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-2 text-center">
                        {[
                          { label: '空置', val: dash?.roomOverview.vacantRooms ?? 0, tone: 'text-[#216c54]' },
                          { label: '已定', val: dash?.roomOverview.reservedRooms ?? 0, tone: 'text-[#9a5b10]' },
                          { label: '在租', val: dash?.roomOverview.leasedRooms ?? 0, tone: 'text-[#185bb1]' },
                          { label: '到期', val: dash?.roomOverview.expiredRooms ?? 0, tone: 'text-[#a43e42]' },
                        ].map((s) => (
                          <Link
                            key={s.label}
                            href="/property"
                            className="rounded-[10px] border border-white/90 bg-white/85 px-2.5 py-1.5 transition hover:border-[#245ce5]/40"
                          >
                            <div className="text-[10px] text-[#647189]">{s.label}</div>
                            <div className={`text-[15px] font-semibold tabular-nums ${s.tone}`}>{s.val}</div>
                          </Link>
                        ))}
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      {bizCards.map((item) => {
                        const stat = dash?.roomOverview.byBusinessType[item.key];
                        const pct = stat && stat.total > 0 ? Math.round((stat.leased / stat.total) * 100) : 0;
                        return (
                          <Link
                            key={item.key}
                            href={item.href}
                            className="mw-well rounded-[11px] p-2.5 transition hover:border-[#3a7af0]/40 hover:bg-white"
                          >
                            <div className="flex items-center justify-between text-[12px]">
                              <span className="font-semibold text-[#191b2e]">{item.label}</span>
                              <span className="font-mono text-[#245ce5] tabular-nums">{pct}%</span>
                            </div>
                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#dfe7f3]">
                              <div className="mw-bar-fill h-full rounded-full bg-[#245ce5]" style={{ width: `${pct}%` }} />
                            </div>
                            <div className="mt-1.5 text-[10.5px] text-[#647189] tabular-nums">
                              已租 {stat?.leased ?? 0}/{stat?.total ?? 0} · 空置 {stat?.vacant ?? 0}
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Finance Overview & Overdue Buckets (6 cols) */}
                {isVisible('finance_overdue') && (
                  <div className="mw-card p-4 lg:col-span-6">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-[#fef7ec] p-1.5 text-[#9a5b10]">
                          <Wallet className="h-4 w-4" />
                        </span>
                        <div>
                          <div className="text-[13px] font-semibold text-[#191b2e]">应收付概况与欠款逾期分桶</div>
                          <div className="text-[11px] text-[#647189]">实时账务未结额与租客逾期账龄结构</div>
                        </div>
                      </div>
                      <Link href="/finance?tab=arrears" className="inline-flex items-center gap-1 text-[12px] font-medium text-[#245ce5] hover:underline">
                        欠款统计 <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    <div className="mt-3.5 grid grid-cols-3 gap-2.5">
                      <Link href="/finance?tab=bills" className="mw-well rounded-[11px] p-2.5 hover:bg-white">
                        <div className="text-[11px] text-[#647189]">应收未结欠款</div>
                        <div className="mt-1 text-[18px] font-semibold text-[#a43e42] tabular-nums">
                          ¥{dash?.financeSummary.openReceivableDebt ?? '0.00'}
                        </div>
                      </Link>
                      <Link href="/finance?tab=bills" className="mw-well rounded-[11px] p-2.5 hover:bg-white">
                        <div className="text-[11px] text-[#647189]">应付待结额</div>
                        <div className="mt-1 text-[18px] font-semibold text-[#9a5b10] tabular-nums">
                          ¥{dash?.financeSummary.openPayableDebt ?? '0.00'}
                        </div>
                      </Link>
                      <Link href="/finance?tab=flows" className="mw-well rounded-[11px] p-2.5 hover:bg-white">
                        <div className="text-[11px] text-[#647189]">已收累计实绩</div>
                        <div className="mt-1 text-[18px] font-semibold text-[#216c54] tabular-nums">
                          ¥{dash?.financeSummary.settledReceivable ?? '0.00'}
                        </div>
                      </Link>
                    </div>

                    <div className="mt-3 grid grid-cols-4 gap-2 text-[12px]">
                      {[
                        { label: '逾期 1-3 天', val: dash?.financeSummary.overdueBuckets.d1_3 ?? 0 },
                        { label: '逾期 4-7 天', val: dash?.financeSummary.overdueBuckets.d4_7 ?? 0 },
                        { label: '逾期 8-15 天', val: dash?.financeSummary.overdueBuckets.d8_15 ?? 0 },
                        { label: '15 天以上', val: dash?.financeSummary.overdueBuckets.d15plus ?? 0 },
                      ].map((b) => (
                        <Link
                          key={b.label}
                          href="/finance?tab=arrears"
                          className="rounded-[10px] border border-[#f3c9cb]/65 bg-[#fff8f7] px-2.5 py-2 transition hover:bg-[#fff3f2]"
                        >
                          <div className="text-[10.5px] text-[#647189]">{b.label}</div>
                          <div className="mt-0.5 text-[16px] font-semibold text-[#a43e42] tabular-nums">{b.val} 笔</div>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                {/* Vacancy Warning Buckets (4 cols) */}
                {isVisible('vacancy_alert') && (
                  <div className="mw-card flex flex-col justify-between p-4 lg:col-span-4">
                    <div>
                      <div className="mb-3 flex items-center justify-between">
                        <h2 className="text-[13.5px] font-semibold text-[#191b2e]">空置天数分段预警</h2>
                        <span className="text-[11px] text-[#8b8fa3] tabular-nums">空置总 {dash?.roomOverview.vacantRooms ?? 0} 间</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[12px]">
                        {[
                          { label: '0 - 7 天（新空置）', val: dash?.roomOverview.vacancyBuckets.d0_7 ?? 0, tone: 'text-[#216c54]' },
                          { label: '8 - 15 天（关注）', val: dash?.roomOverview.vacancyBuckets.d8_15 ?? 0, tone: 'text-[#185bb1]' },
                          { label: '16 - 30 天（重点）', val: dash?.roomOverview.vacancyBuckets.d16_30 ?? 0, tone: 'text-[#9a5b10]' },
                          { label: '30 天以上（滞销）', val: dash?.roomOverview.vacancyBuckets.d30plus ?? 0, tone: 'text-[#a43e42]' },
                        ].map((b) => (
                          <div key={b.label} className="mw-well rounded-[10px] p-2">
                            <div className="text-[11px] text-[#647189]">{b.label}</div>
                            <div className={`mt-0.5 text-[16px] font-semibold tabular-nums ${b.tone}`}>{b.val} 间</div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between rounded-[8px] bg-[#f4f6fa] px-3 py-2 text-[11px] text-[#526077]">
                      <span>储备客源跟进中：{dash?.operationsSummary.reserveCustomersFollowing ?? 0} 位</span>
                      <Link href="/crm?tab=customers" className="font-medium text-[#245ce5] hover:underline">
                        客源配房 →
                      </Link>
                    </div>
                  </div>
                )}

                {/* Contract Summary (4 cols) */}
                {isVisible('contracts') && (
                  <div className="mw-card-interactive flex flex-col justify-between p-4 lg:col-span-4">
                    <div>
                      <div className="flex items-center justify-between">
                        <h2 className="text-[13.5px] font-semibold text-[#191b2e]">租客合同概况</h2>
                        <Link href="/contracts?tab=tenant" className="text-[12px] font-medium text-[#245ce5] hover:underline">
                          合同中心 →
                        </Link>
                      </div>
                      <div className="mt-3 flex items-baseline gap-2">
                        <span className="text-[26px] font-semibold text-[#191b2e] tabular-nums">
                          {dash?.contractSummary.total ?? 0}
                        </span>
                        <span className="text-[12px] text-[#647189]">份合同台账</span>
                      </div>
                      <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px]">
                        <Link href="/contracts?tab=tenant" className="mw-well rounded-[10px] py-2 hover:bg-white">
                          <div className="text-[#647189]">履约中</div>
                          <div className="mt-0.5 text-[15px] font-semibold text-[#216c54] tabular-nums">
                            {dash?.contractSummary.active ?? 0}
                          </div>
                        </Link>
                        <Link href="/contracts?tab=tenant" className="mw-well rounded-[10px] py-2 hover:bg-white">
                          <div className="text-[#647189]">待签签署</div>
                          <div className="mt-0.5 text-[15px] font-semibold text-[#185bb1] tabular-nums">
                            {dash?.contractSummary.toBeSigned ?? 0}
                          </div>
                        </Link>
                        <Link href="/contracts?tab=tenant" className="mw-well rounded-[10px] py-2 hover:bg-white">
                          <div className="text-[#647189]">30天到期</div>
                          <div className="mt-0.5 text-[15px] font-semibold text-[#9a5b10] tabular-nums">
                            {dash?.contractSummary.willExpireIn30Days ?? 0}
                          </div>
                        </Link>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between rounded-[8px] bg-[#f4f6fa] px-3 py-2 text-[11px] text-[#526077]">
                      <span>合同续签与归档进度追踪</span>
                      <Link href="/contracts?tab=tenant" className="font-medium text-[#245ce5] hover:underline">
                        查看待签与临期合同 →
                      </Link>
                    </div>
                  </div>
                )}

                {/* Smart Hardware Health (4 cols) */}
                {isVisible('iot_health') && (
                  <div className="mw-card-interactive flex flex-col justify-between p-4 lg:col-span-4">
                    <div>
                      <div className="flex items-center justify-between">
                        <h2 className="text-[13.5px] font-semibold text-[#191b2e]">智能硬件工况</h2>
                        <Link href="/iot" className="text-[12px] font-medium text-[#245ce5] hover:underline">
                          设备台账 →
                        </Link>
                      </div>
                      <div className="mt-3 flex items-baseline gap-2.5">
                        <span className="text-[26px] font-semibold text-[#191b2e] tabular-nums">
                          {dash?.iotSummary.onlineTotal ?? 0}/{dash?.iotSummary.total ?? 0}
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#216c54]">
                          <span className="mw-live-dot h-2 w-2 rounded-full bg-[#216c54]" />
                          在线联网
                        </span>
                      </div>
                      <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px]">
                        <div className="mw-well rounded-[10px] py-2">
                          <div className="text-[#647189]">离线设备</div>
                          <div className="mt-0.5 text-[15px] font-semibold text-[#a43e42] tabular-nums">
                            {dash?.iotSummary.offlineTotal ?? 0}
                          </div>
                        </div>
                        <div className="mw-well rounded-[10px] py-2">
                          <div className="text-[#647189]">断闸控电</div>
                          <div className="mt-0.5 text-[15px] font-semibold text-[#9a5b10] tabular-nums">
                            {dash?.iotSummary.offTotal ?? 0}
                          </div>
                        </div>
                        <div className="mw-well rounded-[10px] py-2">
                          <div className="text-[#647189]">低电告警</div>
                          <div className="mt-0.5 text-[15px] font-semibold text-[#185bb1] tabular-nums">
                            {dash?.iotSummary.lowBatteryTotal ?? 0}
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between rounded-[8px] bg-[#f4f6fa] px-3 py-2 text-[11px] text-[#526077]">
                      <span>门锁电表在线巡检与欠费断闸</span>
                      <Link href="/iot" className="font-medium text-[#245ce5] hover:underline">
                        离线与低电设备巡检 →
                      </Link>
                    </div>
                  </div>
                )}

                {/* Recent Open Receivables (6 cols) */}
                {isVisible('open_bills') && (
                  <div className="mw-card p-4 lg:col-span-6">
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="text-[14px] font-semibold text-[#191b2e]">近期未结清应收账单</h2>
                      <Link href="/finance?tab=bills" className="inline-flex items-center gap-1 text-[12px] font-medium text-[#245ce5] hover:underline">
                        进入日常账目 <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                    <div className="space-y-2">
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
                            className="flex items-center justify-between rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] px-3.5 py-2 text-[12px]"
                          >
                            <div className="min-w-0 pr-3">
                              <div className="truncate font-medium text-[#191b2e]">
                                {b.billCode} · {b.counterpartyName}
                              </div>
                              <div className="mt-0.5 truncate text-[11px] text-[#647189]">
                                {b.propertyAddressSnapshot || '综合账目'} · 应收日 {b.tradeDate}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2.5">
                              <span className="font-mono font-semibold text-[#a43e42] tabular-nums">¥{b.debtAmount}</span>
                              <span className={badge.className}>{badge.label}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Pending Approvals & Work Orders (6 cols) */}
                {isVisible('pending_approvals') && (
                  <div className="mw-card flex flex-col justify-between p-4 lg:col-span-6">
                    <div>
                      <div className="mb-3 flex items-center justify-between">
                        <h2 className="text-[14px] font-semibold text-[#191b2e]">待审批流程中心</h2>
                        <Link href="/approvals?tab=business" className="inline-flex items-center gap-1 text-[12px] font-medium text-[#245ce5] hover:underline">
                          立即处理 ({dash?.operationsSummary.pendingApprovals ?? approvals?.length ?? 0}) <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                      <div className="space-y-2">
                        {(!approvals || approvals.length === 0) && (
                          <div className="rounded-[10px] bg-[#f8fbff] p-6 text-center text-[12px] text-[#8b8fa3]">
                            暂无待处理业务审批单
                          </div>
                        )}
                        {approvals?.slice(0, 4).map((a) => (
                          <Link
                            key={a.id}
                            href="/approvals?tab=business"
                            className="flex items-center justify-between rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] px-3.5 py-2 text-[12px] transition hover:border-[#3a7af0]"
                          >
                            <div className="flex items-center gap-2">
                              <ClipboardCheck className="h-4 w-4 text-[#245ce5]" />
                              <div>
                                <div className="font-medium text-[#191b2e]">
                                  {APPROVAL_SCENE_LABELS[a.bizScene] || a.bizScene} · {a.approvalNo}
                                </div>
                                <div className="mt-0.5 text-[11px] text-[#647189] tabular-nums">
                                  提交时间：{formatDashDateTime(a.submittedAt)}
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

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-[#f2f5fb] px-3 py-2 text-[11px] text-[#526077]">
                      <span className="flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 text-[#9a5b10]" />
                        待入账工单：{dash?.operationsSummary.unpostedWorkOrders ?? 0} 单 · 待审拿房：
                        {dash?.operationsSummary.reserveHousingsPending ?? 0} 条
                      </span>
                      <div className="flex items-center gap-3">
                        <Link href="/work-orders" className="font-medium text-[#245ce5] hover:underline">
                          工单处理 →
                        </Link>
                        <Link href="/approvals?tab=reserve" className="font-medium text-[#245ce5] hover:underline">
                          储备审批 →
                        </Link>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* VIEW 2: PERSONAL TODO VIEW */}
        {homepageType === 'personal' && (
          <div className="mw-stagger grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="mw-card p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-[#245ce5]" />
                  <h2 className="text-[14px] font-semibold text-[#191b2e]">
                    待我审批 ({dash?.operationsSummary.pendingApprovals ?? approvals?.length ?? 0})
                  </h2>
                </div>
                <Link href="/approvals?tab=business" className="text-[12px] font-medium text-[#245ce5] hover:underline">
                  进入审批中心 →
                </Link>
              </div>
              <div className="space-y-2">
                {(!approvals || approvals.length === 0) && (
                  <div className="rounded-[10px] bg-[#f8fbff] p-6 text-center text-[12px] text-[#8b8fa3]">暂无待审批任务</div>
                )}
                {approvals?.slice(0, 5).map((a) => (
                  <Link
                    key={a.id}
                    href="/approvals?tab=business"
                    className="flex items-center justify-between rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] px-3.5 py-2.5 text-[12px] hover:border-[#245ce5]/40"
                  >
                    <span className="font-medium text-[#191b2e]">
                      {APPROVAL_SCENE_LABELS[a.bizScene] || a.bizScene} · {a.approvalNo}
                    </span>
                    <span className="text-[11px] text-[#9a5b10]">待处理</span>
                  </Link>
                ))}
              </div>
            </div>

            <div className="mw-card p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-[#9a5b10]" />
                  <h2 className="text-[14px] font-semibold text-[#191b2e]">待催收与待平账应收 ({openReceivables.length})</h2>
                </div>
                <Link href="/finance?tab=bills" className="text-[12px] font-medium text-[#245ce5] hover:underline">
                  去收款平账 →
                </Link>
              </div>
              <div className="space-y-2">
                {openReceivables.length === 0 && (
                  <div className="rounded-[10px] bg-[#f8fbff] p-6 text-center text-[12px] text-[#8b8fa3]">暂无待平账应收</div>
                )}
                {openReceivables.slice(0, 5).map((b) => (
                  <Link
                    key={b.id}
                    href="/finance?tab=bills"
                    className="flex items-center justify-between rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] px-3.5 py-2.5 text-[12px] hover:border-[#245ce5]/40"
                  >
                    <span className="truncate font-medium text-[#191b2e]">
                      {b.billCode} · {b.counterpartyName}
                    </span>
                    <span className="font-mono font-semibold text-[#a43e42] tabular-nums">¥{b.debtAmount}</span>
                  </Link>
                ))}
              </div>
            </div>

            <div className="mw-card p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Wrench className="h-4 w-4 text-[#245ce5]" />
                  <h2 className="text-[14px] font-semibold text-[#191b2e]">待处理维修保洁工单</h2>
                </div>
                <Link href="/work-orders" className="text-[12px] font-medium text-[#245ce5] hover:underline">
                  维修保洁台 →
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-3 text-[12px]">
                <Link href="/work-orders" className="mw-well rounded-[12px] p-3.5 hover:bg-white">
                  <div className="text-[#647189]">进行中工单</div>
                  <div className="mt-1 text-[22px] font-semibold text-[#191b2e] tabular-nums">
                    {dash?.operationsSummary.openWorkOrders ?? 0} 单
                  </div>
                </Link>
                <Link href="/work-orders" className="mw-well rounded-[12px] p-3.5 hover:bg-white">
                  <div className="text-[#647189]">待入账核销工单</div>
                  <div className="mt-1 text-[22px] font-semibold text-[#9a5b10] tabular-nums">
                    {dash?.operationsSummary.unpostedWorkOrders ?? 0} 单
                  </div>
                </Link>
              </div>
            </div>

            <div className="mw-card p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-[#216c54]" />
                  <h2 className="text-[14px] font-semibold text-[#191b2e]">储备拿房与客源跟进</h2>
                </div>
                <Link href="/crm?tab=customers" className="text-[12px] font-medium text-[#245ce5] hover:underline">
                  进入客源池 →
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-3 text-[12px]">
                <Link href="/crm?tab=housings" className="mw-well rounded-[12px] p-3.5 hover:bg-white">
                  <div className="text-[#647189]">待审批储备拿房</div>
                  <div className="mt-1 text-[22px] font-semibold text-[#185bb1] tabular-nums">
                    {dash?.operationsSummary.reserveHousingsPending ?? 0} 套
                  </div>
                </Link>
                <Link href="/crm?tab=customers" className="mw-well rounded-[12px] p-3.5 hover:bg-white">
                  <div className="text-[#647189]">跟进中客源线索</div>
                  <div className="mt-1 text-[22px] font-semibold text-[#216c54] tabular-nums">
                    {dash?.operationsSummary.reserveCustomersFollowing ?? 0} 位
                  </div>
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* QFT Customize Cards Right Drawer */}
      {customizeOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-[#191b2e]/25 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-md flex-col border-l border-[#dce4ec] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#dce4ec] px-5 py-4">
              <div>
                <h3 className="text-[15px] font-semibold text-[#191b2e]">自定义工作台卡片</h3>
                <p className="text-[12px] text-[#647189]">勾选需要在当前工作台呈现的业务分析模块</p>
              </div>
              <button
                type="button"
                onClick={() => setCustomizeOpen(false)}
                className="rounded-lg p-1.5 text-[#8b8fa3] hover:bg-[#f3f6fa]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
              {BOSS_CARD_CATALOG.map((item) => {
                const checked = isVisible(item.code);
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => toggleCard(item.code)}
                    className={`flex w-full items-center justify-between rounded-[12px] border p-3.5 text-left transition ${
                      checked
                        ? 'border-[#245ce5]/40 bg-[#f6f9ff]'
                        : 'border-[#dce4ec] bg-white hover:bg-[#f8fbff]'
                    }`}
                  >
                    <div>
                      <div className="text-[11px] font-medium text-[#8b8fa3]">{item.group}</div>
                      <div className="mt-0.5 text-[13px] font-semibold text-[#191b2e]">{item.title}</div>
                    </div>
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                        checked ? 'border-[#245ce5] bg-[#245ce5] text-white' : 'border-[#cbd5e1] bg-white'
                      }`}
                    >
                      {checked && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between border-t border-[#dce4ec] px-5 py-3.5">
              <button
                type="button"
                onClick={() => updateVisibleCards(DEFAULT_VISIBLE_CARDS)}
                className="mw-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                恢复默认布局
              </button>
              <button
                type="button"
                onClick={() => setCustomizeOpen(false)}
                className="mw-btn-primary px-4 py-1.5 text-[12px] font-medium"
              >
                完成
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
