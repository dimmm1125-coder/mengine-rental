'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Home,
  LayoutDashboard,
  LogOut,
  Settings,
  Wallet,
  X,
} from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { apiRequest } from '@/lib/api';
import { useAuth } from './auth-provider';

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

export function AppShell({ children }: { children: React.ReactNode }) {
  const { profile, loading, switchCompany, logout, hasPermission } = useAuth();
  const pathname = usePathname();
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
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        正在验证会话与多租户上下文...
      </div>
    );
  }

  const navItems = [
    { href: '/dashboard', label: '工作台概览', icon: LayoutDashboard, show: true },
    { href: '/property', label: '房源与房态', icon: Home, show: hasPermission(AUTH_CODES.LEASE_HOUSING_VIEW) },
    { href: '/contracts', label: '合同中心', icon: FileText, show: hasPermission(AUTH_CODES.CONTRACT_TREATY_VIEW) },
    { href: '/finance', label: '财务账单与流水', icon: Wallet, show: hasPermission(AUTH_CODES.FINANCE_BILL_VIEW) },
    { href: '/approvals', label: '统一审批中心', icon: ClipboardCheck, show: hasPermission(AUTH_CODES.APPROVAL_BUSINESS_VIEW) },
    { href: '/settings', label: '组织与系统配置', icon: Settings, show: hasPermission(AUTH_CODES.MODULE_SYSTEM) || hasPermission(AUTH_CODES.SYSTEM_ORG_MANAGE) || hasPermission(AUTH_CODES.SYSTEM_RBAC_MANAGE) },
  ].filter((n) => n.show);

  const handleAcknowledge = async (id: string) => {
    await apiRequest(`/api/v1/audit-alerts/${id}/acknowledge`, { method: 'POST' });
    await queryClient.invalidateQueries({ queryKey: ['audit-alerts'] });
  };

  const unackedCount = alerts?.length ?? 0;

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Sidebar */}
      <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Building2 className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-900">mengine-rental</div>
            <div className="text-[11px] text-slate-500">Clean-Room SaaS</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-3 text-xs text-slate-500">
          <div>角色范围：{profile.isSuperManager ? '超级管理员 (全公司)' : `受限权限 (${profile.dataRange})`}</div>
          <div className="mt-1">RLS 租户隔离已激活</div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-6">
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">当前企业租户</span>
            <select
              aria-label="切换企业"
              value={profile.companyId}
              onChange={(e) => void switchCompany(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 shadow-sm focus:border-indigo-500 focus:outline-none"
            >
              {profile.availableCompanies.map((c) => (
                <option key={c.companyId} value={c.companyId}>
                  {c.companyName} ({c.companyCode})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-4">
            {canAckAlerts && (
              <button
                type="button"
                onClick={() => setAlertDrawerOpen(true)}
                className="relative flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                <Bell className="h-4 w-4 text-amber-600" />
                <span>强制待办提醒</span>
                {unackedCount > 0 && (
                  <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                    {unackedCount}
                  </span>
                )}
              </button>
            )}

            <div className="text-right">
              <div className="text-sm font-medium text-slate-800">{profile.displayName}</div>
              <div className="text-xs text-slate-500">{profile.phoneMasked}</div>
            </div>

            <button
              type="button"
              onClick={() => void logout().then(() => router.push('/login'))}
              className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              退出
            </button>
          </div>
        </header>

        <main className="flex-1 p-6">{children}</main>
      </div>

      {/* Audit Alert Slide-Over Drawer */}
      {alertDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">高敏感账务审计待办</h3>
                <p className="text-xs text-slate-500">账单变更与反平账红冲需逐条确认已读</p>
              </div>
              <button
                type="button"
                onClick={() => setAlertDrawerOpen(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {(!alerts || alerts.length === 0) && (
                <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                  暂无未确认的高敏审计提醒
                </div>
              )}
              {alerts?.map((al) => (
                <div key={al.id} className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                  <div className="flex items-center justify-between">
                    <span className="rounded bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                      {al.alertType}
                    </span>
                    <span className="text-xs text-slate-500">{al.createdAt.slice(0, 16).replace('T', ' ')}</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-800">{al.summaryText}</p>
                  {al.amountInvolved && (
                    <div className="mt-1 text-xs font-medium text-slate-600">涉及金额：¥{al.amountInvolved}</div>
                  )}
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => void handleAcknowledge(al.id)}
                      className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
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
