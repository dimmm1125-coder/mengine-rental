'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, Download, MapPin, Plus, Search, Trash2, X } from 'lucide-react';
import { apiDownloadFile, apiRequest } from '@/lib/api';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';

interface HrOutingItem {
  id: string;
  memberId: string;
  memberName: string;
  storeName: string | null;
  outingType: string;
  destination: string;
  purpose: string;
  relatedRoomLabel: string | null;
  departAt: string;
  expectedReturnAt: string | null;
  actualReturnAt: string | null;
  durationMinutes: number;
  status: 'OUT' | 'RETURNED' | 'CANCELLED';
  returnRemark: string | null;
}

interface HrOutingsResponse {
  summary: {
    total: number;
    outCount: number;
    returnedCount: number;
    avgDurationMinutes: number;
  };
  items: HrOutingItem[];
}

export function HrOutingsTab({ onNotify }: { onNotify: (msg: string) => void }) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [keyword, setKeyword] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    outingType: '带看房源',
    destination: '',
    purpose: '',
    relatedRoomLabel: '',
  });

  const [returnTarget, setReturnTarget] = useState<HrOutingItem | null>(null);
  const [returnRemark, setReturnRemark] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<HrOutingItem | null>(null);

  const qs = new URLSearchParams();
  if (statusFilter) qs.set('status', statusFilter);
  if (typeFilter) qs.set('outingType', typeFilter);
  if (keyword.trim()) qs.set('keyword', keyword.trim());

  const { data } = useQuery({
    queryKey: ['hr-outings', profile?.companyId, statusFilter, typeFilter, keyword],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<HrOutingsResponse>(`/api/v1/hr/outings?${qs.toString()}`)).data,
  });

  const refreshOutings = async () => {
    await queryClient.invalidateQueries({ queryKey: ['hr-outings'] });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/api/v1/hr/outings', {
      method: 'POST',
      body: {
        outingType: form.outingType,
        destination: form.destination.trim(),
        purpose: form.purpose.trim(),
        relatedRoomLabel: form.relatedRoomLabel.trim() || null,
      },
    });
    setCreateOpen(false);
    setForm({ outingType: '带看房源', destination: '', purpose: '', relatedRoomLabel: '' });
    onNotify('已完成外勤出门登记');
    await refreshOutings();
  };

  const handleReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    await apiRequest(`/api/v1/hr/outings/${returnTarget.id}/return`, {
      method: 'POST',
      body: { returnRemark: returnRemark.trim() || undefined },
    });
    setReturnTarget(null);
    setReturnRemark('');
    onNotify('已完成返程签到并自动核算外出耗时');
    await refreshOutings();
  };

  const handleExport = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const fname = await apiDownloadFile(`/api/v1/hr/outings/export?${qs.toString()}`, `出门外勤台账_${today}.xlsx`);
    onNotify(`已导出出门台账：${fname}`);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">外勤总记录</div>
          <div className="mt-1 text-[20px] font-bold text-[#191b2e] tabular-nums">{data?.summary.total ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">当前在外人数</div>
          <div className="mt-1 text-[20px] font-bold text-[#9a5b10] tabular-nums">{data?.summary.outCount ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">已返店归队</div>
          <div className="mt-1 text-[20px] font-bold text-[#216c54] tabular-nums">{data?.summary.returnedCount ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">平均外出耗时</div>
          <div className="mt-1 text-[20px] font-bold text-[#245ce5] tabular-nums">{data?.summary.avgDurationMinutes ?? 0} 分钟</div>
        </div>
      </div>

      <div className="mw-card flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <MwSelect size="sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-[120px]">
            <option value="">全部状态</option>
            <option value="OUT">外出中</option>
            <option value="RETURNED">已返回</option>
          </MwSelect>
          <MwSelect size="sm" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="w-[130px]">
            <option value="">全部出门种类</option>
            <option value="带看房源">带看房源</option>
            <option value="业主收房">业主收房</option>
            <option value="维修跟进">维修跟进</option>
            <option value="物业沟通">物业沟通</option>
            <option value="物资采购">物资采购</option>
            <option value="其他外勤">其他外勤</option>
          </MwSelect>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8b8fa3]" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜员工 / 目的地 / 事由"
              className="h-[32px] w-48 rounded-[8px] border border-[#dce4ec] pl-8 pr-2.5 text-[12px]"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void handleExport()} className="mw-btn-secondary inline-flex h-[32px] items-center gap-1.5 px-3 text-[12px] font-medium">
            <Download className="h-3.5 w-3.5 text-[#245ce5]" /> 导出 Excel
          </button>
          <button type="button" onClick={() => setCreateOpen(true)} className="mw-btn-primary inline-flex h-[32px] items-center gap-1.5 px-3 text-[12px] font-medium">
            <Plus className="h-3.5 w-3.5" /> 登记出门
          </button>
        </div>
      </div>

      <div className="mw-card overflow-x-auto">
        <table className="w-full text-left text-[12px]">
          <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
            <tr>
              <th className="px-3 py-2.5">员工 / 门店</th>
              <th className="px-3 py-2.5">出门种类 / 关联房源</th>
              <th className="px-3 py-2.5">目的地与外出事由</th>
              <th className="px-3 py-2.5">出发 / 返回时间</th>
              <th className="px-3 py-2.5">耗时与状态</th>
              <th className="px-3 py-2.5">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f3f6fa]">
            {data?.items.map((o) => (
              <tr key={o.id} className="hover:bg-[#f8fbff]">
                <td className="whitespace-nowrap px-3 py-2.5">
                  <div className="font-semibold text-[#191b2e]">{o.memberName}</div>
                  <div className="text-[11px] text-[#647189]">{o.storeName || '-'}</div>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5">
                  <span className="rounded-full border border-[#bfd6ff] bg-[#e4eeff] px-2 py-0.5 text-[10.5px] font-medium text-[#185bb1]">
                    {o.outingType}
                  </span>
                  {o.relatedRoomLabel && <div className="mt-1 text-[11px] text-[#647189]">{o.relatedRoomLabel}</div>}
                </td>
                <td className="max-w-sm px-3 py-2.5">
                  <div className="flex items-center gap-1 font-medium text-[#191b2e]">
                    <MapPin className="h-3 w-3 text-[#245ce5]" />
                    {o.destination}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#647189]">{o.purpose}</div>
                  {o.returnRemark && <div className="mt-0.5 text-[11px] text-[#216c54]">返程汇报：{o.returnRemark}</div>}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[11px] text-[#4f5368] tabular-nums">
                  <div>出发：{o.departAt.slice(0, 16).replace('T', ' ')}</div>
                  <div>返回：{o.actualReturnAt ? o.actualReturnAt.slice(0, 16).replace('T', ' ') : '尚未返回'}</div>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5">
                  {o.status === 'OUT' ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#f3d9a8] bg-[#fef7ec] px-2 py-0.5 text-[10.5px] font-medium text-[#9a5b10]">
                      <Clock className="h-3 w-3" /> 外出中
                    </span>
                  ) : (
                    <div>
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#bfe5d2] bg-[#edf8f2] px-2 py-0.5 text-[10.5px] font-medium text-[#216c54]">
                        <CheckCircle2 className="h-3 w-3" /> 已返回
                      </span>
                      <div className="mt-0.5 text-[11px] text-[#647189] tabular-nums">耗时 {o.durationMinutes} 分钟</div>
                    </div>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5">
                  <div className="flex items-center gap-1.5">
                    {o.status === 'OUT' && (
                      <button
                        type="button"
                        onClick={() => {
                          setReturnTarget(o);
                          setReturnRemark('');
                        }}
                        className="mw-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium"
                      >
                        <CheckCircle2 className="h-3 w-3" /> 返程签到
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(o)}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-[#f3c9cb] bg-[#fff6f5] px-2 py-1 text-[11px] text-[#a43e42]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Create Outing Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <form onSubmit={(e) => void handleCreate(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#f0f4f9] pb-2">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">员工外勤出门登记</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="rounded p-1 text-[#8b8fa3]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">出门种类</label>
              <MwSelect size="md" value={form.outingType} onChange={(e) => setForm({ ...form, outingType: e.target.value })} className="mt-1 w-full">
                <option value="带看房源">带看房源</option>
                <option value="业主收房">业主收房</option>
                <option value="维修跟进">维修跟进</option>
                <option value="物业沟通">物业沟通</option>
                <option value="物资采购">物资采购</option>
                <option value="其他外勤">其他外勤</option>
              </MwSelect>
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">前往目的地</label>
              <input required placeholder="如：张江广兰路碧波苑 5号楼" value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">关联房源编号（可选）</label>
              <input placeholder="如：FY-HZ-001 · A室" value={form.relatedRoomLabel} onChange={(e) => setForm({ ...form, relatedRoomLabel: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">外出事由说明</label>
              <textarea required rows={3} value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} className="mt-1 w-full rounded-[8px] border border-[#dce4ec] p-2.5 text-[12px]" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
              <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px] font-medium">确认出门登记</button>
            </div>
          </form>
        </div>
      )}

      {/* Return Modal */}
      {returnTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <form onSubmit={(e) => void handleReturn(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
            <h3 className="text-[15px] font-semibold text-[#191b2e]">返程归队签到 — {returnTarget.memberName}</h3>
            <div>
              <label className="text-[12px] text-[#526077]">外勤成果及返程汇报</label>
              <textarea rows={3} placeholder="填写带看/勘房结果..." value={returnRemark} onChange={(e) => setReturnRemark(e.target.value)} className="mt-1 w-full rounded-[8px] border border-[#dce4ec] p-2.5 text-[12px]" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setReturnTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
              <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px] font-medium">确认返程签到</button>
            </div>
          </form>
        </div>
      )}

      <MwConfirmDialog
        open={Boolean(deleteTarget)}
        title="确认删除出门记录？"
        description={`将移除「${deleteTarget?.memberName || ''} · ${deleteTarget?.destination || ''}」外勤出门记录。`}
        confirmText="确认删除"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await apiRequest(`/api/v1/hr/outings/${deleteTarget.id}`, { method: 'DELETE' });
          setDeleteTarget(null);
          onNotify('已删除出门记录');
          await refreshOutings();
        }}
      />
    </div>
  );
}
