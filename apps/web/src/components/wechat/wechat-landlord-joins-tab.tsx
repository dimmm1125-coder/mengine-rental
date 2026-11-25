'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, MessageSquarePlus, Plus, Search, Trash2, X } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';

interface LandlordJoinItem {
  id: string;
  landlordName: string;
  phoneMasked: string;
  cityName: string | null;
  areaName: string | null;
  communityName: string;
  doorAddress: string | null;
  layoutText: string | null;
  areaSqm: string | null;
  expectedRent: string | null;
  joinMethod: string;
  status: 'NEW' | 'FOLLOWING' | 'CONVERTED' | 'INVALID';
  progressResult: string | null;
  storeName: string | null;
  assigneeName: string | null;
  convertedReserveHousingId: string | null;
  remark: string | null;
  followLogs: Array<{ actorName: string; result: string; at: string }>;
  createdAt: string;
}

interface LandlordJoinsPayload {
  summary: {
    total: number;
    newCount: number;
    followingCount: number;
    convertedCount: number;
  };
  items: LandlordJoinItem[];
}

const JOIN_STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  NEW: { label: '待跟进新线索', cls: 'border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]' },
  FOLLOWING: { label: '管家勘房跟进中', cls: 'border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]' },
  CONVERTED: { label: '已转储备房源', cls: 'border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]' },
  INVALID: { label: '无效/暂不托管', cls: 'border-[#dce4ec] bg-[#f3f6fa] text-[#526077]' },
};

export function WechatLandlordJoinsTab({ onNotify }: { onNotify: (msg: string) => void }) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState('');
  const [keyword, setKeyword] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    landlordName: '',
    phone: '',
    cityName: '上海市',
    areaName: '浦东新区',
    communityName: '',
    doorAddress: '',
    layoutText: '2室1厅1卫',
    expectedRent: '5500.00',
    joinMethod: '全权委托托管',
    remark: '',
  });

  const [followTarget, setFollowTarget] = useState<LandlordJoinItem | null>(null);
  const [followForm, setFollowForm] = useState({ progressResult: '已约上门勘房', note: '', status: 'FOLLOWING' as LandlordJoinItem['status'] });
  const [deleteTarget, setDeleteTarget] = useState<LandlordJoinItem | null>(null);

  const qs = new URLSearchParams();
  if (statusFilter) qs.set('status', statusFilter);
  if (keyword.trim()) qs.set('keyword', keyword.trim());

  const { data } = useQuery({
    queryKey: ['wechat-landlord-joins', profile?.companyId, statusFilter, keyword],
    enabled: Boolean(profile),
    queryFn: async () =>
      (await apiRequest<LandlordJoinsPayload>(`/api/v1/wechat/landlord-joins?${qs.toString()}`)).data,
  });

  const refreshJoins = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['wechat-landlord-joins'] }),
      queryClient.invalidateQueries({ queryKey: ['reserve-housings'] }),
    ]);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/api/v1/wechat/landlord-joins', {
      method: 'POST',
      body: {
        landlordName: form.landlordName.trim(),
        phone: form.phone.trim(),
        cityName: form.cityName.trim() || null,
        areaName: form.areaName.trim() || null,
        communityName: form.communityName.trim(),
        doorAddress: form.doorAddress.trim() || null,
        layoutText: form.layoutText.trim() || null,
        expectedRent: form.expectedRent.trim() ? (Number(form.expectedRent) || 0).toFixed(2) : null,
        joinMethod: form.joinMethod,
        remark: form.remark.trim() || null,
      },
    });
    setCreateOpen(false);
    setForm({
      landlordName: '',
      phone: '',
      cityName: '上海市',
      areaName: '浦东新区',
      communityName: '',
      doorAddress: '',
      layoutText: '2室1厅1卫',
      expectedRent: '5500.00',
      joinMethod: '全权委托托管',
      remark: '',
    });
    onNotify('已录入房东微信加盟委托线索');
    await refreshJoins();
  };

  const handleFollowSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followTarget) return;
    await apiRequest(`/api/v1/wechat/landlord-joins/${followTarget.id}/follow`, {
      method: 'POST',
      body: {
        status: followForm.status,
        progressResult: followForm.progressResult,
        note: followForm.note.trim(),
      },
    });
    setFollowTarget(null);
    onNotify('已记录跟进结果并更新加盟线索进展');
    await refreshJoins();
  };

  const handleConvertReserve = async (j: LandlordJoinItem) => {
    const res = await apiRequest<{ reserveHousingId: string; alreadyConverted: boolean }>(
      `/api/v1/wechat/landlord-joins/${j.id}/convert-reserve`,
      { method: 'POST' },
    );
    onNotify(
      res.data.alreadyConverted
        ? '该线索已转入储备房源池'
        : '已一键转入「租赁管理 → 储备房源」私盘线索池',
    );
    await refreshJoins();
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">房东加盟总线索</div>
          <div className="mt-1 text-[20px] font-bold text-[#191b2e] tabular-nums">{data?.summary.total ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">待联系新线索</div>
          <div className="mt-1 text-[20px] font-bold text-[#9a5b10] tabular-nums">{data?.summary.newCount ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">勘房洽谈中</div>
          <div className="mt-1 text-[20px] font-bold text-[#245ce5] tabular-nums">{data?.summary.followingCount ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">已转储备房源数</div>
          <div className="mt-1 text-[20px] font-bold text-[#216c54] tabular-nums">{data?.summary.convertedCount ?? 0}</div>
        </div>
      </div>

      <div className="mw-card flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <MwSelect size="sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-[145px]">
            <option value="">全部线索状态</option>
            <option value="NEW">待跟进新线索</option>
            <option value="FOLLOWING">管家勘房跟进中</option>
            <option value="CONVERTED">已转储备房源</option>
            <option value="INVALID">无效/暂不托管</option>
          </MwSelect>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8b8fa3]" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜业主姓名 / 小区 / 手机号"
              className="h-[32px] w-52 rounded-[8px] border border-[#dce4ec] pl-8 pr-2.5 text-[12px]"
            />
          </div>
        </div>

        <button type="button" onClick={() => setCreateOpen(true)} className="mw-btn-primary inline-flex h-[32px] items-center gap-1.5 px-3 text-[12px] font-medium">
          <Plus className="h-3.5 w-3.5" /> 登记加盟线索
        </button>
      </div>

      <div className="mw-card overflow-x-auto">
        <table className="w-full text-left text-[12px]">
          <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
            <tr>
              <th className="px-3 py-2.5">业主 / 联系电话</th>
              <th className="px-3 py-2.5">房源小区与期望收租</th>
              <th className="px-3 py-2.5">加盟方式 / 跟进结果</th>
              <th className="px-3 py-2.5">负责人 / 状态</th>
              <th className="px-3 py-2.5">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f3f6fa]">
            {data?.items.map((j) => {
              const badge = JOIN_STATUS_BADGES[j.status] || JOIN_STATUS_BADGES.NEW;
              return (
                <tr key={j.id} className="hover:bg-[#f8fbff]">
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <div className="font-semibold text-[#191b2e]">{j.landlordName}</div>
                    <div className="font-mono text-[11px] text-[#647189]">{j.phoneMasked}</div>
                  </td>
                  <td className="max-w-sm px-3 py-2.5">
                    <div className="font-medium text-[#191b2e]">
                      {j.cityName || ''} {j.areaName || ''} · {j.communityName} {j.doorAddress || ''}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#647189]">
                      {j.layoutText || '-'} {j.expectedRent ? `· 期望租金 ¥${j.expectedRent}/月` : ''}
                    </div>
                    {j.remark && <div className="mt-0.5 text-[11px] text-[#8b8fa3]">{j.remark}</div>}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="rounded-full border border-[#dce4ec] bg-[#f8fbff] px-2 py-0.5 text-[10.5px] font-medium text-[#4f5368]">
                      {j.joinMethod}
                    </span>
                    <div className="mt-1 text-[11px] text-[#245ce5]">{j.progressResult || '等待跟进'}</div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${badge.cls}`}>
                      {badge.label}
                    </span>
                    <div className="mt-0.5 text-[10.5px] text-[#8b8fa3]">
                      {j.assigneeName || '-'} · {j.storeName || '-'}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setFollowTarget(j);
                          setFollowForm({
                            progressResult: j.progressResult || '已约上门勘房',
                            note: '',
                            status: j.status === 'CONVERTED' ? 'CONVERTED' : 'FOLLOWING',
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-[7px] border border-[#dce4ec] bg-white px-2 py-1 text-[11px] text-[#4f5368]"
                      >
                        <MessageSquarePlus className="h-3 w-3 text-[#245ce5]" /> 写跟进
                      </button>
                      {!j.convertedReserveHousingId && j.status !== 'INVALID' && (
                        <button
                          type="button"
                          onClick={() => void handleConvertReserve(j)}
                          className="mw-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium"
                        >
                          <ArrowUpRight className="h-3 w-3" /> 一键转储备房源
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(j)}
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

      {/* Create Join Lead Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <form onSubmit={(e) => void handleCreate(e)} className="w-full max-w-lg space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#f0f4f9] pb-2">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">录入房东加盟意向线索</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="rounded p-1 text-[#8b8fa3]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12px] text-[#526077]">房东姓名/称呼</label>
                <input required value={form.landlordName} onChange={(e) => setForm({ ...form, landlordName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">联系电话</label>
                <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[12px] text-[#526077]">城市</label>
                <input value={form.cityName} onChange={(e) => setForm({ ...form, cityName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">行政区</label>
                <input value={form.areaName} onChange={(e) => setForm({ ...form, areaName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">期望租金 (元/月)</label>
                <input value={form.expectedRent} onChange={(e) => setForm({ ...form, expectedRent: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12px] text-[#526077]">物业小区名称</label>
                <input required value={form.communityName} onChange={(e) => setForm({ ...form, communityName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">门牌栋号</label>
                <input placeholder="如：8号楼 1201室" value={form.doorAddress} onChange={(e) => setForm({ ...form, doorAddress: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12px] text-[#526077]">托管加盟方式</label>
                <MwSelect size="md" value={form.joinMethod} onChange={(e) => setForm({ ...form, joinMethod: e.target.value })} className="mt-1 w-full">
                  <option value="全权委托托管">全权委托托管</option>
                  <option value="包租合作">包租合作</option>
                  <option value="毛坯定制托管">毛坯定制托管</option>
                  <option value="合租代管">合租代管</option>
                </MwSelect>
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">户型概况</label>
                <input value={form.layoutText} onChange={(e) => setForm({ ...form, layoutText: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">房屋描述与备注</label>
              <textarea rows={2} value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })} className="mt-1 w-full rounded-[8px] border border-[#dce4ec] p-2 text-[12px]" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
              <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px] font-medium">保存加盟线索</button>
            </div>
          </form>
        </div>
      )}

      {/* Follow-up Modal */}
      {followTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <form onSubmit={(e) => void handleFollowSubmit(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
            <h3 className="text-[15px] font-semibold text-[#191b2e]">加盟线索跟进 — {followTarget.landlordName}</h3>
            {followTarget.followLogs?.length > 0 && (
              <div className="max-h-32 space-y-1 overflow-y-auto rounded-[10px] bg-[#f8fbff] p-2.5 text-[11px] text-[#526077]">
                {followTarget.followLogs.map((l, idx) => (
                  <div key={idx} className="flex justify-between gap-2">
                    <span>{l.actorName}：{l.result}</span>
                    <span className="shrink-0 text-[#8b8fa3]">{l.at.slice(5, 16).replace('T', ' ')}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12px] text-[#526077]">跟进结果</label>
                <MwSelect size="md" value={followForm.progressResult} onChange={(e) => setFollowForm({ ...followForm, progressResult: e.target.value })} className="mt-1 w-full">
                  <option value="已约上门勘房">已约上门勘房</option>
                  <option value="待价格二次磋商">待价格二次磋商</option>
                  <option value="无人接听/微信联系">无人接听/微信联系</option>
                  <option value="业主已委他司">业主已委他司</option>
                </MwSelect>
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">线索状态</label>
                <MwSelect size="md" value={followForm.status} onChange={(e) => setFollowForm({ ...followForm, status: e.target.value as LandlordJoinItem['status'] })} className="mt-1 w-full">
                  <option value="FOLLOWING">跟进中</option>
                  <option value="INVALID">无效/暂不托管</option>
                </MwSelect>
              </div>
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">本次沟通详细记录</label>
              <textarea required rows={3} value={followForm.note} onChange={(e) => setFollowForm({ ...followForm, note: e.target.value })} className="mt-1 w-full rounded-[8px] border border-[#dce4ec] p-2.5 text-[12px]" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setFollowTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
              <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px] font-medium">保存跟进记录</button>
            </div>
          </form>
        </div>
      )}

      <MwConfirmDialog
        open={Boolean(deleteTarget)}
        title="确认移除房东加盟线索？"
        description={`将移除「${deleteTarget?.landlordName || ''} · ${deleteTarget?.communityName || ''}」加盟线索。`}
        confirmText="确认删除"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await apiRequest(`/api/v1/wechat/landlord-joins/${deleteTarget.id}`, { method: 'DELETE' });
          setDeleteTarget(null);
          onNotify('已删除加盟线索');
          await refreshJoins();
        }}
      />
    </div>
  );
}
