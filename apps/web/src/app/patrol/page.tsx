'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck, Download, Plus, Search, ShieldAlert, Trash2, Wrench } from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { MwSelect } from '@/components/mw-select';
import { apiDownloadFile, apiRequest } from '@/lib/api';

interface PatrolRuleRow {
  id: string;
  ruleName: string;
  businessType: string;
  storeId: string | null;
  storeName: string | null;
  cycleType: string;
  checklistItems: Array<{ itemName: string; required?: boolean }>;
  assigneeName: string;
  isActive: boolean;
}

interface PatrolTaskRow {
  id: string;
  taskNo: string;
  ruleId: string | null;
  roomId: string | null;
  roomAddress: string;
  storeName: string | null;
  inspectorName: string;
  scheduledDate: string;
  completedAt: string | null;
  status: 'PENDING' | 'ISSUE_FOUND' | 'COMPLETED';
  score: number;
  issueSummary: string | null;
  convertedWorkOrderId: string | null;
  remark: string | null;
}

interface PatrolOverviewData {
  summary: {
    activeRulesCount: number;
    totalTasks: number;
    pendingCount: number;
    issueFoundCount: number;
    completedCount: number;
    convertedRepairCount: number;
  };
  rules: PatrolRuleRow[];
  tasks: PatrolTaskRow[];
  candidateRooms: Array<{ id: string; storeId: string; label: string; businessType: string }>;
  stores: Array<{ id: string; storeName: string }>;
}

const CYCLE_LABELS: Record<string, string> = {
  WEEKLY: '每周巡检',
  BIWEEKLY: '双周巡检',
  MONTHLY: '月度巡检',
  QUARTERLY: '季度巡检',
};

const TASK_STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  PENDING: { label: '待巡检', cls: 'rounded-full bg-[#fef7ec] px-2 py-0.5 text-[11px] font-medium text-[#9a5b10]' },
  ISSUE_FOUND: { label: '发现隐患', cls: 'rounded-full bg-[#fff1f0] px-2 py-0.5 text-[11px] font-medium text-[#a43e42]' },
  COMPLETED: { label: '巡检合格', cls: 'rounded-full bg-[#edf8f2] px-2 py-0.5 text-[11px] font-medium text-[#216c54]' },
};

export default function PatrolPage() {
  const { profile, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'tasks' | 'rules'>('tasks');
  const [statusFilter, setStatusFilter] = useState('');
  const [keyword, setKeyword] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [newRuleOpen, setNewRuleOpen] = useState(false);
  const [ruleForm, setRuleForm] = useState({
    ruleName: '',
    businessType: 'ALL' as 'ALL' | 'JOINT' | 'WHOLE' | 'CENTRALIZED',
    storeId: '',
    cycleType: 'MONTHLY' as 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | 'QUARTERLY',
    assigneeName: '示范巡检管家',
    checklistText: '智能门锁电量\n水电燃气阀门安全\n卫生洁净度',
  });

  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [taskForm, setTaskForm] = useState({
    roomId: '',
    roomAddress: '',
    inspectorName: '示范巡检管家',
    scheduledDate: new Date().toISOString().slice(0, 10),
    remark: '',
  });

  const [completeTarget, setCompleteTarget] = useState<PatrolTaskRow | null>(null);
  const [completeForm, setCompleteForm] = useState({
    status: 'COMPLETED' as 'COMPLETED' | 'ISSUE_FOUND',
    score: 96,
    issueSummary: '',
    remark: '',
  });

  const params = new URLSearchParams();
  if (statusFilter) params.set('status', statusFilter);
  if (keyword.trim()) params.set('keyword', keyword.trim());

  const { data } = useQuery({
    queryKey: ['patrol-overview', profile?.companyId, statusFilter, keyword],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<PatrolOverviewData>(`/api/v1/patrol/overview?${params.toString()}`)).data,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['patrol-overview'] });
    await queryClient.invalidateQueries({ queryKey: ['work-orders'] });
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const checklistItems = ruleForm.checklistText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((itemName) => ({ itemName, required: true }));
      await apiRequest('/api/v1/patrol/rules', {
        method: 'POST',
        body: {
          ruleName: ruleForm.ruleName,
          businessType: ruleForm.businessType,
          storeId: ruleForm.storeId || null,
          cycleType: ruleForm.cycleType,
          assigneeName: ruleForm.assigneeName,
          checklistItems,
          isActive: true,
        },
      });
      setNewRuleOpen(false);
      setRuleForm({ ...ruleForm, ruleName: '' });
      setNotice('已新增巡房周期计划');
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleGenerateFromRule = async (rule: PatrolRuleRow) => {
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ createdCount: number }>(`/api/v1/patrol/rules/${rule.id}/generate`, {
        method: 'POST',
        body: { scheduledDate: new Date().toISOString().slice(0, 10), limit: 3 },
      });
      setNotice(`已依据计划【${rule.ruleName}】生成 ${res.data.createdCount} 条巡房任务`);
      setTab('tasks');
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const chosenRoom = data?.candidateRooms.find((r) => r.id === taskForm.roomId) ?? data?.candidateRooms[0];
      await apiRequest('/api/v1/patrol/tasks', {
        method: 'POST',
        body: {
          roomId: chosenRoom?.id ?? null,
          roomAddress: taskForm.roomAddress.trim() || chosenRoom?.label || '示范房间',
          storeId: chosenRoom?.storeId ?? null,
          inspectorName: taskForm.inspectorName,
          scheduledDate: taskForm.scheduledDate,
          remark: taskForm.remark || null,
        },
      });
      setNewTaskOpen(false);
      setTaskForm({ ...taskForm, roomAddress: '', remark: '' });
      setNotice('已创建巡房任务');
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleCompleteTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeTarget) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/patrol/tasks/${completeTarget.id}/complete`, {
        method: 'POST',
        body: {
          status: completeForm.status,
          score: Number(completeForm.score),
          checkResults: [
            {
              itemName: '综合巡检评估',
              passed: completeForm.status === 'COMPLETED',
              note: completeForm.issueSummary || '巡检完成',
            },
          ],
          issueSummary: completeForm.issueSummary || null,
          remark: completeForm.remark || null,
        },
      });
      setCompleteTarget(null);
      setNotice(`已完成巡房任务 ${completeTarget.taskNo} 打分与隐患登记`);
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleConvertRepair = async (t: PatrolTaskRow) => {
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ orderNo: string }>(`/api/v1/patrol/tasks/${t.id}/convert-repair`, {
        method: 'POST',
        body: {},
      });
      setNotice(`已一键转出工程维修工单 ${res.data.orderNo}，可在【维修保洁】页面闭环处理`);
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleDeleteTask = async (t: PatrolTaskRow) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/patrol/tasks/${t.id}`, { method: 'DELETE' });
      setNotice(`已删除巡房任务 ${t.taskNo}`);
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleDeleteRule = async (r: PatrolRuleRow) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/patrol/rules/${r.id}`, { method: 'DELETE' });
      setNotice(`已删除巡房计划【${r.ruleName}】`);
      await refresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const canWrite = hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE);

  return (
    <AppShell>
      <div className="space-y-3">
        {/* KPI Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: '启用巡检计划', val: data?.summary.activeRulesCount ?? 0, cls: 'text-[#245ce5]' },
            { label: '巡房任务总数', val: data?.summary.totalTasks ?? 0, cls: 'text-[#191b2e]' },
            { label: '待巡检任务', val: data?.summary.pendingCount ?? 0, cls: 'text-[#9a5b10]' },
            { label: '发现隐患待转单', val: data?.summary.issueFoundCount ?? 0, cls: 'text-[#a43e42]' },
            { label: '已转维修工单', val: data?.summary.convertedRepairCount ?? 0, cls: 'text-[#216c54]' },
          ].map((k) => (
            <div key={k.label} className="mw-card px-4 py-3">
              <div className="text-[11.5px] text-[#647189]">{k.label}</div>
              <div className={`mt-1 font-mono text-[20px] font-semibold tabular-nums ${k.cls}`}>{k.val}</div>
            </div>
          ))}
        </div>

        <div className="mw-saas-sheet">
          <div className="mw-saas-sheet-toolbar">
            <div className="flex rounded-[9px] border border-[#dce4ec] bg-[#f2f5fb] p-0.5 text-[12px] font-medium">
              <button
                type="button"
                onClick={() => setTab('tasks')}
                className={`rounded-[7px] px-3.5 py-1.5 transition ${tab === 'tasks' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077]'}`}
              >
                巡房任务 ({data?.summary.totalTasks ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setTab('rules')}
                className={`rounded-[7px] px-3.5 py-1.5 transition ${tab === 'rules' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077]'}`}
              >
                巡房计划与规则 ({data?.rules.length ?? 0})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-52">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#8b8fa3]" />
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="搜巡房单号 / 房间 / 巡检人"
                  className="h-[34px] w-full rounded-[9px] border border-[#dce4ec] bg-white pl-8 pr-3 text-[12px]"
                />
              </div>
              <button
                type="button"
                onClick={() => void apiDownloadFile(`/api/v1/patrol/tasks/export?${params.toString()}`, '巡房任务台账.xlsx')}
                className="mw-btn-secondary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px]"
              >
                <Download className="h-3.5 w-3.5 text-[#245ce5]" />
                导出 Excel
              </button>
              {canWrite && tab === 'tasks' && (
                <button
                  type="button"
                  onClick={() => setNewTaskOpen(true)}
                  className="mw-btn-primary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium"
                >
                  <Plus className="h-3.5 w-3.5" />
                  新建巡房任务
                </button>
              )}
              {canWrite && tab === 'rules' && (
                <button
                  type="button"
                  onClick={() => setNewRuleOpen(true)}
                  className="mw-btn-primary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium"
                >
                  <Plus className="h-3.5 w-3.5" />
                  新建巡房计划
                </button>
              )}
            </div>
          </div>

          {tab === 'tasks' && (
            <div className="mw-saas-sheet-filters">
              <div className="flex flex-wrap gap-1.5 text-[11.5px]">
                {[
                  { k: '', l: '全部状态' },
                  { k: 'PENDING', l: '待巡检' },
                  { k: 'ISSUE_FOUND', l: '发现隐患' },
                  { k: 'COMPLETED', l: '巡检合格' },
                ].map((s) => (
                  <button
                    key={s.k}
                    type="button"
                    onClick={() => setStatusFilter(s.k)}
                    className={`rounded-full border px-3 py-1 transition ${
                      statusFilter === s.k ? 'border-[#245ce5]/45 bg-[#e4eeff] font-semibold text-[#185bb1]' : 'border-[#dce4ec] bg-white text-[#526077]'
                    }`}
                  >
                    {s.l}
                  </button>
                ))}
              </div>
              <Link href="/work-orders?kind=REPAIR" className="text-[11.5px] font-medium text-[#245ce5] hover:underline">
                前往维修工单处理中心 →
              </Link>
            </div>
          )}

          {errorMsg && <div className="mx-4 mt-3 rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">{errorMsg}</div>}
          {notice && <div className="mx-4 mt-3 rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">{notice}</div>}

          {tab === 'tasks' ? (
            <div className="mw-saas-sheet-body">
              <table className="w-full text-left text-[12px]">
                <thead className="border-b border-[#e2e8f0] bg-[#f8fafc] font-semibold text-[#475569]">
                  <tr>
                    <th className="px-4 py-2.5">任务单号 / 计划日期</th>
                    <th className="px-4 py-2.5">房间地址 / 门店</th>
                    <th className="px-4 py-2.5">巡检人</th>
                    <th className="px-4 py-2.5">状态与评分</th>
                    <th className="px-4 py-2.5">隐患记录 / 闭环工单</th>
                    <th className="px-4 py-2.5 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f5f9]">
                  {(data?.tasks ?? []).map((t) => {
                    const badge = TASK_STATUS_BADGES[t.status] || TASK_STATUS_BADGES.PENDING;
                    return (
                      <tr key={t.id} className="hover:bg-[#f8fbff]">
                        <td className="whitespace-nowrap px-4 py-3">
                          <div className="font-mono font-semibold text-[#245ce5]">{t.taskNo}</div>
                          <div className="text-[11px] text-[#8b8fa3]">{t.scheduledDate}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#191b2e]">{t.roomAddress}</div>
                          <div className="text-[11px] text-[#647189]">{t.storeName || '全公司'}</div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-[#4f5368]">{t.inspectorName}</td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className={badge.cls}>{badge.label}</span>
                            <span className="font-mono text-[11.5px] font-semibold text-[#191b2e]">{t.score}分</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[#4f5368]">
                          <div>{t.issueSummary || t.remark || '未记录隐患'}</div>
                          {t.convertedWorkOrderId && (
                            <span className="mt-0.5 inline-flex items-center gap-1 rounded bg-[#edf8f2] px-1.5 py-0.5 text-[10.5px] text-[#216c54]">
                              <CheckCircle2 className="h-3 w-3" /> 已转维修单闭环
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {t.status === 'PENDING' && canWrite && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCompleteForm({ status: 'COMPLETED', score: 96, issueSummary: '', remark: '' });
                                  setCompleteTarget(t);
                                }}
                                className="mw-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
                              >
                                <ClipboardCheck className="h-3 w-3" /> 巡检打分
                              </button>
                            )}
                            {t.status === 'ISSUE_FOUND' && !t.convertedWorkOrderId && hasPermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE) && (
                              <button
                                type="button"
                                onClick={() => void handleConvertRepair(t)}
                                className="inline-flex items-center gap-1 rounded-[7px] border border-[#f3c9cb] bg-[#fff6f5] px-2.5 py-1 text-[11px] font-medium text-[#a43e42] hover:bg-[#ffe8e6]"
                              >
                                <Wrench className="h-3 w-3" /> 一键转报修
                              </button>
                            )}
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteTask(t)}
                                className="mw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] text-[#a43e42]"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mw-saas-sheet-body">
              <table className="w-full text-left text-[12px]">
                <thead className="border-b border-[#e2e8f0] bg-[#f8fafc] font-semibold text-[#475569]">
                  <tr>
                    <th className="px-4 py-2.5">巡房计划名称</th>
                    <th className="px-4 py-2.5">门店 / 业态</th>
                    <th className="px-4 py-2.5">巡检周期</th>
                    <th className="px-4 py-2.5">标准检查项</th>
                    <th className="px-4 py-2.5">默认负责人</th>
                    <th className="px-4 py-2.5 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f5f9]">
                  {(data?.rules ?? []).map((r) => (
                    <tr key={r.id} className="hover:bg-[#f8fbff]">
                      <td className="px-4 py-3 font-semibold text-[#191b2e]">{r.ruleName}</td>
                      <td className="px-4 py-3 text-[#4f5368]">
                        {r.storeName || '全部门店'} · {r.businessType}
                      </td>
                      <td className="px-4 py-3">{CYCLE_LABELS[r.cycleType] || r.cycleType}</td>
                      <td className="px-4 py-3 text-[11.5px] text-[#526077]">
                        {r.checklistItems.map((c) => c.itemName).join('、') || '通用安全巡检'}
                      </td>
                      <td className="px-4 py-3">{r.assigneeName}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => void handleGenerateFromRule(r)}
                              className="mw-btn-primary px-2.5 py-1 text-[11px]"
                            >
                              立即派发巡检任务
                            </button>
                          )}
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteRule(r)}
                              className="mw-btn-secondary px-2 py-1 text-[11px] text-[#a43e42]"
                            >
                              删除
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Modals */}
        {newRuleOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreateRule(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl text-[12.5px]">
              <h3 className="text-[15.5px] font-semibold text-[#191b2e]">新建巡房周期规则</h3>
              <input
                required
                placeholder="计划名称（如 张江合租月度安全巡房）"
                value={ruleForm.ruleName}
                onChange={(e) => setRuleForm({ ...ruleForm, ruleName: e.target.value })}
                className="h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-3"
              />
              <div className="grid grid-cols-2 gap-2">
                <MwSelect
                  size="sm"
                  value={ruleForm.businessType}
                  onChange={(e) => setRuleForm({ ...ruleForm, businessType: e.target.value as typeof ruleForm.businessType })}
                  className="w-full"
                >
                  <option value="ALL">全部业态</option>
                  <option value="JOINT">合租</option>
                  <option value="WHOLE">整租</option>
                  <option value="CENTRALIZED">集中式</option>
                </MwSelect>
                <MwSelect
                  size="sm"
                  value={ruleForm.cycleType}
                  onChange={(e) => setRuleForm({ ...ruleForm, cycleType: e.target.value as typeof ruleForm.cycleType })}
                  className="w-full"
                >
                  <option value="WEEKLY">每周巡检</option>
                  <option value="BIWEEKLY">双周巡检</option>
                  <option value="MONTHLY">月度巡检</option>
                  <option value="QUARTERLY">季度巡检</option>
                </MwSelect>
              </div>
              <input
                required
                placeholder="默认巡检负责人"
                value={ruleForm.assigneeName}
                onChange={(e) => setRuleForm({ ...ruleForm, assigneeName: e.target.value })}
                className="h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-3"
              />
              <textarea
                rows={3}
                placeholder="巡检检查项，每行一项"
                value={ruleForm.checklistText}
                onChange={(e) => setRuleForm({ ...ruleForm, checklistText: e.target.value })}
                className="w-full rounded-[8px] border border-[#dce4ec] p-2.5"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setNewRuleOpen(false)} className="mw-btn-secondary px-3.5 py-2">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2">保存规则</button>
              </div>
            </form>
          </div>
        )}

        {newTaskOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreateTask(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl text-[12.5px]">
              <h3 className="text-[15.5px] font-semibold text-[#191b2e]">新建临时巡房任务</h3>
              <MwSelect
                size="sm"
                value={taskForm.roomId || data?.candidateRooms[0]?.id || ''}
                onChange={(e) => setTaskForm({ ...taskForm, roomId: e.target.value })}
                className="w-full"
              >
                {(data?.candidateRooms ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </MwSelect>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="巡检人"
                  value={taskForm.inspectorName}
                  onChange={(e) => setTaskForm({ ...taskForm, inspectorName: e.target.value })}
                  className="h-[36px] rounded-[8px] border border-[#dce4ec] px-2.5"
                />
                <input
                  type="date"
                  required
                  value={taskForm.scheduledDate}
                  onChange={(e) => setTaskForm({ ...taskForm, scheduledDate: e.target.value })}
                  className="h-[36px] rounded-[8px] border border-[#dce4ec] px-2.5"
                />
              </div>
              <input
                placeholder="巡检重点备注（选填）"
                value={taskForm.remark}
                onChange={(e) => setTaskForm({ ...taskForm, remark: e.target.value })}
                className="h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-3"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setNewTaskOpen(false)} className="mw-btn-secondary px-3.5 py-2">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2">提交派单</button>
              </div>
            </form>
          </div>
        )}

        {completeTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCompleteTask(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl text-[12.5px]">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#245ce5]" />
                <h3 className="text-[15.5px] font-semibold text-[#191b2e]">录入巡检结果 — {completeTarget.taskNo}</h3>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <MwSelect
                  size="sm"
                  value={completeForm.status}
                  onChange={(e) => setCompleteForm({ ...completeForm, status: e.target.value as typeof completeForm.status })}
                  className="w-full"
                >
                  <option value="COMPLETED">巡检合格</option>
                  <option value="ISSUE_FOUND">发现隐患(需转修)</option>
                </MwSelect>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={completeForm.score}
                  onChange={(e) => setCompleteForm({ ...completeForm, score: Number(e.target.value) })}
                  placeholder="评分 0-100"
                  className="h-[36px] rounded-[8px] border border-[#dce4ec] px-2.5 font-mono"
                />
              </div>
              <textarea
                rows={3}
                placeholder="隐患描述 / 现场检查说明"
                value={completeForm.issueSummary}
                onChange={(e) => setCompleteForm({ ...completeForm, issueSummary: e.target.value })}
                className="w-full rounded-[8px] border border-[#dce4ec] p-2.5"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setCompleteTarget(null)} className="mw-btn-secondary px-3.5 py-2">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2">提交结果</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}
