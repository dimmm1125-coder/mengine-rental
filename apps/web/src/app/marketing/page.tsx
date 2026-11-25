'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Building2, Globe, Landmark, Megaphone, Share2, Ticket, Users } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { MarketingChufangtongTab } from '@/components/marketing/chufangtong-tab';
import { MarketingCouponsTab } from '@/components/marketing/coupons-tab';
import { MarketingPromotionTab } from '@/components/marketing/promotion-tab';
import { MarketingSupervisionTab } from '@/components/marketing/supervision-tab';
import { MarketingTenant58Tab } from '@/components/marketing/tenant58-tab';
import { MarketingWechatHouseTab } from '@/components/marketing/wechat-house-tab';

type MarketingTab = 'coupons' | 'promotion' | 'chufangtong' | 'tenant58' | 'wechat_house' | 'supervision';

function normalizeTab(raw: string | null): MarketingTab {
  if (
    raw === 'promotion' ||
    raw === 'chufangtong' ||
    raw === 'tenant58' ||
    raw === 'wechat_house' ||
    raw === 'supervision'
  ) {
    return raw;
  }
  return 'coupons';
}

function MarketingPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const tab = normalizeTab(searchParams.get('tab'));

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const switchTab = (next: MarketingTab) => {
    setErrorMsg(null);
    router.replace(`/marketing?tab=${next}`);
  };

  return (
    <AppShell>
      <div className="space-y-3">
        <h1 className="sr-only">营销推广中心</h1>

        <div className="mw-qft-toolbar mw-page-header">
          <div className="flex flex-wrap gap-1 rounded-[10px] border border-[#dce4ec] bg-[#f2f5fb] p-0.5 text-[12px] font-medium">
            {[
              { id: 'coupons', label: '代金券', icon: Ticket },
              { id: 'promotion', label: '房源推广', icon: Globe },
              { id: 'chufangtong', label: '出房通', icon: Share2 },
              { id: 'tenant58', label: '58 租客', icon: Users },
              { id: 'wechat_house', label: '微信发房', icon: Building2 },
              { id: 'supervision', label: '资金监管', icon: Landmark },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => switchTab(t.id as MarketingTab)}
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
          <div className="flex items-center gap-2 text-[12px] text-[#647189]">
            <Megaphone className="h-3.5 w-3.5 text-[#245ce5]" />
            <span>全房通 1:1 营销推广工作台</span>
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

        {tab === 'coupons' && <MarketingCouponsTab onNotify={setNotice} onError={setErrorMsg} />}
        {tab === 'promotion' && <MarketingPromotionTab onNotify={setNotice} onError={setErrorMsg} />}
        {tab === 'chufangtong' && <MarketingChufangtongTab onNotify={setNotice} onError={setErrorMsg} />}
        {tab === 'tenant58' && <MarketingTenant58Tab onNotify={setNotice} onError={setErrorMsg} />}
        {tab === 'wechat_house' && <MarketingWechatHouseTab onNotify={setNotice} onError={setErrorMsg} />}
        {tab === 'supervision' && <MarketingSupervisionTab onNotify={setNotice} onError={setErrorMsg} />}
      </div>
    </AppShell>
  );
}

export default function MarketingPage() {
  return (
    <Suspense fallback={<div className="p-6 text-[13px] text-[#647189]">正在加载营销推广工作台...</div>}>
      <MarketingPageContent />
    </Suspense>
  );
}
