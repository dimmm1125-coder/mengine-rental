'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BatteryWarning,
  Cpu,
  History,
  KeyRound,
  Layers,
  Lock,
  Plus,
  Power,
  Search,
  Settings2,
  ShieldAlert,
  Sliders,
  Trash2,
  Unlock,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';
import { apiRequest } from '@/lib/api';
import { normalizeMoneyInput } from '@/lib/format';
import { IOT_DEVICE_TYPE_LABELS, IOT_METER_EVENT_LABELS } from '@/lib/labels';

interface SmartDeviceRow {
  id: string;
  deviceType: string;
  brandNo: string;
  brandName: string;
  gatewayMode?: string;
  deviceSerialNo: string;
  deviceName: string | null;
  storeName: string | null;
  roomLabel: string;
  roomId: string | null;
  onlineState: number;
  relayState: number | null;
  batteryPct: number | null;
  lowBatteryFlag: boolean;
  payModel: 'PREPAID' | 'POSTPAID' | null;
  unitPrice: string | null;
  surplusQuantity: string | null;
  unpaidQuantity: string | null;
  autoAuthorizeFlag: boolean;
  abnormalCode: string | null;
  abnormalMessage: string | null;
  butlerName: string | null;
}

interface DeviceSummary {
  total: number;
  onlineTotal: number;
  offlineTotal: number;
  onTotal: number;
  offTotal: number;
  lowBatteryTotal: number;
  prepaidTotal?: number;
  lowSurplusTotal?: number;
  abnormalByType: { lock: number; electricity: number; water: number };
}

interface LockPasswordRow {
  id: string;
  outPasswordId: string | null;
  holderName: string;
  authMode: number;
  passwordType: number;
  status: string;
  autoFrozen: boolean;
  validStartAt: string;
  validEndAt: string;
}

interface MeterRecordRow {
  id: string;
  deviceId: string;
  roomId: string | null;
  eventType: string;
  quantityDelta: string | null;
  readingAfter: string | null;
  amountYuan: string | null;
  operatorName: string | null;
  remark: string | null;
  createdAt: string;
}

interface UtilityRuleRow {
  id: string;
  utilityType: 'ELECTRICITY_METER' | 'COLD_WATER_METER';
  payModel: 'PREPAID' | 'POSTPAID';
  basePrice: string;
  surchargePrice: string;
  hotWaterPrice: string | null;
  billOverduePowerOff: boolean;
  billOverdueDays: number;
  controlElectricOnWaterDebt: boolean;
  lowPowerProtectionEnabled: boolean;
  protectionStartHour: number;
  protectionEndHour: number;
}

export default function IotPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [deviceTypeTab, setDeviceTypeTab] = useState('SMART_LOCK');
  const [abnormalOnly, setAbnormalOnly] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [relayFilter, setRelayFilter] = useState('');

  const [pwdDrawerDev, setPwdDrawerDev] = useState<SmartDeviceRow | null>(null);
  const [recordsDrawerDev, setRecordsDrawerDev] = useState<SmartDeviceRow | null>(null);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [bindModalOpen, setBindModalOpen] = useState(false);
  const [batchBindOpen, setBatchBindOpen] = useState(false);
  const [vendorModalOpen, setVendorModalOpen] = useState(false);
  const [enforceModalOpen, setEnforceModalOpen] = useState(false);

  const [editDev, setEditDev] = useState<SmartDeviceRow | null>(null);
  const [editForm, setEditForm] = useState({
    roomId: '',
    deviceName: '',
    payModel: 'PREPAID' as 'PREPAID' | 'POSTPAID',
    unitPrice: '0.8000',
    unpaidQuantity: '0.0000',
    autoAuthorizeFlag: true,
  });

  const [rechargeDev, setRechargeDev] = useState<SmartDeviceRow | null>(null);
  const [rechargeForm, setRechargeForm] = useState({
    amountYuan: '',
    quantityDelta: '',
    generateBill: true,
    remark: '',
  });

  const [unbindTarget, setUnbindTarget] = useState<SmartDeviceRow | null>(null);
  const [unbinding, setUnbinding] = useState(false);

  const [enforceHour, setEnforceHour] = useState('14');
  const [enforceDryRun, setEnforceDryRun] = useState(true);
  const [enforceResult, setEnforceResult] = useState<{
    currentHour: number;
    inProtectionWindow: boolean;
    protectionWindowLabel: string;
    triggeredCount: number;
    executedCount: number;
    skippedCount: number;
    actions: Array<{ deviceSerialNo: string; roomLabel: string; trigger: string; outcome: string; reason: string }>;
  } | null>(null);

  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const [pwdForm, setPwdForm] = useState({ holderName: '', passwordType: 3, passcodePlain: '' });
  const [vendorForm, setVendorForm] = useState({ brandNo: '10004', accountAlias: '' });
  const [devForm, setDevForm] = useState({ vendorAccountId: '', deviceSerialNo: '', deviceName: '', roomId: '' });
  const [batchForm, setBatchForm] = useState({
    vendorAccountId: '',
    deviceType: 'ELECTRICITY_METER' as 'SMART_LOCK' | 'ELECTRICITY_METER' | 'COLD_WATER_METER' | 'HOT_WATER_METER' | 'GATEWAY_COLLECTOR' | 'GAS_METER',
    payModel: 'PREPAID' as 'PREPAID' | 'POSTPAID',
    unitPrice: '0.8000',
    linesText: '',
  });

  const devQueryParams = new URLSearchParams({ deviceType: deviceTypeTab, pageSize: '50' });
  if (abnormalOnly) devQueryParams.set('abnormalOnly', 'true');
  if (keyword.trim()) devQueryParams.set('keyword', keyword.trim());
  if (relayFilter === '0' || relayFilter === '1') devQueryParams.set('relayState', relayFilter);

  const { data: summary } = useQuery({
    queryKey: ['iot-summary', profile?.companyId, deviceTypeTab],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<DeviceSummary>(`/api/v1/iot/devices/summary?deviceType=${deviceTypeTab}`)).data,
  });

  const { data: devices } = useQuery({
    queryKey: ['iot-devices', profile?.companyId, deviceTypeTab, abnormalOnly, keyword, relayFilter],
    enabled: Boolean(profile),
    queryFn: async () =>
      (await apiRequest<SmartDeviceRow[]>(`/api/v1/iot/devices?${devQueryParams.toString()}`)).data,
  });

  const { data: passwords } = useQuery({
    queryKey: ['iot-passwords', pwdDrawerDev?.id],
    enabled: Boolean(profile && pwdDrawerDev),
    queryFn: async () =>
      (await apiRequest<LockPasswordRow[]>(`/api/v1/iot/devices/${pwdDrawerDev!.id}/passwords`)).data,
  });

  const { data: meterRecords } = useQuery({
    queryKey: ['iot-meter-records', recordsDrawerDev?.id],
    enabled: Boolean(profile && recordsDrawerDev),
    queryFn: async () =>
      (await apiRequest<MeterRecordRow[]>(`/api/v1/iot/devices/${recordsDrawerDev!.id}/records`)).data,
  });

  const { data: utilityRules } = useQuery({
    queryKey: ['iot-utility-rules', profile?.companyId],
    enabled: Boolean(profile && rulesModalOpen),
    queryFn: async () => (await apiRequest<UtilityRuleRow[]>('/api/v1/iot/utility-rules')).data,
  });

  const { data: brands } = useQuery({
    queryKey: ['iot-brands'],
    enabled: Boolean(profile && vendorModalOpen),
    queryFn: async () => (await apiRequest<Array<{ brandNo: string; brandName: string }>>('/api/v1/iot/brands')).data,
  });

  const { data: vendorAccounts } = useQuery({
    queryKey: ['iot-vendors', profile?.companyId],
    enabled: Boolean(profile && (vendorModalOpen || bindModalOpen || batchBindOpen)),
    queryFn: async () =>
      (await apiRequest<Array<{ id: string; brandNo: string; brandName: string; accountAlias: string; authStatus: string }>>('/api/v1/iot/vendor-accounts')).data,
  });

  const { data: rooms } = useQuery({
    queryKey: ['iot-rooms', profile?.companyId],
    enabled: Boolean(profile && (bindModalOpen || Boolean(editDev))),
    queryFn: async () => (await apiRequest<Array<{ id: string; storeId: string; houseCode: string; roomNumber: string }>>('/api/v1/rooms?pageSize=80')).data,
  });

  const refreshIot = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['iot-devices'] }),
      queryClient.invalidateQueries({ queryKey: ['iot-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['iot-passwords'] }),
      queryClient.invalidateQueries({ queryKey: ['iot-meter-records'] }),
      queryClient.invalidateQueries({ queryKey: ['iot-vendors'] }),
      queryClient.invalidateQueries({ queryKey: ['iot-utility-rules'] }),
    ]);
  };

  const runCommand = async (dev: SmartDeviceRow, commandType: 'UNLOCK' | 'POWER_ON' | 'POWER_OFF' | 'RECHARGE' | 'CLEAR_ABNORMAL') => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/iot/devices/${dev.id}/commands`, {
        method: 'POST',
        body: { commandType, ...(commandType === 'RECHARGE' ? { amount: '50.0000' } : {}) },
      });
      setStatusNotice(`设备 ${dev.deviceSerialNo} 指令 (${commandType}) 执行成功并写入台账日志`);
      await refreshIot();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleIssuePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwdDrawerDev) return;
    setModalError(null);
    const now = new Date();
    const next7d = new Date(now.getTime() + 7 * 86400000);
    try {
      await apiRequest(`/api/v1/iot/devices/${pwdDrawerDev.id}/passwords`, {
        method: 'POST',
        body: {
          ...pwdForm,
          authMode: 1,
          validStartAt: now.toISOString(),
          validEndAt: next7d.toISOString(),
        },
      });
      setStatusNotice(`已下发密码授权予 ${pwdForm.holderName}`);
      setPwdForm({ holderName: '', passwordType: 3, passcodePlain: '' });
      await refreshIot();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '密码下发失败');
    }
  };

  const handleToggleFreeze = async (pwdId: string) => {
    setModalError(null);
    try {
      await apiRequest(`/api/v1/iot/passwords/${pwdId}/toggle-freeze`, { method: 'POST' });
      await refreshIot();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '状态切换失败');
    }
  };

  const handleCreateVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    try {
      await apiRequest('/api/v1/iot/vendor-accounts', { method: 'POST', body: vendorForm });
      setStatusNotice('已绑定厂商开放平台授权账号');
      setVendorForm((p) => ({ ...p, accountAlias: '' }));
      await refreshIot();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '创建厂商账号失败');
    }
  };

  const handleBindDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const accId = devForm.vendorAccountId || vendorAccounts?.[0]?.id;
    const room = rooms?.find((r) => r.id === devForm.roomId) || rooms?.[0];
    if (!accId) {
      setModalError('请先选择或创建厂商授权账号');
      return;
    }
    try {
      await apiRequest('/api/v1/iot/devices', {
        method: 'POST',
        body: {
          vendorAccountId: accId,
          storeId: room?.storeId || null,
          roomId: room?.id || null,
          deviceType: deviceTypeTab,
          deviceSerialNo: devForm.deviceSerialNo.trim(),
          deviceName: devForm.deviceName.trim() || devForm.deviceSerialNo.trim(),
          payModel: deviceTypeTab === 'SMART_LOCK' || deviceTypeTab === 'GATEWAY_COLLECTOR' ? null : 'PREPAID',
          unitPrice: deviceTypeTab === 'ELECTRICITY_METER' ? '0.7800' : deviceTypeTab.includes('WATER') ? '4.5000' : null,
        },
      });
      setBindModalOpen(false);
      setDevForm({ vendorAccountId: '', deviceSerialNo: '', deviceName: '', roomId: '' });
      setStatusNotice('已绑定智能设备并关联房源');
      await refreshIot();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '设备绑定失败');
    }
  };

  const handleBatchBind = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const accId = batchForm.vendorAccountId || vendorAccounts?.[0]?.id;
    if (!accId) {
      setModalError('请先选择厂商账号');
      return;
    }
    const items = batchForm.linesText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [sn, name] = line.split(/[,，]/).map((s) => s.trim());
        return { deviceSerialNo: sn, ...(name ? { deviceName: name } : {}) };
      })
      .filter((i) => i.deviceSerialNo.length >= 3);

    if (items.length === 0) {
      setModalError('请至少输入一行有效设备编号（至少3位字符）');
      return;
    }
    try {
      const res = await apiRequest<{ createdCount: number; skippedSerials: string[] }>('/api/v1/iot/devices/batch-bind', {
        method: 'POST',
        body: {
          vendorAccountId: accId,
          deviceType: batchForm.deviceType,
          payModel:
            batchForm.deviceType === 'SMART_LOCK' || batchForm.deviceType === 'GATEWAY_COLLECTOR'
              ? null
              : batchForm.payModel,
          unitPrice:
            batchForm.deviceType === 'SMART_LOCK' || batchForm.deviceType === 'GATEWAY_COLLECTOR'
              ? null
              : batchForm.unitPrice || null,
          items,
        },
      });
      setBatchBindOpen(false);
      setBatchForm((p) => ({ ...p, linesText: '' }));
      setStatusNotice(
        `批量绑表完成：新增 ${res.data.createdCount} 台` +
          (res.data.skippedSerials.length > 0 ? `，跳过已存在 SN: ${res.data.skippedSerials.join(', ')}` : ''),
      );
      await refreshIot();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '批量绑表失败');
    }
  };

  const openEditDevice = (d: SmartDeviceRow) => {
    setModalError(null);
    setEditDev(d);
    setEditForm({
      roomId: d.roomId || '',
      deviceName: d.deviceName || '',
      payModel: (d.payModel as 'PREPAID' | 'POSTPAID') || 'PREPAID',
      unitPrice: d.unitPrice || '0.8000',
      unpaidQuantity: d.unpaidQuantity || '0.0000',
      autoAuthorizeFlag: d.autoAuthorizeFlag,
    });
  };

  const handleSaveEditDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editDev) return;
    setModalError(null);
    try {
      await apiRequest(`/api/v1/iot/devices/${editDev.id}`, {
        method: 'PATCH',
        body: {
          roomId: editForm.roomId || null,
          deviceName: editForm.deviceName.trim() || undefined,
          ...(editDev.deviceType !== 'SMART_LOCK' && editDev.deviceType !== 'GATEWAY_COLLECTOR'
            ? {
                payModel: editForm.payModel,
                unitPrice: editForm.unitPrice.trim() || null,
                unpaidQuantity: editForm.unpaidQuantity.trim() || null,
              }
            : { autoAuthorizeFlag: editForm.autoAuthorizeFlag }),
        },
      });
      setEditDev(null);
      setStatusNotice(`已更新设备 ${editDev.deviceSerialNo} 配置与单价参数`);
      await refreshIot();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '设备参数保存失败');
    }
  };

  const handleSubmitRecharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rechargeDev) return;
    setModalError(null);
    const amountYuan = rechargeForm.amountYuan.trim() ? normalizeMoneyInput(rechargeForm.amountYuan) : undefined;
    const quantityDelta = rechargeForm.quantityDelta.trim() || undefined;
    if (!amountYuan && !quantityDelta) {
      setModalError('请输入充值金额或购买电量/水量');
      return;
    }
    try {
      const res = await apiRequest<{ generatedBill: { billCode: string } | null }>(
        `/api/v1/iot/devices/${rechargeDev.id}/records`,
        {
          method: 'POST',
          body: {
            eventType: 'RECHARGE',
            amountYuan,
            quantityDelta,
            generateBill: rechargeForm.generateBill,
            remark: rechargeForm.remark.trim() || undefined,
          },
        },
      );
      setRechargeDev(null);
      setStatusNotice(
        `已完成 ${rechargeDev.deviceSerialNo} 充值与余量更新` +
          (res.data.generatedBill ? `，同步生成财务账单 ${res.data.generatedBill.billCode}` : ''),
      );
      await refreshIot();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '充值操作失败');
    }
  };

  const handleSaveRuleToggle = async (r: UtilityRuleRow, patch: Partial<UtilityRuleRow>) => {
    setModalError(null);
    try {
      await apiRequest('/api/v1/iot/utility-rules', {
        method: 'PUT',
        body: { ...r, ...patch, scopeType: 'COMPANY', accountMode: 'DEVICE' },
      });
      setStatusNotice(`已保存${IOT_DEVICE_TYPE_LABELS[r.utilityType]}智能联动计费策略`);
      await refreshIot();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : '保存水电规则失败');
    }
  };

  const handleConfirmUnbind = async () => {
    if (!unbindTarget) return;
    setUnbinding(true);
    setModalError(null);
    try {
      await apiRequest(`/api/v1/iot/devices/${unbindTarget.id}`, { method: 'DELETE' });
      setStatusNotice(`已解绑设备 ${unbindTarget.deviceSerialNo}`);
      setUnbindTarget(null);
      await refreshIot();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setUnbinding(false);
    }
  };

  const handleRunEnforce = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    try {
      const res = await apiRequest<NonNullable<typeof enforceResult>>('/api/v1/iot/utility-rules/enforce', {
        method: 'POST',
        body: { simulatedHour: Number(enforceHour || 14), dryRun: enforceDryRun },
      });
      setEnforceResult(res.data);
      if (!enforceDryRun && res.data.executedCount > 0) {
        setStatusNotice(`风控巡检完成：已自动拉闸断电 ${res.data.executedCount} 台电表设备`);
        await refreshIot();
      }
    } catch (err) {
      setModalError((err as Error).message);
    }
  };

  return (
    <AppShell>
      <div className="space-y-3">
        <h1 className="sr-only">智能硬件</h1>

        {/* QFT VToolbar: Left 5 Device Category Tabs | Right Actions */}
        <div className="mw-qft-toolbar mw-page-header">
          <div className="flex flex-wrap gap-1 rounded-[10px] border border-[#dce4ec] bg-[#f2f5fb] p-0.5 text-[12px] font-medium">
            {[
              { code: 'SMART_LOCK', label: '智能门锁' },
              { code: 'ELECTRICITY_METER', label: '智能电表' },
              { code: 'COLD_WATER_METER', label: '冷水表' },
              { code: 'HOT_WATER_METER', label: '热水表' },
              { code: 'GATEWAY_COLLECTOR', label: '采集器' },
            ].map((t) => (
              <button
                key={t.code}
                type="button"
                onClick={() => {
                  setDeviceTypeTab(t.code);
                  setRelayFilter('');
                }}
                className={`rounded-[8px] px-3 py-1.5 whitespace-nowrap transition ${
                  deviceTypeTab === t.code ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077] hover:text-[#191b2e]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#8b8fa3]" />
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜序列号/名称/房号"
                className="h-[34px] w-44 rounded-[9px] border border-[#dce4ec] bg-white pl-8 pr-2.5 text-[12px] outline-none focus:border-[#245ce5]"
              />
            </div>
            {deviceTypeTab !== 'SMART_LOCK' && deviceTypeTab !== 'GATEWAY_COLLECTOR' && (
              <MwSelect size="sm" value={relayFilter} onChange={(e) => setRelayFilter(e.target.value)} aria-label="筛选通断状态">
                <option value="">全部通断状态</option>
                <option value="1">已合闸通电/通水</option>
                <option value="0">已拉闸断电/断水</option>
              </MwSelect>
            )}
            <label className="inline-flex h-[34px] cursor-pointer items-center gap-1.5 rounded-[9px] border border-[#f3c9cb] bg-[#fff6f5] px-2.5 text-[12px] font-medium text-[#a43e42]">
              <input type="checkbox" checked={abnormalOnly} onChange={(e) => setAbnormalOnly(e.target.checked)} />
              <AlertTriangle className="h-3.5 w-3.5" />
              仅异常 ({(summary?.abnormalByType.lock ?? 0) + (summary?.abnormalByType.electricity ?? 0) + (summary?.abnormalByType.water ?? 0)})
            </label>
            <button type="button" onClick={() => { setModalError(null); setVendorModalOpen(true); }} className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium">
              <Cpu className="h-3.5 w-3.5 text-[#245ce5]" /> 厂商账号
            </button>
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setEnforceResult(null);
                setEnforceModalOpen(true);
              }}
              className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-[#9a5b10]" /> 风控巡检
            </button>
            <button type="button" onClick={() => { setModalError(null); setRulesModalOpen(true); }} className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium">
              <Settings2 className="h-3.5 w-3.5 text-[#245ce5]" /> 水电规则
            </button>
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setBatchBindOpen(true);
              }}
              className="mw-btn-secondary inline-flex h-[34px] items-center gap-1 px-2.5 text-[12px] font-medium"
            >
              <Layers className="h-3.5 w-3.5 text-[#245ce5]" /> 批量绑表
            </button>
            <button type="button" onClick={() => { setModalError(null); setBindModalOpen(true); }} className="mw-btn-primary inline-flex h-[34px] items-center gap-1 px-3 text-[12px] font-medium">
              <Plus className="h-3.5 w-3.5" /> 绑定设备
            </button>
          </div>
        </div>

        {/* Compact Single-Row Device Status Strip */}
        <div className="mw-qft-statusbar text-[12px] tabular-nums">
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full bg-white px-3 py-1 font-medium text-[#191b2e]">当前品类：{summary?.total ?? 0} 台</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#edf8f2] px-3 py-1 font-medium text-[#216c54]">
              <Wifi className="h-3.5 w-3.5" /> 联网在线 {summary?.onlineTotal ?? 0}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fff6f5] px-3 py-1 font-medium text-[#a43e42]">
              <WifiOff className="h-3.5 w-3.5" /> 离线失联 {summary?.offlineTotal ?? 0}
            </span>
            <span className="rounded-full bg-white px-3 py-1 text-[#4f5368]">
              通断：{summary?.onTotal ?? 0} 合 / {summary?.offTotal ?? 0} 断
            </span>
            <span className="rounded-full bg-white px-3 py-1 text-[#4f5368]">
              预付费 {summary?.prepaidTotal ?? 0} 台 · 低余量预警 {summary?.lowSurplusTotal ?? 0}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fef7ec] px-3 py-1 font-medium text-[#9a5b10]">
              <BatteryWarning className="h-3.5 w-3.5" /> 低电告警 {summary?.lowBatteryTotal ?? 0}
            </span>
          </div>
        </div>

        {errorMsg && <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">{errorMsg}</div>}
        {statusNotice && <div className="rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">{statusNotice}</div>}

        <div className="mw-card overflow-x-auto">
          <table className="w-full text-left text-[12px]">
            <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
              <tr>
                <th className="whitespace-nowrap px-2.5 py-2.5">设备编号 / 品牌与模式</th>
                <th className="whitespace-nowrap px-2.5 py-2.5">绑定房源 / 管家</th>
                <th className="whitespace-nowrap px-2.5 py-2.5">联网状态 / 异常排查</th>
                <th className="whitespace-nowrap px-2.5 py-2.5">电量 / 通断与计费参数</th>
                <th className="whitespace-nowrap px-2.5 py-2.5">远程控制与运维</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f3f6fa]">
              {(!devices || devices.length === 0) && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[#8b8fa3]">
                    当前筛选条件下暂无已绑定设备，可点击右上角「绑定设备」或「批量绑表」添加
                  </td>
                </tr>
              )}
              {devices?.map((d) => (
                <tr key={d.id} className="hover:bg-[#f8fbff]">
                  <td className="whitespace-nowrap px-2.5 py-2.5">
                    <div className="font-mono font-semibold text-[#191b2e]">{d.deviceSerialNo}</div>
                    <div className="text-[11px] text-[#647189]">
                      {d.brandName} · {d.deviceName || IOT_DEVICE_TYPE_LABELS[d.deviceType]}
                    </div>
                  </td>
                  <td className="max-w-[165px] px-2.5 py-2.5">
                    <div className="font-medium text-[#191b2e]">{d.roomLabel}</div>
                    <div className="text-[11px] text-[#8b8fa3]">管家：{d.butlerName || '未指派'}</div>
                  </td>
                  <td className="px-2.5 py-2.5">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${d.onlineState === 1 ? 'bg-[#edf8f2] text-[#216c54]' : 'bg-[#fff6f5] text-[#a43e42]'}`}>
                      {d.onlineState === 1 ? '在线正常' : '离线失联'}
                    </span>
                    {d.abnormalMessage && (
                      <div className="mt-1 max-w-[175px] text-[11px] leading-snug text-[#a43e42]">{d.abnormalMessage}</div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 font-mono">
                    {d.deviceType === 'SMART_LOCK' ? (
                      <span className={d.lowBatteryFlag ? 'font-semibold text-[#a43e42]' : 'text-[#191b2e]'}>
                        电量 {d.batteryPct ?? '--'}%
                      </span>
                    ) : (
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className={`rounded px-1.5 py-0.5 text-[11px] ${d.relayState === 1 ? 'bg-[#edf8f2] text-[#216c54]' : 'bg-[#fff6f5] text-[#a43e42]'}`}>
                            {d.relayState === 1 ? '供电/供水通' : '已拉闸断开'}
                          </span>
                          <span className="rounded bg-[#f2f5fb] px-1.5 py-0.5 text-[10.5px] text-[#526077]">
                            {d.payModel === 'POSTPAID' ? '后付费' : '预付费'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#4f5368]">
                          余 {d.surplusQuantity ?? '0.00'} · 未结 {d.unpaidQuantity ?? '0.00'} · 单价 ¥{d.unitPrice ?? '—'}
                        </div>
                      </div>
                    )}
                  </td>
                  <td className="px-2.5 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      {d.deviceType === 'SMART_LOCK' ? (
                        <>
                          <button type="button" onClick={() => void runCommand(d, 'UNLOCK')} className="mw-btn-primary inline-flex items-center gap-1 whitespace-nowrap px-1.5 py-1 text-[11px]">
                            <Unlock className="h-3 w-3" /> 远程开锁
                          </button>
                          <button type="button" onClick={() => { setModalError(null); setPwdDrawerDev(d); }} className="mw-btn-secondary inline-flex items-center gap-1 whitespace-nowrap px-1.5 py-1 text-[11px]">
                            <KeyRound className="h-3 w-3" /> 密码授权
                          </button>
                        </>
                      ) : d.deviceType !== 'GATEWAY_COLLECTOR' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void runCommand(d, d.relayState === 1 ? 'POWER_OFF' : 'POWER_ON')}
                            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-[8px] border px-1.5 py-1 text-[11px] ${
                              d.relayState === 1 ? 'border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]' : 'border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]'
                            }`}
                          >
                            <Power className="h-3 w-3" /> {d.relayState === 1 ? '远程拉闸' : '远程合闸'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null);
                              setRechargeDev(d);
                              setRechargeForm({ amountYuan: '', quantityDelta: '', generateBill: true, remark: '' });
                            }}
                            className="mw-btn-primary inline-flex items-center gap-1 whitespace-nowrap px-1.5 py-1 text-[11px]"
                          >
                            <Zap className="h-3 w-3" /> 购电充值
                          </button>
                          <button
                            type="button"
                            onClick={() => setRecordsDrawerDev(d)}
                            className="mw-btn-secondary inline-flex items-center gap-1 whitespace-nowrap px-1.5 py-1 text-[11px]"
                          >
                            <History className="h-3 w-3" /> 表计日志
                          </button>
                        </>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => openEditDevice(d)}
                        className="mw-btn-secondary inline-flex items-center gap-1 whitespace-nowrap px-1.5 py-1 text-[11px]"
                      >
                        <Sliders className="h-3 w-3" /> 参数设置
                      </button>
                      {d.abnormalCode && (
                        <button type="button" onClick={() => void runCommand(d, 'CLEAR_ABNORMAL')} className="mw-btn-secondary whitespace-nowrap px-1.5 py-1 text-[11px]">
                          消警恢复
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setModalError(null);
                          setUnbindTarget(d);
                        }}
                        title="解绑设备"
                        className="inline-flex items-center gap-0.5 whitespace-nowrap rounded-[8px] border border-[#dce4ec] bg-white px-1.5 py-1 text-[11px] text-[#647189] hover:border-[#f3c9cb] hover:text-[#a43e42]"
                      >
                        <Trash2 className="h-3 w-3" /> 解绑
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mw-qft-footer rounded-t-none border-x-0 border-b-0">
            <div className="tabular-nums">当前列表 <strong className="font-semibold text-[#191b2e]">{devices?.length ?? 0}</strong> 台设备</div>
            <div className="flex items-center gap-3 tabular-nums">
              <span className="text-[#216c54]">在线 {summary?.onlineTotal ?? 0}</span>
              <span className="text-[#a43e42]">离线 {summary?.offlineTotal ?? 0}</span>
              <span className="text-[#9a5b10]">异常 {(summary?.abnormalByType.lock ?? 0) + (summary?.abnormalByType.electricity ?? 0) + (summary?.abnormalByType.water ?? 0)}</span>
            </div>
          </div>
        </div>

        {/* Lock Password Drawer */}
        {pwdDrawerDev && (
          <div className="fixed inset-0 z-40 flex justify-end bg-[#191b2e]/20 backdrop-blur-[1px]">
            <div className="flex h-full w-full max-w-md flex-col border-l border-[#dce4ec] bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#dce4ec] px-5 py-4">
                <div>
                  <h3 className="text-[16px] font-semibold text-[#191b2e]">门锁密码与租期联动授权</h3>
                  <div className="text-[12px] text-[#647189]">{pwdDrawerDev.deviceSerialNo} · {pwdDrawerDev.roomLabel}</div>
                </div>
                <button type="button" onClick={() => setPwdDrawerDev(null)} className="rounded p-1 text-[#8b8fa3]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 space-y-4 overflow-y-auto p-5 text-[12px]">
                {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[#a43e42]">{modalError}</div>}
                <form onSubmit={(e) => void handleIssuePassword(e)} className="space-y-2.5 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-3.5">
                  <div className="font-semibold text-[#191b2e]">下发新开锁密码 (AES 加密存储)</div>
                  <div className="grid grid-cols-2 gap-2">
                    <input required placeholder="持有人姓名" value={pwdForm.holderName} onChange={(e) => setPwdForm({ ...pwdForm, holderName: e.target.value })} className="h-[34px] rounded border border-[#dce4ec] bg-white px-2" />
                    <input required placeholder="6位数字密码" value={pwdForm.passcodePlain} onChange={(e) => setPwdForm({ ...pwdForm, passcodePlain: e.target.value })} className="h-[34px] rounded border border-[#dce4ec] bg-white px-2 font-mono" />
                  </div>
                  <button type="submit" className="mw-btn-primary w-full py-1.5 text-[12px] font-medium">立即下发平台密码 (7天有效)</button>
                </form>

                <div className="space-y-2">
                  {passwords?.map((p) => (
                    <div key={p.id} className="flex items-center justify-between rounded-[10px] border border-[#dce4ec] p-3">
                      <div>
                        <div className="font-semibold text-[#191b2e]">{p.holderName}</div>
                        <div className="mt-0.5 text-[11px] text-[#8b8fa3]">
                          {p.passwordType === 1 ? '租客密码' : p.passwordType === 2 ? '管家长期密码' : '临时访客'} · 有效期至 {p.validEndAt.slice(0, 10)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleToggleFreeze(p.id)}
                        className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
                          p.status === 'FROZEN' ? 'bg-[#fff6f5] text-[#a43e42]' : 'bg-[#edf8f2] text-[#216c54]'
                        }`}
                      >
                        <Lock className="h-3 w-3" />
                        {p.status === 'FROZEN' ? '已冻结(点击解冻)' : '生效中(点击冻结)'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Meter Records Drawer */}
        {recordsDrawerDev && (
          <div className="fixed inset-0 z-40 flex justify-end bg-[#191b2e]/20 backdrop-blur-[1px]">
            <div className="flex h-full w-full max-w-md flex-col border-l border-[#dce4ec] bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#dce4ec] px-5 py-4">
                <div>
                  <h3 className="text-[16px] font-semibold text-[#191b2e]">水电表充值与抄表日志</h3>
                  <div className="text-[12px] text-[#647189]">{recordsDrawerDev.deviceSerialNo} · {recordsDrawerDev.roomLabel}</div>
                </div>
                <button type="button" onClick={() => setRecordsDrawerDev(null)} className="rounded p-1 text-[#8b8fa3]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 space-y-2.5 overflow-y-auto p-5 text-[12px]">
                {meterRecords?.map((rec) => (
                  <div key={rec.id} className="rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-3">
                    <div className="flex items-center justify-between font-semibold text-[#191b2e]">
                      <span>{IOT_METER_EVENT_LABELS[rec.eventType] || rec.eventType}</span>
                      <span className="font-mono text-[#245ce5]">{rec.amountYuan ? `¥${rec.amountYuan}` : ''}</span>
                    </div>
                    <div className="mt-1 flex justify-between font-mono text-[11px] text-[#4f5368]">
                      <span>变动量：{rec.quantityDelta ?? '-'} · 余量：{rec.readingAfter ?? '-'}</span>
                      <span>{rec.operatorName || '系统'}</span>
                    </div>
                    {rec.remark && <div className="mt-1 text-[11px] text-[#647189]">{rec.remark}</div>}
                    <div className="mt-1 font-mono text-[10.5px] text-[#8b8fa3]">{rec.createdAt.slice(0, 19).replace('T', ' ')}</div>
                  </div>
                ))}
                {meterRecords && meterRecords.length === 0 && (
                  <div className="py-10 text-center text-[#8b8fa3]">暂无水电表计操作日志</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Device Edit Params Modal */}
        {editDev && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleSaveEditDevice(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl text-[12px]">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">配置设备参数 — {editDev.deviceSerialNo}</h3>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[#a43e42]">{modalError}</div>}
              <div>
                <label className="mb-1 block text-[#647189]">设备名称</label>
                <input value={editForm.deviceName} onChange={(e) => setEditForm({ ...editForm, deviceName: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2.5" />
              </div>
              <div>
                <label className="mb-1 block text-[#647189]">关联房源 (换房重绑)</label>
                <MwSelect size="md" value={editForm.roomId} onChange={(e) => setEditForm({ ...editForm, roomId: e.target.value })} className="w-full">
                  <option value="">暂不绑定具体房间</option>
                  {rooms?.map((r) => (
                    <option key={r.id} value={r.id}>{r.houseCode} · {r.roomNumber}</option>
                  ))}
                </MwSelect>
              </div>
              {editDev.deviceType !== 'SMART_LOCK' && editDev.deviceType !== 'GATEWAY_COLLECTOR' && (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[#647189]">付费模式</label>
                    <MwSelect size="md" value={editForm.payModel} onChange={(e) => setEditForm({ ...editForm, payModel: e.target.value as 'PREPAID' | 'POSTPAID' })} className="w-full">
                      <option value="PREPAID">预付费</option>
                      <option value="POSTPAID">后付费</option>
                    </MwSelect>
                  </div>
                  <div>
                    <label className="mb-1 block text-[#647189]">单价 (元)</label>
                    <input value={editForm.unitPrice} onChange={(e) => setEditForm({ ...editForm, unitPrice: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono" />
                  </div>
                  <div>
                    <label className="mb-1 block text-[#647189]">未结电量/水</label>
                    <input value={editForm.unpaidQuantity} onChange={(e) => setEditForm({ ...editForm, unpaidQuantity: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono" />
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditDev(null)} className="mw-btn-secondary px-3.5 py-2">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2">保存设置</button>
              </div>
            </form>
          </div>
        )}

        {/* Recharge With Optional Finance Bill Modal */}
        {rechargeDev && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleSubmitRecharge(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl text-[12px]">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">水电表充值购电 — {rechargeDev.deviceSerialNo}</h3>
              <p className="text-[#647189]">{rechargeDev.roomLabel} · 当前单价 ¥{rechargeDev.unitPrice || '0.8000'}</p>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[#a43e42]">{modalError}</div>}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[#647189]">充值金额 (元)</label>
                  <input placeholder="如 100.00" value={rechargeForm.amountYuan} onChange={(e) => setRechargeForm({ ...rechargeForm, amountYuan: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono" />
                </div>
                <div>
                  <label className="mb-1 block text-[#647189]">或指定度数 (度/吨)</label>
                  <input placeholder="留空按单价自动换算" value={rechargeForm.quantityDelta} onChange={(e) => setRechargeForm({ ...rechargeForm, quantityDelta: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2 font-mono" />
                </div>
              </div>
              <input placeholder="备注说明（选填）" value={rechargeForm.remark} onChange={(e) => setRechargeForm({ ...rechargeForm, remark: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2.5" />
              <label className="flex items-center gap-2 rounded-[10px] border border-[#dce4ec] bg-[#f8fbff] p-2.5">
                <input type="checkbox" checked={rechargeForm.generateBill} onChange={(e) => setRechargeForm({ ...rechargeForm, generateBill: e.target.checked })} />
                同步向该房间租客生成「智能表充值」应收账单
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRechargeDev(null)} className="mw-btn-secondary px-3.5 py-2">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2">确认充值</button>
              </div>
            </form>
          </div>
        )}

        {/* Batch Bind Modal */}
        {batchBindOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleBatchBind(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl text-[12px]">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">批量绑定智能水电表 / 门锁</h3>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[#a43e42]">{modalError}</div>}
              <MwSelect size="md" value={batchForm.vendorAccountId || vendorAccounts?.[0]?.id || ''} onChange={(e) => setBatchForm({ ...batchForm, vendorAccountId: e.target.value })} className="w-full">
                {vendorAccounts?.map((v) => <option key={v.id} value={v.id}>{v.brandName} · {v.accountAlias}</option>)}
              </MwSelect>
              <div className="grid grid-cols-3 gap-2">
                <MwSelect size="md" value={batchForm.deviceType} onChange={(e) => setBatchForm({ ...batchForm, deviceType: e.target.value as typeof batchForm.deviceType })}>
                  <option value="ELECTRICITY_METER">智能电表</option>
                  <option value="COLD_WATER_METER">冷水表</option>
                  <option value="HOT_WATER_METER">热水表</option>
                  <option value="SMART_LOCK">智能门锁</option>
                </MwSelect>
                <MwSelect size="md" value={batchForm.payModel} onChange={(e) => setBatchForm({ ...batchForm, payModel: e.target.value as 'PREPAID' | 'POSTPAID' })}>
                  <option value="PREPAID">预付费</option>
                  <option value="POSTPAID">后付费</option>
                </MwSelect>
                <input value={batchForm.unitPrice} onChange={(e) => setBatchForm({ ...batchForm, unitPrice: e.target.value })} placeholder="单价" className="h-[36px] rounded border border-[#dce4ec] px-2 font-mono" />
              </div>
              <textarea
                required
                rows={4}
                placeholder={'每行一台设备，格式：设备序列号[,设备别名]\n例：\nELEC-BATCH-101,101室智能电表\nELEC-BATCH-102,102室智能电表'}
                value={batchForm.linesText}
                onChange={(e) => setBatchForm({ ...batchForm, linesText: e.target.value })}
                className="w-full rounded border border-[#dce4ec] p-2.5 font-mono"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setBatchBindOpen(false)} className="mw-btn-secondary px-3.5 py-2">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2">执行批量绑表</button>
              </div>
            </form>
          </div>
        )}

        {/* Utility Linkage Rules Modal */}
        {rulesModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <div className="w-full max-w-xl space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-semibold text-[#191b2e]">智能电表 / 水表计费与跨设备断电规则</h3>
                <button type="button" onClick={() => setRulesModalOpen(false)} className="rounded p-1 text-[#8b8fa3]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{modalError}</div>}
              <div className="space-y-3 text-[12px]">
                {utilityRules?.map((r) => (
                  <div key={r.id} className="space-y-2 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[14px] font-semibold text-[#191b2e]">{IOT_DEVICE_TYPE_LABELS[r.utilityType]}</span>
                      <span className="font-mono text-[#245ce5]">
                        基础 ¥{r.basePrice} + 附加 ¥{r.surchargePrice} {r.hotWaterPrice ? `· 热水 ¥${r.hotWaterPrice}` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-3 pt-1">
                      <label className="inline-flex items-center gap-1.5">
                        <input type="checkbox" checked={r.billOverduePowerOff} onChange={(e) => void handleSaveRuleToggle(r, { billOverduePowerOff: e.target.checked })} />
                        账单逾期 ({r.billOverdueDays}天) 自动断电
                      </label>
                      <label className="inline-flex items-center gap-1.5">
                        <input type="checkbox" checked={r.lowPowerProtectionEnabled} onChange={(e) => void handleSaveRuleToggle(r, { lowPowerProtectionEnabled: e.target.checked })} />
                        夜间保电不拉闸 ({r.protectionStartHour}:00 - {r.protectionEndHour}:00)
                      </label>
                      {r.utilityType === 'COLD_WATER_METER' && (
                        <label className="inline-flex items-center gap-1.5 font-semibold text-[#9a5b10]">
                          <input type="checkbox" checked={r.controlElectricOnWaterDebt} onChange={(e) => void handleSaveRuleToggle(r, { controlElectricOnWaterDebt: e.target.checked })} />
                          欠水费跨设备联动电表断电
                        </label>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Vendor Account & Catalog Modal */}
        {vendorModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <div className="w-full max-w-lg space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-semibold text-[#191b2e]">32 家智能硬件开放平台与企业授权账号</h3>
                <button type="button" onClick={() => setVendorModalOpen(false)} className="rounded p-1 text-[#8b8fa3]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{modalError}</div>}
              <form onSubmit={(e) => void handleCreateVendor(e)} className="flex gap-2 text-[12px]">
                <MwSelect size="md" value={vendorForm.brandNo} onChange={(e) => setVendorForm({ ...vendorForm, brandNo: e.target.value })} className="min-w-[144px]">
                  {brands?.map((b) => <option key={b.brandNo} value={b.brandNo}>{b.brandNo} · {b.brandName}</option>)}
                </MwSelect>
                <input required placeholder="授权账号别名" value={vendorForm.accountAlias} onChange={(e) => setVendorForm({ ...vendorForm, accountAlias: e.target.value })} className="h-[36px] flex-1 rounded border border-[#dce4ec] px-2" />
                <button type="submit" className="mw-btn-primary px-3 text-[12px]">新增绑定</button>
              </form>
              <div className="max-h-56 space-y-2 overflow-y-auto text-[12px]">
                {vendorAccounts?.map((v) => (
                  <div key={v.id} className="flex items-center justify-between rounded-lg border border-[#dce4ec] bg-[#f8fbff] p-2.5">
                    <div>
                      <div className="font-semibold text-[#191b2e]">{v.brandName} · {v.accountAlias}</div>
                      <div className="text-[11px] text-[#8b8fa3]">BrandNo: {v.brandNo}</div>
                    </div>
                    <span className="rounded-full bg-[#edf8f2] px-2 py-0.5 text-[11px] text-[#216c54]">{v.authStatus}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Bind Single Device Modal */}
        {bindModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleBindDevice(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
              <h3 className="text-[16px] font-semibold text-[#191b2e]">绑定新智能设备 ({IOT_DEVICE_TYPE_LABELS[deviceTypeTab]})</h3>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{modalError}</div>}
              <MwSelect size="md" value={devForm.vendorAccountId || vendorAccounts?.[0]?.id || ''} onChange={(e) => setDevForm({ ...devForm, vendorAccountId: e.target.value })} className="w-full">
                {vendorAccounts?.map((v) => <option key={v.id} value={v.id}>{v.brandName} · {v.accountAlias}</option>)}
              </MwSelect>
              <MwSelect size="md" value={devForm.roomId || rooms?.[0]?.id || ''} onChange={(e) => setDevForm({ ...devForm, roomId: e.target.value })} className="w-full">
                {rooms?.map((r) => <option key={r.id} value={r.id}>{r.houseCode} · {r.roomNumber}</option>)}
              </MwSelect>
              <input required placeholder="设备序列号 (如 ELEC-2026-001)" value={devForm.deviceSerialNo} onChange={(e) => setDevForm({ ...devForm, deviceSerialNo: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2.5 font-mono text-[12px]" />
              <input placeholder="设备名称（选填）" value={devForm.deviceName} onChange={(e) => setDevForm({ ...devForm, deviceName: e.target.value })} className="h-[36px] w-full rounded border border-[#dce4ec] px-2.5 text-[12px]" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setBindModalOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
                <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px]">确认绑定</button>
              </div>
            </form>
          </div>
        )}

        {/* Utility Enforcement Inspection Modal */}
        {enforceModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form onSubmit={(e) => void handleRunEnforce(e)} className="w-full max-w-2xl space-y-4 rounded-[20px] bg-white p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-[16px] font-semibold text-[#191b2e]">欠费与以电控水自动拉闸风控巡检引擎</h3>
                  <p className="text-[12px] text-[#647189]">
                    联合检查「以电控水欠水费」「逾期账单天数」「合同到期断电」三类触发条件，并严格校验夜间保电时段窗口
                  </p>
                </div>
                <button type="button" onClick={() => setEnforceModalOpen(false)} className="rounded p-1 text-[#8b8fa3]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {modalError && <div className="rounded-lg border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{modalError}</div>}

              <div className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[#dce4ec] bg-[#f8fbff] p-3.5 text-[12px]">
                <label className="flex items-center gap-2">
                  <span>巡检模拟时段 (0–23点)</span>
                  <MwSelect size="sm" value={enforceHour} onChange={(e) => setEnforceHour(e.target.value)} className="min-w-[180px]">
                    {[9, 10, 14, 16, 18, 22, 2].map((h) => (
                      <option key={h} value={String(h)}>{h}:00 {h >= 18 || h < 9 ? '(夜间保电时段)' : '(日间可执行时段)'}</option>
                    ))}
                  </MwSelect>
                </label>
                <label className="inline-flex items-center gap-1.5 font-medium text-[#191b2e]">
                  <input type="checkbox" checked={enforceDryRun} onChange={(e) => setEnforceDryRun(e.target.checked)} />
                  仅试算预演 (Dry-Run，不实际拉闸)
                </label>
                <button type="submit" className="mw-btn-primary ml-auto px-4 py-1.5 text-[12px] font-medium">
                  {enforceDryRun ? '运行风控预演' : '立即执行断电巡检'}
                </button>
              </div>

              {enforceResult && (
                <div className="space-y-3 text-[12px]">
                  <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-[#dce4ec] bg-white px-3.5 py-2.5">
                    <span>模拟时间：<b>{enforceResult.currentHour}:00</b></span>
                    <span>保电窗口：<b>{enforceResult.protectionWindowLabel}</b></span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${enforceResult.inProtectionWindow ? 'bg-[#edf8f2] text-[#216c54]' : 'bg-[#fef7ec] text-[#9a5b10]'}`}>
                      {enforceResult.inProtectionWindow ? '保电窗口生效中（暂缓断电）' : '非保电窗口（允许联动拉闸）'}
                    </span>
                    <span className="ml-auto font-mono">命中 {enforceResult.triggeredCount} · 执行 {enforceResult.executedCount} · 暂缓 {enforceResult.skippedCount}</span>
                  </div>
                  <div className="max-h-56 overflow-y-auto rounded-[10px] border border-[#dce4ec]">
                    {enforceResult.actions.length === 0 ? (
                      <div className="p-5 text-center text-[#8b8fa3]">当前供电电表均未命中欠费、以电控水或到期断电条件</div>
                    ) : (
                      <table className="w-full text-left text-[12px]">
                        <thead className="border-b border-[#dce4ec] bg-[#f8fbff] text-[#596b7d]">
                          <tr>
                            <th className="px-3 py-2">电表 / 房源</th>
                            <th className="px-3 py-2">触发策略</th>
                            <th className="px-3 py-2">处置结果</th>
                            <th className="px-3 py-2">说明</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#f3f6fa]">
                          {enforceResult.actions.map((a) => (
                            <tr key={`${a.deviceSerialNo}-${a.trigger}`}>
                              <td className="px-3 py-2 font-mono">{a.deviceSerialNo}<div className="font-sans text-[11px] text-[#8b8fa3]">{a.roomLabel}</div></td>
                              <td className="px-3 py-2 font-medium text-[#9a5b10]">{a.trigger}</td>
                              <td className="px-3 py-2">
                                <span className={`rounded px-2 py-0.5 text-[11px] font-medium ${a.outcome === 'SKIPPED_NIGHT_PROTECTION' ? 'bg-[#edf8f2] text-[#216c54]' : 'bg-[#fff6f5] text-[#a43e42]'}`}>
                                  {a.outcome === 'SKIPPED_NIGHT_PROTECTION' ? '保电暂缓' : a.outcome === 'WOULD_POWER_OFF' ? '拟联动拉闸' : '已自动拉闸'}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-[11px] text-[#4f5368]">{a.reason}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              )}
            </form>
          </div>
        )}

        <MwConfirmDialog
          open={Boolean(unbindTarget)}
          title="确认解绑智能设备"
          description={`解除绑定「${unbindTarget?.deviceSerialNo ?? ''}」后，该房间门锁密码自动联动与水电拉合闸同步将停止，确认继续？`}
          confirmText="确认解绑"
          loading={unbinding}
          error={modalError}
          onConfirm={() => void handleConfirmUnbind()}
          onCancel={() => {
            if (!unbinding) {
              setModalError(null);
              setUnbindTarget(null);
            }
          }}
        />
      </div>
    </AppShell>
  );
}
