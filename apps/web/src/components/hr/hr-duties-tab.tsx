'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, CheckCircle2, Edit3, Plus, Search, ShieldAlert, Trash2, X } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';

interface HrDutyItem {
  id: string;
  positionId: string | null;
  positionName: string;
  dutyCategory: string;
  dutyTitle: string;
  assessmentStandard: string;
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'PER_EVENT';
  rewardAmount: string;
  penaltyAmount: string;
  rewardCount: number;
  penaltyCount: number;
  isActive: boolean;
  sortOrder: number;
  execLogs: Array<{ id: string; type: 'REWARD' | 'PENALTY'; memberName: string; amount: string; remark: string; operatorName: string; createdAt: string }>;
}

interface HrDutiesResponse {
  summary: {
    total: number;
    activeCount: number;
    totalRewardCount: number;
    totalPenaltyCount: number;
  };
  items: HrDutyItem[];
}

const FREQ_LABELS: Record<string, string> = {
  DAILY: '每日考核',
  WEEKLY: '每周考核',
  MONTHLY: '每月考核',
  PER_EVENT: '按工单/事件',
};

export function HrDutiesTab({ onNotify }: { onNotify: (msg: string) => void }) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [categoryFilter, setCategoryFilter] = useState('');
  const [keyword, setKeyword] = useState('');

  const [editModal, setEditModal] = useState<{ open: boolean; editId: string | null }>({ open: false, editId: null });
  const [form, setForm] = useState({
    positionName: '门店业务管家',
    dutyCategory: '租后管家',
    dutyTitle: '',
    assessmentStandard: '',
    frequency: 'DAILY' as 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'PER_EVENT',
    rewardAmount: '30.00',
    penaltyAmount: '50.00',
    isActive: true,
    sortOrder: '10',
  });

  const [execTarget, setExecTarget] = useState<{ item: HrDutyItem; type: 'REWARD' | 'PENALTY' } | null>(null);
  const [execForm, setExecForm] = useState({ memberName: '', amount: '', remark: '' });
  const [deleteTarget, setDeleteTarget] = useState<HrDutyItem | null>(null);

  const qs = new URLSearchParams();
  if (categoryFilter) qs.set('dutyCategory', categoryFilter);
  if (keyword.trim()) qs.set('keyword', keyword.trim());

  const { data } = useQuery({
    queryKey: ['hr-duties', profile?.companyId, categoryFilter, keyword],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<HrDutiesResponse>(`/api/v1/hr/duties?${qs.toString()}`)).data,
  });

  const refreshDuties = async () => {
    await queryClient.invalidateQueries({ queryKey: ['hr-duties'] });
  };

  const openCreate = () => {
    setForm({
      positionName: '门店业务管家',
      dutyCategory: '租后管家',
      dutyTitle: '',
      assessmentStandard: '',
      frequency: 'DAILY',
      rewardAmount: '30.00',
      penaltyAmount: '50.00',
      isActive: true,
      sortOrder: '10',
    });
    setEditModal({ open: true, editId: null });
  };

  const openEdit = (d: HrDutyItem) => {
    setForm({
      positionName: d.positionName,
      dutyCategory: d.dutyCategory,
      dutyTitle: d.dutyTitle,
      assessmentStandard: d.assessmentStandard,
      frequency: d.frequency,
      rewardAmount: d.rewardAmount,
      penaltyAmount: d.penaltyAmount,
      isActive: d.isActive,
      sortOrder: String(d.sortOrder),
    });
    setEditModal({ open: true, editId: d.id });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editModal.editId ? `/api/v1/hr/duties/${editModal.editId}` : '/api/v1/hr/duties';
    const method = editModal.editId ? 'PATCH' : 'POST';
    await apiRequest(url, {
      method,
      body: {
        positionName: form.positionName.trim(),
        dutyCategory: form.dutyCategory,
        dutyTitle: form.dutyTitle.trim(),
        assessmentStandard: form.assessmentStandard.trim(),
        frequency: form.frequency,
        rewardAmount: (Number(form.rewardAmount) || 0).toFixed(2),
        penaltyAmount: (Number(form.penaltyAmount) || 0).toFixed(2),
        isActive: form.isActive,
        sortOrder: Number(form.sortOrder) || 0,
      },
    });
    setEditModal({ open: false, editId: null });
    onNotify(editModal.editId ? '已更新岗位工作职责标准' : '已新增岗位工作职责与奖惩条目');
    await refreshDuties();
  };

  const handleExecute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!execTarget) return;
    await apiRequest(`/api/v1/hr/duties/${execTarget.item.id}/execute`, {
      method: 'POST',
      body: {
        type: execTarget.type,
        memberName: execForm.memberName.trim(),
        amount: (Number(execForm.amount) || 0).toFixed(2),
        remark: execForm.remark.trim() || undefined,
      },
    });
    setExecTarget(null);
    onNotify(execTarget.type === 'REWARD' ? '已登记岗位职责奖励执行' : '已登记岗位职责违纪扣罚');
    await refreshDuties();
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">岗位职责条目</div>
          <div className="mt-1 text-[20px] font-bold text-[#191b2e] tabular-nums">{data?.summary.total ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">启用中考核标准</div>
          <div className="mt-1 text-[20px] font-bold text-[#245ce5] tabular-nums">{data?.summary.activeCount ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">累计奖励执行次数</div>
          <div className="mt-1 text-[20px] font-bold text-[#216c54] tabular-nums">{data?.summary.totalRewardCount ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">累计处罚执行次数</div>
          <div className="mt-1 text-[20px] font-bold text-[#a43e42] tabular-nums">{data?.summary.totalPenaltyCount ?? 0}</div>
        </div>
      </div>

      <div className="mw-card flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <MwSelect size="sm" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="w-[140px]">
            <option value="">全部职责分类</option>
            <option value="店面管理">店面管理</option>
            <option value="房源开发">房源开发</option>
            <option value="租赁成交">租赁成交</option>
            <option value="租后管家">租后管家</option>
            <option value="财务核算">财务核算</option>
            <option value="行政人事">行政人事</option>
          </MwSelect>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8b8fa3]" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜岗位 / 职责标题 / 考核标准"
              className="h-[32px] w-56 rounded-[8px] border border-[#dce4ec] pl-8 pr-2.5 text-[12px]"
            />
          </div>
        </div>

        <button type="button" onClick={openCreate} className="mw-btn-primary inline-flex h-[32px] items-center gap-1.5 px-3 text-[12px] font-medium">
          <Plus className="h-3.5 w-3.5" /> 新增工作职责
        </button>
      </div>

      <div className="mw-card overflow-x-auto">
        <table className="w-full text-left text-[12px]">
          <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
            <tr>
              <th className="px-3 py-2.5">适用岗位 / 分类</th>
              <th className="px-3 py-2.5">职责名称与量化考核标准</th>
              <th className="px-3 py-2.5">考核周期</th>
              <th className="px-3 py-2.5">激励 / 扣罚标准</th>
              <th className="px-3 py-2.5">执行次数统计</th>
              <th className="px-3 py-2.5">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f3f6fa]">
            {data?.items.map((d) => (
              <tr key={d.id} className="hover:bg-[#f8fbff]">
                <td className="whitespace-nowrap px-3 py-2.5">
                  <div className="font-semibold text-[#191b2e]">{d.positionName}</div>
                  <div className="text-[11px] text-[#647189]">{d.dutyCategory}</div>
                </td>
                <td className="max-w-md px-3 py-2.5">
                  <div className="font-medium text-[#191b2e]">{d.dutyTitle}</div>
                  <div className="mt-0.5 text-[11px] text-[#647189]">{d.assessmentStandard}</div>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-[#4f5368]">
                  {FREQ_LABELS[d.frequency] || d.frequency}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                  <div className="text-[#216c54]">达标奖：+¥{d.rewardAmount}</div>
                  <div className="text-[#a43e42]">违规罚：-¥{d.penaltyAmount}</div>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                  <span className="mr-2 rounded-full bg-[#edf8f2] px-2 py-0.5 text-[11px] text-[#216c54]">奖 {d.rewardCount} 次</span>
                  <span className="rounded-full bg-[#fff6f5] px-2 py-0.5 text-[11px] text-[#a43e42]">罚 {d.penaltyCount} 次</span>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setExecTarget({ item: d, type: 'REWARD' });
                        setExecForm({ memberName: '浦东示例管家', amount: d.rewardAmount, remark: '' });
                      }}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-[#bfe5d2] bg-[#edf8f2] px-2 py-1 text-[11px] text-[#216c54]"
                    >
                      <Award className="h-3 w-3" /> 记奖励
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExecTarget({ item: d, type: 'PENALTY' });
                        setExecForm({ memberName: '浦东示例管家', amount: d.penaltyAmount, remark: '' });
                      }}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-[#f3c9cb] bg-[#fff6f5] px-2 py-1 text-[11px] text-[#a43e42]"
                    >
                      <ShieldAlert className="h-3 w-3" /> 记处罚
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(d)}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-[#dce4ec] bg-white px-2 py-1 text-[11px] text-[#4f5368]"
                    >
                      <Edit3 className="h-3 w-3" /> 编辑
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(d)}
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

      {/* Create/Edit Duty Modal */}
      {editModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <form onSubmit={(e) => void handleSave(e)} className="w-full max-w-lg space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#f0f4f9] pb-2">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">{editModal.editId ? '编辑工作职责' : '新增岗位工作职责'}</h3>
              <button type="button" onClick={() => setEditModal({ open: false, editId: null })} className="rounded p-1 text-[#8b8fa3]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12px] text-[#526077]">适用岗位名称</label>
                <input required value={form.positionName} onChange={(e) => setForm({ ...form, positionName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">职责分类</label>
                <MwSelect size="md" value={form.dutyCategory} onChange={(e) => setForm({ ...form, dutyCategory: e.target.value })} className="mt-1 w-full">
                  <option value="店面管理">店面管理</option>
                  <option value="房源开发">房源开发</option>
                  <option value="租赁成交">租赁成交</option>
                  <option value="租后管家">租后管家</option>
                  <option value="财务核算">财务核算</option>
                  <option value="行政人事">行政人事</option>
                </MwSelect>
              </div>
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">职责标题</label>
              <input required value={form.dutyTitle} onChange={(e) => setForm({ ...form, dutyTitle: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">量化考核标准</label>
              <textarea required rows={3} value={form.assessmentStandard} onChange={(e) => setForm({ ...form, assessmentStandard: e.target.value })} className="mt-1 w-full rounded-[8px] border border-[#dce4ec] p-2.5 text-[12px]" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[12px] text-[#526077]">考核周期</label>
                <MwSelect size="md" value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as typeof form.frequency })} className="mt-1 w-full">
                  <option value="DAILY">每日考核</option>
                  <option value="WEEKLY">每周考核</option>
                  <option value="MONTHLY">每月考核</option>
                  <option value="PER_EVENT">按事件</option>
                </MwSelect>
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">奖励金额 (元)</label>
                <input value={form.rewardAmount} onChange={(e) => setForm({ ...form, rewardAmount: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">处罚金额 (元)</label>
                <input value={form.penaltyAmount} onChange={(e) => setForm({ ...form, penaltyAmount: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditModal({ open: false, editId: null })} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
              <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px] font-medium">保存职责标准</button>
            </div>
          </form>
        </div>
      )}

      {/* Execute Reward / Penalty Modal */}
      {execTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <form onSubmit={(e) => void handleExecute(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
            <h3 className="text-[15px] font-semibold text-[#191b2e]">
              {execTarget.type === 'REWARD' ? '登记达标奖励' : '登记违规扣罚'} — {execTarget.item.dutyTitle}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12px] text-[#526077]">关联员工姓名</label>
                <input required value={execForm.memberName} onChange={(e) => setExecForm({ ...execForm, memberName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">执行金额 (元)</label>
                <input required value={execForm.amount} onChange={(e) => setExecForm({ ...execForm, amount: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">核定依据备注</label>
              <input value={execForm.remark} onChange={(e) => setExecForm({ ...execForm, remark: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setExecTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
              <button type="submit" className="mw-btn-primary inline-flex items-center gap-1 px-4 py-2 text-[12px] font-medium">
                <CheckCircle2 className="h-3.5 w-3.5" /> 确认登记
              </button>
            </div>
          </form>
        </div>
      )}

      <MwConfirmDialog
        open={Boolean(deleteTarget)}
        title="确认删除该工作职责标准？"
        description={`将删除「${deleteTarget?.dutyTitle || ''}」，不影响历史已生成的薪资结果。`}
        confirmText="确认删除"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await apiRequest(`/api/v1/hr/duties/${deleteTarget.id}`, { method: 'DELETE' });
          setDeleteTarget(null);
          onNotify('已删除工作职责条目');
          await refreshDuties();
        }}
      />
    </div>
  );
}
