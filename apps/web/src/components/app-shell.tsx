'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Building2,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  FileText,
  Home,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { apiRequest } from '@/lib/api';
import { useAuth } from './auth-provider';
import { MengineLogo } from '@/components/mengine-logo';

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

interface SubMenuItem {
  label: string;
  href: string;
  match: (pathname: string, search: URLSearchParams) => boolean;
  badge?: string;
}

interface PrimaryModule {
  key: 'dashboard' | 'lease' | 'contract' | 'finance' | 'approval' | 'wechat' | 'hr' | 'reports' | 'settings';
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  defaultHref: string;
  show: boolean;
  matchPath: (pathname: string) => boolean;
  subItems: SubMenuItem[];
}

function AppShellInner({ children }: { children: React.ReactNode }) {
  const { profile, loading, switchCompany, logout, hasPermission } = useAuth();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [alertDrawerOpen, setAlertDrawerOpen] = useState(false);

  useEffect(() => {
    if (!loading && !profile) {
      router.replace('/login');
    }
  }, [loading, profile, router]);

  const canAckAlerts = hasPermission(AUTH_CODES.APPROVAL_AUDIT_ALERT_ACK);
  const { data: alerts } = useQuery({
    queryKey: ['audit-alerts', profile?.companyId],
    enabled: Boolean(profile && canAckAlerts),
    queryFn: async () => (await apiRequest<AuditAlertItem[]>('/api/v1/audit-alerts?isAcknowledged=false')).data,
  });

  if (loading || !profile) {
    return (
      <div className="mw-workspace-bg flex min-h-screen items-center justify-center text-sm text-[#4f5368]">
        正在加载梦擎工作空间与租户 RLS 上下文...
      </div>
    );
  }

  const rawModules: PrimaryModule[] = [
    {
      key: 'dashboard',
      label: '工作台概览',
      shortLabel: '工作台',
      icon: LayoutDashboard,
      defaultHref: '/dashboard',
      show: true,
      matchPath: (p) => p === '/dashboard',
      subItems: [
        { label: '经营数据看板', href: '/dashboard', match: (p) => p === '/dashboard' },
      ],
    },
    {
      key: 'lease',
      label: '租赁管理',
      shortLabel: '租赁',
      icon: Home,
      defaultHref: '/property',
      show: hasPermission(AUTH_CODES.LEASE_HOUSING_VIEW),
      matchPath: (p) =>
        p.startsWith('/property') ||
        p.startsWith('/crm') ||
        p.startsWith('/work-orders') ||
        p.startsWith('/iot'),
      subItems: [
        {
          label: '合租管理',
          href: '/property?mode=JOINT',
          match: (p, sp) => p.startsWith('/property') && sp.get('mode') === 'JOINT',
        },
        {
          label: '整租管理',
          href: '/property?mode=WHOLE',
          match: (p, sp) => p.startsWith('/property') && sp.get('mode') === 'WHOLE',
        },
        {
          label: '集中式公寓',
          href: '/property?mode=CENTRALIZED',
          match: (p, sp) => p.startsWith('/property') && sp.get('mode') === 'CENTRALIZED',
        },
        {
          label: '全部房态总览',
          href: '/property',
          match: (p, sp) => p.startsWith('/property') && !sp.get('mode'),
        },
        {
          label: '储备房源',
          href: '/crm?tab=housings',
          match: (p, sp) => p.startsWith('/crm') && (!sp.get('tab') || sp.get('tab') === 'housings'),
        },
        {
          label: '储备客源',
          href: '/crm?tab=customers',
          match: (p, sp) => p.startsWith('/crm') && sp.get('tab') === 'customers',
        },
        {
          label: '维修保洁',
          href: '/work-orders',
          match: (p) => p.startsWith('/work-orders'),
        },
        {
          label: '智能硬件',
          href: '/iot',
          match: (p) => p.startsWith('/iot'),
        },
      ],
    },
    {
      key: 'contract',
      label: '合同管理',
      shortLabel: '合同',
      icon: FileText,
      defaultHref: '/contracts?tab=tenant',
      show: hasPermission(AUTH_CODES.CONTRACT_TREATY_VIEW),
      matchPath: (p) => p.startsWith('/contracts'),
      subItems: [
        {
          label: '租客合同',
          href: '/contracts?tab=tenant',
          match: (p, sp) => p.startsWith('/contracts') && (!sp.get('tab') || sp.get('tab') === 'tenant'),
        },
        {
          label: '房东合同',
          href: '/contracts?tab=landlord',
          match: (p, sp) => p.startsWith('/contracts') && sp.get('tab') === 'landlord',
        },
        {
          label: '企业包租合同',
          href: '/contracts?tab=enterprise',
          match: (p, sp) => p.startsWith('/contracts') && sp.get('tab') === 'enterprise',
        },
        {
          label: '电子合同模板',
          href: '/contracts?tab=templates',
          match: (p, sp) => p.startsWith('/contracts') && sp.get('tab') === 'templates',
        },
      ],
    },
    {
      key: 'finance',
      label: '财务管理',
      shortLabel: '财务',
      icon: Wallet,
      defaultHref: '/finance?tab=bills',
      show: hasPermission(AUTH_CODES.FINANCE_BILL_VIEW),
      matchPath: (p) => p.startsWith('/finance'),
      subItems: [
        {
          label: '日常账目',
          href: '/finance?tab=bills',
          match: (p, sp) => p.startsWith('/finance') && (!sp.get('tab') || sp.get('tab') === 'bills'),
        },
        {
          label: '实收付流水',
          href: '/finance?tab=flows',
          match: (p, sp) => p.startsWith('/finance') && sp.get('tab') === 'flows',
        },
        {
          label: '欠款统计',
          href: '/finance?tab=arrears',
          match: (p, sp) => p.startsWith('/finance') && sp.get('tab') === 'arrears',
        },
        {
          label: '收支计划',
          href: '/finance?tab=plan',
          match: (p, sp) => p.startsWith('/finance') && sp.get('tab') === 'plan',
        },
        {
          label: '代付管理',
          href: '/finance?tab=payouts',
          match: (p, sp) => p.startsWith('/finance') && sp.get('tab') === 'payouts',
        },
        {
          label: '开票与钱包',
          href: '/finance?tab=wallets',
          match: (p, sp) => p.startsWith('/finance') && sp.get('tab') === 'wallets',
        },
      ],
    },
    {
      key: 'approval',
      label: '审批中心',
      shortLabel: '审批',
      icon: ClipboardCheck,
      defaultHref: '/approvals?tab=business',
      show: hasPermission(AUTH_CODES.APPROVAL_BUSINESS_VIEW),
      matchPath: (p) => p.startsWith('/approvals'),
      subItems: [
        {
          label: '业务审批',
          href: '/approvals?tab=business',
          match: (p, sp) => p.startsWith('/approvals') && (!sp.get('tab') || sp.get('tab') === 'business'),
        },
        {
          label: '储备审批',
          href: '/approvals?tab=reserve',
          match: (p, sp) => p.startsWith('/approvals') && sp.get('tab') === 'reserve',
        },
        {
          label: '我的待办',
          href: '/approvals?tab=todos',
          match: (p, sp) => p.startsWith('/approvals') && sp.get('tab') === 'todos',
        },
      ],
    },
    {
      key: 'wechat',
      label: '微信管理',
      shortLabel: '微信',
      icon: MessageSquare,
      defaultHref: '/wechat?tab=repair',
      show: hasPermission(AUTH_CODES.LEASE_HOUSING_VIEW),
      matchPath: (p) => p.startsWith('/wechat'),
      subItems: [
        {
          label: '微信报修',
          href: '/wechat?tab=repair',
          match: (p, sp) => p.startsWith('/wechat') && (!sp.get('tab') || sp.get('tab') === 'repair'),
        },
        {
          label: '微信投诉',
          href: '/wechat?tab=complain',
          match: (p, sp) => p.startsWith('/wechat') && sp.get('tab') === 'complain',
        },
        {
          label: '预约看房',
          href: '/wechat?tab=viewing',
          match: (p, sp) => p.startsWith('/wechat') && sp.get('tab') === 'viewing',
        },
        {
          label: '退房转租',
          href: '/wechat?tab=checkout',
          match: (p, sp) => p.startsWith('/wechat') && sp.get('tab') === 'checkout',
        },
      ],
    },
    {
      key: 'hr',
      label: '人事行政',
      shortLabel: '人事',
      icon: Users,
      defaultHref: '/hr?tab=staff',
      show: hasPermission(AUTH_CODES.SYSTEM_ORG_MANAGE) || hasPermission(AUTH_CODES.MODULE_HR),
      matchPath: (p) => p.startsWith('/hr'),
      subItems: [
        {
          label: '人事管理',
          href: '/hr?tab=staff',
          match: (p, sp) => p.startsWith('/hr') && (!sp.get('tab') || sp.get('tab') === 'staff'),
        },
        {
          label: '薪资管理',
          href: '/hr?tab=payroll',
          match: (p, sp) => p.startsWith('/hr') && sp.get('tab') === 'payroll',
        },
      ],
    },
    {
      key: 'reports',
      label: '统计报表',
      shortLabel: '报表',
      icon: BarChart3,
      defaultHref: '/reports?tab=operation',
      show: hasPermission(AUTH_CODES.FINANCE_BILL_VIEW) || hasPermission(AUTH_CODES.MODULE_STATISTICS),
      matchPath: (p) => p.startsWith('/reports'),
      subItems: [
        {
          label: '运营统计',
          href: '/reports?tab=operation',
          match: (p, sp) => p.startsWith('/reports') && (!sp.get('tab') || sp.get('tab') === 'operation'),
        },
        {
          label: '业绩报表',
          href: '/reports?tab=performance',
          match: (p, sp) => p.startsWith('/reports') && sp.get('tab') === 'performance',
        },
        {
          label: '财务报表',
          href: '/reports?tab=finance',
          match: (p, sp) => p.startsWith('/reports') && sp.get('tab') === 'finance',
        },
        {
          label: '退房报表',
          href: '/reports?tab=checkout',
          match: (p, sp) => p.startsWith('/reports') && sp.get('tab') === 'checkout',
        },
      ],
    },
    {
      key: 'settings',
      label: '系统设置',
      shortLabel: '设置',
      icon: Settings,
      defaultHref: '/settings?tab=stores',
      show:
        hasPermission(AUTH_CODES.MODULE_SYSTEM) ||
        hasPermission(AUTH_CODES.SYSTEM_ORG_MANAGE) ||
        hasPermission(AUTH_CODES.SYSTEM_RBAC_MANAGE),
      matchPath: (p) => p.startsWith('/settings'),
      subItems: [
        {
          label: '店面设置',
          href: '/settings?tab=stores',
          match: (p, sp) =>
            p.startsWith('/settings') && (!sp.get('tab') || sp.get('tab') === 'stores' || sp.get('tab') === 'org'),
        },
        {
          label: '员工授权',
          href: '/settings?tab=rbac',
          match: (p, sp) => p.startsWith('/settings') && sp.get('tab') === 'rbac',
        },
        {
          label: '字典设置',
          href: '/settings?tab=dict',
          match: (p, sp) => p.startsWith('/settings') && sp.get('tab') === 'dict',
        },
        {
          label: '合同设置',
          href: '/settings?tab=contract',
          match: (p, sp) => p.startsWith('/settings') && sp.get('tab') === 'contract',
        },
        {
          label: '短信设置',
          href: '/settings?tab=sms',
          match: (p, sp) => p.startsWith('/settings') && sp.get('tab') === 'sms',
        },
        {
          label: '支付设置',
          href: '/settings?tab=payment',
          match: (p, sp) => p.startsWith('/settings') && sp.get('tab') === 'payment',
        },
        {
          label: '业态默认规则',
          href: '/settings?tab=rules',
          match: (p, sp) => p.startsWith('/settings') && sp.get('tab') === 'rules',
        },
        {
          label: '租客黑名单',
          href: '/settings?tab=blacklist',
          match: (p, sp) => p.startsWith('/settings') && sp.get('tab') === 'blacklist',
        },
        {
          label: '房源回收站',
          href: '/settings?tab=recycle',
          match: (p, sp) => p.startsWith('/settings') && sp.get('tab') === 'recycle',
        },
        {
          label: '账号配额',
          href: '/settings?tab=quotas',
          match: (p, sp) => p.startsWith('/settings') && sp.get('tab') === 'quotas',
        },
      ],
    },
  ];

  const modules = rawModules.filter((m) => m.show);

  const activeModule = modules.find((m) => m.matchPath(pathname)) || modules[0];

  const handleAcknowledge = async (id: string) => {
    await apiRequest(`/api/v1/audit-alerts/${id}/acknowledge`, { method: 'POST' });
    await queryClient.invalidateQueries({ queryKey: ['audit-alerts'] });
  };

  const unackedCount = alerts?.length ?? 0;

  return (
    <div className="mw-workspace-bg flex min-h-screen gap-4 p-3.5 text-[#191b2e]">
      {/* Left 1: MengineWork Floating Glass Icon Rail */}
      <aside className="mw-glass-rail sticky top-3.5 flex h-[calc(100vh-28px)] w-[66px] shrink-0 flex-col items-center justify-between rounded-[26px] py-3.5">
        <div className="flex flex-1 flex-col items-center gap-1.5 overflow-y-auto px-1">
          <Link
            href="/dashboard"
            title="Mengine · 梦擎智慧租住工作空间"
            className="mb-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] transition hover:bg-[#191b2e]/[0.05]"
          >
            <MengineLogo className="h-[34px] w-[34px]" />
          </Link>

          {modules.map((mod) => {
            const Icon = mod.icon;
            const isActive = mod.key === activeModule?.key;
            return (
              <Link
                key={mod.key}
                href={mod.defaultHref}
                title={mod.label}
                className={`group flex h-11 w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-[12px] text-[10px] font-medium transition ${
                  isActive
                    ? 'bg-[#e4eeff] text-[#185bb1] shadow-[0_2px_8px_rgba(36,92,229,0.12)]'
                    : 'text-[#4f5368] hover:bg-[#191b2e]/[0.05] hover:text-[#191b2e]'
                }`}
              >
                <Icon className="h-[17px] w-[17px]" />
                <span>{mod.shortLabel}</span>
              </Link>
            );
          })}
        </div>

        <div className="flex shrink-0 flex-col items-center gap-1.5 pt-2">
          <div
            title={profile.isSuperManager ? '超级管理员全企范围' : `受限权限 (${profile.dataRange})`}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#edf8f2] text-[#216c54]"
          >
            <ShieldCheck className="h-4 w-4" />
          </div>
          <button
            type="button"
            title="退出登录"
            onClick={() => void logout().then(() => router.push('/login'))}
            className="flex h-10 w-10 items-center justify-center rounded-[12px] text-[#8b8fa3] hover:bg-[#fff6f5] hover:text-[#a43e42]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* Left 2: QFT Secondary Frosted Sub-Menu Panel */}
      <aside className="mw-glass-panel sticky top-3.5 hidden h-[calc(100vh-28px)] w-[196px] shrink-0 flex-col justify-between rounded-[20px] p-3.5 lg:flex">
        <div>
          <div className="px-2.5 py-2">
            <div className="text-[11px] font-medium text-[#8b8fa3]">当前业务域</div>
            <div className="mt-0.5 text-[15px] font-semibold text-[#191b2e]">{activeModule?.label}</div>
          </div>
          <nav className="mt-2 space-y-1">
            {activeModule?.subItems.map((sub) => {
              const active = sub.match(pathname, searchParams);
              return (
                <Link
                  key={sub.href}
                  href={sub.href}
                  className={`flex items-center justify-between rounded-[10px] px-3 py-2 text-[13px] font-medium transition ${
                    active
                      ? 'bg-[#e4eeff] text-[#185bb1]'
                      : 'text-[#4f5368] hover:bg-[#f3f6fa] hover:text-[#191b2e]'
                  }`}
                >
                  <span className="truncate">{sub.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="mt-5 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-3 text-[11px] text-[#596b7d]">
            <div className="font-semibold text-[#293746]">全房通 9 域功能对齐</div>
            <div className="mt-1 leading-relaxed">覆盖房态/储备CRM/合同/账务代付/工单/智能水电门锁/微信/人事薪资与报表。</div>
          </div>
        </div>

        <div className="border-t border-[#dce4ec]/70 pt-3 px-2 text-[11px] text-[#8b8fa3]">
          <div className="flex items-center gap-1.5 whitespace-nowrap font-medium text-[#216c54]">
            <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#216c54]" />
            PG16 FORCE RLS 已启用
          </div>
          <div className="mt-0.5 truncate">权限范围：{profile.isSuperManager ? '全公司超管' : profile.dataRange}</div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col gap-3.5">
        {/* Top Frosted Command Bar */}
        <header className="mw-glass-panel flex h-[62px] shrink-0 items-center justify-between rounded-[18px] px-5">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-[12px] text-[#8b8fa3]">
              <Building2 className="h-4 w-4 text-[#245ce5]" />
              <span className="hidden sm:inline">企业租户：</span>
            </div>
            <div className="relative">
              <select
                aria-label="切换企业"
                value={profile.companyId}
                onChange={(e) => void switchCompany(e.target.value)}
                className="h-[36px] appearance-none rounded-[10px] border border-[#dce4ec] bg-white pl-3 pr-8 text-[13px] font-medium text-[#191b2e] transition focus:border-[#245ce5] focus:outline-none"
              >
                {profile.availableCompanies.map((c) => (
                  <option key={c.companyId} value={c.companyId}>
                    {c.companyName} ({c.companyCode})
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#647189]" />
            </div>
          </div>

          <div className="flex items-center gap-3">
            {canAckAlerts && (
              <button
                type="button"
                onClick={() => setAlertDrawerOpen(true)}
                className="mw-btn-secondary flex h-[36px] items-center gap-1.5 px-3 text-[13px] font-medium"
              >
                <Bell className="h-4 w-4 text-[#9a5b10]" />
                <span className="whitespace-nowrap">高敏待办</span>
                {unackedCount > 0 && (
                  <span className="rounded-full bg-[#a43e42] px-1.5 py-0.2 text-[11px] font-semibold text-white tabular-nums">
                    {unackedCount}
                  </span>
                )}
              </button>
            )}

            <div className="hidden items-center gap-2.5 rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] px-3 py-1 sm:flex">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#e4eeff] text-[12px] font-semibold text-[#185bb1]">
                {profile.displayName.slice(0, 1)}
              </div>
              <div className="leading-tight">
                <div className="text-[12px] font-semibold text-[#191b2e]">{profile.displayName}</div>
                <div className="text-[11px] text-[#8b8fa3]">{profile.phoneMasked}</div>
              </div>
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 pb-4">{children}</main>
      </div>

      {/* Audit Alert Slide-Over Drawer */}
      {alertDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#191b2e]/25 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-md flex-col border-l border-[#dce4ec] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#dce4ec] px-5 py-4">
              <div>
                <h3 className="text-[15px] font-semibold text-[#191b2e]">高敏感账务审计待办</h3>
                <p className="text-[12px] text-[#647189]">修改应收额或反平账红冲需逐条确认已读</p>
              </div>
              <button
                type="button"
                onClick={() => setAlertDrawerOpen(false)}
                className="rounded-lg p-1.5 text-[#8b8fa3] hover:bg-[#f3f6fa] hover:text-[#191b2e]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {(!alerts || alerts.length === 0) && (
                <div className="rounded-[14px] border border-dashed border-[#dce4ec] p-6 text-center text-[13px] text-[#8b8fa3]">
                  暂无未确认的高敏审计提醒
                </div>
              )}
              {alerts?.map((al) => (
                <div key={al.id} className="rounded-[14px] border border-[#f3d9a8] bg-[#fef7ec]/60 p-4">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full border border-[#f3c9cb] bg-[#fff6f5] px-2.5 py-0.5 text-[11px] font-medium text-[#a43e42]">
                      {al.alertType}
                    </span>
                    <span className="text-[11px] text-[#8b8fa3] tabular-nums">
                      {al.createdAt.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                  <p className="mt-2.5 text-[13px] leading-relaxed text-[#191b2e]">{al.summaryText}</p>
                  {al.amountInvolved && (
                    <div className="mt-1.5 text-[12px] font-semibold text-[#4f5368] tabular-nums">
                      涉及金额：¥{al.amountInvolved}
                    </div>
                  )}
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => void handleAcknowledge(al.id)}
                      className="mw-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      确认已读
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="mw-workspace-bg flex min-h-screen items-center justify-center text-sm text-[#4f5368]">
          正在初始化工作空间...
        </div>
      }
    >
      <AppShellInner>{children}</AppShellInner>
    </Suspense>
  );
}
