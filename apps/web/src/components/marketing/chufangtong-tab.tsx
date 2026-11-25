'use client';

import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, PauseCircle, Plus, RefreshCw, Share2 } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/components/auth-provider';
import type { PromotionOverviewPayload } from './promotion-tab';

export function MarketingChufangtongTab({
  onNotify,
  onError,
}: {
  onNotify: (msg: string) => void;
  onError: (msg: string | null) => void;
}) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: ['marketing-chufangtong', profile?.companyId],
    enabled: Boolean(profile),
    queryFn: async () =>
      (await apiRequest<PromotionOverviewPayload>('/api/v1/marketing/promotion?channelCode=CHUFANGTONG')).data,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['marketing-chufangtong'] });
    await queryClient.invalidateQueries({ queryKey: ['marketing-promotion'] });
  };

  const cftChannel = data?.channels.find((c) => c.channelCode === 'CHUFANGTONG');
  const vacantCandidates = (data?.candidateRooms || []).filter((r) => r.leaseState === 'VACANT');

  const handleSync = async () => {
    onError(null);
    try {
      const res = await apiRequest<{ receipt: string; syncedListingCount: number }>(
        '/api/v1/marketing/promotion/channels/CHUFANGTONG/sync',
        { method: 'POST' },
      );
      onNotify(`出房通联合分发同步完成，回执：${res.data.receipt}`);
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '同步失败');
    }
  };

  const handleQuickPushRoom = async (room: PromotionOverviewPayload['candidateRooms'][number]) => {
    onError(null);
    try {
      await apiRequest('/api/v1/marketing/promotion/listings', {
        method: 'POST',
        body: {
          channelCode: 'CHUFANGTONG',
          roomId: room.id,
          roomAddress: room.label,
          businessType: (room.businessType as 'JOINT' | 'WHOLE' | 'CENTRALIZED') || 'JOINT',
          title: `出房通优选 · ${room.label} 可随时看房`,
          listedPrice: room.pricingAmount,
          publishStatus: 'PUBLISHED',
        },
      });
      onNotify(`已一键推送【${room.label}】至出房通分销池`);
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '一键推房失败');
    }
  };

  return (
    <div className="space-y-3">
      <div className="mw-card flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Share2 className="h-4 w-4 text-[#245ce5]" />
            <span className="text-[15px] font-semibold text-[#191b2e]">出房通联合分发工作台</span>
            <span className="rounded-full bg-[#e4eeff] px-2.5 py-0.5 text-[11px] font-medium text-[#245ce5]">
              {cftChannel?.authStatus === 'SANDBOX' ? '沙箱联运已接通' : '已授权'}
            </span>
          </div>
          <p className="text-[12px] text-[#647189]">
            绑定账户：{cftChannel?.accountName || '出房通联运专户'} ｜ 最近同步：
            {cftChannel?.lastSyncedAt ? cftChannel.lastSyncedAt.slice(0, 19).replace('T', ' ') : '尚未同步'} ｜ 回执：
            {cftChannel?.syncSummaryJson?.lastReceipt || '-'}
          </p>
        </div>
        <button type="button" onClick={handleSync} className="mw-btn mw-btn-primary text-[12px]">
          <RefreshCw className="h-3.5 w-3.5" /> 立即同步出房通库存
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="mw-card overflow-hidden">
          <div className="border-b border-[#eceff5] px-4 py-3 text-[13px] font-semibold text-[#191b2e]">
            可一键分发的空置房源池（{vacantCandidates.length} 间）
          </div>
          <div className="divide-y divide-[#eceff5]">
            {vacantCandidates.slice(0, 8).map((r) => (
              <div key={r.id} className="flex items-center justify-between px-4 py-2.5 text-[12px]">
                <div>
                  <div className="font-medium text-[#191b2e]">{r.label}</div>
                  <div className="text-[11px] text-[#7a8699]">定价 ¥{r.pricingAmount}/月</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleQuickPushRoom(r)}
                  className="inline-flex items-center gap-1 rounded-[8px] border border-[#dce4ec] px-2.5 py-1 text-[11px] font-medium text-[#245ce5] hover:bg-[#eff4ff]"
                >
                  <Plus className="h-3.5 w-3.5" /> 推入出房通
                </button>
              </div>
            ))}
            {vacantCandidates.length === 0 && (
              <div className="py-8 text-center text-[12px] text-[#7a8699]">暂无可推送空置房源</div>
            )}
          </div>
        </div>

        <div className="mw-card overflow-hidden">
          <div className="border-b border-[#eceff5] px-4 py-3 text-[13px] font-semibold text-[#191b2e]">
            出房通在线分发明细（{data?.listings.length ?? 0} 条）
          </div>
          <div className="divide-y divide-[#eceff5]">
            {(data?.listings || []).map((l) => (
              <div key={l.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[12px]">
                <div className="min-w-0">
                  <div className="truncate font-medium text-[#191b2e]">{l.title}</div>
                  <div className="text-[11px] text-[#647189]">
                    {l.roomAddress} · ¥{l.listedPrice} · 曝光 {l.viewsCount} / 线索 {l.inquiriesCount}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {l.publishStatus === 'PUBLISHED' ? (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/v1/marketing/promotion/listings/${l.id}/offline`, { method: 'POST' });
                        onNotify(`已暂停出房通分发：${l.roomAddress}`);
                        await refresh();
                      }}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#9a5b10] hover:bg-[#fff7ea]"
                    >
                      <PauseCircle className="h-3.5 w-3.5" /> 下架
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#7a8699]">
                      <CheckCircle2 className="h-3.5 w-3.5" /> {l.publishStatus}
                    </span>
                  )}
                </div>
              </div>
            ))}
            {(!data?.listings || data.listings.length === 0) && (
              <div className="py-8 text-center text-[12px] text-[#7a8699]">暂无出房通在线分发记录</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
