'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Globe, PauseCircle, Plus, RefreshCw, Search, Settings2, ShieldAlert, Trash2, X } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { normalizeMoneyInput } from '@/lib/format';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';

export interface PromotionChannelRow {
  channelCode: string;
  channelName: string;
  providerBadge: string;
  description: string;
  accountName: string | null;
  appKeyMasked: string | null;
  authStatus: 'UNBOUND' | 'AUTHORIZED' | 'EXPIRED' | 'SANDBOX';
  autoSyncPrice: boolean;
  autoOffShelfWhenRented: boolean;
  syncSummaryJson: { onlineCount?: number; lastReceipt?: string } | null;
  lastSyncedAt: string | null;
  publishedCount: number;
  pendingAuditCount: number;
  viewsTotal: number;
  inquiriesTotal: number;
}

export interface PromotionListingRow {
  id: string;
  roomId: string | null;
  channelCode: string;
  channelName: string;
  externalListingId: string | null;
  title: string;
  roomAddress: string;
  businessType: string;
  listedPrice: string;
  publishStatus: 'DRAFT' | 'PENDING_AUDIT' | 'PUBLISHED' | 'OFFLINE' | 'REJECTED';
  auditRemark: string | null;
  viewsCount: number;
  inquiriesCount: number;
  publishedAt: string | null;
  lastSyncedAt: string | null;
}

export interface PromotionOverviewPayload {
  summary: {
    boundChannelCount: number;
    publishedListingCount: number;
    pendingAuditCount: number;
    totalViews: number;
    totalInquiries: number;
  };
  channels: PromotionChannelRow[];
  listings: PromotionListingRow[];
  candidateRooms: Array<{
    id: string;
    label: string;
    businessType: string;
    leaseState: string;
    pricingAmount: string;
  }>;
}

const AUTH_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  SANDBOX: { label: '沙箱联调已授权', cls: 'bg-[#e4eeff] text-[#245ce5]' },
  AUTHORIZED: { label: '已正式授权', cls: 'bg-[#edf9f2] text-[#17784d]' },
  EXPIRED: { label: '授权已过期', cls: 'bg-[#fff7ea] text-[#9a5b10]' },
  UNBOUND: { label: '未绑定端口', cls: 'bg-[#f4f5f8] text-[#7a8699]' },
};

const PUBLISH_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  PUBLISHED: { label: '已上架曝光', cls: 'bg-[#edf9f2] text-[#17784d]' },
  PENDING_AUDIT: { label: '待发房审核', cls: 'bg-[#fff7ea] text-[#9a5b10]' },
  DRAFT: { label: '草稿', cls: 'bg-[#f2f5fb] text-[#526077]' },
  OFFLINE: { label: '已下架', cls: 'bg-[#f4f5f8] text-[#7a8699]' },
  REJECTED: { label: '审核驳回', cls: 'bg-[#fff1f0] text-[#a43e42]' },
};

export function MarketingPromotionTab({
  onNotify,
  onError,
}: {
  onNotify: (msg: string) => void;
  onError: (msg: string | null) => void;
}) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [channelFilter, setChannelFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [keyword, setKeyword] = useState('');

  const [configTarget, setConfigTarget] = useState<PromotionChannelRow | null>(null);
  const [configForm, setConfigForm] = useState({
    accountName: '',
    appKeyMasked: '',
    authStatus: 'SANDBOX' as 'UNBOUND' | 'AUTHORIZED' | 'EXPIRED' | 'SANDBOX',
    autoSyncPrice: true,
    autoOffShelfWhenRented: true,
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    channelCode: 'CHANNEL_58',
    roomId: '',
    roomAddress: '',
    businessType: 'JOINT' as 'JOINT' | 'WHOLE' | 'CENTRALIZED',
    title: '',
    listedPrice: '2800.00',
    publishStatus: 'PENDING_AUDIT' as 'DRAFT' | 'PENDING_AUDIT' | 'PUBLISHED',
  });

  const [deleteTarget, setDeleteTarget] = useState<PromotionListingRow | null>(null);
  const [busy, setBusy] = useState(false);

  const qs = new URLSearchParams();
  if (channelFilter) qs.set('channelCode', channelFilter);
  if (statusFilter) qs.set('publishStatus', statusFilter);
  if (keyword.trim()) qs.set('keyword', keyword.trim());

  const { data } = useQuery({
    queryKey: ['marketing-promotion', profile?.companyId, channelFilter, statusFilter, keyword],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<PromotionOverviewPayload>(`/api/v1/marketing/promotion?${qs.toString()}`)).data,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['marketing-promotion'] });
  };

  const openChannelConfig = (ch: PromotionChannelRow) => {
    setConfigTarget(ch);
    setConfigForm({
      accountName: ch.accountName || `明擎公寓-${ch.channelName}(沙箱)`,
      appKeyMasked: ch.appKeyMasked || '',
      authStatus: ch.authStatus === 'UNBOUND' ? 'SANDBOX' : ch.authStatus,
      autoSyncPrice: ch.autoSyncPrice,
      autoOffShelfWhenRented: ch.autoOffShelfWhenRented,
    });
  };

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configTarget) return;
    onError(null);
    setBusy(true);
    try {
      await apiRequest(`/api/v1/marketing/promotion/channels/${configTarget.channelCode}`, {
        method: 'PUT',
        body: {
          accountName: configForm.accountName.trim(),
          appKeyMasked: configForm.appKeyMasked.trim() || null,
          authStatus: configForm.authStatus,
          autoSyncPrice: configForm.autoSyncPrice,
          autoOffShelfWhenRented: configForm.autoOffShelfWhenRented,
        },
      });
      onNotify(`已保存渠道【${configTarget.channelName}】适配器授权配置`);
      setConfigTarget(null);
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '保存渠道配置失败');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncChannel = async (ch: PromotionChannelRow) => {
    onError(null);
    try {
      const res = await apiRequest<{ receipt: string; syncedListingCount: number }>(
        `/api/v1/marketing/promotion/channels/${ch.channelCode}/sync`,
        { method: 'POST' },
      );
      onNotify(`【${ch.channelName}】沙箱同步成功：回执号 ${res.data.receipt}（同步 ${res.data.syncedListingCount} 套在线房源）`);
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '渠道同步失败');
    }
  };

  const openCreateListing = () => {
    const firstRoom = data?.candidateRooms?.[0];
    setCreateForm({
      channelCode: 'CHANNEL_58',
      roomId: firstRoom?.id || '',
      roomAddress: firstRoom?.label || '',
      businessType: (firstRoom?.businessType as 'JOINT' | 'WHOLE' | 'CENTRALIZED') || 'JOINT',
      title: firstRoom ? `${firstRoom.label} 精装拎包入住` : '',
      listedPrice: firstRoom?.pricingAmount || '2800.00',
      publishStatus: 'PENDING_AUDIT',
    });
    setCreateOpen(true);
  };

  const handleCreateListing = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    setBusy(true);
    try {
      await apiRequest('/api/v1/marketing/promotion/listings', {
        method: 'POST',
        body: {
          channelCode: createForm.channelCode,
          roomId: createForm.roomId || null,
          roomAddress: createForm.roomAddress.trim(),
          businessType: createForm.businessType,
          title: createForm.title.trim(),
          listedPrice: normalizeMoneyInput(createForm.listedPrice, '2800.00'),
          publishStatus: createForm.publishStatus,
        },
      });
      setCreateOpen(false);
      onNotify('已提交房源推广分发记录');
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '新建推广记录失败');
    } finally {
      setBusy(false);
    }
  };

  const portalChannels = (data?.channels || []).filter((c) => c.channelCode !== 'CHUFANGTONG');

  return (
    <div className="space-y-3">
      <div className="rounded-[12px] border border-[#dce4ec] bg-[#f7f9fc] px-4 py-2.5 text-[12px] text-[#526077]">
        <strong className="text-[#191b2e]">外部推广通道 Adapter 架构说明：</strong>
        58同城、58品牌馆、贝壳、闲鱼、房天下、建融家园均已实现标准账号授权、自动改价同步、签约自动下架及发房审核闭环；未配置真实生产企业商户密钥时运行于<strong>洁净沙箱适配器模式</strong>。
      </div>

      {/* 6大主流外部端口授权卡片网格 */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {portalChannels.map((ch) => {
          const st = AUTH_STATUS_MAP[ch.authStatus] ?? AUTH_STATUS_MAP.UNBOUND;
          return (
            <div key={ch.channelCode} className="mw-card flex flex-col justify-between p-4">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Globe className="h-4 w-4 text-[#245ce5]" />
                      <span className="text-[14px] font-semibold text-[#191b2e]">{ch.channelName}</span>
                      <span className="rounded bg-[#f2f5fb] px-1.5 py-0.5 text-[10px] text-[#526077]">{ch.providerBadge}</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#647189]">{ch.description}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${st.cls}`}>{st.label}</span>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-[10px] bg-[#f7f9fc] px-3 py-2 text-center text-[11px]">
                  <div>
                    <div className="text-[#7a8699]">在线房源</div>
                    <div className="mt-0.5 font-semibold text-[#191b2e] tabular-nums">{ch.publishedCount}</div>
                  </div>
                  <div>
                    <div className="text-[#7a8699]">累计浏览</div>
                    <div className="mt-0.5 font-semibold text-[#245ce5] tabular-nums">{ch.viewsTotal}</div>
                  </div>
                  <div>
                    <div className="text-[#7a8699]">获客咨询</div>
                    <div className="mt-0.5 font-semibold text-[#17784d] tabular-nums">{ch.inquiriesTotal}</div>
                  </div>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-[#eceff5] pt-2.5 text-[11px] text-[#7a8699]">
                <span className="truncate">{ch.accountName ? `账号：${ch.accountName}` : '尚未配置端口商户账号'}</span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openChannelConfig(ch)}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-[#526077] hover:bg-[#f2f5fb]"
                  >
                    <Settings2 className="h-3.5 w-3.5" /> 配置
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSyncChannel(ch)}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-[#245ce5] hover:bg-[#eff4ff]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> 同步
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 全渠道推房与发房审核台账 */}
      <div className="mw-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eceff5] px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-[#191b2e]">房源推广发布与发房审核台账</span>
            <span className="rounded-full bg-[#fff7ea] px-2 py-0.5 text-[11px] text-[#9a5b10]">
              待审 {data?.summary.pendingAuditCount ?? 0}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#7a8699]" />
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜房源标题 / 地址 / 外部ID"
                className="mw-input w-48 pl-8 text-[12px]"
              />
            </div>
            <MwSelect
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              options={[
                { value: '', label: '全部渠道' },
                ...(data?.channels || []).map((c) => ({ value: c.channelCode, label: c.channelName })),
              ]}
              className="w-40"
            />
            <MwSelect
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { value: '', label: '全部状态' },
                { value: 'PUBLISHED', label: '已上架曝光' },
                { value: 'PENDING_AUDIT', label: '待发房审核' },
                { value: 'OFFLINE', label: '已下架' },
                { value: 'REJECTED', label: '审核驳回' },
              ]}
              className="w-36"
            />
            <button type="button" onClick={openCreateListing} className="mw-btn mw-btn-primary text-[12px]">
              <Plus className="h-3.5 w-3.5" /> 发布推房
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="mw-table">
            <thead>
              <tr>
                <th>渠道与外部编码</th>
                <th>推广标题与房间地址</th>
                <th className="text-right">挂牌月租</th>
                <th className="text-right">曝光 / 咨询</th>
                <th>状态 / 审核备注</th>
                <th>最近同步时间</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {(data?.listings || []).map((l) => {
                const st = PUBLISH_STATUS_MAP[l.publishStatus] ?? PUBLISH_STATUS_MAP.DRAFT;
                return (
                  <tr key={l.id}>
                    <td>
                      <div className="font-medium text-[#191b2e]">{l.channelName}</div>
                      <div className="font-mono text-[11px] text-[#7a8699]">{l.externalListingId || '-'}</div>
                    </td>
                    <td>
                      <div className="font-medium text-[#191b2e]">{l.title}</div>
                      <div className="text-[11px] text-[#647189]">{l.roomAddress}</div>
                    </td>
                    <td className="text-right font-semibold text-[#245ce5] tabular-nums">¥{l.listedPrice}</td>
                    <td className="text-right text-[12px] text-[#526077] tabular-nums">
                      {l.viewsCount} / {l.inquiriesCount}
                    </td>
                    <td>
                      <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${st.cls}`}>
                        {st.label}
                      </span>
                      {l.auditRemark && <div className="mt-0.5 text-[11px] text-[#7a8699]">{l.auditRemark}</div>}
                    </td>
                    <td className="text-[12px] text-[#7a8699] tabular-nums">
                      {l.lastSyncedAt ? l.lastSyncedAt.slice(0, 16).replace('T', ' ') : '未同步'}
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1">
                        {l.publishStatus === 'PENDING_AUDIT' && (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiRequest(`/api/v1/marketing/promotion/listings/${l.id}/audit`, {
                                  method: 'POST',
                                  body: { decision: 'APPROVE', auditRemark: '审核通过上线' },
                                });
                                onNotify(`发房审核通过：${l.title}`);
                                await refresh();
                              }}
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[#17784d] hover:bg-[#edf9f2]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> 过审上线
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiRequest(`/api/v1/marketing/promotion/listings/${l.id}/audit`, {
                                  method: 'POST',
                                  body: { decision: 'REJECT', auditRemark: '图片不清晰或价格与主档不符' },
                                });
                                onNotify(`已驳回发房：${l.title}`);
                                await refresh();
                              }}
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[#9a5b10] hover:bg-[#fff7ea]"
                            >
                              <ShieldAlert className="h-3.5 w-3.5" /> 驳回
                            </button>
                          </>
                        )}
                        {l.publishStatus === 'PUBLISHED' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiRequest(`/api/v1/marketing/promotion/listings/${l.id}/offline`, { method: 'POST' });
                              onNotify(`已从【${l.channelName}】下架房源`);
                              await refresh();
                            }}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#526077] hover:bg-[#f2f5fb]"
                          >
                            <PauseCircle className="h-3.5 w-3.5" /> 下架
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(l)}
                          className="rounded px-2 py-1 text-[11px] text-[#a43e42] hover:bg-[#fff1f0]"
                          title="删除"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 渠道适配器配置弹窗 */}
      {configTarget && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-[#191b2e]/40 p-4" onClick={() => setConfigTarget(null)}>
          <form
            onSubmit={handleSaveChannel}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-[16px] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#eceff5] pb-2.5">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">配置推广渠道 · {configTarget.channelName}</h3>
              <button type="button" onClick={() => setConfigTarget(null)} className="text-[#7a8699]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-[12px]">
              <div>
                <label className="mb-1 block font-medium text-[#526077]">渠道商户账号名称 *</label>
                <input
                  required
                  value={configForm.accountName}
                  onChange={(e) => setConfigForm((p) => ({ ...p, accountName: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">AppKey / 端口识别码（脱敏保存）</label>
                <input
                  value={configForm.appKeyMasked}
                  onChange={(e) => setConfigForm((p) => ({ ...p, appKeyMasked: e.target.value }))}
                  placeholder="留空则使用受控沙箱适配器凭据"
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">授权运行模式</label>
                <MwSelect
                  value={configForm.authStatus}
                  onChange={(e) =>
                    setConfigForm((p) => ({ ...p, authStatus: e.target.value as 'UNBOUND' | 'AUTHORIZED' | 'EXPIRED' | 'SANDBOX' }))
                  }
                  options={[
                    { value: 'SANDBOX', label: '沙箱联调模式（免外部凭据）' },
                    { value: 'AUTHORIZED', label: '生产正式授权' },
                    { value: 'UNBOUND', label: '暂不绑定' },
                  ]}
                />
              </div>
              <label className="flex items-center gap-2 text-[#526077]">
                <input
                  type="checkbox"
                  checked={configForm.autoSyncPrice}
                  onChange={(e) => setConfigForm((p) => ({ ...p, autoSyncPrice: e.target.checked }))}
                />
                <span>房间调价时自动向该渠道推送最新出房定价</span>
              </label>
              <label className="flex items-center gap-2 text-[#526077]">
                <input
                  type="checkbox"
                  checked={configForm.autoOffShelfWhenRented}
                  onChange={(e) => setConfigForm((p) => ({ ...p, autoOffShelfWhenRented: e.target.checked }))}
                />
                <span>签署租客合同后自动触发渠道下架防超卖</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setConfigTarget(null)} className="mw-btn mw-btn-outline text-[12px]">
                取消
              </button>
              <button type="submit" disabled={busy} className="mw-btn mw-btn-primary text-[12px]">
                {busy ? '保存中...' : '保存配置'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 发布推房弹窗 */}
      {createOpen && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-[#191b2e]/40 p-4" onClick={() => setCreateOpen(false)}>
          <form
            onSubmit={handleCreateListing}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg space-y-3 rounded-[16px] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#eceff5] pb-2.5">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">发布房源到外部推广端口</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-[#7a8699]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-[12px]">
              <div>
                <label className="mb-1 block font-medium text-[#526077]">目标渠道</label>
                <MwSelect
                  value={createForm.channelCode}
                  onChange={(e) => setCreateForm((p) => ({ ...p, channelCode: e.target.value }))}
                  options={(data?.channels || []).map((c) => ({ value: c.channelCode, label: c.channelName }))}
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">挂牌房源</label>
                <MwSelect
                  value={createForm.roomId}
                  onChange={(e) => {
                    const v = e.target.value;
                    const found = data?.candidateRooms.find((r) => r.id === v);
                    setCreateForm((p) => ({
                      ...p,
                      roomId: v,
                      roomAddress: found?.label || p.roomAddress,
                      listedPrice: found?.pricingAmount || p.listedPrice,
                      title: found ? `${found.label} 精装拎包入住` : p.title,
                    }));
                  }}
                  options={[
                    { value: '', label: '自定义填写房源' },
                    ...(data?.candidateRooms || []).map((r) => ({ value: r.id, label: r.label })),
                  ]}
                />
              </div>
              <div className="col-span-2">
                <label className="mb-1 block font-medium text-[#526077]">推广标题 *</label>
                <input
                  required
                  value={createForm.title}
                  onChange={(e) => setCreateForm((p) => ({ ...p, title: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div className="col-span-2">
                <label className="mb-1 block font-medium text-[#526077]">房间地址 *</label>
                <input
                  required
                  value={createForm.roomAddress}
                  onChange={(e) => setCreateForm((p) => ({ ...p, roomAddress: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">挂牌月租(元) *</label>
                <input
                  required
                  value={createForm.listedPrice}
                  onChange={(e) => setCreateForm((p) => ({ ...p, listedPrice: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">提交方式</label>
                <MwSelect
                  value={createForm.publishStatus}
                  onChange={(e) => setCreateForm((p) => ({ ...p, publishStatus: e.target.value as 'DRAFT' | 'PENDING_AUDIT' | 'PUBLISHED' }))}
                  options={[
                    { value: 'PENDING_AUDIT', label: '提交发房审核' },
                    { value: 'PUBLISHED', label: '直接上架推广' },
                  ]}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="mw-btn mw-btn-outline text-[12px]">
                取消
              </button>
              <button type="submit" disabled={busy} className="mw-btn mw-btn-primary text-[12px]">
                {busy ? '提交中...' : '确认发布'}
              </button>
            </div>
          </form>
        </div>
      )}

      <MwConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除推广发房记录"
        description={`确认删除渠道【${deleteTarget?.channelName ?? ''}】上的推房记录“${deleteTarget?.title ?? ''}”？`}
        confirmText="确认删除"
        tone="danger"
        loading={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setBusy(true);
          try {
            await apiRequest(`/api/v1/marketing/promotion/listings/${deleteTarget.id}`, { method: 'DELETE' });
            onNotify('已删除推广发房记录');
            setDeleteTarget(null);
            await refresh();
          } catch (err) {
            onError(err instanceof Error ? err.message : '删除失败');
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
