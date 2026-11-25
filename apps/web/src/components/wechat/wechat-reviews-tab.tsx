'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, PhoneCall, Plus, Search, Star, ThumbsDown, Trash2, X } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';

interface WechatReviewItem {
  id: string;
  roomAddress: string;
  storeName: string | null;
  tenantName: string;
  tenantPhoneMasked: string;
  sceneType: 'SIGN' | 'CHECKIN' | 'REPAIR' | 'CLEANING' | 'CHECKOUT' | 'BUTLER';
  overallScore: number;
  responseScore: number;
  attitudeScore: number;
  professionalScore: number;
  tags: string[];
  comment: string;
  isLowScore: boolean;
  butlerName: string | null;
  followStatus: 'NONE' | 'PENDING_VISIT' | 'VISITED';
  followNote: string | null;
  followByName: string | null;
  followedAt: string | null;
  createdAt: string;
}

interface WechatReviewsPayload {
  summary: {
    total: number;
    avgOverallScore: string;
    goodRatePct: string;
    lowScoreCount: number;
    pendingVisitCount: number;
    visitCompletionPct: string;
  };
  items: WechatReviewItem[];
}

const SCENE_LABELS: Record<string, string> = {
  SIGN: '签约服务',
  CHECKIN: '入住体验',
  REPAIR: '维修服务',
  CLEANING: '保洁服务',
  CHECKOUT: '退房服务',
  BUTLER: '管家日常',
};

const FOLLOW_BADGES: Record<string, { label: string; cls: string }> = {
  NONE: { label: '无需回访', cls: 'border-[#dce4ec] bg-[#f3f6fa] text-[#526077]' },
  PENDING_VISIT: { label: '低分待回访', cls: 'border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]' },
  VISITED: { label: '已回访闭环', cls: 'border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]' },
};

export function WechatReviewsTab({ onNotify }: { onNotify: (msg: string) => void }) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [sceneFilter, setSceneFilter] = useState('');
  const [followFilter, setFollowFilter] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [keyword, setKeyword] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    roomAddress: '',
    tenantName: '',
    sceneType: 'REPAIR' as WechatReviewItem['sceneType'],
    overallScore: '5',
    butlerName: '浦东示例管家',
    comment: '',
  });

  const [visitTarget, setVisitTarget] = useState<WechatReviewItem | null>(null);
  const [visitNote, setVisitNote] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<WechatReviewItem | null>(null);

  const qs = new URLSearchParams();
  if (sceneFilter) qs.set('sceneType', sceneFilter);
  if (followFilter) qs.set('followStatus', followFilter);
  if (lowOnly) qs.set('lowScoreOnly', 'true');
  if (keyword.trim()) qs.set('keyword', keyword.trim());

  const { data } = useQuery({
    queryKey: ['wechat-reviews', profile?.companyId, sceneFilter, followFilter, lowOnly, keyword],
    enabled: Boolean(profile),
    queryFn: async () =>
      (await apiRequest<WechatReviewsPayload>(`/api/v1/wechat/reviews?${qs.toString()}`)).data,
  });

  const refreshReviews = async () => {
    await queryClient.invalidateQueries({ queryKey: ['wechat-reviews'] });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const score = Math.min(5, Math.max(1, Number(form.overallScore) || 5));
    await apiRequest('/api/v1/wechat/reviews', {
      method: 'POST',
      body: {
        roomAddress: form.roomAddress.trim(),
        tenantName: form.tenantName.trim(),
        sceneType: form.sceneType,
        overallScore: score,
        responseScore: score,
        attitudeScore: score,
        professionalScore: score,
        tags: score >= 4 ? ['服务满意'] : ['需改进'],
        comment: form.comment.trim(),
        butlerName: form.butlerName.trim() || null,
      },
    });
    setCreateOpen(false);
    setForm({ roomAddress: '', tenantName: '', sceneType: 'REPAIR', overallScore: '5', butlerName: '浦东示例管家', comment: '' });
    onNotify(score <= 2 ? '已录入评价，低分差评自动进入待回访队列' : '已录入租客服务评价');
    await refreshReviews();
  };

  const handleFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!visitTarget) return;
    await apiRequest(`/api/v1/wechat/reviews/${visitTarget.id}/follow-up`, {
      method: 'POST',
      body: { followNote: visitNote.trim() },
    });
    setVisitTarget(null);
    setVisitNote('');
    onNotify('已完成评价回访与整改闭环登记');
    await refreshReviews();
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">评价总样本</div>
          <div className="mt-1 text-[20px] font-bold text-[#191b2e] tabular-nums">{data?.summary.total ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">综合满意度均分</div>
          <div className="mt-1 text-[20px] font-bold text-[#245ce5] tabular-nums">{data?.summary.avgOverallScore ?? '0.00'} 分</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">服务好评率 (4-5星)</div>
          <div className="mt-1 text-[20px] font-bold text-[#216c54] tabular-nums">{data?.summary.goodRatePct ?? '0.0'}%</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">待回访低分差评</div>
          <div className="mt-1 text-[20px] font-bold text-[#a43e42] tabular-nums">{data?.summary.pendingVisitCount ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">差评回访闭环率</div>
          <div className="mt-1 text-[20px] font-bold text-[#191b2e] tabular-nums">{data?.summary.visitCompletionPct ?? '100.0'}%</div>
        </div>
      </div>

      <div className="mw-card flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <MwSelect size="sm" value={sceneFilter} onChange={(e) => setSceneFilter(e.target.value)} className="w-[125px]">
            <option value="">全部评价场景</option>
            <option value="SIGN">签约服务</option>
            <option value="CHECKIN">入住体验</option>
            <option value="REPAIR">维修服务</option>
            <option value="CLEANING">保洁服务</option>
            <option value="CHECKOUT">退房服务</option>
            <option value="BUTLER">管家日常</option>
          </MwSelect>
          <MwSelect size="sm" value={followFilter} onChange={(e) => setFollowFilter(e.target.value)} className="w-[125px]">
            <option value="">全部回访状态</option>
            <option value="PENDING_VISIT">低分待回访</option>
            <option value="VISITED">已回访闭环</option>
            <option value="NONE">无需回访</option>
          </MwSelect>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-[#a43e42]">
            <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
            仅看差评 (≤2星)
          </label>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8b8fa3]" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜房源 / 租客 / 管家 / 评语"
              className="h-[32px] w-48 rounded-[8px] border border-[#dce4ec] pl-8 pr-2.5 text-[12px]"
            />
          </div>
        </div>

        <button type="button" onClick={() => setCreateOpen(true)} className="mw-btn-primary inline-flex h-[32px] items-center gap-1.5 px-3 text-[12px] font-medium">
          <Plus className="h-3.5 w-3.5" /> 模拟问卷评价
        </button>
      </div>

      <div className="mw-card overflow-x-auto">
        <table className="w-full text-left text-[12px]">
          <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
            <tr>
              <th className="px-3 py-2.5">租客 / 房源与场景</th>
              <th className="px-3 py-2.5">综合星级评分</th>
              <th className="px-3 py-2.5">标签与评价原文</th>
              <th className="px-3 py-2.5">责任管家 / 回访状态</th>
              <th className="px-3 py-2.5">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f3f6fa]">
            {data?.items.map((r) => {
              const fb = FOLLOW_BADGES[r.followStatus] || FOLLOW_BADGES.NONE;
              return (
                <tr key={r.id} className="hover:bg-[#f8fbff]">
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <div className="font-semibold text-[#191b2e]">
                      {r.tenantName} <span className="font-mono text-[11px] font-normal text-[#8b8fa3]">({r.tenantPhoneMasked})</span>
                    </div>
                    <div className="text-[11px] text-[#647189]">
                      {r.roomAddress} · <span className="text-[#245ce5]">{SCENE_LABELS[r.sceneType] || r.sceneType}</span>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`h-3.5 w-3.5 ${
                            s <= r.overallScore ? 'fill-[#f59e0b] text-[#f59e0b]' : 'text-[#dce4ec]'
                          }`}
                        />
                      ))}
                      <span className="ml-1 font-semibold tabular-nums text-[#191b2e]">{r.overallScore}.0</span>
                    </div>
                    {r.isLowScore && (
                      <span className="mt-1 inline-flex items-center gap-0.5 text-[10.5px] font-medium text-[#a43e42]">
                        <ThumbsDown className="h-3 w-3" /> 低分预警
                      </span>
                    )}
                  </td>
                  <td className="max-w-md px-3 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      {(r.tags || []).map((tg, i) => (
                        <span key={i} className="rounded bg-[#f3f6fa] px-1.5 py-0.2 text-[10px] text-[#526077]">
                          {tg}
                        </span>
                      ))}
                    </div>
                    <div className="mt-1 text-[#191b2e]">{r.comment}</div>
                    {r.followNote && (
                      <div className="mt-1 rounded bg-[#edf8f2] px-2 py-1 text-[11px] text-[#216c54]">
                        回访记录（{r.followByName || '-'}）：{r.followNote}
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${fb.cls}`}>
                      {fb.label}
                    </span>
                    <div className="mt-0.5 text-[10.5px] text-[#8b8fa3]">
                      责任人：{r.butlerName || '-'} · {r.storeName || '-'}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <div className="flex items-center gap-1.5">
                      {r.followStatus !== 'VISITED' && (
                        <button
                          type="button"
                          onClick={() => {
                            setVisitTarget(r);
                            setVisitNote('');
                          }}
                          className="mw-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium"
                        >
                          <PhoneCall className="h-3 w-3" /> 登记回访
                        </button>
                      )}
                      {r.followStatus === 'VISITED' && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#216c54]">
                          <CheckCircle2 className="h-3.5 w-3.5" /> 已回访
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(r)}
                        className="inline-flex items-center gap-1 rounded-[7px] border border-[#f3c9cb] bg-[#fff6f5] px-2 py-1 text-[11px] text-[#a43e42]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Create Review Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <form onSubmit={(e) => void handleCreate(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#f0f4f9] pb-2">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">录入租客服务满意度评价</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="rounded p-1 text-[#8b8fa3]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12px] text-[#526077]">租客姓名</label>
                <input required value={form.tenantName} onChange={(e) => setForm({ ...form, tenantName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">服务场景</label>
                <MwSelect size="md" value={form.sceneType} onChange={(e) => setForm({ ...form, sceneType: e.target.value as WechatReviewItem['sceneType'] })} className="mt-1 w-full">
                  <option value="SIGN">签约服务</option>
                  <option value="CHECKIN">入住体验</option>
                  <option value="REPAIR">维修服务</option>
                  <option value="CLEANING">保洁服务</option>
                  <option value="CHECKOUT">退房服务</option>
                  <option value="BUTLER">管家日常</option>
                </MwSelect>
              </div>
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">关联房源地址</label>
              <input required placeholder="如：张江碧波苑 101室 · A室" value={form.roomAddress} onChange={(e) => setForm({ ...form, roomAddress: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12px] text-[#526077]">综合评分（1-5星，≤2自动标差评）</label>
                <MwSelect size="md" value={form.overallScore} onChange={(e) => setForm({ ...form, overallScore: e.target.value })} className="mt-1 w-full">
                  <option value="5">5 星（非常满意）</option>
                  <option value="4">4 星（比较满意）</option>
                  <option value="3">3 星（一般）</option>
                  <option value="2">2 星（不满意 · 触发回访）</option>
                  <option value="1">1 星（极差 · 触发高优回访）</option>
                </MwSelect>
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">服务管家</label>
                <input value={form.butlerName} onChange={(e) => setForm({ ...form, butlerName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">评价内容</label>
              <textarea required rows={3} value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} className="mt-1 w-full rounded-[8px] border border-[#dce4ec] p-2.5 text-[12px]" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
              <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px] font-medium">提交评价</button>
            </div>
          </form>
        </div>
      )}

      {/* Follow-up Modal */}
      {visitTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <form onSubmit={(e) => void handleFollowUp(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
            <h3 className="text-[15px] font-semibold text-[#191b2e]">客户评价回访登记 — {visitTarget.tenantName}</h3>
            <div className="rounded-[10px] bg-[#fff6f5] p-2.5 text-[12px] text-[#a43e42]">
              租客原评（{visitTarget.overallScore}星）：{visitTarget.comment}
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">电话致歉 / 整改回访记录</label>
              <textarea required rows={3} placeholder="记录整改方案及客户最新满意度确认..." value={visitNote} onChange={(e) => setVisitNote(e.target.value)} className="mt-1 w-full rounded-[8px] border border-[#dce4ec] p-2.5 text-[12px]" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setVisitTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
              <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px] font-medium">确认回访闭环</button>
            </div>
          </form>
        </div>
      )}

      <MwConfirmDialog
        open={Boolean(deleteTarget)}
        title="确认删除该服务评价记录？"
        description={`将移除租客「${deleteTarget?.tenantName || ''}」的评价记录。`}
        confirmText="确认删除"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await apiRequest(`/api/v1/wechat/reviews/${deleteTarget.id}`, { method: 'DELETE' });
          setDeleteTarget(null);
          onNotify('已删除评价记录');
          await refreshReviews();
        }}
      />
    </div>
  );
}
