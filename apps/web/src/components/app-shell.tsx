'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  FileText,
  HelpCircle,
  Home,
  LayoutDashboard,
  LogOut,
  MapPin,
  Megaphone,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  QrCode,
  Settings,
  Store,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { apiRequest } from '@/lib/api';
import { AUDIT_ALERT_TYPE_LABELS, DATA_RANGE_LABELS } from '@/lib/labels';
import { useAuth } from './auth-provider';
import { useWorkspaceTabs } from './workspace-tabs-provider';
import { MengineLogo } from '@/components/mengine-logo';
import { MwSelect } from '@/components/mw-select';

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
}

interface PrimaryModule {
  key:
    | 'dashboard'
    | 'lease'
    | 'finance'
    | 'approval'
    | 'contract'
    | 'hr'
    | 'wechat'
    | 'marketing'
    | 'business'
    | 'reports'
    | 'settings';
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
  const {
    tabs,
    activeKey,
    sidebarCollapsed,
    toggleSidebar,
    closeTab,
    togglePinTab,
    closeOtherTabs,
    closeRightTabs,
    closeAllTabs,
  } = useWorkspaceTabs();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [alertDrawerOpen, setAlertDrawerOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const [selectedCityId, setSelectedCityId] = useState<string>('');
  const [tabActionsOpen, setTabActionsOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ key: string; x: number; y: number } | null>(null);
  const [openModuleKeys, setOpenModuleKeys] = useState<string[]>(['lease']);
  const [flyout, setFlyout] = useState<{ key: string; top: number } | null>(null);
  const flyoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tabStripRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const strip = tabStripRef.current;
    if (!strip || !activeKey) return;
    const activeEl = strip.querySelector(`[data-tab-key="${CSS.escape(activeKey)}"]`) as HTMLElement | null;
    activeEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [activeKey, tabs.length]);

  useEffect(() => {
    if (!loading && !profile) {
      router.replace('/login');
    }
  }, [loading, profile, router]);

  useEffect(() => {
    const closePopovers = () => {
      setContextMenu(null);
      setTabActionsOpen(false);
      setUserMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePopovers();
    };
    window.addEventListener('click', closePopovers);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', closePopovers);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const canAckAlerts = hasPermission(AUTH_CODES.APPROVAL_AUDIT_ALERT_ACK);
  const { data: alerts } = useQuery({
    queryKey: ['audit-alerts', profile?.companyId],
    enabled: Boolean(profile && canAckAlerts),
    queryFn: async () => (await apiRequest<AuditAlertItem[]>('/api/v1/audit-alerts?isAcknowledged=false')).data,
  });

  const { data: citiesList } = useQuery({
    queryKey: ['org-cities-shell', profile?.companyId],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<Array<{ id: string; cityCode: string; cityName: string }>>('/api/v1/org/cities')).data,
  });

  useEffect(() => {
    try {
      const savedCity = window.localStorage.getItem(`mw_city_${profile?.companyId || ''}`);
      if (savedCity !== null) setSelectedCityId(savedCity);
    } catch {
      // ignore storage read error
    }
  }, [profile?.companyId]);

  const rawModules: PrimaryModule[] = [
    {
      key: 'dashboard',
      label: '工作台',
      shortLabel: '工作',
      icon: LayoutDashboard,
      defaultHref: '/dashboard',
      show: true,
      matchPath: (p) => p === '/dashboard',
      subItems: [{ label: '工作台总览', href: '/dashboard', match: (p) => p === '/dashboard' }],
    },
    {
      key: 'lease',
      label: '租赁管理',
      shortLabel: '租赁',
      icon: Home,
      defaultHref: '/property?mode=JOINT',
      show: hasPermission(AUTH_CODES.LEASE_HOUSING_VIEW),
      matchPath: (p) =>
        p.startsWith('/property') ||
        p.startsWith('/crm') ||
        p.startsWith('/work-orders') ||
        p.startsWith('/iot') ||
        p.startsWith('/patrol') ||
        p.startsWith('/property-verify') ||
        p.startsWith('/hotel-orders'),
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
          label: '集中管理',
          href: '/property?mode=CENTRALIZED',
          match: (p, sp) => p.startsWith('/property') && sp.get('mode') === 'CENTRALIZED',
        },
        {
          label: '全部房态',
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
        {
          label: '巡房管理',
          href: '/patrol',
          match: (p) => p.startsWith('/patrol'),
        },
        {
          label: '批量核验',
          href: '/property-verify',
          match: (p) => p.startsWith('/property-verify'),
        },
        {
          label: '酒店订单',
          href: '/hotel-orders',
          match: (p) => p.startsWith('/hotel-orders'),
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
          label: '流水账',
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
          label: '开票管理',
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
          label: '申请管理',
          href: '/approvals?tab=applications',
          match: (p, sp) => p.startsWith('/approvals') && sp.get('tab') === 'applications',
        },
        {
          label: '我的待办',
          href: '/approvals?tab=todos',
          match: (p, sp) => p.startsWith('/approvals') && sp.get('tab') === 'todos',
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
          label: '企业合同',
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
        {
          label: '考勤管理',
          href: '/hr?tab=attendance',
          match: (p, sp) => p.startsWith('/hr') && sp.get('tab') === 'attendance',
        },
        {
          label: '工作职责',
          href: '/hr?tab=duties',
          match: (p, sp) => p.startsWith('/hr') && sp.get('tab') === 'duties',
        },
        {
          label: '出门管理',
          href: '/hr?tab=outings',
          match: (p, sp) => p.startsWith('/hr') && sp.get('tab') === 'outings',
        },
        {
          label: '库房管理',
          href: '/hr?tab=warehouse',
          match: (p, sp) => p.startsWith('/hr') && sp.get('tab') === 'warehouse',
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
        {
          label: '微信公告',
          href: '/wechat?tab=announcements',
          match: (p, sp) => p.startsWith('/wechat') && sp.get('tab') === 'announcements',
        },
        {
          label: '微信收款',
          href: '/wechat?tab=payments',
          match: (p, sp) => p.startsWith('/wechat') && sp.get('tab') === 'payments',
        },
        {
          label: '房东反馈',
          href: '/wechat?tab=landlord_feedback',
          match: (p, sp) => p.startsWith('/wechat') && sp.get('tab') === 'landlord_feedback',
        },
        {
          label: '房东加盟',
          href: '/wechat?tab=landlord_join',
          match: (p, sp) => p.startsWith('/wechat') && sp.get('tab') === 'landlord_join',
        },
        {
          label: '评价管理',
          href: '/wechat?tab=reviews',
          match: (p, sp) => p.startsWith('/wechat') && sp.get('tab') === 'reviews',
        },
        {
          label: '微信发房',
          href: '/wechat?tab=listings',
          match: (p, sp) => p.startsWith('/wechat') && sp.get('tab') === 'listings',
        },
      ],
    },
    {
      key: 'marketing',
      label: '营销推广',
      shortLabel: '推广',
      icon: Megaphone,
      defaultHref: '/marketing?tab=coupons',
      show: hasPermission(AUTH_CODES.MODULE_MARKETING) || hasPermission(AUTH_CODES.LEASE_HOUSING_VIEW),
      matchPath: (p) => p.startsWith('/marketing'),
      subItems: [
        {
          label: '代金券',
          href: '/marketing?tab=coupons',
          match: (p, sp) => p.startsWith('/marketing') && (!sp.get('tab') || sp.get('tab') === 'coupons'),
        },
        {
          label: '房源推广',
          href: '/marketing?tab=promotion',
          match: (p, sp) => p.startsWith('/marketing') && sp.get('tab') === 'promotion',
        },
        {
          label: '出房通',
          href: '/marketing?tab=chufangtong',
          match: (p, sp) => p.startsWith('/marketing') && sp.get('tab') === 'chufangtong',
        },
        {
          label: '58 租客',
          href: '/marketing?tab=tenant58',
          match: (p, sp) => p.startsWith('/marketing') && sp.get('tab') === 'tenant58',
        },
        {
          label: '微信发房',
          href: '/marketing?tab=wechat_house',
          match: (p, sp) => p.startsWith('/marketing') && sp.get('tab') === 'wechat_house',
        },
        {
          label: '资金监管',
          href: '/marketing?tab=supervision',
          match: (p, sp) => p.startsWith('/marketing') && sp.get('tab') === 'supervision',
        },
      ],
    },
    {
      key: 'business',
      label: '商务中心',
      shortLabel: '商务',
      icon: Store,
      defaultHref: '/business?tab=online_store',
      show: hasPermission(AUTH_CODES.SYSTEM_RULES_MANAGE) || hasPermission(AUTH_CODES.FINANCE_BILL_VIEW),
      matchPath: (p) => p.startsWith('/business'),
      subItems: [
        {
          label: '在线商城',
          href: '/business?tab=online_store',
          match: (p, sp) => p.startsWith('/business') && (!sp.get('tab') || sp.get('tab') === 'online_store'),
        },
        {
          label: '充值缴费',
          href: '/business?tab=recharge',
          match: (p, sp) => p.startsWith('/business') && sp.get('tab') === 'recharge',
        },
        {
          label: '应用市场',
          href: '/business?tab=app_market',
          match: (p, sp) => p.startsWith('/business') && sp.get('tab') === 'app_market',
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
        {
          label: '运营统计',
          href: '/reports?tab=operation',
          match: (p, sp) => p.startsWith('/reports') && (!sp.get('tab') || sp.get('tab') === 'operation'),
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
          label: '微信设置',
          href: '/settings?tab=wechat',
          match: (p, sp) => p.startsWith('/settings') && sp.get('tab') === 'wechat',
        },
        {
          label: '支付设置',
          href: '/settings?tab=payment',
          match: (p, sp) => p.startsWith('/settings') && sp.get('tab') === 'payment',
        },
        {
          label: '回收站',
          href: '/settings?tab=recycle',
          match: (p, sp) => p.startsWith('/settings') && sp.get('tab') === 'recycle',
        },
        {
          label: '黑名单',
          href: '/settings?tab=blacklist',
          match: (p, sp) => p.startsWith('/settings') && sp.get('tab') === 'blacklist',
        },
        {
          label: '业态默认规则',
          href: '/settings?tab=rules',
          match: (p, sp) => p.startsWith('/settings') && sp.get('tab') === 'rules',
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

  useEffect(() => {
    if (activeModule?.key) {
      setOpenModuleKeys((prev) => (prev.includes(activeModule.key) ? prev : [...prev, activeModule.key]));
    }
  }, [activeModule?.key]);

  if (loading || !profile) {
    return (
      <div className="mw-workspace-bg flex min-h-screen flex-col items-center justify-center gap-3 text-sm text-[#4f5368]">
        <MengineLogo className="h-9 w-9 animate-pulse" />
        <span className="tracking-tight text-[#526077]">正在进入工作空间...</span>
      </div>
    );
  }

  const handleAcknowledge = async (id: string) => {
    await apiRequest(`/api/v1/audit-alerts/${id}/acknowledge`, { method: 'POST' });
    await queryClient.invalidateQueries({ queryKey: ['audit-alerts'] });
  };

  const toggleModuleOpen = (mod: PrimaryModule) => {
    if (mod.subItems.length <= 1) {
      router.push(mod.defaultHref);
      return;
    }
    setOpenModuleKeys((prev) =>
      prev.includes(mod.key) ? prev.filter((k) => k !== mod.key) : [...prev, mod.key],
    );
  };

  const showFlyout = (key: string, el: HTMLElement) => {
    if (!sidebarCollapsed) return;
    if (flyoutTimerRef.current) clearTimeout(flyoutTimerRef.current);
    const rect = el.getBoundingClientRect();
    setFlyout({ key, top: Math.min(Math.max(58, rect.top - 4), window.innerHeight - 280) });
  };

  const scheduleHideFlyout = () => {
    if (flyoutTimerRef.current) clearTimeout(flyoutTimerRef.current);
    flyoutTimerRef.current = setTimeout(() => setFlyout(null), 160);
  };

  const cancelHideFlyout = () => {
    if (flyoutTimerRef.current) clearTimeout(flyoutTimerRef.current);
  };

  const unackedCount = alerts?.length ?? 0;
  const activeCompany = profile.availableCompanies.find((c) => c.companyId === profile.companyId);
  const contextTab = contextMenu ? tabs.find((t) => t.key === contextMenu.key) : null;
  const flyoutModule = flyout ? modules.find((m) => m.key === flyout.key) : null;

  return (
    <div className="mw-workspace-bg flex min-h-screen flex-col text-[#191b2e]">
      {/* Top Full-Width QFT AppHeader */}
      <header className="mw-glass-header sticky top-0 z-30 flex h-[52px] shrink-0 items-center">
        {/* Left Logo Slot aligned with Sidebar Width */}
        <Link
          href="/dashboard"
          title="Mengine 租住 · 回到首页"
          className={`flex h-full shrink-0 items-center border-r border-[#dce4ec]/70 transition-[width] duration-200 hover:bg-white/50 ${
            sidebarCollapsed ? 'w-[64px] justify-center' : 'w-[188px] gap-2.5 px-3.5'
          }`}
        >
          <MengineLogo className="h-[30px] w-[30px] shrink-0" />
          {!sidebarCollapsed && (
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[13.5px] font-semibold tracking-tight text-[#191b2e]">Mengine 租住</div>
              <div className="truncate text-[10px] text-[#8b8fa3]">智慧公寓工作台</div>
            </div>
          )}
        </Link>

        {/* Center Multi-Tab Strip (HeaderTabs) */}
        <div className="relative flex min-w-0 flex-1 items-center gap-1 px-2">
          <div
            ref={tabStripRef}
            className="mw-no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1 pr-6"
          >
            {tabs.map((t) => {
              const isActive = t.key === activeKey;
              return (
                <div
                  key={t.key}
                  data-tab-key={t.key}
                  onClick={() => router.push(t.href)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const x = Math.min(e.clientX, window.innerWidth - 170);
                    const y = Math.min(e.clientY, window.innerHeight - 180);
                    setContextMenu({ key: t.key, x, y });
                  }}
                  title={t.title}
                  className={`group mw-tab-item ${isActive ? 'mw-tab-item-active' : ''}`}
                >
                  {t.system ? (
                    <Home className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-[#245ce5]' : 'text-[#647189]'}`} />
                  ) : t.pinned ? (
                    <Pin className={`h-3 w-3 shrink-0 ${isActive ? 'text-[#245ce5]' : 'text-[#8b8fa3]'}`} />
                  ) : null}
                  <span>{t.title}</span>
                  {!t.system && (
                    <button
                      type="button"
                      aria-label={`关闭 ${t.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        closeTab(t.key);
                      }}
                      className={`rounded p-0.5 transition ${
                        isActive
                          ? 'text-[#647189] hover:bg-[#e4eeff] hover:text-[#185bb1]'
                          : 'text-[#8b8fa3] opacity-70 hover:bg-[#dce4ec]/60 hover:text-[#191b2e] group-hover:opacity-100'
                      }`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="pointer-events-none absolute right-10 top-0 bottom-0 w-7 bg-gradient-to-l from-white/95 to-transparent" />

          {/* Tab Actions Dropdown */}
          <div className="relative shrink-0">
            <button
              type="button"
              aria-label="页签操作菜单"
              onClick={(e) => {
                e.stopPropagation();
                setTabActionsOpen((v) => !v);
                setContextMenu(null);
                setUserMenuOpen(false);
              }}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#dce4ec]/70 bg-white/70 text-[#526077] transition hover:bg-white hover:text-[#191b2e]"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>

            {tabActionsOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="mw-popover absolute right-0 top-9 z-50 w-48 p-1.5 text-[12px]"
              >
                <div className="px-2.5 py-1 text-[11px] font-medium text-[#8b8fa3]">已打开页签 ({tabs.length})</div>
                <div className="max-h-48 overflow-y-auto">
                  {tabs.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => {
                        setTabActionsOpen(false);
                        router.push(t.href);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition ${
                        t.key === activeKey
                          ? 'bg-[#e4eeff] font-semibold text-[#185bb1]'
                          : 'text-[#4f5368] hover:bg-[#f3f6fa]'
                      }`}
                    >
                      <span className="truncate">{t.title}</span>
                      {t.pinned && <Pin className="h-3 w-3 shrink-0 text-[#8b8fa3]" />}
                    </button>
                  ))}
                </div>
                <div className="my-1 border-t border-[#e8eef5]" />
                <button
                  type="button"
                  onClick={() => {
                    setTabActionsOpen(false);
                    closeOtherTabs(activeKey);
                  }}
                  className="flex w-full rounded-lg px-2.5 py-1.5 text-left text-[#4f5368] hover:bg-[#f3f6fa]"
                >
                  关闭其他页签
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTabActionsOpen(false);
                    closeAllTabs();
                  }}
                  className="flex w-full rounded-lg px-2.5 py-1.5 text-left text-[#a43e42] hover:bg-[#fff6f5]"
                >
                  关闭全部页签
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right HeaderToolbar (QFT-Aligned Compact Utilities) */}
        <div className="flex shrink-0 items-center gap-1.5 pr-3">
          <button
            type="button"
            onClick={() => setQrModalOpen(true)}
            className="hidden h-[32px] items-center gap-1 rounded-[9px] border border-[#dce4ec]/80 bg-white/80 px-2.5 text-[12px] font-medium text-[#293746] transition hover:bg-white md:inline-flex"
          >
            <QrCode className="h-3.5 w-3.5 text-[#245ce5]" />
            <span>收款码</span>
          </button>

          {hasPermission(AUTH_CODES.FINANCE_BILL_VIEW) && (
            <Link
              href="/finance?tab=wallets"
              className="hidden h-[32px] items-center gap-1 rounded-[9px] border border-[#dce4ec]/80 bg-white/80 px-2.5 text-[12px] font-medium text-[#293746] transition hover:bg-white md:inline-flex"
            >
              <Wallet className="h-3.5 w-3.5 text-[#245ce5]" />
              <span>我的钱包</span>
            </Link>
          )}

          <Link
            href="/dashboard?openHomeSettings=1"
            className="hidden h-[32px] items-center gap-1 rounded-[9px] border border-[#dce4ec]/80 bg-white/80 px-2.5 text-[12px] font-medium text-[#293746] transition hover:bg-white lg:inline-flex"
          >
            <Settings className="h-3.5 w-3.5 text-[#245ce5]" />
            <span>首页设置</span>
          </Link>

          <button
            type="button"
            onClick={() => setHelpModalOpen(true)}
            className="hidden h-[32px] items-center gap-1 rounded-[9px] border border-[#dce4ec]/80 bg-white/80 px-2.5 text-[12px] font-medium text-[#293746] transition hover:bg-white xl:inline-flex"
          >
            <HelpCircle className="h-3.5 w-3.5 text-[#245ce5]" />
            <span>帮助中心</span>
          </button>

          {canAckAlerts && (
            <button
              type="button"
              onClick={() => setAlertDrawerOpen(true)}
              className="inline-flex h-[32px] items-center gap-1 rounded-[9px] border border-[#dce4ec]/80 bg-white/80 px-2.5 text-[12px] font-medium text-[#293746] transition hover:bg-white"
            >
              <Bell className="h-3.5 w-3.5 text-[#9a5b10]" />
              <span className="hidden sm:inline">消息</span>
              {unackedCount > 0 && (
                <span className="rounded-full bg-[#a43e42] px-1.5 py-0 text-[10px] font-semibold text-white tabular-nums">
                  {unackedCount > 99 ? '99+' : unackedCount}
                </span>
              )}
            </button>
          )}

          {/* City Switcher */}
          <MwSelect
            aria-label="城市切换"
            size="sm"
            leadingIcon={<MapPin className="h-3.5 w-3.5 text-[#245ce5]" />}
            value={selectedCityId}
            onChange={(e) => {
              const val = e.target.value;
              setSelectedCityId(val);
              try {
                window.localStorage.setItem(`mw_city_${profile.companyId}`, val);
              } catch {
                // ignore storage write failure
              }
            }}
            className="hidden w-[112px] xl:block"
          >
            <option value="">全部城市</option>
            {(citiesList || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.cityName}
              </option>
            ))}
          </MwSelect>

          {/* Compact Company Switcher */}
          <MwSelect
            aria-label="切换企业"
            size="sm"
            leadingIcon={<Building2 className="h-3.5 w-3.5 text-[#245ce5]" />}
            value={profile.companyId}
            onChange={(e) => void switchCompany(e.target.value)}
            className="w-[184px]"
          >
            {profile.availableCompanies.map((c) => (
              <option key={c.companyId} value={c.companyId}>
                {c.companyName}
              </option>
            ))}
          </MwSelect>

          {/* User Profile Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setUserMenuOpen((v) => !v);
                setTabActionsOpen(false);
                setContextMenu(null);
              }}
              className="flex h-[32px] items-center gap-1.5 rounded-[9px] border border-[#dce4ec]/85 bg-white/85 px-2 text-[12px] transition hover:bg-white"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#e4eeff] text-[11px] font-semibold text-[#185bb1]">
                {profile.displayName.slice(0, 1)}
              </span>
              <span className="hidden max-w-[84px] truncate font-medium text-[#191b2e] xl:inline">
                {profile.displayName}
              </span>
              <ChevronDown className="h-3 w-3 text-[#647189]" />
            </button>

            {userMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="mw-popover absolute right-0 top-9 z-50 w-56 p-2 text-[12px]"
              >
                <div className="rounded-lg bg-[#f3f6fa]/80 px-3 py-2">
                  <div className="font-semibold text-[#191b2e]">{profile.displayName}</div>
                  <div className="mt-0.5 text-[11px] text-[#647189] tabular-nums">{profile.phoneMasked}</div>
                  <div className="mt-1 text-[11px] text-[#526077]">
                    权限：{profile.isSuperManager ? '全企业管理' : DATA_RANGE_LABELS[profile.dataRange] || profile.dataRange}
                  </div>
                </div>
                <div className="my-1.5 border-t border-[#e8eef5]" />
                <button
                  type="button"
                  onClick={() => void logout().then(() => router.push('/login'))}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[#a43e42] transition hover:bg-[#fff6f5]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  退出登录
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Body Row: Single Collapsible Left Accordion Sidebar + Fluid Main Canvas */}
      <div className="flex min-h-[calc(100vh-52px)] flex-1">
        <aside
          className={`sticky top-[52px] flex h-[calc(100vh-52px)] shrink-0 flex-col justify-between border-r border-[#dce4ec]/80 bg-white/75 backdrop-blur-xl transition-[width] duration-200 ${
            sidebarCollapsed ? 'w-[64px]' : 'w-[188px]'
          }`}
        >
          <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-2.5">
            {modules.map((mod) => {
              const Icon = mod.icon;
              const isModuleActive = mod.key === activeModule?.key;
              const isOpen = openModuleKeys.includes(mod.key);

              if (sidebarCollapsed) {
                return (
                  <div
                    key={mod.key}
                    onMouseEnter={(e) => showFlyout(mod.key, e.currentTarget)}
                    onMouseLeave={scheduleHideFlyout}
                    className="flex justify-center"
                  >
                    <Link
                      href={mod.defaultHref}
                      title={mod.label}
                      className={`group flex h-11 w-12 flex-col items-center justify-center gap-0.5 rounded-[12px] text-[10px] font-medium transition ${
                        isModuleActive
                          ? 'bg-[#e4eeff] text-[#185bb1] shadow-[0_2px_10px_rgba(36,92,229,0.14)] ring-1 ring-[#245ce5]/15'
                          : 'text-[#4f5368] hover:bg-white hover:text-[#191b2e]'
                      }`}
                    >
                      <Icon className="h-[16px] w-[16px] transition-transform duration-150 group-hover:scale-110" />
                      <span>{mod.shortLabel}</span>
                    </Link>
                  </div>
                );
              }

              return (
                <div key={mod.key} className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => toggleModuleOpen(mod)}
                    className={`flex w-full items-center justify-between rounded-[10px] px-2.5 py-2 text-left text-[13px] transition ${
                      isModuleActive
                        ? 'bg-[#eef4ff] font-semibold text-[#185bb1]'
                        : 'font-medium text-[#3b4459] hover:bg-white/80 hover:text-[#191b2e]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Icon className={`h-4 w-4 shrink-0 ${isModuleActive ? 'text-[#245ce5]' : 'text-[#647189]'}`} />
                      <span className="truncate">{mod.label}</span>
                    </span>
                    {mod.subItems.length > 1 && (
                      <ChevronRight
                        className={`h-3.5 w-3.5 shrink-0 text-[#8b8fa3] transition-transform duration-150 ${
                          isOpen ? 'rotate-90 text-[#245ce5]' : ''
                        }`}
                      />
                    )}
                  </button>

                  {isOpen && mod.subItems.length > 1 && (
                    <div className="ml-3 space-y-0.5 border-l border-[#dce4ec]/80 pl-2 py-0.5">
                      {mod.subItems.map((sub) => {
                        const subActive = sub.match(pathname, searchParams);
                        return (
                          <Link
                            key={sub.href}
                            href={sub.href}
                            className={`flex items-center justify-between rounded-[8px] px-2.5 py-1.5 text-[12px] transition ${
                              subActive
                                ? 'bg-white font-semibold text-[#185bb1] shadow-[0_2px_8px_rgba(36,92,229,0.1)] ring-1 ring-[#245ce5]/10'
                                : 'text-[#526077] hover:bg-white/75 hover:text-[#191b2e]'
                            }`}
                          >
                            <span className="truncate">{sub.label}</span>
                            {subActive && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#245ce5]" />}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Bottom SidebarToggle Bar */}
          <div className="border-t border-[#e2e8f0]/80 p-2">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={sidebarCollapsed ? '展开导航菜单' : '收起导航菜单'}
              title={sidebarCollapsed ? '展开导航菜单' : '收起导航菜单'}
              className={`flex items-center rounded-[9px] text-[12px] font-medium text-[#526077] transition hover:bg-[#f2f5fb] hover:text-[#191b2e] ${
                sidebarCollapsed ? 'mx-auto h-8 w-8 justify-center' : 'w-full justify-between px-2.5 py-2'
              }`}
            >
              {!sidebarCollapsed && <span>收起导航</span>}
              {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          </div>
        </aside>

        {/* Right Main Content Area */}
        <main key={pathname} className="mw-page-enter min-w-0 flex-1 px-4 py-3.5">
          {children}
        </main>
      </div>

      {/* Collapsed Sidebar Hover Flyout Submenu */}
      {sidebarCollapsed && flyoutModule && flyout && (
        <div
          onMouseEnter={cancelHideFlyout}
          onMouseLeave={scheduleHideFlyout}
          style={{ left: 64, top: flyout.top }}
          className="fixed z-40 pl-1.5"
        >
          <div className="mw-popover w-44 p-1.5 text-[12px]">
            <div className="px-2.5 py-1.5 text-[11px] font-semibold text-[#191b2e] border-b border-[#f0f4f9] mb-1">
              {flyoutModule.label}
            </div>
            <div className="space-y-0.5">
              {flyoutModule.subItems.map((sub) => {
                const subActive = sub.match(pathname, searchParams);
                return (
                  <Link
                    key={sub.href}
                    href={sub.href}
                    onClick={() => setFlyout(null)}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 transition ${
                      subActive
                        ? 'bg-[#e4eeff] font-semibold text-[#185bb1]'
                        : 'text-[#4f5368] hover:bg-[#f3f6fa] hover:text-[#191b2e]'
                    }`}
                  >
                    <span>{sub.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Tab Context Menu */}
      {contextMenu && contextTab && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="mw-popover fixed z-50 w-40 p-1.5 text-[12px]"
        >
          {!contextTab.system && (
            <>
              <button
                type="button"
                onClick={() => {
                  togglePinTab(contextTab.key);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[#4f5368] hover:bg-[#f3f6fa]"
              >
                <Pin className="h-3.5 w-3.5 text-[#245ce5]" />
                {contextTab.pinned ? '取消固定' : '固定页签'}
              </button>
              <button
                type="button"
                onClick={() => {
                  closeTab(contextTab.key);
                  setContextMenu(null);
                }}
                className="flex w-full rounded-lg px-2.5 py-1.5 text-left text-[#4f5368] hover:bg-[#f3f6fa]"
              >
                关闭当前
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              closeOtherTabs(contextTab.key);
              setContextMenu(null);
            }}
            className="flex w-full rounded-lg px-2.5 py-1.5 text-left text-[#4f5368] hover:bg-[#f3f6fa]"
          >
            关闭其他页签
          </button>
          <button
            type="button"
            onClick={() => {
              closeRightTabs(contextTab.key);
              setContextMenu(null);
            }}
            className="flex w-full rounded-lg px-2.5 py-1.5 text-left text-[#4f5368] hover:bg-[#f3f6fa]"
          >
            关闭右侧页签
          </button>
          <div className="my-1 border-t border-[#e8eef5]" />
          <button
            type="button"
            onClick={() => {
              closeAllTabs();
              setContextMenu(null);
            }}
            className="flex w-full rounded-lg px-2.5 py-1.5 text-left text-[#a43e42] hover:bg-[#fff6f5]"
          >
            关闭全部页签
          </button>
        </div>
      )}

      {/* Online Collection QR Modal */}
      {qrModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <div className="w-full max-w-sm rounded-[20px] border border-[#dce4ec] bg-white p-6 text-center shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#f0f4f9] pb-3">
              <div className="text-left">
                <h3 className="text-[15px] font-semibold text-[#191b2e]">门店在线收款码</h3>
                <p className="text-[11px] text-[#647189]">{activeCompany?.companyName || '当前企业'}</p>
              </div>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                className="rounded-lg p-1 text-[#8b8fa3] hover:bg-[#f3f6fa]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="my-5 flex flex-col items-center">
              <div className="mw-well flex h-44 w-44 items-center justify-center rounded-[16px] p-4">
                <svg viewBox="0 0 120 120" className="h-36 w-36 text-[#191b2e]" aria-label="收款码示意">
                  <rect x="8" y="8" width="32" height="32" rx="4" fill="none" stroke="currentColor" strokeWidth="6" />
                  <rect x="17" y="17" width="14" height="14" rx="2" fill="currentColor" />
                  <rect x="80" y="8" width="32" height="32" rx="4" fill="none" stroke="currentColor" strokeWidth="6" />
                  <rect x="89" y="17" width="14" height="14" rx="2" fill="currentColor" />
                  <rect x="8" y="80" width="32" height="32" rx="4" fill="none" stroke="currentColor" strokeWidth="6" />
                  <rect x="17" y="89" width="14" height="14" rx="2" fill="currentColor" />
                  <path
                    d="M52 12h8v14h-8zM64 18h8v8h-8zM50 40h18v8H50zM12 52h16v8H12zM36 52h10v16H36zM56 54h12v12H56zM78 50h14v8H78zM98 52h14v14H98zM52 74h10v18H52zM72 72h16v10H72zM94 74h16v12H94zM72 92h10v20H72zM88 94h22v16H88z"
                    fill="#245ce5"
                  />
                </svg>
              </div>
              <p className="mt-3 text-[12px] text-[#526077]">租客扫码支付后流水将自动进入“日常账目 → 待平账”核销队列</p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setQrModalOpen(false)} className="mw-btn-secondary flex-1 py-2 text-[12px]">
                关闭
              </button>
              <Link
                href="/finance?tab=bills"
                onClick={() => setQrModalOpen(false)}
                className="mw-btn-primary flex-1 py-2 text-[12px] font-medium"
              >
                去核销流水
              </Link>
            </div>
          </div>
        </div>
      )}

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
                      {AUDIT_ALERT_TYPE_LABELS[al.alertType] || al.alertType}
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

      {/* Help Center Modal */}
      {helpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <div className="w-full max-w-lg rounded-[20px] border border-[#dce4ec] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#f0f4f9] pb-3">
              <div>
                <h3 className="text-[15px] font-semibold text-[#191b2e]">帮助中心与口径指南</h3>
                <p className="text-[11px] text-[#647189]">全房通对齐工作台 · 高频操作与口径说明</p>
              </div>
              <button
                type="button"
                onClick={() => setHelpModalOpen(false)}
                className="rounded-lg p-1 text-[#8b8fa3] hover:bg-[#f3f6fa]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-[12px] leading-relaxed text-[#4f5368]">
              <div className="rounded-[10px] bg-[#f8fbff] p-3">
                <div className="font-semibold text-[#191b2e]">1. 房源价格四口径</div>
                <p className="mt-1">收房价格（业主底价）、底价（最低可租底线）、定价（对外挂牌标准价）、出房价格（实际签约成交月租）。</p>
              </div>
              <div className="rounded-[10px] bg-[#f8fbff] p-3">
                <div className="font-semibold text-[#191b2e]">2. 权限与核心字段隔离</div>
                <p className="mt-1">可在「系统设置 → 员工授权 → 核心字段设置 / 职位权限」配置不同岗位与业务模式下敏感字段脱敏与跨店可见范围。</p>
              </div>
              <div className="rounded-[10px] bg-[#f8fbff] p-3">
                <div className="font-semibold text-[#191b2e]">3. 多页签工作区快捷操作</div>
                <p className="mt-1">右键点击顶部任意页签可固定、关闭当前、关闭其他或关闭右侧页签；点击左下角「收起导航」切换窄边栏模式。</p>
              </div>
            </div>
            <div className="mt-5 flex justify-end">
              <button type="button" onClick={() => setHelpModalOpen(false)} className="mw-btn-primary px-4 py-1.5 text-[12px] font-medium">
                我知道了
              </button>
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
