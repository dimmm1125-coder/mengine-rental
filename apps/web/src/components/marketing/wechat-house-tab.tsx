'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Eye, PauseCircle, Plus, QrCode, Search, Upload, X } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { normalizeMoneyInput } from '@/lib/format';
import { LISTING_CHANNEL_LABELS, LISTING_STATUS_BADGES } from '@/lib/labels';
import { useAuth } from '@/components/auth-provider';
import { MwSelect } from '@/components/mw-select';

interface WechatListingRow {
  id: string;
  roomId: string;
  storeName: string;
  houseCode: string;
  roomNumber: string;
  doorNumber: string;
  communityName: string;
  businessType: string;
  leaseState: string;
  roomPricingAmount: string;
  title: string;
  listedPrice: string;
  publishStatus: 'PUBLISHED' | 'UNLISTED';
  channels: string[];
  highlights: string | null;
  viewCount: number;
  inquiryCount: number;
  updatedAt: string;
}

interface WechatListingsPayload {
  summary: {
    total: number;
    publishedCount: number;
    unlistedCount: number;
    totalViews: number;
    totalInquiries: number;
  };
  items: WechatListingRow[];
}

export function MarketingWechatHouseTab({
  onNotify,
  onError,
}: {
  onNotify: (msg: string) => void;
  onError: (msg: string | null) => void;
}) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [publishStatus, setPublishStatus] = useState('');
  const [keyword, setKeyword] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [posterTarget, setPosterTarget] = useState<WechatListingRow | null>(null);
  const [form, setForm] = useState({
    roomId: '',
    title: '',
    listedPrice: '2800.00',
    channels: ['WECHAT'] as Array<'WECHAT' | 'XIANYU' | 'WUBA_58'>,
    highlights: '',
  });
  const [busy, setBusy] = useState(false);

  const qs = new URLSearchParams();
  if (publishStatus) qs.set('publishStatus', publishStatus);
  if (keyword.trim()) qs.set('keyword', keyword.trim());

  const { data } = useQuery({
    queryKey: ['marketing-wechat-listings', profile?.companyId, publishStatus, keyword],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<WechatListingsPayload>(`/api/v1/wechat/listings?${qs.toString()}`)).data,
  });

  const { data: rooms } = useQuery({
    queryKey: ['marketing-wechat-rooms', profile?.companyId],
    enabled: Boolean(profile && createOpen),
    queryFn: async () =>
      (await apiRequest<Array<{ id: string; houseCode: string; roomNumber: string; pricingAmount: string; communityName?: string }>>('/api/v1/rooms?pageSize=100')).data,
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['marketing-wechat-listings'] }),
      queryClient.invalidateQueries({ queryKey: ['wechat-listings'] }),
    ]);
  };

  const toggleStatus = async (row: WechatListingRow) => {
    onError(null);
    const next = row.publishStatus === 'PUBLISHED' ? 'UNLISTED' : 'PUBLISHED';
    try {
      await apiRequest(`/api/v1/wechat/listings/${row.id}`, {
        method: 'PATCH',
        body: { publishStatus: next },
      });
      onNotify(next === 'PUBLISHED' ? `已上架微信微店：${row.title}` : `已下架：${row.title}`);
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    const targetRoomId = form.roomId || rooms?.[0]?.id;
    if (!targetRoomId) {
      onError('请选择需要微信上架推广的房间');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/api/v1/wechat/listings', {
        method: 'POST',
        body: {
          roomId: targetRoomId,
          title: form.title.trim(),
          listedPrice: normalizeMoneyInput(form.listedPrice, '2800.00'),
          channels: form.channels.length ? form.channels : ['WECHAT'],
          highlights: form.highlights.trim() || null,
          publishStatus: 'PUBLISHED',
        },
      });
      setCreateOpen(false);
      onNotify('已完成微信微店上架，同步至「微信管理 · 微信发房」');
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '微信发房失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">微店上架中房源</div>
          <div className="mt-1 text-[20px] font-bold text-[#17784d] tabular-nums">{data?.summary.publishedCount ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">已下架房源</div>
          <div className="mt-1 text-[20px] font-bold text-[#647189] tabular-nums">{data?.summary.unlistedCount ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">微信端总浏览</div>
          <div className="mt-1 text-[20px] font-bold text-[#245ce5] tabular-nums">{data?.summary.totalViews ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">预约看房咨询</div>
          <div className="mt-1 text-[20px] font-bold text-[#191b2e] tabular-nums">{data?.summary.totalInquiries ?? 0}</div>
        </div>
      </div>

      <div className="mw-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eceff5] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#7a8699]" />
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜小区 / 门牌 / 推广标题"
                className="mw-input w-52 pl-8 text-[12px]"
              />
            </div>
            <MwSelect
              value={publishStatus}
              onChange={(e) => setPublishStatus(e.target.value)}
              options={[
                { value: '', label: '全部上架状态' },
                { value: 'PUBLISHED', label: '已上架' },
                { value: 'UNLISTED', label: '已下架' },
              ]}
              className="w-36"
            />
          </div>
          <div className="flex items-center gap-2">
            <Link href="/wechat?tab=listings" className="mw-btn mw-btn-outline text-[12px]">
              前往「微信发房」全量编辑
            </Link>
            <button
              type="button"
              onClick={() => {
                setForm({ roomId: '', title: '', listedPrice: '2800.00', channels: ['WECHAT'], highlights: '' });
                setCreateOpen(true);
              }}
              className="mw-btn mw-btn-primary text-[12px]"
            >
              <Plus className="h-3.5 w-3.5" /> 微店一键发房
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="mw-table">
            <thead>
              <tr>
                <th>推广标题与房间</th>
                <th>门店</th>
                <th>分发渠道</th>
                <th className="text-right">推广价</th>
                <th className="text-right">浏览 / 咨询</th>
                <th>状态</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {(data?.items || []).map((row) => {
                const badge = LISTING_STATUS_BADGES[row.publishStatus] || {
                  label: row.publishStatus,
                  className: 'bg-[#f2f5fb] text-[#526077]',
                };
                return (
                  <tr key={row.id}>
                    <td>
                      <div className="font-medium text-[#191b2e]">{row.title}</div>
                      <div className="text-[11px] text-[#647189]">
                        {row.communityName} {row.doorNumber} · {row.roomNumber}（{row.houseCode}）
                      </div>
                    </td>
                    <td className="text-[12px] text-[#526077]">{row.storeName}</td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {row.channels.map((ch) => (
                          <span key={ch} className="rounded bg-[#eff4ff] px-1.5 py-0.5 text-[10px] font-medium text-[#245ce5]">
                            {LISTING_CHANNEL_LABELS[ch] ?? ch}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="text-right font-semibold text-[#245ce5] tabular-nums">¥{row.listedPrice}</td>
                    <td className="text-right text-[12px] text-[#526077] tabular-nums">
                      {row.viewCount} / {row.inquiryCount}
                    </td>
                    <td>
                      <span className={badge.className}>{badge.label}</span>
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPosterTarget(row)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#245ce5] hover:bg-[#eff4ff]"
                        >
                          <QrCode className="h-3.5 w-3.5" /> 分享海报
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStatus(row)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#526077] hover:bg-[#f2f5fb]"
                        >
                          {row.publishStatus === 'PUBLISHED' ? (
                            <>
                              <PauseCircle className="h-3.5 w-3.5" /> 下架
                            </>
                          ) : (
                            <>
                              <Upload className="h-3.5 w-3.5" /> 上架
                            </>
                          )}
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

      {createOpen && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-[#191b2e]/40 p-4" onClick={() => setCreateOpen(false)}>
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-[16px] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#eceff5] pb-2.5">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">微店一键发房</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-[#7a8699]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-[12px]">
              <div>
                <label className="mb-1 block font-medium text-[#526077]">选择房间 *</label>
                <MwSelect
                  value={form.roomId}
                  onChange={(e) => {
                    const v = e.target.value;
                    const found = rooms?.find((r) => r.id === v);
                    setForm((p) => ({
                      ...p,
                      roomId: v,
                      listedPrice: found?.pricingAmount || p.listedPrice,
                      title: found ? `${found.communityName || found.houseCode} ${found.roomNumber} 精装好房` : p.title,
                    }));
                  }}
                  options={(rooms || []).map((r) => ({
                    value: r.id,
                    label: `${r.communityName || r.houseCode} · ${r.roomNumber}（¥${r.pricingAmount}）`,
                  }))}
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">推广标题 *</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">推广价(元/月) *</label>
                <input
                  required
                  value={form.listedPrice}
                  onChange={(e) => setForm((p) => ({ ...p, listedPrice: e.target.value }))}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">卖点标签</label>
                <input
                  value={form.highlights}
                  onChange={(e) => setForm((p) => ({ ...p, highlights: e.target.value }))}
                  placeholder="近地铁 · 独卫 · 民水民电"
                  className="mw-input w-full"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="mw-btn mw-btn-outline text-[12px]">
                取消
              </button>
              <button type="submit" disabled={busy} className="mw-btn mw-btn-primary text-[12px]">
                {busy ? '发布中...' : '立即上架微店'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 微店分享推广海报弹窗 */}
      {posterTarget && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-[#191b2e]/40 p-4" onClick={() => setPosterTarget(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-semibold text-[#191b2e]">微店房源分享海报（预览）</span>
              <button type="button" onClick={() => setPosterTarget(null)} className="text-[#7a8699]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="rounded-[14px] bg-gradient-to-br from-[#245ce5] to-[#1a3e9e] p-5 text-white">
              <div className="flex items-center gap-2 text-[11px] opacity-85">
                <Building2 className="h-3.5 w-3.5" /> {posterTarget.storeName} · 微信微店严选
              </div>
              <div className="mt-2 text-[16px] font-bold leading-snug">{posterTarget.title}</div>
              <div className="mt-1 text-[12px] opacity-90">
                {posterTarget.communityName} {posterTarget.doorNumber} · {posterTarget.roomNumber}
              </div>
              <div className="mt-4 flex items-end justify-between">
                <div>
                  <div className="text-[11px] opacity-80">月租特惠价</div>
                  <div className="text-[24px] font-bold tabular-nums">¥{posterTarget.listedPrice}</div>
                </div>
                <div className="flex h-16 w-16 flex-col items-center justify-center rounded-[10px] bg-white text-[#191b2e]">
                  <QrCode className="h-9 w-9 text-[#245ce5]" />
                  <span className="text-[9px]">扫码看房</span>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between text-[11px] text-[#647189]">
              <span className="inline-flex items-center gap-1">
                <Eye className="h-3.5 w-3.5" /> 已获浏览 {posterTarget.viewCount} 次
              </span>
              <button
                type="button"
                onClick={() => {
                  onNotify(`已复制房源【${posterTarget.title}】微店短链`);
                  setPosterTarget(null);
                }}
                className="mw-btn mw-btn-primary text-[12px]"
              >
                复制微店链接
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
