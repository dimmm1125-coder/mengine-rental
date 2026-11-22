'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building, ClipboardCheck, FileText, ShieldAlert, Wallet } from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';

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

  const { data: pendingBills } = useQuery({
    queryKey: ['dashboard-bills', profile?.companyId],
    enabled: Boolean(profile && hasPermission(AUTH_CODES.FINANCE_BILL_VIEW)),
    queryFn: async () =>
      (await apiRequest<{ id: string; billStatus: string; debtAmount: string; tradeDirection: string }[]>(
        '/api/v1/finance/bills?pageSize=50',
      )).data,
  });

  const { data: pendingApprovals } = useQuery({
    queryKey: ['dashboard-approvals', profile?.companyId],
    enabled: Boolean(profile && hasPermission(AUTH_CODES.APPROVAL_BUSINESS_VIEW)),
    queryFn: async () =>
      (await apiRequest<{ id: string }[]>('/api/v1/approvals?auditStatus=PENDING')).data,
  });

  const receivableDebt = (pendingBills || [])
    .filter((b) => b.tradeDirection === 'RECEIVABLE' && b.billStatus !== 'SETTLED' && b.billStatus !== 'CANCELLED')
    .reduce((acc, b) => acc + Number(b.debtAmount), 0)
    .toFixed(2);

  const occupancyRate =
    roomStats && roomStats.totalRooms > 0
      ? ((roomStats.leasedRooms / roomStats.totalRooms) * 100).toFixed(1)
      : '0.0';

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">工作台运营总览</h1>
            <p className="mt-1 text-sm text-slate-500">
              实时聚合房态、租约、待收付账款与审批队列（受当前租户 RLS 与 16 维数据范围约束）
            </p>
          </div>
          <Link
            href="/property"
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            进入房态看板
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium">可见房间总数 / 出租率</span>
              <Building className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900">{roomStats?.totalRooms ?? 0}</span>
              <span className="text-sm font-semibold text-emerald-600">{occupancyRate}% 出租</span>
            </div>
            <div className="mt-2 text-xs text-slate-500">
              空置 {roomStats?.vacantRooms ?? 0} · 在租 {roomStats?.leasedRooms ?? 0} · 已定 {roomStats?.reservedRooms ?? 0}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium">租客合同状态概况</span>
              <FileText className="h-4 w-4 text-blue-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{contractCounts?.allCount ?? 0} 份</div>
            <div className="mt-2 text-xs text-slate-500">
              已签 {contractCounts?.signedCount ?? 0} · 待签 {contractCounts?.toBeSignCount ?? 0} · 快到期 {contractCounts?.willExpireCount ?? 0}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium">应收未核销欠款总额</span>
              <Wallet className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">¥{receivableDebt}</div>
            <div className="mt-2 text-xs text-slate-500">
              总预期月租盘口 ¥{roomStats?.expectedMonthlyRentTotal ?? '0.00'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-medium">待审批流程单</span>
              <ClipboardCheck className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{pendingApprovals?.length ?? 0} 笔</div>
            <div className="mt-2 text-xs text-slate-500">统一审批引擎覆盖全部 13 类场景</div>
          </div>
        </div>

        <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-5">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 text-indigo-600" />
            <div className="text-sm text-slate-700">
              <div className="font-semibold text-slate-900">Phase 1 & Phase 2 安全隔离与领域不变量验证提示</div>
              <p className="mt-1 leading-relaxed text-slate-600">
                可点击顶部企业下拉框实时在 <strong>明擎示例公寓（华东）</strong> 与 <strong>明擎示例公寓（华南）</strong> 间切换并验证数据库 RLS 强制隔离；
                或使用受限管家账号 <code className="rounded bg-white px-1.5 py-0.5 text-xs">agent@demo.local</code> 登录，观察冻结房源与底层收房底价的服务端物理脱敏效果。
              </p>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
