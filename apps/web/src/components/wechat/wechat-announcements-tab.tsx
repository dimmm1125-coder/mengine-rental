'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, Eye, Megaphone, Pin, Plus, Search, Trash2, X } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';

interface WechatAnnouncementItem {
  id: string;
  title: string;
  category: string;
  audience: 'TENANT' | 'LANDLORD' | 'ALL';
  content: string;
  isPinned: boolean;
  status: 'DRAFT' | 'PUBLISHED' | 'OFFLINE';
  readCount: number;
  publisherName: string;
  publishedAt: string | null;
  createdAt: string;
}

interface WechatAnnouncementsPayload {
  summary: {
    total: number;
    publishedCount: number;
    pinnedCount: number;
    totalReads: number;
  };
  items: WechatAnnouncementItem[];
}

const AUDIENCE_LABELS: Record<string, { label: string; cls: string }> = {
  ALL: { label: '全部端口', cls: 'border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]' },
  TENANT: { label: '租客小程序', cls: 'border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]' },
  LANDLORD: { label: '房东微信端', cls: 'border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]' },
};

const STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  PUBLISHED: { label: '已上架展示', cls: 'border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]' },
  DRAFT: { label: '草稿待发', cls: 'border-[#dce4ec] bg-[#f3f6fa] text-[#526077]' },
  OFFLINE: { label: '已下架', cls: 'border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]' },
};

export function WechatAnnouncementsTab({ onNotify }: { onNotify: (msg: string) => void }) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [audienceFilter, setAudienceFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [keyword, setKeyword] = useState('');

  const [modal, setModal] = useState<{ open: boolean; editId: string | null }>({ open: false, editId: null });
  const [form, setForm] = useState({
    title: '',
    category: '系统通知',
    audience: 'ALL' as 'TENANT' | 'LANDLORD' | 'ALL',
    content: '',
    isPinned: false,
    status: 'PUBLISHED' as 'DRAFT' | 'PUBLISHED' | 'OFFLINE',
  });
  const [deleteTarget, setDeleteTarget] = useState<WechatAnnouncementItem | null>(null);

  const qs = new URLSearchParams();
  if (audienceFilter) qs.set('audience', audienceFilter);
  if (statusFilter) qs.set('status', statusFilter);
  if (keyword.trim()) qs.set('keyword', keyword.trim());

  const { data } = useQuery({
    queryKey: ['wechat-announcements', profile?.companyId, audienceFilter, statusFilter, keyword],
    enabled: Boolean(profile),
    queryFn: async () =>
      (await apiRequest<WechatAnnouncementsPayload>(`/api/v1/wechat/announcements?${qs.toString()}`)).data,
  });

  const refreshAnnouncements = async () => {
    await queryClient.invalidateQueries({ queryKey: ['wechat-announcements'] });
  };

  const openCreate = () => {
    setForm({
      title: '',
      category: '系统通知',
      audience: 'ALL',
      content: '',
      isPinned: false,
      status: 'PUBLISHED',
    });
    setModal({ open: true, editId: null });
  };

  const openEdit = (a: WechatAnnouncementItem) => {
    setForm({
      title: a.title,
      category: a.category,
      audience: a.audience,
      content: a.content,
      isPinned: a.isPinned,
      status: a.status,
    });
    setModal({ open: true, editId: a.id });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = modal.editId ? `/api/v1/wechat/announcements/${modal.editId}` : '/api/v1/wechat/announcements';
    const method = modal.editId ? 'PATCH' : 'POST';
    await apiRequest(url, {
      method,
      body: {
        title: form.title.trim(),
        category: form.category,
        audience: form.audience,
        content: form.content.trim(),
        isPinned: form.isPinned,
        status: form.status,
      },
    });
    setModal({ open: false, editId: null });
    onNotify(modal.editId ? '已更新微信端公告' : '已发布微信端公告');
    await refreshAnnouncements();
  };

  const toggleStatus = async (a: WechatAnnouncementItem) => {
    const nextStatus = a.status === 'PUBLISHED' ? 'OFFLINE' : 'PUBLISHED';
    await apiRequest(`/api/v1/wechat/announcements/${a.id}`, {
      method: 'PATCH',
      body: {
        title: a.title,
        category: a.category,
        audience: a.audience,
        content: a.content,
        isPinned: a.isPinned,
        status: nextStatus,
      },
    });
    onNotify(nextStatus === 'PUBLISHED' ? '公告已重新上架推送' : '公告已下架撤回');
    await refreshAnnouncements();
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">全部微信公告</div>
          <div className="mt-1 text-[20px] font-bold text-[#191b2e] tabular-nums">{data?.summary.total ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">上架展示中</div>
          <div className="mt-1 text-[20px] font-bold text-[#216c54] tabular-nums">{data?.summary.publishedCount ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">置顶重要公告</div>
          <div className="mt-1 text-[20px] font-bold text-[#245ce5] tabular-nums">{data?.summary.pinnedCount ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">累计客户端阅读量</div>
          <div className="mt-1 text-[20px] font-bold text-[#191b2e] tabular-nums">{data?.summary.totalReads ?? 0}</div>
        </div>
      </div>

      <div className="mw-card flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <MwSelect size="sm" value={audienceFilter} onChange={(e) => setAudienceFilter(e.target.value)} className="w-[130px]">
            <option value="">全部推送端口</option>
            <option value="TENANT">租客小程序</option>
            <option value="LANDLORD">房东微信端</option>
            <option value="ALL">全部端口</option>
          </MwSelect>
          <MwSelect size="sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-[120px]">
            <option value="">全部状态</option>
            <option value="PUBLISHED">已上架展示</option>
            <option value="DRAFT">草稿待发</option>
            <option value="OFFLINE">已下架</option>
          </MwSelect>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8b8fa3]" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜公告标题或正文"
              className="h-[32px] w-48 rounded-[8px] border border-[#dce4ec] pl-8 pr-2.5 text-[12px]"
            />
          </div>
        </div>

        <button type="button" onClick={openCreate} className="mw-btn-primary inline-flex h-[32px] items-center gap-1.5 px-3 text-[12px] font-medium">
          <Plus className="h-3.5 w-3.5" /> 发布微信公告
        </button>
      </div>

      <div className="mw-card overflow-x-auto">
        <table className="w-full text-left text-[12px]">
          <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
            <tr>
              <th className="px-3 py-2.5">公告标题与摘要</th>
              <th className="px-3 py-2.5">分类 / 推送端口</th>
              <th className="px-3 py-2.5">阅读人次</th>
              <th className="px-3 py-2.5">发布人 / 状态</th>
              <th className="px-3 py-2.5">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f3f6fa]">
            {data?.items.map((a) => {
              const aud = AUDIENCE_LABELS[a.audience] || AUDIENCE_LABELS.ALL;
              const st = STATUS_BADGES[a.status] || STATUS_BADGES.PUBLISHED;
              return (
                <tr key={a.id} className="hover:bg-[#f8fbff]">
                  <td className="max-w-md px-3 py-2.5">
                    <div className="flex items-center gap-1.5 font-semibold text-[#191b2e]">
                      {a.isPinned && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-[#fff1e8] px-1.5 py-0.2 text-[10px] font-medium text-[#cf4a26]">
                          <Pin className="h-2.5 w-2.5" /> 置顶
                        </span>
                      )}
                      <span>{a.title}</span>
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-[11px] text-[#647189]">{a.content}</div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <div className="text-[#191b2e]">{a.category}</div>
                    <span className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${aud.cls}`}>
                      {aud.label}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-[#4f5368]">
                    <span className="inline-flex items-center gap-1">
                      <Eye className="h-3.5 w-3.5 text-[#8b8fa3]" /> {a.readCount}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${st.cls}`}>
                      {st.label}
                    </span>
                    <div className="mt-0.5 text-[10.5px] text-[#8b8fa3]">
                      {a.publisherName} · {(a.publishedAt || a.createdAt).slice(0, 10)}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => openEdit(a)} className="inline-flex items-center gap-1 rounded-[7px] border border-[#dce4ec] bg-white px-2 py-1 text-[11px] text-[#4f5368]">
                        <Edit3 className="h-3 w-3" /> 编辑
                      </button>
                      <button type="button" onClick={() => void toggleStatus(a)} className="inline-flex items-center gap-1 rounded-[7px] border border-[#dce4ec] bg-white px-2 py-1 text-[11px] text-[#245ce5]">
                        {a.status === 'PUBLISHED' ? '下架' : '上架'}
                      </button>
                      <button type="button" onClick={() => setDeleteTarget(a)} className="inline-flex items-center gap-1 rounded-[7px] border border-[#f3c9cb] bg-[#fff6f5] px-2 py-1 text-[11px] text-[#a43e42]">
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

      {modal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <form onSubmit={(e) => void handleSave(e)} className="w-full max-w-lg space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#f0f4f9] pb-2">
              <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#191b2e]">
                <Megaphone className="h-4 w-4 text-[#245ce5]" />
                {modal.editId ? '编辑微信端公告' : '发布微信端公告'}
              </h3>
              <button type="button" onClick={() => setModal({ open: false, editId: null })} className="rounded p-1 text-[#8b8fa3]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">公告标题</label>
              <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[12px] text-[#526077]">推送端口</label>
                <MwSelect size="md" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value as typeof form.audience })} className="mt-1 w-full">
                  <option value="ALL">全部端口</option>
                  <option value="TENANT">租客小程序</option>
                  <option value="LANDLORD">房东微信端</option>
                </MwSelect>
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">公告分类</label>
                <MwSelect size="md" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1 w-full">
                  <option value="系统通知">系统通知</option>
                  <option value="缴费提醒">缴费提醒</option>
                  <option value="社区活动">社区活动</option>
                  <option value="安全提示">安全提示</option>
                  <option value="服务升级">服务升级</option>
                </MwSelect>
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">发布状态</label>
                <MwSelect size="md" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as typeof form.status })} className="mt-1 w-full">
                  <option value="PUBLISHED">立即发布上架</option>
                  <option value="DRAFT">存为草稿</option>
                  <option value="OFFLINE">下架停用</option>
                </MwSelect>
              </div>
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">公告正文内容</label>
              <textarea required rows={4} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} className="mt-1 w-full rounded-[8px] border border-[#dce4ec] p-2.5 text-[12px]" />
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] text-[#4f5368]">
              <input type="checkbox" checked={form.isPinned} onChange={(e) => setForm({ ...form, isPinned: e.target.checked })} />
              置顶在小程序首页公告栏最前端
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModal({ open: false, editId: null })} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
              <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px] font-medium">保存并发布</button>
            </div>
          </form>
        </div>
      )}

      <MwConfirmDialog
        open={Boolean(deleteTarget)}
        title="确认删除该微信公告？"
        description={`将移除「${deleteTarget?.title || ''}」，不可恢复。`}
        confirmText="确认删除"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await apiRequest(`/api/v1/wechat/announcements/${deleteTarget.id}`, { method: 'DELETE' });
          setDeleteTarget(null);
          onNotify('已删除微信公告');
          await refreshAnnouncements();
        }}
      />
    </div>
  );
}
