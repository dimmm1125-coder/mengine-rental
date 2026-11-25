'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ALL_QFT_ACTION_CODES,
  CORE_BIZ_TYPES,
  CORE_LANDLORD_FIELDS,
  CORE_SELF_BYPASS_RULES,
  CORE_TENANT_FIELDS,
  QFT_PERMISSION_MODULES,
  type CoreBizType,
  type CoreField3BizMatrix,
  type VisibleRangePolicyDto,
  buildDefaultCompanyCoreFieldConfig,
  buildDefaultPositionCorePermissions,
} from '@mengine/contracts';
import { Check, CheckSquare, Edit3, Layers, Search, Shield, Sparkles, X } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { MwSelect } from '@/components/mw-select';
import type {
  RbacOrgRefs,
  RbacPositionDetail,
  RbacPositionSummary,
  RbacPositionTemplate,
} from './rbac-types';
import { EMPTY_VISIBLE_RANGE } from './rbac-types';

const VIEW_HOUSING_MODE_OPTIONS: Array<{ value: 1 | 2 | 3; title: string; desc: string }> = [
  { value: 1, title: '以店或组为单位看房源', desc: '按勾选门店与小组展示同组/同店所有或本人相关房源' },
  { value: 2, title: '以管家为单位看房源', desc: '聚焦管家个人负责维度的出房、在租与跟进房源范围' },
  { value: 3, title: '以收房业务员为单位看房源', desc: '按业主收房归属业务员维度控制可见房源集合' },
];

const DATA_RANGE_OPTIONS: Array<{ value: 'COMPANY' | 'CITY' | 'STORE' | 'GROUP' | 'SELF'; label: string }> = [
  { value: 'COMPANY', label: '全公司数据' },
  { value: 'CITY', label: '所在城市门店' },
  { value: 'STORE', label: '本门店及指定门店' },
  { value: 'GROUP', label: '所在工作分组' },
  { value: 'SELF', label: '仅本人负责' },
];

export function RbacPositionDrawer({
  open,
  mode,
  positionId,
  orgRefs,
  allPositions,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: 'create' | 'edit';
  positionId: string | null;
  orgRefs: RbacOrgRefs;
  allPositions: RbacPositionSummary[];
  onClose: () => void;
  onSaved: (savedRole: RbacPositionDetail, message: string) => void;
}) {
  const [subTab, setSubTab] = useState<'data' | 'func' | 'core'>('data');
  const [roleName, setRoleName] = useState('');
  const [roleCode, setRoleCode] = useState('');
  const [description, setDescription] = useState('');
  const [dataRange, setDataRange] = useState<'SELF' | 'GROUP' | 'STORE' | 'CITY' | 'COMPANY'>('STORE');
  const [vr, setVr] = useState<VisibleRangePolicyDto>(EMPTY_VISIBLE_RANGE);
  const [authCodes, setAuthCodes] = useState<string[]>([]);
  const [corePerms, setCorePerms] = useState<CoreField3BizMatrix>(() => buildDefaultPositionCorePermissions(false));
  const [companyCoreCfg, setCompanyCoreCfg] = useState<CoreField3BizMatrix>(() => buildDefaultCompanyCoreFieldConfig());
  const [templates, setTemplates] = useState<RbacPositionTemplate[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState('');

  // Sub-tab B (Functional tree state)
  const [activeModCode, setActiveModCode] = useState(QFT_PERMISSION_MODULES[0]!.moduleCode);
  const [permSearch, setPermSearch] = useState('');

  // Sub-tab C (Core perms state)
  const [coreBizTab, setCoreBizTab] = useState<CoreBizType>('WHOLE');

  // Sub-modals inside Drawer
  const [scopeModalOpen, setScopeModalOpen] = useState(false);
  const [batchScopeOpen, setBatchScopeOpen] = useState(false);
  const [batchTargetIds, setBatchTargetIds] = useState<string[]>([]);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrMsg(null);
    setSubTab('data');
    setSelectedTemplate('');
    setPermSearch('');
    setLoading(true);

    const reqs: Promise<unknown>[] = [
      apiRequest<RbacPositionTemplate[]>('/api/v1/rbac/position-templates').then((r) => setTemplates(r.data)),
      apiRequest<CoreField3BizMatrix>('/api/v1/rbac/core-fields').then((r) => setCompanyCoreCfg(r.data)),
    ];

    if (mode === 'edit' && positionId) {
      reqs.push(
        apiRequest<RbacPositionDetail>(`/api/v1/rbac/positions/${positionId}`).then((r) => {
          const d = r.data;
          setRoleName(d.roleName);
          setRoleCode(d.roleCode);
          setDescription(d.description || '');
          setDataRange(d.dataRange);
          setVr(d.visibleRangePolicy || EMPTY_VISIBLE_RANGE);
          setAuthCodes(d.authCodes || []);
          setCorePerms(d.corePermissions || buildDefaultPositionCorePermissions(false));
        }),
      );
    } else {
      setRoleName('');
      setRoleCode(`POS_${Date.now().toString(36).toUpperCase().slice(-5)}`);
      setDescription('');
      setDataRange('STORE');
      setVr({ ...EMPTY_VISIBLE_RANGE });
      setAuthCodes(['home_page_manage', 'lease', 'lease:housing:view']);
      setCorePerms(buildDefaultPositionCorePermissions(false));
    }

    Promise.all(reqs).finally(() => setLoading(false));
  }, [open, mode, positionId]);

  const authSet = useMemo(() => new Set(authCodes), [authCodes]);

  const applyTemplate = (tplCode: string) => {
    setSelectedTemplate(tplCode);
    const tpl = templates.find((t) => t.templateCode === tplCode);
    if (!tpl) return;
    if (mode === 'create' && !roleName.trim()) {
      setRoleName(tpl.templateName);
    }
    if (!description.trim()) {
      setDescription(tpl.description);
    }
    setDataRange(tpl.dataRange);
    setVr((prev) => ({ ...prev, viewRefineDataMode: tpl.viewHousingDataMode }));
    setAuthCodes(tpl.authCodes);
    setCorePerms(tpl.corePermissions);
  };

  const toggleCodes = (codes: string[], checked: boolean) => {
    setAuthCodes((prev) => {
      const next = new Set(prev);
      for (const c of codes) {
        if (checked) next.add(c);
        else next.delete(c);
      }
      return Array.from(next);
    });
  };

  const quickGrantAll = () => setAuthCodes([...ALL_QFT_ACTION_CODES]);
  const quickGrantViewAndOperate = () => {
    const codes = QFT_PERMISSION_MODULES.flatMap((m) =>
      m.subModules.flatMap((sm) =>
        sm.actions.filter((a) => a.group === 'VIEW' || a.group === 'OPERATE').map((a) => a.authCode),
      ),
    );
    setAuthCodes(Array.from(new Set(codes)));
  };
  const quickClearAll = () => setAuthCodes([]);

  const scopeSummaryPreview = useMemo(() => {
    if (dataRange === 'COMPANY') return '可看企业下所有城市与门店房源';
    const selectedStores = orgRefs.stores
      .filter((s) => (vr.canSeeStoreIds || []).includes(s.id))
      .map((s) => s.storeName);
    const baseText =
      selectedStores.length > 0
        ? `指定门店：${selectedStores.join('、')}`
        : DATA_RANGE_OPTIONS.find((d) => d.value === dataRange)?.label || '本店范围';
    const subMode = vr.primaryScopeMode === 'SELF_RELATED' ? '仅看本人相关房间/房源' : '看勾选店面所有房源';
    const crossCnt = [
      vr.otherStoreNotRented,
      vr.otherStoreOneselfDepositStatus,
      vr.otherStoreOneselfAlreadyRented,
      vr.otherStoreOneselfAlreadyRecv,
      vr.otherStoreOtherTreatCheckOut,
      vr.otherStoreOtherTreatBarter,
      vr.otherStoreOtherTreatSublease,
      vr.otherStoreRoomIsFreeze,
    ].filter(Boolean).length;
    return `${baseText} · ${subMode}${crossCnt > 0 ? ` · 含跨店 ${crossCnt} 类协同状态` : ''}`;
  }, [dataRange, orgRefs.stores, vr]);

  const handleSubmit = async () => {
    if (!roleName.trim()) {
      setErrMsg('请填写职位名称');
      return;
    }
    setErrMsg(null);
    setSaving(true);
    try {
      const payload = {
        roleCode: roleCode.trim() || `POS_${Date.now().toString(36).toUpperCase().slice(-5)}`,
        roleName: roleName.trim(),
        description: description.trim() || null,
        dataRange,
        viewHousingDataMode: vr.viewRefineDataMode,
        authCodes,
        fieldMaskingConfig: {},
        corePermissions: corePerms,
        visibleRangePolicy: vr,
      };
      const res =
        mode === 'edit' && positionId
          ? await apiRequest<RbacPositionDetail>(`/api/v1/rbac/positions/${positionId}`, {
              method: 'PUT',
              body: payload,
            })
          : await apiRequest<RbacPositionDetail>('/api/v1/rbac/positions', {
              method: 'POST',
              body: payload,
            });
      onSaved(res.data, mode === 'edit' ? `职位「${res.data.roleName}」权限配置已更新` : `已新增职位「${res.data.roleName}」`);
      onClose();
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : '保存职位失败');
    } finally {
      setSaving(false);
    }
  };

  const handleBatchScopeConfirm = async () => {
    if (!positionId || batchTargetIds.length === 0) return;
    setSaving(true);
    try {
      await apiRequest(`/api/v1/rbac/positions/${positionId}/batch-scope`, {
        method: 'POST',
        body: { targetPositionIds: batchTargetIds },
      });
      setBatchScopeOpen(false);
      setBatchTargetIds([]);
      setErrMsg(null);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : '批量授权失败');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const activeModule = QFT_PERMISSION_MODULES.find((m) => m.moduleCode === activeModCode) || QFT_PERMISSION_MODULES[0]!;
  const coreSlice = corePerms[coreBizTab];
  const companySlice = companyCoreCfg[coreBizTab];

  const filteredSubModules = permSearch.trim()
    ? QFT_PERMISSION_MODULES.flatMap((m) =>
        m.subModules
          .filter(
            (sm) =>
              sm.subModuleName.includes(permSearch.trim()) ||
              sm.actions.some((a) => a.name.includes(permSearch.trim())),
          )
          .map((sm) => ({ ...sm, _modName: m.moduleName })),
      )
    : activeModule.subModules.map((sm) => ({ ...sm, _modName: activeModule.moduleName }));

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#191b2e]/35">
      <div className="flex h-full w-full max-w-5xl flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e2e8f0] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-[#2563EB]" />
            <h3 className="text-[16px] font-semibold text-[#0f172a]">
              {mode === 'create' ? '添加职位与权限授权' : `编辑职位 — ${roleName || '加载中'}`}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-[#64748b] hover:bg-[#f1f5f9]">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Metadata Header Bar (职位名称 / 使用模版权限 / 备注) */}
        <div className="grid grid-cols-1 gap-3 border-b border-[#e2e8f0] bg-[#f8fafc] px-6 py-3.5 md:grid-cols-3">
          <div>
            <label className="text-[11px] font-medium text-[#475569]">* 职位名称</label>
            <input
              value={roleName}
              onChange={(e) => setRoleName(e.target.value)}
              placeholder="如：区域经理 / 门店驻场出纳"
              className="mt-1 h-[34px] w-full rounded-[8px] border border-[#dce4ec] bg-white px-2.5 text-[13px]"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-[#475569]">使用模版权限（快速填充推荐方案）</label>
            <MwSelect
              size="sm"
              value={selectedTemplate}
              onChange={(e) => applyTemplate(e.target.value)}
              className="mt-1 w-full bg-white"
            >
              <option value="">选择预设模版（可选）</option>
              {templates.map((t) => (
                <option key={t.templateCode} value={t.templateCode}>
                  {t.templateName}模版
                </option>
              ))}
            </MwSelect>
          </div>
          <div>
            <label className="text-[11px] font-medium text-[#475569]">备注说明</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="简述该职位职责或适用门店"
              className="mt-1 h-[34px] w-full rounded-[8px] border border-[#dce4ec] bg-white px-2.5 text-[13px]"
            />
          </div>
        </div>

        {/* 3-Tab Model Switcher: 数据权限 | 功能权限 | 核心权限 */}
        <div className="flex items-center gap-1 border-b border-[#e2e8f0] px-6 pt-2.5">
          {[
            { key: 'data' as const, label: '数据权限' },
            { key: 'func' as const, label: `功能权限 (${authCodes.length})` },
            { key: 'core' as const, label: '核心权限' },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setSubTab(t.key)}
              className={`border-b-2 px-4 py-2 text-[13px] font-medium transition ${
                subTab === t.key ? 'border-[#2563EB] text-[#2563EB]' : 'border-transparent text-[#64748b] hover:text-[#0f172a]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {errMsg && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-[12px] text-red-700">{errMsg}</div>}
          {loading ? (
            <div className="py-16 text-center text-[13px] text-[#64748b]">正在加载职位详情...</div>
          ) : (
            <>
              {/* SUB-TAB A: 数据权限 */}
              {subTab === 'data' && (
                <div className="space-y-5">
                  <div>
                    <div className="mb-2 text-[13px] font-semibold text-[#0f172a]">* 可看房源模式</div>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                      {VIEW_HOUSING_MODE_OPTIONS.map((opt) => {
                        const selected = vr.viewRefineDataMode === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setVr((prev) => ({ ...prev, viewRefineDataMode: opt.value }))}
                            className={`rounded-[10px] border p-3.5 text-left transition ${
                              selected
                                ? 'border-[#2563EB] bg-[#eff6ff]/70 ring-1 ring-[#2563EB]'
                                : 'border-[#e2e8f0] bg-white hover:border-[#cbd5e1]'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-[13px] font-semibold text-[#0f172a]">{opt.title}</span>
                              <span
                                className={`h-4 w-4 rounded-full border ${
                                  selected ? 'border-4 border-[#2563EB] bg-white' : 'border-[#cbd5e1]'
                                }`}
                              />
                            </div>
                            <p className="mt-1 text-[11px] leading-relaxed text-[#64748b]">{opt.desc}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div>
                      <label className="text-[12px] font-semibold text-[#0f172a]">数据可见层级</label>
                      <MwSelect
                        size="md"
                        value={dataRange}
                        onChange={(e) => setDataRange(e.target.value as typeof dataRange)}
                        className="mt-1.5 w-full"
                      >
                        {DATA_RANGE_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </MwSelect>
                    </div>
                    <div className="md:col-span-2">
                      <label className="text-[12px] font-semibold text-[#0f172a]">可看房源范围与跨店协作矩阵</label>
                      <div className="mt-1.5 flex items-center justify-between gap-3 rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] px-3.5 py-2.5">
                        <span className="text-[12px] text-[#334155]">{scopeSummaryPreview}</span>
                        <button
                          type="button"
                          onClick={() => setScopeModalOpen(true)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#2563EB] bg-white px-3 py-1 text-[12px] font-medium text-[#2563EB] hover:bg-[#eff6ff]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          编辑可看店面/房源范围
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-[12px] border border-[#e2e8f0] bg-[#fafafa] p-4">
                    <div className="mb-2 text-[12px] font-semibold text-[#334155]">当前配置生效摘要</div>
                    <div className="grid grid-cols-2 gap-2 text-[12px] text-[#475569] sm:grid-cols-3">
                      <div>同店定金房：{vr.canSeeOtherDepositStatus ? '可见' : '不可见'}</div>
                      <div>同店待退房：{vr.canSeeOtherTreatCheckOut ? '可见' : '不可见'}</div>
                      <div>同店冻结房：{vr.canSeeRoomIsFreeze ? '可见' : '不可见'}</div>
                      <div>跨店未租空房：{vr.otherStoreNotRented ? '可见' : '不可见'}</div>
                      <div>跨店本人定金/已租：{vr.otherStoreOneselfDepositStatus || vr.otherStoreOneselfAlreadyRented ? '可见' : '不可见'}</div>
                      <div>跨店待退/待转/待换：{vr.otherStoreOtherTreatCheckOut || vr.otherStoreOtherTreatSublease || vr.otherStoreOtherTreatBarter ? '部分可见' : '不可见'}</div>
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-TAB B: 功能权限 (11 Modules) */}
              {subTab === 'func' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#e2e8f0] bg-[#f8fafc] p-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[12px] font-semibold text-[#475569]">快速授权：</span>
                      <button
                        type="button"
                        onClick={quickGrantAll}
                        className="inline-flex items-center gap-1 rounded-md border border-[#bfdbfe] bg-[#eff6ff] px-2.5 py-1 text-[11px] font-medium text-[#1d4ed8] hover:bg-[#dbeafe]"
                      >
                        <Sparkles className="h-3 w-3" />
                        一键授权所有模块所有权限
                      </button>
                      <button
                        type="button"
                        onClick={quickGrantViewAndOperate}
                        className="inline-flex items-center gap-1 rounded-md border border-[#cbd5e1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#334155] hover:bg-[#f1f5f9]"
                      >
                        <CheckSquare className="h-3 w-3" />
                        一键授权所有模块查看与操作权限
                      </button>
                      <button
                        type="button"
                        onClick={quickClearAll}
                        className="rounded-md border border-[#e2e8f0] bg-white px-2.5 py-1 text-[11px] text-[#64748b] hover:text-red-600"
                      >
                        清空全选
                      </button>
                    </div>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#94a3b8]" />
                      <input
                        value={permSearch}
                        onChange={(e) => setPermSearch(e.target.value)}
                        placeholder="搜索子模块/权限点"
                        className="h-[30px] w-48 rounded-[7px] border border-[#dce4ec] bg-white pl-7 pr-2 text-[12px]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                    {/* Left 11-module nav */}
                    {!permSearch.trim() && (
                      <div className="space-y-1 rounded-[10px] border border-[#e2e8f0] bg-[#f8fafc] p-2 md:col-span-3">
                        {QFT_PERMISSION_MODULES.map((mod) => {
                          const modCodes = mod.subModules.flatMap((sm) => sm.actions.map((a) => a.authCode));
                          const checkedCnt = modCodes.filter((c) => authSet.has(c)).length;
                          const allChecked = checkedCnt === modCodes.length && modCodes.length > 0;
                          const isActive = mod.moduleCode === activeModCode;
                          return (
                            <div
                              key={mod.moduleCode}
                              className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-[12px] transition ${
                                isActive ? 'bg-[#2563EB] text-white' : 'text-[#334155] hover:bg-white'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setActiveModCode(mod.moduleCode)}
                                className="flex flex-1 items-center gap-2 text-left font-medium"
                              >
                                <span>{mod.moduleName}</span>
                              </button>
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] ${
                                    isActive ? 'bg-white/20 text-white' : 'bg-[#e2e8f0] text-[#475569]'
                                  }`}
                                >
                                  {checkedCnt}/{modCodes.length}
                                </span>
                                <input
                                  type="checkbox"
                                  title={`全选 ${mod.moduleName}`}
                                  checked={allChecked}
                                  onChange={(e) => toggleCodes(modCodes, e.target.checked)}
                                  className="h-3.5 w-3.5 cursor-pointer"
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Right Sub-module Matrix */}
                    <div className={`${permSearch.trim() ? 'md:col-span-12' : 'md:col-span-9'} rounded-[10px] border border-[#e2e8f0]`}>
                      <table className="w-full border-collapse text-left text-[12px]">
                        <thead>
                          <tr className="border-b border-[#e2e8f0] bg-[#f8fafc] text-[#475569]">
                            <th className="w-32 px-3 py-2.5 font-medium">功能模块</th>
                            <th className="w-16 px-2 py-2.5 text-center font-medium">全选</th>
                            <th className="px-3 py-2.5 font-medium">查看权限 / 操作权限 / 修改删除</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#f1f5f9]">
                          {filteredSubModules.map((sm) => {
                            const smCodes = sm.actions.map((a) => a.authCode);
                            const allSm = smCodes.every((c) => authSet.has(c));
                            return (
                              <tr key={`${sm._modName}-${sm.subModuleCode}`} className="hover:bg-[#f8fbff]">
                                <td className="px-3 py-2.5 align-top font-medium text-[#0f172a]">
                                  <div>{sm.subModuleName}</div>
                                  {permSearch.trim() && <div className="text-[10px] text-[#64748b]">{sm._modName}</div>}
                                </td>
                                <td className="px-2 py-2.5 text-center align-top">
                                  <input
                                    type="checkbox"
                                    checked={allSm}
                                    onChange={(e) => toggleCodes(smCodes, e.target.checked)}
                                  />
                                </td>
                                <td className="px-3 py-2.5">
                                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                                    {sm.actions.map((act) => (
                                      <label
                                        key={act.authCode}
                                        className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-[#334155]"
                                      >
                                        <input
                                          type="checkbox"
                                          checked={authSet.has(act.authCode)}
                                          onChange={(e) => toggleCodes([act.authCode], e.target.checked)}
                                        />
                                        <span>{act.name}</span>
                                        <span className="rounded bg-[#f1f5f9] px-1 py-0.5 text-[10px] text-[#64748b]">
                                          {act.group === 'VIEW'
                                            ? '查看'
                                            : act.group === 'OPERATE'
                                              ? '操作'
                                              : act.group === 'MODIFY_DELETE'
                                                ? '改/删'
                                                : act.group === 'WALLET'
                                                  ? '钱包'
                                                  : '智能设备'}
                                        </span>
                                      </label>
                                    ))}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-TAB C: 核心权限 */}
              {subTab === 'core' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex gap-2">
                      {CORE_BIZ_TYPES.map((b) => (
                        <button
                          key={b.key}
                          type="button"
                          onClick={() => setCoreBizTab(b.key)}
                          className={`rounded-lg px-3.5 py-1.5 text-[12px] font-medium ${
                            coreBizTab === b.key
                              ? 'bg-[#2563EB] text-white'
                              : 'border border-[#e2e8f0] bg-white text-[#475569] hover:bg-[#f8fafc]'
                          }`}
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const clone = JSON.parse(JSON.stringify(corePerms[coreBizTab])) as CoreField3BizMatrix['WHOLE'];
                          setCorePerms({
                            WHOLE: JSON.parse(JSON.stringify(clone)),
                            JOINT: JSON.parse(JSON.stringify(clone)),
                            CENTRALIZED: JSON.parse(JSON.stringify(clone)),
                          });
                        }}
                        className="rounded-lg border border-[#cbd5e1] bg-white px-3 py-1.5 text-[12px] text-[#334155] hover:bg-[#f8fafc]"
                      >
                        同步到整租/合租/集中
                      </button>
                      <button
                        type="button"
                        onClick={() => setCorePerms(buildDefaultPositionCorePermissions(false))}
                        className="rounded-lg border border-[#cbd5e1] bg-white px-3 py-1.5 text-[12px] text-[#334155] hover:bg-[#f8fafc]"
                      >
                        还原到公司默认
                      </button>
                    </div>
                  </div>

                  <div className="rounded-[12px] border border-[#e2e8f0] bg-[#f8fbff] p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-[13px] font-semibold text-[#0f172a]">
                        查看房东核心信息（带「公司受控」标记的字段需勾选放行方可查看明文）
                      </span>
                      <div className="flex gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            const next: Record<string, boolean> = {};
                            CORE_LANDLORD_FIELDS.forEach((f) => (next[f.key] = true));
                            setCorePerms((p) => ({ ...p, [coreBizTab]: { ...p[coreBizTab], landlordFields: next } }));
                          }}
                          className="text-[#2563EB] hover:underline"
                        >
                          全选
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next: Record<string, boolean> = {};
                            CORE_LANDLORD_FIELDS.forEach((f) => (next[f.key] = false));
                            setCorePerms((p) => ({ ...p, [coreBizTab]: { ...p[coreBizTab], landlordFields: next } }));
                          }}
                          className="text-[#64748b] hover:underline"
                        >
                          清空
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
                      {CORE_LANDLORD_FIELDS.map((f) => {
                        const isProtected = Boolean(companySlice.landlordFields[f.key]);
                        return (
                          <label key={f.key} className="flex cursor-pointer items-center gap-1.5 text-[12px] text-[#334155]">
                            <input
                              type="checkbox"
                              checked={Boolean(coreSlice.landlordFields[f.key])}
                              onChange={(e) =>
                                setCorePerms((p) => ({
                                  ...p,
                                  [coreBizTab]: {
                                    ...p[coreBizTab],
                                    landlordFields: { ...p[coreBizTab].landlordFields, [f.key]: e.target.checked },
                                  },
                                }))
                              }
                            />
                            <span className="truncate" title={f.label}>
                              {f.label}
                            </span>
                            {isProtected && (
                              <span className="shrink-0 rounded bg-amber-100 px-1 text-[9px] text-amber-700">受控</span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-[12px] border border-[#e2e8f0] bg-[#f8fbff] p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-[13px] font-semibold text-[#0f172a]">查看租客核心信息</span>
                      <div className="flex gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            const next: Record<string, boolean> = {};
                            CORE_TENANT_FIELDS.forEach((f) => (next[f.key] = true));
                            setCorePerms((p) => ({ ...p, [coreBizTab]: { ...p[coreBizTab], tenantFields: next } }));
                          }}
                          className="text-[#2563EB] hover:underline"
                        >
                          全选
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next: Record<string, boolean> = {};
                            CORE_TENANT_FIELDS.forEach((f) => (next[f.key] = false));
                            setCorePerms((p) => ({ ...p, [coreBizTab]: { ...p[coreBizTab], tenantFields: next } }));
                          }}
                          className="text-[#64748b] hover:underline"
                        >
                          清空
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
                      {CORE_TENANT_FIELDS.map((f) => {
                        const isProtected = Boolean(companySlice.tenantFields[f.key]);
                        return (
                          <label key={f.key} className="flex cursor-pointer items-center gap-1.5 text-[12px] text-[#334155]">
                            <input
                              type="checkbox"
                              checked={Boolean(coreSlice.tenantFields[f.key])}
                              onChange={(e) =>
                                setCorePerms((p) => ({
                                  ...p,
                                  [coreBizTab]: {
                                    ...p[coreBizTab],
                                    tenantFields: { ...p[coreBizTab].tenantFields, [f.key]: e.target.checked },
                                  },
                                }))
                              }
                            />
                            <span className="truncate" title={f.label}>
                              {f.label}
                            </span>
                            {isProtected && (
                              <span className="shrink-0 rounded bg-amber-100 px-1 text-[9px] text-amber-700">受控</span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-[12px] border border-[#e2e8f0] bg-white p-4">
                    <div className="mb-2 text-[13px] font-semibold text-[#0f172a]">角色设置</div>
                    <div className="space-y-2">
                      {CORE_SELF_BYPASS_RULES.map((rule) => (
                        <label key={rule.key} className="flex cursor-pointer items-center gap-2 text-[12px] text-[#334155]">
                          <input
                            type="checkbox"
                            checked={Boolean(coreSlice[rule.key])}
                            onChange={(e) =>
                              setCorePerms((p) => ({
                                ...p,
                                [coreBizTab]: { ...p[coreBizTab], [rule.key]: e.target.checked },
                              }))
                            }
                          />
                          {rule.label}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#e2e8f0] bg-[#f8fafc] px-6 py-3.5">
          <div>
            {mode === 'edit' && positionId && (
              <button
                type="button"
                onClick={() => setBatchScopeOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#cbd5e1] bg-white px-3.5 py-2 text-[12px] font-medium text-[#334155] hover:bg-[#f1f5f9]"
              >
                <Layers className="h-3.5 w-3.5 text-[#2563EB]" />
                批量授权职位
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="mw-btn-secondary px-4 py-2 text-[13px]">
              取消
            </button>
            <button
              type="button"
              disabled={saving || loading}
              onClick={() => void handleSubmit()}
              className="mw-btn-primary px-6 py-2 text-[13px] font-medium disabled:opacity-60"
            >
              {saving ? '保存中...' : '确定'}
            </button>
          </div>
        </div>
      </div>

      {/* Sub-modal 1: 可看店面/房源范围设置 */}
      {scopeModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0f172a]/50 p-4">
          <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-[16px] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#e2e8f0] px-5 py-3.5">
              <h4 className="text-[15px] font-semibold text-[#0f172a]">可看店面/房源范围设置</h4>
              <button type="button" onClick={() => setScopeModalOpen(false)} className="rounded p-1 text-[#64748b] hover:bg-[#f1f5f9]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-5 overflow-y-auto p-5 text-[12px]">
              {/* Section 1: 可看城市/店面 */}
              <div className="rounded-[12px] border border-[#e2e8f0] p-4">
                <div className="mb-3 font-semibold text-[#0f172a]">1. 可看城市 / 店面与本范围精细权限</div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-3">
                    {orgRefs.cities.map((c) => {
                      const cityStores = orgRefs.stores.filter((s) => s.cityId === c.id);
                      const checkedCity = (vr.canSeeCityIds || []).includes(c.id);
                      return (
                        <div key={c.id} className="space-y-1">
                          <label className="flex items-center gap-1.5 font-medium text-[#0f172a]">
                            <input
                              type="checkbox"
                              checked={checkedCity}
                              onChange={(e) => {
                                const cityStoreIds = cityStores.map((s) => s.id);
                                setVr((prev) => ({
                                  ...prev,
                                  canSeeCityIds: e.target.checked
                                    ? Array.from(new Set([...(prev.canSeeCityIds || []), c.id]))
                                    : (prev.canSeeCityIds || []).filter((x) => x !== c.id),
                                  canSeeStoreIds: e.target.checked
                                    ? Array.from(new Set([...(prev.canSeeStoreIds || []), ...cityStoreIds]))
                                    : (prev.canSeeStoreIds || []).filter((x) => !cityStoreIds.includes(x)),
                                }));
                              }}
                            />
                            <span>{c.cityName}</span>
                          </label>
                          <div className="ml-5 space-y-1">
                            {cityStores.map((s) => {
                              const checkedStore = (vr.canSeeStoreIds || []).includes(s.id);
                              const sGroups = orgRefs.groups.filter((g) => g.storeId === s.id);
                              return (
                                <div key={s.id}>
                                  <label className="flex items-center gap-1.5 text-[#334155]">
                                    <input
                                      type="checkbox"
                                      checked={checkedStore}
                                      onChange={(e) =>
                                        setVr((prev) => ({
                                          ...prev,
                                          canSeeStoreIds: e.target.checked
                                            ? Array.from(new Set([...(prev.canSeeStoreIds || []), s.id]))
                                            : (prev.canSeeStoreIds || []).filter((x) => x !== s.id),
                                        }))
                                      }
                                    />
                                    <span>{s.storeName}</span>
                                  </label>
                                  {sGroups.length > 0 && (
                                    <div className="ml-5 mt-1 flex flex-wrap gap-2">
                                      {sGroups.map((g) => (
                                        <label key={g.id} className="inline-flex items-center gap-1 text-[11px] text-[#64748b]">
                                          <input
                                            type="checkbox"
                                            checked={vr.canSeeStoreGroupIds.includes(g.id)}
                                            onChange={(e) =>
                                              setVr((prev) => ({
                                                ...prev,
                                                canSeeStoreGroupIds: e.target.checked
                                                  ? [...prev.canSeeStoreGroupIds, g.id]
                                                  : prev.canSeeStoreGroupIds.filter((x) => x !== g.id),
                                              }))
                                            }
                                          />
                                          {g.groupName}
                                        </label>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1.5 rounded-lg border border-[#e2e8f0] bg-[#f8fbff] p-3">
                      <div className="font-medium text-[#334155]">勾选店面可见范围模式：</div>
                      <label className="flex items-center gap-2 text-[#1e293b]">
                        <input
                          type="radio"
                          name="primaryScopeMode"
                          checked={(vr.primaryScopeMode || 'ALL') === 'ALL'}
                          onChange={() => setVr((p) => ({ ...p, primaryScopeMode: 'ALL' }))}
                        />
                        看勾选店面所有房源
                      </label>
                      <label className="flex items-center gap-2 text-[#1e293b]">
                        <input
                          type="radio"
                          name="primaryScopeMode"
                          checked={vr.primaryScopeMode === 'SELF_RELATED'}
                          onChange={() => setVr((p) => ({ ...p, primaryScopeMode: 'SELF_RELATED' }))}
                        />
                        看勾选店面本人相关的房间/房源
                      </label>
                    </div>

                    <div className="space-y-1.5">
                      <div className="font-medium text-[#334155]">同店特殊状态房源可见控制：</div>
                      {[
                        { key: 'canSeeOtherDepositStatus' as const, label: '可看他人已定房间' },
                        { key: 'canSeeOtherTreatCheckOut' as const, label: '可看他人待退房源' },
                        { key: 'canSeeOtherTreatBarter' as const, label: '可看他人待换房源' },
                        { key: 'canSeeOtherTreatSublease' as const, label: '可看他人待转租房源' },
                        { key: 'canSeeRoomIsFreeze' as const, label: '可看房间已冻结房源' },
                      ].map((f) => (
                        <label key={f.key} className="flex items-center gap-2 text-[#475569]">
                          <input
                            type="checkbox"
                            checked={Boolean(vr[f.key])}
                            onChange={(e) => setVr((p) => ({ ...p, [f.key]: e.target.checked }))}
                          />
                          {f.label}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 2: 可看其他城市/店面 */}
              <div className="rounded-[12px] border border-[#e2e8f0] p-4">
                <div className="mb-3 font-semibold text-[#0f172a]">2. 可看其他城市 / 跨店面协作未租房与特定状态房源</div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="max-h-40 space-y-2 overflow-y-auto rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-3">
                    {orgRefs.stores.map((s) => (
                      <label key={s.id} className="flex items-center gap-1.5 text-[#334155]">
                        <input
                          type="checkbox"
                          checked={(vr.otherStoreIds || []).includes(s.id)}
                          onChange={(e) =>
                            setVr((prev) => ({
                              ...prev,
                              otherStoreIds: e.target.checked
                                ? Array.from(new Set([...(prev.otherStoreIds || []), s.id]))
                                : (prev.otherStoreIds || []).filter((x) => x !== s.id),
                            }))
                          }
                        />
                        <span>
                          {s.cityName} · {s.storeName}
                        </span>
                      </label>
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2 font-medium text-[#0f172a]">
                      <input
                        type="checkbox"
                        checked={vr.otherStoreNotRented}
                        onChange={(e) => setVr((p) => ({ ...p, otherStoreNotRented: e.target.checked }))}
                      />
                      可看其他店面未租房间
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 pt-1 text-[#475569]">
                      {[
                        { key: 'otherStoreOneselfDepositStatus' as const, label: '本人已定' },
                        { key: 'otherStoreOneselfAlreadyRented' as const, label: '本人已租' },
                        { key: 'otherStoreOneselfAlreadyRecv' as const, label: '本人已收' },
                        { key: 'otherStoreOtherTreatCheckOut' as const, label: '他店待退' },
                        { key: 'otherStoreOtherTreatSublease' as const, label: '他店待转' },
                        { key: 'otherStoreOtherTreatBarter' as const, label: '他店待换' },
                        { key: 'otherStoreRoomIsFreeze' as const, label: '房间已冻结(未租)' },
                      ].map((f) => (
                        <label key={f.key} className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={Boolean(vr[f.key])}
                            onChange={(e) => setVr((p) => ({ ...p, [f.key]: e.target.checked }))}
                          />
                          {f.label}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-[#e2e8f0] bg-[#f8fafc] px-5 py-3">
              <button
                type="button"
                onClick={() => setScopeModalOpen(false)}
                className="mw-btn-primary inline-flex items-center gap-1 px-4 py-1.5 text-[12px]"
              >
                <Check className="h-3.5 w-3.5" />
                完成范围设置
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-modal 2: 批量授权职位 (Copy data scope to multiple positions) */}
      {batchScopeOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0f172a]/50 p-4">
          <div className="w-full max-w-md rounded-[16px] bg-white p-5 shadow-2xl">
            <h4 className="text-[15px] font-semibold text-[#0f172a]">批量授权其他职位</h4>
            <p className="mt-1 text-[12px] text-[#64748b]">
              将当前职位「{roleName}」的可看房源模式与可看店面范围配置覆盖应用到勾选的目标职位：
            </p>
            <div className="mt-3 max-h-56 space-y-2 overflow-y-auto rounded-lg border border-[#e2e8f0] p-3">
              {allPositions
                .filter((p) => !p.isSuperManager && p.id !== positionId)
                .map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-[13px] text-[#334155]">
                    <input
                      type="checkbox"
                      checked={batchTargetIds.includes(p.id)}
                      onChange={(e) =>
                        setBatchTargetIds((prev) =>
                          e.target.checked ? [...prev, p.id] : prev.filter((x) => x !== p.id),
                        )
                      }
                    />
                    <span>{p.roleName}</span>
                    <span className="text-[11px] text-[#94a3b8]">({p.activeMemberCount}人)</span>
                  </label>
                ))}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setBatchScopeOpen(false)} className="mw-btn-secondary px-3.5 py-1.5 text-[12px]">
                取消
              </button>
              <button
                type="button"
                disabled={batchTargetIds.length === 0 || saving}
                onClick={() => void handleBatchScopeConfirm()}
                className="mw-btn-primary px-4 py-1.5 text-[12px] disabled:opacity-50"
              >
                确认应用 ({batchTargetIds.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
