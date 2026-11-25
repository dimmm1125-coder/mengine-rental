'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppWindow, Coins, ShoppingBag, Store } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { BusinessAppMarketTab } from '@/components/business/app-market-tab';
import { BusinessOnlineStoreTab } from '@/components/business/online-store-tab';
import { BusinessRechargeTab } from '@/components/business/recharge-tab';
import type { BusinessOverviewPayload } from '@/components/business/types';

type BusinessTab = 'online_store' | 'recharge' | 'app_market';

function normalizeTab(raw: string | null): BusinessTab {
  if (raw === 'recharge' || raw === 'app_market') return raw;
  return 'online_store';
}

function BusinessPageContent() {
  const { profile } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const tab = normalizeTab(searchParams.get('tab'));

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ['business-overview', profile?.companyId],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<BusinessOverviewPayload>('/api/v1/business/overview')).data,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['business-overview'] });
  };

  const switchTab = (next: BusinessTab) => {
    setErrorMsg(null);
    router.replace(`/business?tab=${next}`);
  };

  const smsQuota = data?.quotas.find((q) => q.quotaType === 'SMS_COUNT');
  const roomQuota = data?.quotas.find((q) => q.quotaType === 'ROOM_COUNT');
  const eSignQuota = data?.quotas.find((q) => q.quotaType === 'ELECTRONIC_CONTRACT');

  return (
    <AppShell>
      <div className="space-y-3">
        <h1 className="sr-only">商务中心</h1>

        <div className="mw-qft-toolbar mw-page-header">
          <div className="flex flex-wrap gap-1 rounded-[10px] border border-[#dce4ec] bg-[#f2f5fb] p-0.5 text-[12px] font-medium">
            {[
              { id: 'online_store', label: '在线商城', icon: ShoppingBag },
              { id: 'recharge', label: '充值缴费', icon: Coins },
              { id: 'app_market', label: '应用市场', icon: AppWindow },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => switchTab(t.id as BusinessTab)}
                  className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 whitespace-nowrap transition ${
                    tab === t.id ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077] hover:text-[#191b2e]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#526077]">
            <span className="inline-flex items-center gap-1 font-medium text-[#191b2e]">
              <Store className="h-3.5 w-3.5 text-[#245ce5]" /> 核心配额余量：
            </span>
            <span className="tabular-nums">
              房间 <strong className="text-[#245ce5]">{roomQuota?.remainingAmount ?? '-'}</strong>
            </span>
            <span className="tabular-nums">
              短信 <strong className="text-[#245ce5]">{smsQuota?.remainingAmount ?? '-'}</strong>
            </span>
            <span className="tabular-nums">
              电子合同 <strong className="text-[#245ce5]">{eSignQuota?.remainingAmount ?? '-'}</strong>
            </span>
          </div>
        </div>

        {notice && (
          <div className="flex items-center justify-between rounded-[10px] border border-[#bce3ce] bg-[#edf9f2] px-4 py-2 text-[12px] text-[#17784d]">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="text-[#17784d] underline">
              关闭
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="flex items-center justify-between rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)} className="text-[#a43e42] underline">
              关闭
            </button>
          </div>
        )}

        {tab === 'online_store' && (
          <BusinessOnlineStoreTab data={data} onRefresh={refresh} onNotify={setNotice} onError={setErrorMsg} />
        )}
        {tab === 'recharge' && (
          <BusinessRechargeTab data={data} onRefresh={refresh} onNotify={setNotice} onError={setErrorMsg} />
        )}
        {tab === 'app_market' && (
          <BusinessAppMarketTab data={data} onRefresh={refresh} onNotify={setNotice} onError={setErrorMsg} />
        )}
      </div>
    </AppShell>
  );
}

export default function BusinessPage() {
  return (
    <Suspense fallback={<div className="p-6 text-[13px] text-[#647189]">正在加载商务中心...</div>}>
      <BusinessPageContent />
    </Suspense>
  );
}
