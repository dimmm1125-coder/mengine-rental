'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Boxes, CalendarCheck2, Check, Clock, Download, Edit3, MapPin, Plus, Settings2, UserMinus, Users, Wallet } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { HrDutiesTab } from '@/components/hr/hr-duties-tab';
import { HrOutingsTab } from '@/components/hr/hr-outings-tab';
import { HrWarehouseTab } from '@/components/hr/hr-warehouse-tab';
import { MwSelect } from '@/components/mw-select';
import { apiRequest } from '@/lib/api';
import { exportToCsv } from '@/lib/csv-export';
import { normalizeMoneyInput } from '@/lib/format';
import {
  ATTENDANCE_CLOCK_MODE_LABELS,
  ATTENDANCE_STATUS_BADGES,
  DATA_RANGE_LABELS,
  FLOW_STAGE_BADGES,
} from '@/lib/labels';

interface HrOverview {
  totalMembers: number;
  statusCounts: { ACTIVE: number; PROBATION: number; RESIGNED: number; TRANSFERRED: number };
  byStore: Array<{ storeName: string; activeCount: number }>;
  members: Array<{
    id: string;
    userNumber: string;
    displayName: string;
    storeId: string;
    storeName: string;
    positionName: string;
    dataRange: string;
    employmentStatus: string;
    joinedAt: string;
  }>;
}

interface PayrollRow {
  id: string;
  memberId: string;
  displayName: string;
  userNumber: string;
  storeName: string;
  positionName: string;
  salaryMonth: string;
  baseSalary: string;
  commissionPay: string;
  deductAmount: string;
  insuranceAmount: string;
  taxAmount: string;
  netPayAmount: string;
  payoutSplits: Array<{ batchNo: number; ratioPct: number; amount: string; debtDeduct: string; payDate: string }>;
  auditStatus: string;
  reviewStatus: string;
}

interface AttendanceRulePolicy {
  workStartTime: string;
  workEndTime: string;
  graceMinutes: number;
  allowAppGps: boolean;
  allowQrScan: boolean;
  allowFieldCheckin: boolean;
}

interface AttendanceRecordRow {
  id: string;
  memberId: string;
  displayName: string;
  userNumber: string;
  positionName: string;
  storeId: string;
  storeName: string;
  workDate: string;
  clockInAt: string | null;
  clockOutAt: string | null;
  clockInMode: string;
  clockInLocation: string | null;
  clockOutLocation: string | null;
  status: string;
  lateMinutes: number;
  workHours: string;
  remark: string | null;
}

interface AttendanceDashboardPayload {
  month: string;
  rules: AttendanceRulePolicy;
  todayOverview: {
    totalStaff: number;
    clockedInToday: number;
    lateToday: number;
    fieldWorkToday: number;
    absentToday: number;
  };
  monthlySummary: Array<{
    memberId: string;
    displayName: string;
    userNumber: string;
    storeName: string;
    positionName: string;
    attendanceDays: number;
    normalDays: number;
    lateDays: number;
    earlyLeaveDays: number;
    fieldWorkDays: number;
    totalWorkHours: number;
  }>;
  records: AttendanceRecordRow[];
}

function HrContent() {
  const { profile } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  type HrTab = 'staff' | 'payroll' | 'attendance' | 'duties' | 'outings' | 'warehouse';
  const rawTab = searchParams.get('tab');
  const urlTab: HrTab =
    rawTab === 'payroll' || rawTab === 'attendance' || rawTab === 'duties' || rawTab === 'outings' || rawTab === 'warehouse'
      ? rawTab
      : 'staff';
  const [tab, setTab] = useState<HrTab>(urlTab);
  useEffect(() => {
    setTab(urlTab);
  }, [urlTab]);

  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const [resignMember, setResignMember] = useState<HrOverview['members'][number] | null>(null);
  const [successorId, setSuccessorId] = useState('');
  const [payrollModalOpen, setPayrollModalOpen] = useState(false);
  const [pForm, setPForm] = useState({
    memberId: '',
    salaryMonth: new Date().toISOString().slice(0, 7),
    baseSalary: '',
    commissionPay: '',
    deductAmount: '0.00',
    insuranceAmount: '0.00',
    taxAmount: '0.00',
  });

  // Attendance state
  const [attMonth, setAttMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [attStatusFilter, setAttStatusFilter] = useState('');
  const [attSubView, setAttSubView] = useState<'records' | 'summary'>('records');
  const [clockMemberId, setClockMemberId] = useState('');
  const [clockMode, setClockMode] = useState<'APP_GPS' | 'QR_SCAN' | 'FACE'>('APP_GPS');
  const [clockLocation, setClockLocation] = useState('');
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [ruleForm, setRuleForm] = useState<AttendanceRulePolicy>({
    workStartTime: '09:00',
    workEndTime: '18:00',
    graceMinutes: 10,
    allowAppGps: true,
    allowQrScan: true,
    allowFieldCheckin: true,
  });
  const [editAttRecord, setEditAttRecord] = useState<AttendanceRecordRow | null>(null);
  const [attFixForm, setAttFixForm] = useState({
    status: 'NORMAL',
    lateMinutes: '0',
    workHours: '8.00',
    remark: '',
  });

  const { data: overview } = useQuery({
    queryKey: ['hr-overview', profile?.companyId],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<HrOverview>('/api/v1/hr/overview')).data,
  });

  const { data: payrolls } = useQuery({
    queryKey: ['hr-payrolls', profile?.companyId],
    enabled: Boolean(profile && tab === 'payroll'),
    queryFn: async () => (await apiRequest<PayrollRow[]>('/api/v1/hr/payrolls')).data,
  });

  const attQuery = new URLSearchParams({ month: attMonth });
  if (attStatusFilter) attQuery.set('status', attStatusFilter);

  const { data: attendance } = useQuery({
    queryKey: ['hr-attendance', profile?.companyId, attMonth, attStatusFilter],
    enabled: Boolean(profile && tab === 'attendance'),
    queryFn: async () => (await apiRequest<AttendanceDashboardPayload>(`/api/v1/hr/attendance?${attQuery.toString()}`)).data,
  });

  useEffect(() => {
    if (attendance?.rules) {
      setRuleForm(attendance.rules);
    }
  }, [attendance?.rules]);

  const refreshHr = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['hr-overview'] }),
      queryClient.invalidateQueries({ queryKey: ['hr-payrolls'] }),
      queryClient.invalidateQueries({ queryKey: ['hr-attendance'] }),
    ]);
  };

  const switchTab = (next: 'staff' | 'payroll' | 'attendance' | 'duties' | 'outings' | 'warehouse') => {
    setActionError(null);
    setModalError(null);
    setTab(next);
    router.replace(`/hr?tab=${next}`);
  };

  const handleClock = async (action: 'CLOCK_IN' | 'CLOCK_OUT') => {
    setActionError(null);
    try {
      const res = await apiRequest<AttendanceRecordRow>('/api/v1/hr/attendance/clock', {
        method: 'POST',
        body: {
          action,
          memberId: clockMemberId || profile?.memberId,
          clockInMode: clockMode,
          location: clockLocation.trim() || undefined,
        },
      });
      setStatusNotice(
        `${res.data.displayName} 已完成${action === 'CLOCK_IN' ? '上班打卡' : '下班签退'}（状态：${
          ATTENDANCE_STATUS_BADGES[res.data.status]?.label || res.data.status
        }）`,
      );
      setClockLocation('');
      await refreshHr();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '考勤打卡失败');
    }
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    try {
      await apiRequest('/api/v1/hr/attendance/rules', {
        method: 'PUT',
        body: {
          ...ruleForm,
          graceMinutes: Math.max(0, Number(ruleForm.graceMinutes) || 0),
        },
      });
      setRuleModalOpen(false);
      setStatusNotice('已保存考勤班次与允许打卡方式规则');
      await refreshHr();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '保存考勤规则失败');
    }
  };

  const handleSaveAttFix = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editAttRecord) return;
    setModalError(null);
    try {
      await apiRequest(`/api/v1/hr/attendance/${editAttRecord.id}`, {
        method: 'PATCH',
        body: {
          status: attFixForm.status,
          lateMinutes: Math.max(0, Math.floor(Number(attFixForm.lateMinutes) || 0)),
          workHours: normalizeMoneyInput(attFixForm.workHours, '8.00'),
          remark: attFixForm.remark.trim() || null,
        },
      });
      setEditAttRecord(null);
      setStatusNotice('已完成异常考勤补卡/状态修正');
      await refreshHr();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '补卡修正失败');
    }
  };

  const handleExportAttendanceCsv = () => {
    if (!attendance) return;
    if (attSubView === 'summary') {
      exportToCsv(
        `月度考勤汇总_${attendance.month}`,
        ['姓名', '工号', '门店', '职位', '出勤天数', '正常', '迟到', '早退', '外勤', '累计工时'],
        attendance.monthlySummary.map((m) => [
          m.displayName,
          m.userNumber,
          m.storeName,
          m.positionName,
          m.attendanceDays,
          m.normalDays,
          m.lateDays,
          m.earlyLeaveDays,
          m.fieldWorkDays,
          m.totalWorkHours,
        ]),
      );
      return;
    }
    exportToCsv(
      `考勤打卡明细_${attendance.month}`,
      ['日期', '姓名', '门店', '签到时间', '签退时间', '方式', '地点', '状态', '迟到分钟', '工时'],
      attendance.records.map((r) => [
        r.workDate,
        r.displayName,
        r.storeName,
        r.clockInAt ? new Date(r.clockInAt).toLocaleTimeString('zh-CN', { hour12: false }) : '-',
        r.clockOutAt ? new Date(r.clockOutAt).toLocaleTimeString('zh-CN', { hour12: false }) : '-',
        ATTENDANCE_CLOCK_MODE_LABELS[r.clockInMode] || r.clockInMode,
        r.clockInLocation || '',
        ATTENDANCE_STATUS_BADGES[r.status]?.label || r.status,
        r.lateMinutes,
        r.workHours,
      ]),
    );
  };

  const handleAuditPayroll = async (p: PayrollRow, stage: 'AUDIT' | 'REVIEW') => {
    setActionError(null);
    try {
      await apiRequest(`/api/v1/hr/payrolls/${p.id}/audit`, {
        method: 'POST',
        body: { stage, decision: 'APPROVED' },
      });
      setStatusNotice(`已完成 ${p.displayName} ${p.salaryMonth} 薪资批次 ${stage === 'AUDIT' ? '初审' : '复核'}`);
      await refreshHr();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '薪资审批失败');
    }
  };

  const handleCreatePayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const targetId = pForm.memberId || overview?.members?.[0]?.id;
    if (!targetId) {
      setModalError('请先选择员工');
      return;
    }
    const baseSalary = normalizeMoneyInput(pForm.baseSalary);
    const commissionPay = normalizeMoneyInput(pForm.commissionPay);
    const deductAmount = normalizeMoneyInput(pForm.deductAmount);
    const insuranceAmount = normalizeMoneyInput(pForm.insuranceAmount);
    const taxAmount = normalizeMoneyInput(pForm.taxAmount);
    const net = (
      Number(baseSalary) +
      Number(commissionPay) -
      Number(deductAmount) -
      Number(insuranceAmount) -
      Number(taxAmount)
    ).toFixed(2);
    const half = (Number(net) * 0.6).toFixed(2);
    const rem = (Number(net) - Number(half)).toFixed(2);
    try {
      await apiRequest('/api/v1/hr/payrolls', {
        method: 'POST',
        body: {
          memberId: targetId,
          salaryMonth: pForm.salaryMonth,
          baseSalary,
          commissionPay,
          deductAmount,
          insuranceAmount,
          taxAmount,
          payoutSplits: [
            { batchNo: 1, ratioPct: 60, amount: half, debtDeduct: '0.00', payDate: `${pForm.salaryMonth}-10` },
            { batchNo: 2, ratioPct: 40, amount: rem, debtDeduct: '0.00', payDate: `${pForm.salaryMonth}-25` },
          ],
        },
      });
      setPayrollModalOpen(false);
      setStatusNotice('已生成/更新月度多批次发薪结算单');
      await refreshHr();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '保存薪资单失败');
    }
  };

  const handleConfirmResign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resignMember) return;
    setModalError(null);
    const succ = successorId || overview?.members.find((m) => m.id !== resignMember.id)?.id;
    if (!succ) {
      setModalError('请选择资产交接继任人');
      return;
    }
    try {
      const res = await apiRequest<{ transferredRooms: number; transferredContracts: number }>(
        `/api/v1/org/members/${resignMember.id}/resign-transfer`,
        {
          method: 'POST',
          body: { successorMemberId: succ, leaveDate: new Date().toISOString().slice(0, 10), leaveReason: '正常离职交接' },
        },
      );
      setResignMember(null);
      setStatusNotice(
        `员工 ${resignMember.displayName} 已离职封停，原子交接房源 ${res.data.transferredRooms} 间及合同 ${res.data.transferredContracts} 份`,
      );
      await refreshHr();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '离职交接执行失败');
    }
  };

  return (
    <AppShell>
      <div className="space-y-3">
        <h1 className="sr-only">人事、考勤与薪资</h1>

        <div className="mw-qft-toolbar mw-page-header">
          <div className="flex flex-wrap gap-0.5 rounded-[10px] border border-[#dce4ec] bg-[#f2f5fb] p-0.5 text-[12px] font-medium">
            <button
              type="button"
              onClick={() => switchTab('staff')}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 transition ${tab === 'staff' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077]'}`}
            >
              <Users className="h-3.5 w-3.5" /> 人事管理
            </button>
            <button
              type="button"
              onClick={() => switchTab('payroll')}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 transition ${tab === 'payroll' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077]'}`}
            >
              <Wallet className="h-3.5 w-3.5" /> 薪资管理
            </button>
            <button
              type="button"
              onClick={() => switchTab('attendance')}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 transition ${tab === 'attendance' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077]'}`}
            >
              <CalendarCheck2 className="h-3.5 w-3.5" /> 考勤管理
            </button>
            <button
              type="button"
              onClick={() => switchTab('duties')}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 transition ${tab === 'duties' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077]'}`}
            >
              <Award className="h-3.5 w-3.5" /> 工作职责
            </button>
            <button
              type="button"
              onClick={() => switchTab('outings')}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 transition ${tab === 'outings' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077]'}`}
            >
              <MapPin className="h-3.5 w-3.5" /> 出门管理
            </button>
            <button
              type="button"
              onClick={() => switchTab('warehouse')}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 transition ${tab === 'warehouse' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077]'}`}
            >
              <Boxes className="h-3.5 w-3.5" /> 库房管理
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#4f5368]">
            <span className="tabular-nums">在职 <strong>{overview?.statusCounts.ACTIVE ?? 0}</strong></span>
            <span className="tabular-nums">试用 <strong>{overview?.statusCounts.PROBATION ?? 0}</strong></span>
            <span className="tabular-nums">已离职 <strong>{overview?.statusCounts.RESIGNED ?? 0}</strong></span>
            {tab === 'payroll' && (
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setPayrollModalOpen(true);
                }}
                className="mw-btn-primary inline-flex h-[34px] items-center gap-1.5 px-3 text-[12px] font-medium"
              >
                <Plus className="h-3.5 w-3.5" />
                生成薪资批次单
              </button>
            )}
          </div>
        </div>

        {statusNotice && <div className="rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">{statusNotice}</div>}
        {actionError && <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">{actionError}</div>}

        {tab === 'staff' && (
          <div className="mw-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                <tr>
                  <th className="px-3 py-2.5">工号 / 姓名</th>
                  <th className="px-3 py-2.5">门店 / 职位</th>
                  <th className="px-3 py-2.5">房态数据域</th>
                  <th className="px-3 py-2.5">入职日 / 状态</th>
                  <th className="px-3 py-2.5">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3f6fa]">
                {overview?.members.map((m) => (
                  <tr key={m.id} className="hover:bg-[#f8fbff]">
                    <td className="whitespace-nowrap px-3 py-2.5 font-medium text-[#191b2e]">
                      {m.displayName} <span className="font-mono text-[11px] text-[#8b8fa3]">({m.userNumber})</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[#4f5368]">
                      {m.storeName} · {m.positionName}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span className="rounded-full bg-[#e4eeff] px-2.5 py-0.5 text-[11px] font-medium text-[#185bb1]">
                        {DATA_RANGE_LABELS[m.dataRange] || m.dataRange}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[#647189]">
                      {m.joinedAt} · {m.employmentStatus === 'ACTIVE' ? '在职' : '已离职'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {m.employmentStatus === 'ACTIVE' && m.id !== profile?.memberId && (
                        <button
                          type="button"
                          onClick={() => {
                            setModalError(null);
                            setResignMember(m);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#f3c9cb] bg-[#fff6f5] px-2 py-1 text-[11px] text-[#a43e42]"
                        >
                          <UserMinus className="h-3 w-3" /> 离职资产交接
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'attendance' && (
          <div className="space-y-3">
            {/* Today KPIs */}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <div className="mw-card p-3.5">
                <div className="text-[11px] text-[#8b8fa3]">今日应出勤人数</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[#191b2e]">{attendance?.todayOverview.totalStaff ?? 0}</div>
              </div>
              <div className="mw-card p-3.5">
                <div className="text-[11px] text-[#8b8fa3]">今日已打卡</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[#216c54]">{attendance?.todayOverview.clockedInToday ?? 0}</div>
              </div>
              <div className="mw-card p-3.5">
                <div className="text-[11px] text-[#8b8fa3]">今日迟到</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[#9a5b10]">{attendance?.todayOverview.lateToday ?? 0}</div>
              </div>
              <div className="mw-card p-3.5">
                <div className="text-[11px] text-[#8b8fa3]">外勤带看签到</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[#245ce5]">{attendance?.todayOverview.fieldWorkToday ?? 0}</div>
              </div>
              <div className="mw-card p-3.5">
                <div className="text-[11px] text-[#8b8fa3]">今日未打卡/缺卡</div>
                <div className="mt-1 font-mono text-[18px] font-bold text-[#a43e42]">{attendance?.todayOverview.absentToday ?? 0}</div>
              </div>
            </div>

            {/* Clock-in Bar + Controls */}
            <div className="mw-card flex flex-wrap items-center justify-between gap-3 p-3.5 text-[12px]">
              <div className="flex flex-wrap items-center gap-2">
                <MwSelect size="sm" value={clockMemberId || profile?.memberId || ''} onChange={(e) => setClockMemberId(e.target.value)}>
                  {overview?.members.filter((m) => m.employmentStatus === 'ACTIVE' || m.employmentStatus === 'PROBATION').map((m) => (
                    <option key={m.id} value={m.id}>{m.displayName} ({m.storeName})</option>
                  ))}
                </MwSelect>
                <MwSelect size="sm" value={clockMode} onChange={(e) => setClockMode(e.target.value as typeof clockMode)}>
                  <option value="APP_GPS">管家 App 定位</option>
                  <option value="QR_SCAN">门店扫码</option>
                  <option value="FACE">人脸识别</option>
                </MwSelect>
                <input
                  value={clockLocation}
                  onChange={(e) => setClockLocation(e.target.value)}
                  placeholder="打卡位置（含「外勤」字样记为外勤）"
                  className="h-[32px] w-60 rounded-[8px] border border-[#dce4ec] px-2.5 text-[12px]"
                />
                <button type="button" onClick={() => void handleClock('CLOCK_IN')} className="mw-btn-primary inline-flex h-[32px] items-center gap-1 px-3 text-[12px]">
                  <Clock className="h-3.5 w-3.5" /> 上班打卡
                </button>
                <button type="button" onClick={() => void handleClock('CLOCK_OUT')} className="mw-btn-secondary inline-flex h-[32px] items-center gap-1 px-3 text-[12px]">
                  <Check className="h-3.5 w-3.5" /> 下班签退
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="month"
                  value={attMonth}
                  onChange={(e) => setAttMonth(e.target.value)}
                  aria-label="选择月份"
                  className="h-[32px] rounded-[8px] border border-[#dce4ec] px-2.5 font-mono text-[12px]"
                />
                <MwSelect size="sm" value={attStatusFilter} onChange={(e) => setAttStatusFilter(e.target.value)}>
                  <option value="">全部状态</option>
                  <option value="NORMAL">正常</option>
                  <option value="LATE">迟到</option>
                  <option value="EARLY_LEAVE">早退</option>
                  <option value="FIELD_WORK">外勤打卡</option>
                </MwSelect>
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setRuleModalOpen(true);
                  }}
                  className="mw-btn-secondary inline-flex h-[32px] items-center gap-1 px-2.5 text-[12px]"
                >
                  <Settings2 className="h-3.5 w-3.5 text-[#245ce5]" /> 考勤规则
                </button>
                <button type="button" onClick={handleExportAttendanceCsv} className="mw-btn-secondary inline-flex h-[32px] items-center gap-1 px-2.5 text-[12px]">
                  <Download className="h-3.5 w-3.5 text-[#245ce5]" /> 导出 CSV
                </button>
              </div>
            </div>

            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setAttSubView('records')}
                className={`rounded-[8px] border px-3 py-1 text-[12px] font-medium ${
                  attSubView === 'records' ? 'border-[#245ce5] bg-[#e4eeff] text-[#185bb1]' : 'border-[#dce4ec] bg-white text-[#526077]'
                }`}
              >
                打卡明细 ({attendance?.records.length ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setAttSubView('summary')}
                className={`rounded-[8px] border px-3 py-1 text-[12px] font-medium ${
                  attSubView === 'summary' ? 'border-[#245ce5] bg-[#e4eeff] text-[#185bb1]' : 'border-[#dce4ec] bg-white text-[#526077]'
                }`}
              >
                月度考勤汇总 ({attendance?.monthlySummary.length ?? 0})
              </button>
            </div>

            {attSubView === 'records' ? (
              <div className="mw-card overflow-x-auto">
                <table className="w-full text-left text-[12px]">
                  <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                    <tr>
                      <th className="px-3 py-2.5">考勤日期</th>
                      <th className="px-3 py-2.5">员工 / 门店</th>
                      <th className="px-3 py-2.5">签到 / 签退</th>
                      <th className="px-3 py-2.5">打卡方式与地点</th>
                      <th className="px-3 py-2.5">状态 / 工时</th>
                      <th className="px-3 py-2.5">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f3f6fa]">
                    {attendance?.records.map((r) => {
                      const badge = ATTENDANCE_STATUS_BADGES[r.status] || ATTENDANCE_STATUS_BADGES.NORMAL;
                      return (
                        <tr key={r.id} className="hover:bg-[#f8fbff]">
                          <td className="px-3 py-2.5 font-mono text-[#191b2e]">{r.workDate}</td>
                          <td className="px-3 py-2.5">
                            <span className="font-semibold text-[#191b2e]">{r.displayName}</span>
                            <div className="text-[11px] text-[#647189]">{r.storeName} · {r.positionName}</div>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-[#4f5368]">
                            <div>上：{r.clockInAt ? new Date(r.clockInAt).toLocaleTimeString('zh-CN', { hour12: false }) : '未打'}</div>
                            <div>下：{r.clockOutAt ? new Date(r.clockOutAt).toLocaleTimeString('zh-CN', { hour12: false }) : '未打'}</div>
                          </td>
                          <td className="px-3 py-2.5 text-[11.5px] text-[#4f5368]">
                            <div>{ATTENDANCE_CLOCK_MODE_LABELS[r.clockInMode] || r.clockInMode}</div>
                            <div className="text-[#8b8fa3]">{r.clockInLocation || '默认门店'}</div>
                          </td>
                          <td className="px-3 py-2.5">
                            <span className={badge.className}>{badge.label}</span>
                            <div className="mt-1 font-mono text-[11px] text-[#647189]">
                              {r.workHours}h{r.lateMinutes > 0 ? ` · 迟到 ${r.lateMinutes} 分` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                setModalError(null);
                                setEditAttRecord(r);
                                setAttFixForm({
                                  status: r.status,
                                  lateMinutes: String(r.lateMinutes),
                                  workHours: r.workHours,
                                  remark: r.remark || '',
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded border border-[#dce4ec] px-2 py-1 text-[11px] text-[#245ce5] hover:bg-[#e4eeff]"
                            >
                              <Edit3 className="h-3 w-3" /> 补卡/修正
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {attendance && attendance.records.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-[#8b8fa3]">当前月份暂无考勤打卡记录</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="mw-card overflow-x-auto">
                <table className="w-full text-left text-[12px]">
                  <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                    <tr>
                      <th className="px-3 py-2.5">员工</th>
                      <th className="px-3 py-2.5">门店 / 职位</th>
                      <th className="px-3 py-2.5">出勤天</th>
                      <th className="px-3 py-2.5">正常 / 外勤</th>
                      <th className="px-3 py-2.5">迟到 / 早退</th>
                      <th className="px-3 py-2.5">累计工时</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f3f6fa]">
                    {attendance?.monthlySummary.map((m) => (
                      <tr key={m.memberId} className="hover:bg-[#f8fbff]">
                        <td className="px-3 py-2.5 font-semibold text-[#191b2e]">
                          {m.displayName} <span className="font-mono text-[11px] text-[#8b8fa3]">({m.userNumber})</span>
                        </td>
                        <td className="px-3 py-2.5 text-[#4f5368]">{m.storeName} · {m.positionName}</td>
                        <td className="px-3 py-2.5 font-mono">{m.attendanceDays} 天</td>
                        <td className="px-3 py-2.5 font-mono text-[#216c54]">{m.normalDays} / {m.fieldWorkDays}</td>
                        <td className="px-3 py-2.5 font-mono text-[#9a5b10]">{m.lateDays} / {m.earlyLeaveDays}</td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-[#245ce5]">{m.totalWorkHours} 小时</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === 'payroll' && (
          <div className="space-y-3">
            {payrolls?.map((p) => {
              const aBadge = FLOW_STAGE_BADGES[p.auditStatus] || FLOW_STAGE_BADGES.PENDING;
              const rBadge = FLOW_STAGE_BADGES[p.reviewStatus] || FLOW_STAGE_BADGES.PENDING;
              return (
                <div key={p.id} className="mw-card space-y-3 p-4 text-[12px]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="font-mono font-semibold text-[#245ce5]">{p.salaryMonth}</span> ·{' '}
                      <span className="text-[14px] font-semibold text-[#191b2e]">{p.displayName}</span> ({p.storeName} · {p.positionName})
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={aBadge.className}>初审: {aBadge.label}</span>
                      <span className={rBadge.className}>复核: {rBadge.label}</span>
                      {p.auditStatus === 'PENDING' && (
                        <button type="button" onClick={() => void handleAuditPayroll(p, 'AUDIT')} className="mw-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]">
                          <Check className="h-3 w-3" /> 薪资初审通过
                        </button>
                      )}
                      {p.auditStatus === 'APPROVED' && p.reviewStatus === 'PENDING' && (
                        <button type="button" onClick={() => void handleAuditPayroll(p, 'REVIEW')} className="mw-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]">
                          <Check className="h-3 w-3" /> 薪资终局复核
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-3 font-mono md:grid-cols-6">
                    <div>底薪: ¥{p.baseSalary}</div>
                    <div>提成: ¥{p.commissionPay}</div>
                    <div>扣款: -¥{p.deductAmount}</div>
                    <div>社保: -¥{p.insuranceAmount}</div>
                    <div>个税: -¥{p.taxAmount}</div>
                    <div className="font-semibold text-[#245ce5]">实发: ¥{p.netPayAmount}</div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {Array.isArray(p.payoutSplits) &&
                      p.payoutSplits.map((sp) => (
                        <span key={sp.batchNo} className="rounded-lg border border-[#dce4ec] bg-white px-2.5 py-1 text-[11px] text-[#4f5368]">
                          第 {sp.batchNo} 批 ({sp.ratioPct}% · {sp.payDate})：<strong className="font-mono text-[#191b2e]">¥{sp.amount}</strong>
                          {Number(sp.debtDeduct) > 0 && <span className="ml-1 text-[#a43e42]">(扣欠款 ¥{sp.debtDeduct})</span>}
                        </span>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'duties' && <HrDutiesTab onNotify={(msg) => setStatusNotice(msg)} />}
        {tab === 'outings' && <HrOutingsTab onNotify={(msg) => setStatusNotice(msg)} />}
        {tab === 'warehouse' && <HrWarehouseTab onNotify={(msg) => setStatusNotice(msg)} />}

        {/* Resign Modal */}
        {resignMember && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleConfirmResign(e)} className="w-full max-w-md space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">离职资产交接 — {resignMember.displayName}</h3>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{modalError}</div>}
              <MwSelect
                size="md"
                value={successorId || overview?.members.find((m) => m.id !== resignMember.id)?.id || ''}
                onChange={(e) => setSuccessorId(e.target.value)}
                className="w-full"
              >
                {overview?.members.filter((m) => m.id !== resignMember.id && m.employmentStatus === 'ACTIVE').map((m) => (
                  <option key={m.id} value={m.id}>{m.displayName} ({m.storeName})</option>
                ))}
              </MwSelect>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setResignMember(null)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
                <button type="submit" className="rounded-[8px] bg-[#a43e42] px-4 py-2 text-[12px] font-medium text-white">确认离职交接</button>
              </div>
            </form>
          </div>
        )}

        {/* Payroll Create Modal */}
        {payrollModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleCreatePayroll(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">生成月度两段/三段式薪资单</h3>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{modalError}</div>}
              <div className="grid grid-cols-2 gap-2">
                <MwSelect
                  size="md"
                  value={pForm.memberId || overview?.members?.[0]?.id || ''}
                  onChange={(e) => setPForm({ ...pForm, memberId: e.target.value })}
                  className="w-full"
                >
                  {overview?.members.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
                </MwSelect>
                <input required placeholder="YYYY-MM" value={pForm.salaryMonth} onChange={(e) => setPForm({ ...pForm, salaryMonth: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="基本工资 (如 8000)" value={pForm.baseSalary} onChange={(e) => setPForm({ ...pForm, baseSalary: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
                <input required placeholder="业绩提成 (如 3500)" value={pForm.commissionPay} onChange={(e) => setPForm({ ...pForm, commissionPay: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input placeholder="扣款金额" value={pForm.deductAmount} onChange={(e) => setPForm({ ...pForm, deductAmount: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
                <input placeholder="社保公积金" value={pForm.insuranceAmount} onChange={(e) => setPForm({ ...pForm, insuranceAmount: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
                <input placeholder="代扣个税" value={pForm.taxAmount} onChange={(e) => setPForm({ ...pForm, taxAmount: e.target.value })} className="h-[36px] rounded border border-[#dce4ec] px-2 font-mono text-[12px]" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPayrollModalOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px]">保存并计算分批</button>
              </div>
            </form>
          </div>
        )}

        {/* Attendance Rules Modal */}
        {ruleModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleSaveRules(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl text-[12px]">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">门店排班与考勤规则</h3>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[#a43e42]">{modalError}</div>}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-[#647189]">上班时间</label>
                  <input required value={ruleForm.workStartTime} onChange={(e) => setRuleForm({ ...ruleForm, workStartTime: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono" />
                </div>
                <div>
                  <label className="mb-1 block text-[#647189]">下班时间</label>
                  <input required value={ruleForm.workEndTime} onChange={(e) => setRuleForm({ ...ruleForm, workEndTime: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono" />
                </div>
                <div>
                  <label className="mb-1 block text-[#647189]">迟到宽限(分)</label>
                  <input type="number" min={0} max={120} value={ruleForm.graceMinutes} onChange={(e) => setRuleForm({ ...ruleForm, graceMinutes: Number(e.target.value) })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono" />
                </div>
              </div>
              <div className="space-y-1.5 rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-3">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={ruleForm.allowAppGps} onChange={(e) => setRuleForm({ ...ruleForm, allowAppGps: e.target.checked })} />
                  允许管家 App 定位打卡
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={ruleForm.allowQrScan} onChange={(e) => setRuleForm({ ...ruleForm, allowQrScan: e.target.checked })} />
                  允许门店前台扫码打卡
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={ruleForm.allowFieldCheckin} onChange={(e) => setRuleForm({ ...ruleForm, allowFieldCheckin: e.target.checked })} />
                  允许带看外勤免定位范围签到
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRuleModalOpen(false)} className="mw-btn-secondary px-3.5 py-2">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2">保存规则</button>
              </div>
            </form>
          </div>
        )}

        {/* Fix Attendance Modal */}
        {editAttRecord && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleSaveAttFix(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl text-[12px]">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">考勤补卡/修正 — {editAttRecord.displayName} ({editAttRecord.workDate})</h3>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[#a43e42]">{modalError}</div>}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-[#647189]">考勤状态</label>
                  <MwSelect size="md" value={attFixForm.status} onChange={(e) => setAttFixForm({ ...attFixForm, status: e.target.value })} className="w-full">
                    <option value="NORMAL">正常</option>
                    <option value="LATE">迟到</option>
                    <option value="EARLY_LEAVE">早退</option>
                    <option value="FIELD_WORK">外勤打卡</option>
                    <option value="LEAVE">请假</option>
                    <option value="ABSENT">缺卡</option>
                  </MwSelect>
                </div>
                <div>
                  <label className="mb-1 block text-[#647189]">迟到(分)</label>
                  <input type="number" min={0} value={attFixForm.lateMinutes} onChange={(e) => setAttFixForm({ ...attFixForm, lateMinutes: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono" />
                </div>
                <div>
                  <label className="mb-1 block text-[#647189]">核算工时(h)</label>
                  <input value={attFixForm.workHours} onChange={(e) => setAttFixForm({ ...attFixForm, workHours: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono" />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[#647189]">补卡原因/备注</label>
                <input value={attFixForm.remark} onChange={(e) => setAttFixForm({ ...attFixForm, remark: e.target.value })} placeholder="例如：带看客户忘记门店签到，店长确认补卡" className="h-[36px] w-full rounded border border-[#dce4ec] px-2" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditAttRecord(null)} className="mw-btn-secondary px-3.5 py-2">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2">确认修正</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function HrPage() {
  return (
    <Suspense fallback={<div className="mw-workspace-bg min-h-screen p-8 text-sm text-[#647189]">正在加载人事薪资中心...</div>}>
      <HrContent />
    </Suspense>
  );
}
