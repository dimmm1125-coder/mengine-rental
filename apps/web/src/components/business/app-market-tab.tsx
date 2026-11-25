'use client';

import React, { useState } from 'react';
import { AppWindow, CheckCircle2, PauseCircle, Sparkles } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import type { BusinessAppRow, BusinessOverviewPayload } from './types';

const SUB_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  ACTIVE: { label: '已正式开通', cls: 'bg-[#edf9f2] text-[#17784d]' },
  TRIAL: { label: '免费试用中', cls: 'bg-[#e4eeff] text-[#245ce5]' },
  DISABLED: { label: '已停用', cls: 'bg-[#f4f5f8] text-[#7a8699]' },
  UNSUBSCRIBED: { label: '未开通', cls: 'bg-[#f4f5f8] text-[#7a8699]' },
  EXPIRED: { label: '已到期', cls: 'bg-[#fff7ea] text-[#9a5b10]' },
};

export function BusinessAppMarketTab({
  data,
  onRefresh,
  onNotify,
  onError,
}: {
  data: BusinessOverviewPayload | undefined;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
  onError: (msg: string | null) => void;
}) {
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [busyCode, setBusyCode] = useState<string | null>(null);

  const categories = ['ALL', ...Array.from(new Set((data?.appCatalog || []).map((a) => a.appCategory)))];
  const filteredApps = (data?.appCatalog || []).filter((a) => categoryFilter === 'ALL' || a.appCategory === categoryFilter);

  const handleToggle = async (app: BusinessAppRow, nextStatus: 'TRIAL' | 'ACTIVE' | 'DISABLED') => {
    onError(null);
    setBusyCode(app.appCode);
    try {
      await apiRequest(`/api/v1/business/apps/${app.appCode}/toggle`, {
        method: 'POST',
        body: { subStatus: nextStatus },
      });
      const actionText = nextStatus === 'ACTIVE' ? '正式开通' : nextStatus === 'TRIAL' ? '开通 30 天试用' : '停用';
      onNotify(`已${actionText}应用【${app.appName}】`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusyCode(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="mw-card flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-[8px] px-3 py-1 text-[12px] font-medium transition ${
                categoryFilter === cat ? 'bg-[#245ce5] text-white' : 'bg-[#f2f5fb] text-[#526077] hover:bg-[#e5ecf8]'
              }`}
            >
              {cat === 'ALL' ? '全部生态应用' : cat}
            </button>
          ))}
        </div>
        <span className="text-[12px] text-[#647189]">
          当前已启用插件：<strong className="text-[#245ce5]">{data?.summary.activeAppsCount ?? 0}</strong> 款
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {filteredApps.map((app) => {
          const st = SUB_STATUS_MAP[app.subStatus] ?? SUB_STATUS_MAP.UNSUBSCRIBED;
          const isRunning = app.subStatus === 'ACTIVE' || app.subStatus === 'TRIAL';
          return (
            <div key={app.appCode} className="mw-card flex flex-col justify-between p-4">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#eff4ff] text-[#245ce5]">
                      <AppWindow className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[14px] font-semibold text-[#191b2e]">{app.appName}</span>
                        <span className="rounded bg-[#f2f5fb] px-1.5 py-0.5 text-[10px] text-[#526077]">{app.appCategory}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#7a8699]">
                        服务商：{app.providerName} · {app.pricingMode}
                      </div>
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${st.cls}`}>{st.label}</span>
                </div>

                <p className="text-[12px] leading-relaxed text-[#526077]">{app.description}</p>

                <div className="flex flex-wrap gap-1.5">
                  {app.highlights.map((h) => (
                    <span key={h} className="inline-flex items-center gap-1 rounded bg-[#f7f9fc] px-2 py-0.5 text-[11px] text-[#526077]">
                      <CheckCircle2 className="h-3 w-3 text-[#17784d]" /> {h}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[#eceff5] pt-3 text-[11px]">
                <span className="text-[#7a8699]">
                  {app.expiresAt ? `有效期至 ${app.expiresAt.slice(0, 10)}` : '开通即可启用对应适配器能力'}
                </span>
                <div className="flex items-center gap-1.5">
                  {!isRunning && (
                    <>
                      <button
                        type="button"
                        disabled={busyCode === app.appCode}
                        onClick={() => handleToggle(app, 'TRIAL')}
                        className="mw-btn mw-btn-outline text-[11px]"
                      >
                        <Sparkles className="h-3 w-3" /> 免费试用 30 天
                      </button>
                      <button
                        type="button"
                        disabled={busyCode === app.appCode}
                        onClick={() => handleToggle(app, 'ACTIVE')}
                        className="mw-btn mw-btn-primary text-[11px]"
                      >
                        立即开通
                      </button>
                    </>
                  )}
                  {app.subStatus === 'TRIAL' && (
                    <button
                      type="button"
                      disabled={busyCode === app.appCode}
                      onClick={() => handleToggle(app, 'ACTIVE')}
                      className="mw-btn mw-btn-primary text-[11px]"
                    >
                      转正式开通
                    </button>
                  )}
                  {isRunning && (
                    <button
                      type="button"
                      disabled={busyCode === app.appCode}
                      onClick={() => handleToggle(app, 'DISABLED')}
                      className="inline-flex items-center gap-1 rounded-[8px] border border-[#dce4ec] px-2.5 py-1 text-[11px] text-[#a43e42] hover:bg-[#fff1f0]"
                    >
                      <PauseCircle className="h-3.5 w-3.5" /> 停用插件
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
