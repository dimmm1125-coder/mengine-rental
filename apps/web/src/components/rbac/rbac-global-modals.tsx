'use client';

import React, { useEffect, useState } from 'react';
import {
  CORE_BIZ_TYPES,
  CORE_LANDLORD_FIELDS,
  CORE_SELF_BYPASS_RULES,
  CORE_TENANT_FIELDS,
  type CoreBizType,
  type CoreField3BizMatrix,
  buildDefaultCompanyCoreFieldConfig,
} from '@mengine/contracts';
import { AlertTriangle, Check, Copy, FileSpreadsheet, History, QrCode, ScanFace, ShieldCheck, X } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { MwSelect } from '@/components/mw-select';
import type { RbacOrgRefs, RbacPositionSummary } from './rbac-types';
import { formatCnDateTime } from './rbac-types';

type AuditTab = 'DEPARTMENT' | 'EMPLOYEE' | 'POSITION' | 'CORE_FIELDS' | 'PERMISSION_HISTORY';

const AUDIT_TABS: Array<{ key: AuditTab; label: string }> = [
  { key: 'DEPARTMENT', label: '部门修改记录' },
  { key: 'EMPLOYEE', label: '员工修改记录' },
  { key: 'POSITION', label: '职位修改记录' },
  { key: 'CORE_FIELDS', label: '核心信息修改记录' },
  { key: 'PERMISSION_HISTORY', label: '历史权限修改记录' },
];

export function CoreFieldSettingsModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [bizTab, setBizTab] = useState<CoreBizType>('WHOLE');
  const [matrix, setMatrix] = useState<CoreField3BizMatrix>(() => buildDefaultCompanyCoreFieldConfig());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    apiRequest<CoreField3BizMatrix>('/api/v1/rbac/core-fields')
      .then((res) => setMatrix(res.data))
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const activeSlice = matrix[bizTab];
  const toggleLandlord = (key: string, checked: boolean) =>
    setMatrix((prev) => ({
      ...prev,
      [bizTab]: {
        ...prev[bizTab],
        landlordFields: { ...prev[bizTab].landlordFields, [key]: checked },
      },
    }));

  const toggleTenant = (key: string, checked: boolean) =>
    setMatrix((prev) => ({
      ...prev,
      [bizTab]: {
        ...prev[bizTab],
        tenantFields: { ...prev[bizTab].tenantFields, [key]: checked },
      },
    }));

  const setAllParty = (party: 'landlordFields' | 'tenantFields', val: boolean) => {
    const keys = party === 'landlordFields' ? CORE_LANDLORD_FIELDS : CORE_TENANT_FIELDS;
    const nextMap: Record<string, boolean> = {};
    keys.forEach((f) => {
      nextMap[f.key] = val;
    });
    setMatrix((prev) => ({
      ...prev,
      [bizTab]: { ...prev[bizTab], [party]: nextMap },
    }));
  };

  const syncToAllBiz = () => {
    const clone = JSON.parse(JSON.stringify(matrix[bizTab])) as CoreField3BizMatrix['WHOLE'];
    setMatrix({
      WHOLE: JSON.parse(JSON.stringify(clone)),
      JOINT: JSON.parse(JSON.stringify(clone)),
      CENTRALIZED: JSON.parse(JSON.stringify(clone)),
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiRequest('/api/v1/rbac/core-fields', { method: 'PUT', body: matrix });
      onSaved('公司级核心字段保护设置已保存，并已同步相关职位脱敏策略');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/40 p-4">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-[18px] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#e2e8f0] px-6 py-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#2563EB]" />
            <div>
              <h3 className="text-[16px] font-semibold text-[#0f172a]">核心字段设置（企业级保护基线）</h3>
              <p className="text-[12px] text-[#64748b]">
                勾选以下字段后，非超级管理员需在「职位/权限 → 核心权限」单独放行，否则自动隐藏脱敏
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-[#64748b] hover:bg-[#f1f5f9]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e2e8f0] bg-[#f8fafc] px-6 py-2.5">
          <div className="flex gap-2">
            {CORE_BIZ_TYPES.map((b) => (
              <button
                key={b.key}
                type="button"
                onClick={() => setBizTab(b.key)}
                className={`rounded-lg px-3.5 py-1.5 text-[12px] font-medium transition ${
                  bizTab === b.key ? 'bg-[#2563EB] text-white shadow-sm' : 'bg-white text-[#475569] border border-[#e2e8f0] hover:bg-[#f1f5f9]'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={syncToAllBiz}
            className="rounded-lg border border-[#cbd5e1] bg-white px-3 py-1.5 text-[12px] font-medium text-[#334155] hover:bg-[#f8fafc]"
          >
            同步当前设置到整租 / 合租 / 集中
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="py-12 text-center text-[13px] text-[#64748b]">加载核心字段配置中...</div>
          ) : (
            <>
              <div className="rounded-[12px] border border-[#e2e8f0] bg-[#f8fbff] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div className="text-[13px] font-semibold text-[#0f172a]">
                    查看房东核心信息（受保护字段共 {CORE_LANDLORD_FIELDS.length} 项）
                  </div>
                  <div className="flex gap-2 text-[11px]">
                    <button type="button" onClick={() => setAllParty('landlordFields', true)} className="text-[#2563EB] hover:underline">
                      全部受控
                    </button>
                    <button type="button" onClick={() => setAllParty('landlordFields', false)} className="text-[#64748b] hover:underline">
                      全部不保护
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
                  {CORE_LANDLORD_FIELDS.map((f) => (
                    <label key={f.key} className="flex cursor-pointer items-center gap-1.5 text-[12px] text-[#334155]">
                      <input
                        type="checkbox"
                        checked={Boolean(activeSlice.landlordFields[f.key])}
                        onChange={(e) => toggleLandlord(f.key, e.target.checked)}
                        className="rounded border-[#cbd5e1] text-[#2563EB]"
                      />
                      <span className="truncate" title={f.label}>
                        {f.label}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="rounded-[12px] border border-[#e2e8f0] bg-[#f8fbff] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div className="text-[13px] font-semibold text-[#0f172a]">
                    查看租客核心信息（受保护字段共 {CORE_TENANT_FIELDS.length} 项）
                  </div>
                  <div className="flex gap-2 text-[11px]">
                    <button type="button" onClick={() => setAllParty('tenantFields', true)} className="text-[#2563EB] hover:underline">
                      全部受控
                    </button>
                    <button type="button" onClick={() => setAllParty('tenantFields', false)} className="text-[#64748b] hover:underline">
                      全部不保护
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
                  {CORE_TENANT_FIELDS.map((f) => (
                    <label key={f.key} className="flex cursor-pointer items-center gap-1.5 text-[12px] text-[#334155]">
                      <input
                        type="checkbox"
                        checked={Boolean(activeSlice.tenantFields[f.key])}
                        onChange={(e) => toggleTenant(f.key, e.target.checked)}
                        className="rounded border-[#cbd5e1] text-[#2563EB]"
                      />
                      <span className="truncate" title={f.label}>
                        {f.label}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="rounded-[12px] border border-[#e2e8f0] bg-white p-4">
                <div className="mb-2 text-[13px] font-semibold text-[#0f172a]">角色设置（本人相关数据例外规则）</div>
                <div className="space-y-2">
                  {CORE_SELF_BYPASS_RULES.map((rule) => (
                    <label key={rule.key} className="flex cursor-pointer items-center gap-2 text-[12px] text-[#334155]">
                      <input
                        type="checkbox"
                        checked={Boolean(activeSlice[rule.key])}
                        onChange={(e) =>
                          setMatrix((prev) => ({
                            ...prev,
                            [bizTab]: { ...prev[bizTab], [rule.key]: e.target.checked },
                          }))
                        }
                        className="rounded border-[#cbd5e1] text-[#2563EB]"
                      />
                      {rule.label}
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-[#e2e8f0] bg-[#f8fafc] px-6 py-3.5">
          <button type="button" onClick={onClose} className="mw-btn-secondary px-4 py-2 text-[13px]">
            取消
          </button>
          <button
            type="button"
            disabled={saving || loading}
            onClick={() => void handleSave()}
            className="mw-btn-primary px-5 py-2 text-[13px] font-medium disabled:opacity-60"
          >
            {saving ? '保存中...' : '保存设置'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function FaceVerifyModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [enabled, setEnabled] = useState(false);
  const [mode, setMode] = useState<'TEMP_1H' | 'PERMANENT'>('PERMANENT');
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    apiRequest<{ enabled: boolean; mode: 'TEMP_1H' | 'PERMANENT'; expiresAt: string | null }>('/api/v1/rbac/face-verify').then(
      (res) => {
        setEnabled(res.data.enabled);
        setMode(res.data.mode);
        setExpiresAt(res.data.expiresAt);
      },
    );
  }, [open]);

  if (!open) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiRequest('/api/v1/rbac/face-verify', { method: 'PUT', body: { enabled, mode } });
      onSaved(enabled ? `已启用人脸识别验证（${mode === 'TEMP_1H' ? '临时生效1小时' : '长期生效'}）` : '已关闭人脸识别验证');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/40 p-4">
      <div className="w-full max-w-md rounded-[18px] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#e2e8f0] px-6 py-4">
          <div className="flex items-center gap-2">
            <ScanFace className="h-5 w-5 text-[#2563EB]" />
            <h3 className="text-[16px] font-semibold text-[#0f172a]">人脸识别设置</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-[#64748b] hover:bg-[#f1f5f9]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div className="flex items-start gap-2.5 rounded-[10px] border border-[#fde68a] bg-[#fffbeb] p-3 text-[12px] text-[#92400e]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#d97706]" />
            <span>提示：本服务为第三方收费服务，开启后在新员工录入时将调用实名活体核验配额。</span>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-[#e2e8f0] bg-[#f8fafc] p-3.5">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-[#cbd5e1] text-[#2563EB]"
            />
            <span className="text-[13px] font-medium text-[#0f172a]">新员工录入时，启用人脸识别验证!</span>
          </label>

          {enabled && (
            <div className="space-y-2 rounded-[10px] border border-[#e2e8f0] p-3.5">
              <div className="text-[12px] font-medium text-[#475569]">生效模式：</div>
              <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#1e293b]">
                <input
                  type="radio"
                  name="faceVerifyMode"
                  checked={mode === 'TEMP_1H'}
                  onChange={() => setMode('TEMP_1H')}
                />
                临时生效 1 小时（1 小时后自动关闭）
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#1e293b]">
                <input
                  type="radio"
                  name="faceVerifyMode"
                  checked={mode === 'PERMANENT'}
                  onChange={() => setMode('PERMANENT')}
                />
                长期生效（持续启用直至手动取消）
              </label>
              {expiresAt && (
                <div className="pt-1 text-[11px] text-[#64748b]">当前临时过期时间：{formatCnDateTime(expiresAt)}</div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-[#e2e8f0] bg-[#f8fafc] px-6 py-3.5">
          <button type="button" onClick={onClose} className="mw-btn-secondary px-4 py-2 text-[13px]">
            取消
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="mw-btn-primary px-5 py-2 text-[13px] font-medium disabled:opacity-60"
          >
            {saving ? '保存中...' : '确定保存'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AuditLogsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<AuditTab>('DEPARTMENT');
  const [operator, setOperator] = useState('');
  const [target, setTarget] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<
    Array<{ id: string; operatorName: string; operatedAt: string; actionLabel: string; targetLabel: string; detailSummary: string }>
  >([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const loadLogs = async (nextPage = page) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        tab: activeTab,
        page: String(nextPage),
        pageSize: '12',
        ...(operator.trim() ? { operator: operator.trim() } : {}),
        ...(target.trim() ? { target: target.trim() } : {}),
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
      });
      const res = await apiRequest<{
        items: Array<{ id: string; operatorName: string; operatedAt: string; actionLabel: string; targetLabel: string; detailSummary: string }>;
        total: number;
      }>(`/api/v1/rbac/audit-logs?${qs.toString()}`);
      setRows(res.data.items);
      setTotal(res.data.total);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void loadLogs(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeTab, page]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/40 p-4">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-[18px] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#e2e8f0] px-6 py-4">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-[#2563EB]" />
            <h3 className="text-[16px] font-semibold text-[#0f172a]">操作日志（全量授权变更审计）</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-[#64748b] hover:bg-[#f1f5f9]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1 border-b border-[#e2e8f0] bg-[#f8fafc] px-6 pt-3">
          {AUDIT_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setActiveTab(t.key);
                setPage(1);
              }}
              className={`rounded-t-lg border-b-2 px-4 py-2 text-[12px] font-medium transition ${
                activeTab === t.key
                  ? 'border-[#2563EB] bg-white text-[#2563EB]'
                  : 'border-transparent text-[#64748b] hover:text-[#0f172a]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-[#e2e8f0] px-6 py-3">
          <input
            type="date"
            aria-label="操作开始日期"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-[34px] rounded-[8px] border border-[#dce4ec] px-2.5 text-[12px]"
          />
          <span className="text-[12px] text-[#94a3b8]">至</span>
          <input
            type="date"
            aria-label="操作结束日期"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="h-[34px] rounded-[8px] border border-[#dce4ec] px-2.5 text-[12px]"
          />
          <input
            placeholder="操作人"
            value={operator}
            onChange={(e) => setOperator(e.target.value)}
            className="h-[34px] w-36 rounded-[8px] border border-[#dce4ec] px-2.5 text-[12px]"
          />
          <input
            placeholder="操作对象"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="h-[34px] w-44 rounded-[8px] border border-[#dce4ec] px-2.5 text-[12px]"
          />
          <button
            type="button"
            onClick={() => {
              setPage(1);
              void loadLogs(1);
            }}
            className="mw-btn-primary h-[34px] px-3.5 text-[12px]"
          >
            查询
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <table className="w-full border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-[#475569]">
                <th className="px-3 py-2.5 font-medium">操作人</th>
                <th className="px-3 py-2.5 font-medium">操作时间</th>
                <th className="px-3 py-2.5 font-medium">操作类型</th>
                <th className="px-3 py-2.5 font-medium">操作对象</th>
                <th className="px-3 py-2.5 font-medium">具体描述</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f5f9]">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[#64748b]">
                    加载日志记录中...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[#94a3b8]">
                    暂无符合条件的操作记录
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="hover:bg-[#f8fbff]">
                    <td className="px-3 py-2.5 font-medium text-[#0f172a]">{r.operatorName}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[#64748b]">{formatCnDateTime(r.operatedAt)}</td>
                    <td className="px-3 py-2.5">
                      <span className="rounded bg-[#eff6ff] px-2 py-0.5 text-[11px] font-medium text-[#2563EB]">
                        {r.actionLabel}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-[#334155]">{r.targetLabel}</td>
                    <td className="px-3 py-2.5 text-[#475569]">{r.detailSummary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-[#e2e8f0] bg-[#f8fafc] px-6 py-3 text-[12px] text-[#64748b]">
          <span>共 {total} 条记录</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded border border-[#cbd5e1] bg-white px-2.5 py-1 disabled:opacity-50"
            >
              上一页
            </button>
            <span>第 {page} 页</span>
            <button
              type="button"
              disabled={page * 12 >= total}
              onClick={() => setPage((p) => p + 1)}
              className="rounded border border-[#cbd5e1] bg-white px-2.5 py-1 disabled:opacity-50"
            >
              下一页
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function QrInviteModal({
  open,
  orgRefs,
  positions,
  onClose,
  onRegistered,
}: {
  open: boolean;
  orgRefs: RbacOrgRefs;
  positions: RbacPositionSummary[];
  onClose: () => void;
  onRegistered: (msg: string) => void;
}) {
  const [info, setInfo] = useState<{ companyName: string; inviteUrl: string; defaultStoreId: string; defaultPositionId: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const [form, setForm] = useState({ realName: '', phone: '', idCardNumber: '', storeId: '', positionId: '' });
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErr(null);
    apiRequest<{ companyName: string; inviteUrl: string; defaultStoreId: string; defaultPositionId: string | null }>('/api/v1/rbac/invite-qr').then(
      (res) => {
        setInfo(res.data);
        setForm((prev) => ({
          ...prev,
          storeId: prev.storeId || res.data.defaultStoreId || orgRefs.stores[0]?.id || '',
          positionId: prev.positionId || res.data.defaultPositionId || positions.find((p) => !p.isSuperManager)?.id || '',
        }));
      },
    );
  }, [open, orgRefs.stores, positions]);

  if (!open) return null;

  const handleCopy = async () => {
    if (!info) return;
    await navigator.clipboard?.writeText(info.inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/v1/rbac/invite-register', {
        method: 'POST',
        body: {
          realName: form.realName,
          phone: form.phone,
          idCardNumber: form.idCardNumber || null,
          storeId: form.storeId || undefined,
          positionId: form.positionId || undefined,
        },
      });
      setForm({ realName: '', phone: '', idCardNumber: '', storeId: info?.defaultStoreId || '', positionId: info?.defaultPositionId || '' });
      onRegistered('新员工已通过邀请码完成自助登记，已进入「待分配员工」列表');
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : '提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/40 p-4">
      <div className="w-full max-w-2xl rounded-[18px] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#e2e8f0] px-6 py-4">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-[#2563EB]" />
            <h3 className="text-[16px] font-semibold text-[#0f172a]">二维码邀请（员工注册）</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-[#64748b] hover:bg-[#f1f5f9]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 px-6 py-5 md:grid-cols-2">
          <div className="flex flex-col items-center justify-center rounded-[12px] border border-[#e2e8f0] bg-[#f8fafc] p-5 text-center">
            <div className="mb-2 text-[13px] font-semibold text-[#0f172a]">{info?.companyName || '明擎租住'}</div>
            <svg width="144" height="144" viewBox="0 0 120 120" className="rounded-lg border border-[#e2e8f0] bg-white p-2">
              <rect x="8" y="8" width="28" height="28" fill="#0f172a" />
              <rect x="14" y="14" width="16" height="16" fill="#fff" />
              <rect x="18" y="18" width="8" height="8" fill="#0f172a" />
              <rect x="84" y="8" width="28" height="28" fill="#0f172a" />
              <rect x="90" y="14" width="16" height="16" fill="#fff" />
              <rect x="94" y="18" width="8" height="8" fill="#0f172a" />
              <rect x="8" y="84" width="28" height="28" fill="#0f172a" />
              <rect x="14" y="90" width="16" height="16" fill="#fff" />
              <rect x="18" y="94" width="8" height="8" fill="#0f172a" />
              <rect x="46" y="14" width="8" height="8" fill="#2563EB" />
              <rect x="60" y="18" width="10" height="10" fill="#0f172a" />
              <rect x="48" y="48" width="24" height="24" rx="4" fill="#2563EB" />
              <rect x="55" y="55" width="10" height="10" fill="#fff" />
              <rect x="14" y="50" width="12" height="12" fill="#0f172a" />
              <rect x="86" y="54" width="16" height="10" fill="#0f172a" />
              <rect x="48" y="88" width="12" height="12" fill="#0f172a" />
              <rect x="74" y="84" width="12" height="14" fill="#0f172a" />
              <rect x="94" y="92" width="14" height="14" fill="#2563EB" />
            </svg>
            <p className="mt-3 text-[11px] text-[#64748b]">扫码或复制邀请链接发送给新员工填写资料，提交后自动进入「待分配员工」审核</p>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[#cbd5e1] bg-white px-3 py-1.5 text-[12px] font-medium text-[#334155] hover:bg-[#f1f5f9]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? '已复制注册链接' : '复制邀请注册链接'}
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            <div className="text-[13px] font-semibold text-[#0f172a]">快速登记新员工（进入待分配列表）</div>
            {err && <div className="rounded-lg bg-red-50 px-3 py-2 text-[12px] text-red-700">{err}</div>}
            <div>
              <label className="text-[12px] text-[#475569]">* 员工姓名</label>
              <input
                required
                placeholder="如：陈新入职"
                value={form.realName}
                onChange={(e) => setForm({ ...form, realName: e.target.value })}
                className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]"
              />
            </div>
            <div>
              <label className="text-[12px] text-[#475569]">* 手机号</label>
              <input
                required
                placeholder="如：13800007788"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]"
              />
            </div>
            <div>
              <label className="text-[12px] text-[#475569]">身份证号</label>
              <input
                placeholder="选填 18 位身份证号"
                value={form.idCardNumber}
                onChange={(e) => setForm({ ...form, idCardNumber: e.target.value })}
                className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[12px] text-[#475569]">拟入职门店</label>
                <MwSelect
                  size="sm"
                  value={form.storeId}
                  onChange={(e) => setForm({ ...form, storeId: e.target.value })}
                  className="mt-1 w-full"
                >
                  {orgRefs.stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.storeName}
                    </option>
                  ))}
                </MwSelect>
              </div>
              <div>
                <label className="text-[12px] text-[#475569]">拟定职位</label>
                <MwSelect
                  size="sm"
                  value={form.positionId}
                  onChange={(e) => setForm({ ...form, positionId: e.target.value })}
                  className="mt-1 w-full"
                >
                  {positions
                    .filter((p) => !p.isSuperManager)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.roleName}
                      </option>
                    ))}
                </MwSelect>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className="mw-btn-secondary px-3.5 py-2 text-[12px]">
                关闭
              </button>
              <button type="submit" disabled={submitting} className="mw-btn-primary px-4 py-2 text-[12px] font-medium">
                {submitting ? '提交中...' : '模拟扫码提交'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export function BatchImportEmployeesModal({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: (msg: string) => void;
}) {
  const [rawText, setRawText] = useState(
    '张示例管家,13800009901,浦东业务一部,门店业务管家（受限脱敏）,浦东张江示范店\n王示例出纳,13800009902,财务结算部,财务专员,浦东张江示范店',
  );
  const [submitting, setSubmitting] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  if (!open) return null;

  const parsedRows = rawText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [realName = '', phone = '', departmentName = '', positionName = '', storeName = ''] = line
        .split(/[,，\t]/)
        .map((c) => c.trim());
      return { realName, phone, departmentName, positionName, storeName };
    })
    .filter((r) => r.realName && r.phone);

  const handleImport = async () => {
    if (parsedRows.length === 0) return;
    setSubmitting(true);
    setResultMsg(null);
    try {
      const res = await apiRequest<{ importedCount: number; failedCount: number; errors: Array<{ realName: string; reason: string }> }>(
        '/api/v1/rbac/employees/batch-import',
        { method: 'POST', body: { rows: parsedRows } },
      );
      if (res.data.failedCount > 0) {
        setResultMsg(
          `成功导入 ${res.data.importedCount} 人，失败 ${res.data.failedCount} 人：${res.data.errors
            .map((e) => `${e.realName}(${e.reason})`)
            .join('；')}`,
        );
      } else {
        onImported(`批量导入成功：共导入 ${res.data.importedCount} 名员工`);
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/40 p-4">
      <div className="w-full max-w-2xl rounded-[18px] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#e2e8f0] px-6 py-4">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-[#2563EB]" />
            <h3 className="text-[16px] font-semibold text-[#0f172a]">批量导入员工</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-[#64748b] hover:bg-[#f1f5f9]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 px-6 py-4">
          <div className="text-[12px] text-[#64748b]">
            每行按「姓名,手机号,部门名称,职位名称,门店名称」粘贴（支持逗号或制表符分隔），共识别 {parsedRows.length} 条记录：
          </div>
          <textarea
            rows={5}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            className="w-full rounded-[10px] border border-[#dce4ec] p-3 font-mono text-[12px]"
          />
          {resultMsg && <div className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-800">{resultMsg}</div>}
        </div>

        <div className="flex justify-end gap-2 border-t border-[#e2e8f0] bg-[#f8fafc] px-6 py-3.5">
          <button type="button" onClick={onClose} className="mw-btn-secondary px-4 py-2 text-[13px]">
            取消
          </button>
          <button
            type="button"
            disabled={submitting || parsedRows.length === 0}
            onClick={() => void handleImport()}
            className="mw-btn-primary px-5 py-2 text-[13px] font-medium disabled:opacity-50"
          >
            {submitting ? '导入中...' : `确认导入 (${parsedRows.length} 条)`}
          </button>
        </div>
      </div>
    </div>
  );
}
