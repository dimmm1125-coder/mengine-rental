'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck, Download, Plus, RotateCcw, Search, ShieldAlert, Trash2, Wrench } from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { MwSelect } from '@/components/mw-select';
import { QftPagination } from '@/components/qft-pagination';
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
  createdAt?: string;
}

interface PatrolTaskRow {
  id: string;
  taskNo: string;
  ruleId: string | null;
  roomId: string | null;
  roomAddress: string;
  storeId?: string | null;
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
  WEEKLY: '每周计划',
  BIWEEKLY: '双周计划',
  MONTHLY: '月度计划',
  QUARTERLY: '季度计划',
};

const BIZ_LABELS: Record<string, string> = {
  ALL: '全部业态',
  JOINT: '合租',
  WHOLE: '整租',
  CENTRALIZED: '集中式',
};

const TASK_STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  PENDING: { label: '待巡房', cls: 'rounded-full bg-[#fef7ec] px-2 py-0.5 text-[11px] font-medium text-[#9a5b10]' },
  ISSUE_FOUND: { label: '发现隐患', cls: 'rounded-full bg-[#fff1f0] px-2 py-0.5 text-[11px] font-medium text-[#a43e42]' },
  COMPLETED: { label: '已巡房(合格)', cls: 'rounded-full bg-[#edf8f2] px-2 py-0.5 text-[11px] font-medium text-[#216c54]' },
};

export default function PatrolPage() {
  const { profile, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'tasks' | 'rules'>('tasks');
  const [statusFilter, setStatusFilter] = useState('');
  const [storeFilter, setStoreFilter] = useState('');
  const [resultFilter, setResultFilter] = useState('');
  const [cycleFilter, setCycleFilter] = useState('');
  const [bizFilter, setBizFilter] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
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

  const ruleMap = useMemo(() => {
    const m = new Map<string, PatrolRuleRow>();
    for (const r of data?.rules ?? []) m.set(r.id, r);
    return m;
  }, [data?.rules]);

  const filteredTasks = useMemo(() => {
    return (data?.tasks ?? []).filter((t) => {
      if (storeFilter && t.storeId !== storeFilter) return false;
      if (resultFilter === 'PASS' && t.status !== 'COMPLETED') return false;
      if (resultFilter === 'ISSUE' && t.status !== 'ISSUE_FOUND') return false;
      return true;
    });
  }, [data?.tasks, storeFilter, resultFilter]);

  const filteredRules = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return (data?.rules ?? []).filter((r) => {
      if (cycleFilter && r.cycleType !== cycleFilter) return false;
      if (bizFilter && r.businessType !== bizFilter) return false;
      if (q && !`${r.ruleName} ${r.assigneeName} ${r.storeName || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data?.rules, cycleFilter, bizFilter, keyword]);

  const pagedTasks = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredTasks.slice(start, start + pageSize);
  }, [filteredTasks, page, pageSize]);

  const pagedRules = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredRules.slice(start, start + pageSize);
  }, [filteredRules, page, pageSize]);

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
      setNotice('已新增巡房计划');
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
      setNotice(`已依据巡房计划【${rule.ruleName}】派发 ${res.data.createdCount} 条巡房任务`);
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
      setNotice(`已一键转出工程维修工单 ${res.data.orderNo}，可在【维修保洁】页面处理`);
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
      <div className="mw-saas-sheet">
        <h1 className="sr-only">巡房管理</h1>

        {/* QFT Header Tabs + Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#edf1f7] bg-white px-4">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => {
                setTab('tasks');
                setPage(1);
              }}
              className={`relative border-b-2 py-3 text-[13.5px] font-medium transition ${
                tab === 'tasks' ? 'border-[#245ce5] text-[#245ce5]' : 'border-transparent text-[#526077] hover:text-[#191b2e]'
              }`}
            >
              巡房任务
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('rules');
                setPage(1);
              }}
              className={`relative border-b-2 py-3 text-[13.5px] font-medium transition ${
                tab === 'rules' ? 'border-[#245ce5] text-[#245ce5]' : 'border-transparent text-[#526077] hover:text-[#191b2e]'
              }`}
            >
              巡房计划
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 py-2">
            {canWrite && (
              <button
                type="button"
                onClick={() => setNewRuleOpen(true)}
                className="mw-btn-primary inline-flex h-[32px] items-center gap-1 px-3 text-[12px] font-medium"
              >
                <Plus className="h-3.5 w-3.5" />
                创建计划
              </button>
            )}
            {canWrite && (
              <button
                type="button"
                onClick={() => setNewTaskOpen(true)}
                className="mw-btn-secondary inline-flex h-[32px] items-center gap-1 px-2.5 text-[12px]"
              >
                新建任务
              </button>
            )}
            <Link
              href="/work-orders?kind=REPAIR"
              className="mw-btn-secondary inline-flex h-[32px] items-center gap-1 px-2.5 text-[12px]"
            >
              维修工单
            </Link>
            <button
              type="button"
              onClick={() => void apiDownloadFile(`/api/v1/patrol/tasks/export?${params.toString()}`, '巡房任务台账.xlsx')}
              className="mw-btn-secondary inline-flex h-[32px] items-center gap-1 px-2.5 text-[12px]"
            >
              <Download className="h-3.5 w-3.5 text-[#245ce5]" />
              导出
            </button>
          </div>
        </div>

        {/* Status Pills & Form Filter Strip */}
        {tab === 'tasks' ? (
          <div className="space-y-2 border-b border-[#edf1f7] bg-[#f9fbfd] px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              {[
                { k: '', l: `全部 ${data?.summary.totalTasks ?? 0}` },
                { k: 'PENDING', l: `待巡房 ${data?.summary.pendingCount ?? 0}` },
                { k: 'COMPLETED', l: `已巡房 ${data?.summary.completedCount ?? 0}` },
                { k: 'ISSUE_FOUND', l: `异常隐患 ${data?.summary.issueFoundCount ?? 0}` },
              ].map((s) => (
                <button
                  key={s.k}
                  type="button"
                  onClick={() => {
                    setStatusFilter(s.k);
                    setPage(1);
                  }}
                  className={`rounded-full border px-3 py-1 transition ${
                    statusFilter === s.k
                      ? 'border-[#245ce5]/45 bg-[#e4eeff] font-semibold text-[#185bb1]'
                      : 'border-[#dce4ec] bg-white text-[#526077]'
                  }`}
                >
                  {s.l}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <MwSelect
                aria-label="店面筛选"
                size="sm"
                value={storeFilter}
                onChange={(e) => {
                  setStoreFilter(e.target.value);
                  setPage(1);
                }}
                className="w-36"
              >
                <option value="">店面：全部</option>
                {(data?.stores ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.storeName}
                  </option>
                ))}
              </MwSelect>
              <MwSelect
                aria-label="巡房结果"
                size="sm"
                value={resultFilter}
                onChange={(e) => {
                  setResultFilter(e.target.value);
                  setPage(1);
                }}
                className="w-36"
              >
                <option value="">巡房结果：全部</option>
                <option value="PASS">合格通过</option>
                <option value="ISSUE">存在隐患</option>
              </MwSelect>
              <div className="relative w-56">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#8b8fa3]" />
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => {
                    setKeyword(e.target.value);
                    setPage(1);
                  }}
                  placeholder="搜房源编号 / 物业地址 / 巡房人"
                  className="h-[30px] w-full rounded-[6px] border border-[#dce4ec] bg-white pl-8 pr-3 text-[12px]"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('');
                  setStoreFilter('');
                  setResultFilter('');
                  setKeyword('');
                  setPage(1);
                }}
                className="mw-btn-secondary inline-flex h-[30px] items-center gap-1 px-2.5 text-[12px]"
              >
                <RotateCcw className="h-3 w-3" /> 重置
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 border-b border-[#edf1f7] bg-[#f9fbfd] px-4 py-2.5 text-[12px]">
            <MwSelect
              aria-label="计划周期"
              size="sm"
              value={cycleFilter}
              onChange={(e) => {
                setCycleFilter(e.target.value);
                setPage(1);
              }}
              className="w-36"
            >
              <option value="">计划类型：全部</option>
              <option value="WEEKLY">每周计划</option>
              <option value="BIWEEKLY">双周计划</option>
              <option value="MONTHLY">月度计划</option>
              <option value="QUARTERLY">季度计划</option>
            </MwSelect>
            <MwSelect
              aria-label="业务类型"
              size="sm"
              value={bizFilter}
              onChange={(e) => {
                setBizFilter(e.target.value);
                setPage(1);
              }}
              className="w-36"
            >
              <option value="">业务类型：全部</option>
              <option value="JOINT">合租</option>
              <option value="WHOLE">整租</option>
              <option value="CENTRALIZED">集中式</option>
            </MwSelect>
            <div className="relative w-52">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#8b8fa3]" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜计划名称 / 巡房人"
                className="h-[30px] w-full rounded-[6px] border border-[#dce4ec] bg-white pl-8 pr-3 text-[12px]"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setCycleFilter('');
                setBizFilter('');
                setKeyword('');
                setPage(1);
              }}
              className="mw-btn-secondary inline-flex h-[30px] items-center gap-1 px-2.5 text-[12px]"
            >
              <RotateCcw className="h-3 w-3" /> 重置
            </button>
          </div>
        )}

        {errorMsg && <div className="mx-4 mt-2.5 rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">{errorMsg}</div>}
        {notice && <div className="mx-4 mt-2.5 rounded-[8px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">{notice}</div>}

        {tab === 'tasks' ? (
          <>
            <div className="mw-saas-sheet-body">
              <table className="w-full text-left text-[12px]">
                <thead className="border-b border-[#e2e8f0] bg-[#f8fafc] font-semibold text-[#475569]">
                  <tr>
                    <th className="whitespace-nowrap px-3 py-2.5">巡房状态</th>
                    <th className="whitespace-nowrap px-3 py-2.5">房源编号</th>
                    <th className="whitespace-nowrap px-3 py-2.5">店面</th>
                    <th className="whitespace-nowrap px-3 py-2.5">物业地址</th>
                    <th className="whitespace-nowrap px-3 py-2.5">门牌号</th>
                    <th className="whitespace-nowrap px-3 py-2.5">巡房计划</th>
                    <th className="whitespace-nowrap px-3 py-2.5">巡房人</th>
                    <th className="whitespace-nowrap px-3 py-2.5">实际巡房时间</th>
                    <th className="whitespace-nowrap px-3 py-2.5">巡房结果</th>
                    <th className="whitespace-nowrap px-3 py-2.5">维修状态</th>
                    <th className="whitespace-nowrap px-3 py-2.5">保洁状态</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f5f9]">
                  {pagedTasks.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="px-4 py-12 text-center text-[#8b8fa3]">
                        暂无巡房任务数据
                      </td>
                    </tr>
                  ) : (
                    pagedTasks.map((t) => {
                      const badge = TASK_STATUS_BADGES[t.status] || TASK_STATUS_BADGES.PENDING;
                      const rule = t.ruleId ? ruleMap.get(t.ruleId) : undefined;
                      const parts = t.roomAddress.split(' ');
                      return (
                        <tr key={t.id} className="hover:bg-[#f8fbff]">
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <span className={badge.cls}>{badge.label}</span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[#245ce5]">{t.taskNo}</td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-[#4f5368]">{t.storeName || '全部门店'}</td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-medium text-[#191b2e]">{parts[0] || t.roomAddress}</td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-[#4f5368]">{parts.slice(1).join(' ') || '-'}</td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-[#526077]">
                            {rule?.ruleName || '临时单次巡检'}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-[#4f5368]">{t.inspectorName}</td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[#647189]">
                            {t.completedAt ? t.completedAt.slice(0, 10) : t.scheduledDate}
                          </td>
                          <td className="max-w-[200px] truncate px-3 py-2.5 text-[#4f5368]" title={t.issueSummary || t.remark || ''}>
                            <span className="font-mono font-semibold text-[#191b2e]">{t.score}分</span>
                            {t.issueSummary ? ` · ${t.issueSummary}` : ' · 正常'}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            {t.convertedWorkOrderId ? (
                              <span className="inline-flex items-center gap-1 rounded bg-[#edf8f2] px-1.5 py-0.5 text-[11px] text-[#216c54]">
                                <CheckCircle2 className="h-3 w-3" /> 已转维修
                              </span>
                            ) : t.status === 'ISSUE_FOUND' ? (
                              <span className="text-[11px] text-[#a43e42]">待转报修</span>
                            ) : (
                              <span className="text-[#8b8fa3]">无需维修</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-[#8b8fa3]">—</td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {t.status === 'PENDING' && canWrite && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCompleteForm({ status: 'COMPLETED', score: 96, issueSummary: '', remark: '' });
                                    setCompleteTarget(t);
                                  }}
                                  className="text-[11.5px] font-medium text-[#245ce5] hover:underline"
                                >
                                  巡检打分
                                </button>
                              )}
                              {t.status === 'ISSUE_FOUND' && !t.convertedWorkOrderId && hasPermission(AUTH_CODES.WORKORDER_REPAIR_MANAGE) && (
                                <button
                                  type="button"
                                  onClick={() => void handleConvertRepair(t)}
                                  className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#a43e42] hover:underline"
                                >
                                  <Wrench className="h-3 w-3" /> 一键转报修
                                </button>
                              )}
                              {canWrite && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteTask(t)}
                                  aria-label={`删除 ${t.taskNo}`}
                                  className="text-[#8b8fa3] hover:text-[#a43e42]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <QftPagination
              page={page}
              pageSize={pageSize}
              total={filteredTasks.length}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              leftSummary={
                <span>
                  共 {filteredTasks.length} 条任务（已转维修 {data?.summary.convertedRepairCount ?? 0} 条）
                </span>
              }
            />
          </>
        ) : (
          <>
            <div className="mw-saas-sheet-body">
              <table className="w-full text-left text-[12px]">
                <thead className="border-b border-[#e2e8f0] bg-[#f8fafc] font-semibold text-[#475569]">
                  <tr>
                    <th className="whitespace-nowrap px-3 py-2.5">计划类型</th>
                    <th className="whitespace-nowrap px-3 py-2.5">巡房类型</th>
                    <th className="whitespace-nowrap px-3 py-2.5">房源数量</th>
                    <th className="whitespace-nowrap px-3 py-2.5">计划巡房日期</th>
                    <th className="whitespace-nowrap px-3 py-2.5">巡房事项</th>
                    <th className="whitespace-nowrap px-3 py-2.5">计划巡房人</th>
                    <th className="whitespace-nowrap px-3 py-2.5">任务逾期提醒</th>
                    <th className="whitespace-nowrap px-3 py-2.5">结果异常提醒</th>
                    <th className="whitespace-nowrap px-3 py-2.5">创建人</th>
                    <th className="whitespace-nowrap px-3 py-2.5">创建时间</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f5f9]">
                  {pagedRules.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-4 py-12 text-center text-[#8b8fa3]">
                        暂无巡房计划
                      </td>
                    </tr>
                  ) : (
                    pagedRules.map((r) => (
                      <tr key={r.id} className="hover:bg-[#f8fbff]">
                        <td className="whitespace-nowrap px-3 py-2.5 font-medium text-[#191b2e]">
                          {CYCLE_LABELS[r.cycleType] || r.cycleType}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-[#4f5368]">
                          {r.ruleName}（{BIZ_LABELS[r.businessType] || r.businessType}）
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[#185bb1]">
                          {data?.candidateRooms.length ?? 0} 间候选
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[#526077]">按周期自动滚动</td>
                        <td className="max-w-[220px] truncate px-3 py-2.5 text-[#526077]">
                          {r.checklistItems.map((c) => c.itemName).join('、') || '常规巡检'}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">{r.assigneeName}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-[#216c54]">已开启</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-[#216c54]">异常转报修</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-[#647189]">{r.storeName || '公司管理员'}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[#647189]">
                          {r.createdAt ? r.createdAt.slice(0, 10) : '-'}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-2">
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => void handleGenerateFromRule(r)}
                                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#245ce5] hover:underline"
                              >
                                <ClipboardCheck className="h-3 w-3" /> 派发任务
                              </button>
                            )}
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteRule(r)}
                                className="text-[11.5px] text-[#a43e42] hover:underline"
                              >
                                删除
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <QftPagination
              page={page}
              pageSize={pageSize}
              total={filteredRules.length}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </>
        )}

        {/* Modals */}
        {newRuleOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreateRule(e)} className="w-full max-w-md space-y-3 rounded-[16px] bg-white p-6 shadow-2xl text-[12.5px]">
              <h3 className="text-[15.5px] font-semibold text-[#191b2e]">创建巡房计划</h3>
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
                placeholder="计划巡房人"
                value={ruleForm.assigneeName}
                onChange={(e) => setRuleForm({ ...ruleForm, assigneeName: e.target.value })}
                className="h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-3"
              />
              <textarea
                rows={3}
                placeholder="巡房检查事项，每行一项"
                value={ruleForm.checklistText}
                onChange={(e) => setRuleForm({ ...ruleForm, checklistText: e.target.value })}
                className="w-full rounded-[8px] border border-[#dce4ec] p-2.5"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setNewRuleOpen(false)} className="mw-btn-secondary px-3.5 py-2">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2">保存计划</button>
              </div>
            </form>
          </div>
        )}

        {newTaskOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreateTask(e)} className="w-full max-w-md space-y-3 rounded-[16px] bg-white p-6 shadow-2xl text-[12.5px]">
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
                  placeholder="巡房人"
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
            <form onSubmit={(e) => void handleCompleteTask(e)} className="w-full max-w-md space-y-3 rounded-[16px] bg-white p-6 shadow-2xl text-[12.5px]">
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
