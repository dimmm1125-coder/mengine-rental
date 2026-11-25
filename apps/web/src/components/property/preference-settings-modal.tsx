'use client';

import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, SlidersHorizontal, X } from 'lucide-react';
import { MwSelect } from '@/components/mw-select';
import { apiRequest } from '@/lib/api';

export interface PreferenceTopicConfig {
  houseCodePrefix: string;
  defaultPayMethod: string;
  burnHouseWarnDays: number;
  vacantAlertDays: number;
  earnestHoldDays: number;
  earnestAutoDeduct: boolean;
  preSignAudit: boolean;
  afterSignAudit: boolean;
  billPreGenerateDays: number;
  billGraceDays: number;
  pricingMode: 'FIXED' | 'TIERED';
  floorPriceGuardEnabled: boolean;
  leaseTermMinMonths: number;
  leaseTermMaxMonths: number;
  checkoutAutoClean: boolean;
  checkoutPostAudit: boolean;
  defaultPenaltyPct: number;
  iotAutoGrantLockPwd: boolean;
  iotArrearsPowerOffDays: number;
  realNameTenantRequired: boolean;
  realNameLandlordRequired: boolean;
  smsAutoRemindRent: boolean;
  wegAutoReadDaily: boolean;
  requiredContractIdCard: boolean;
  deliveryRequiredOnCheckout: boolean;
  entrustDefaultFeeRatePct: number;
  coreMaskPhone: boolean;
  defaultFrozenCols: number;
  defaultRowDensity: 'COMPACT' | 'DEFAULT' | 'RELAXED';
}

const DEFAULT_PREF_CONFIG: PreferenceTopicConfig = {
  houseCodePrefix: 'FY-',
  defaultPayMethod: 'monthly',
  burnHouseWarnDays: 15,
  vacantAlertDays: 7,
  earnestHoldDays: 7,
  earnestAutoDeduct: true,
  preSignAudit: false,
  afterSignAudit: true,
  billPreGenerateDays: 7,
  billGraceDays: 3,
  pricingMode: 'FIXED',
  floorPriceGuardEnabled: true,
  leaseTermMinMonths: 1,
  leaseTermMaxMonths: 36,
  checkoutAutoClean: true,
  checkoutPostAudit: true,
  defaultPenaltyPct: 100,
  iotAutoGrantLockPwd: true,
  iotArrearsPowerOffDays: 3,
  realNameTenantRequired: true,
  realNameLandlordRequired: true,
  smsAutoRemindRent: true,
  wegAutoReadDaily: true,
  requiredContractIdCard: true,
  deliveryRequiredOnCheckout: true,
  entrustDefaultFeeRatePct: 10,
  coreMaskPhone: true,
  defaultFrozenCols: 2,
  defaultRowDensity: 'DEFAULT',
};

const QFT_15_TOPICS: Array<{ key: string; title: string }> = [
  { key: 'code_rule', title: '编号设置' },
  { key: 'default_rule', title: '默认设置' },
  { key: 'bill_rule', title: '账单设置' },
  { key: 'price_deposit', title: '定价/定金模式' },
  { key: 'lease_term', title: '租赁期限设置' },
  { key: 'checkout_rule', title: '退房设置' },
  { key: 'smart_iot', title: '智能设备' },
  { key: 'realname_verify', title: '身份实名认证' },
  { key: 'sms_rule', title: '短信设置' },
  { key: 'weg_rule', title: '水电管理设置' },
  { key: 'required_fields', title: '必填项设置' },
  { key: 'delivery_rule', title: '交割单设置' },
  { key: 'entrust_rule', title: '轻托设置' },
  { key: 'core_fields', title: '核心字段设置' },
  { key: 'audit_logs', title: '操作记录' },
];

export function PreferenceSettingsModal({
  open,
  companyId,
  onClose,
  onApplied,
}: {
  open: boolean;
  companyId?: string;
  onClose: () => void;
  onApplied?: (cfg: PreferenceTopicConfig) => void;
}) {
  const queryClient = useQueryClient();
  const [activeTopic, setActiveTopic] = useState(QFT_15_TOPICS[0].key);
  const [form, setForm] = useState<PreferenceTopicConfig>(DEFAULT_PREF_CONFIG);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: effRules } = useQuery({
    queryKey: ['qft-pref-rules', companyId],
    enabled: Boolean(open && companyId),
    queryFn: async () =>
      (
        await apiRequest<Array<{ ruleKey: string; effectiveValue: Record<string, unknown> }>>(
          '/api/v1/rules/effective?ruleDomain=RENTAL_DEFAULT',
        )
      ).data,
  });

  useEffect(() => {
    const found = effRules?.find((r) => r.ruleKey === 'qft_lease_preferences');
    if (found?.effectiveValue) {
      setForm({ ...DEFAULT_PREF_CONFIG, ...(found.effectiveValue as Partial<PreferenceTopicConfig>) });
    }
  }, [effRules]);

  if (!open) return null;

  const handleSave = async () => {
    if (!companyId) return;
    setSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      await apiRequest(`/api/v1/rules/COMPANY/${companyId}`, {
        method: 'PUT',
        body: {
          ruleDomain: 'RENTAL_DEFAULT',
          ruleKey: 'qft_lease_preferences',
          rulePayload: form,
        },
      });
      await queryClient.invalidateQueries({ queryKey: ['qft-pref-rules'] });
      onApplied?.(form);
      setNotice('已保存偏好设置（RENTAL_DEFAULT / qft_lease_preferences）');
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
      <div className="flex h-[82vh] max-h-[680px] w-full max-w-4xl flex-col overflow-hidden rounded-[14px] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#e2e8f0] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#245ce5]" />
            <h3 className="text-[15px] font-semibold text-[#191b2e]">偏好设置（15 项业态核心配置）</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#647189] hover:bg-[#f2f5fb]"
            aria-label="关闭偏好设置"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* Left 15-Topic Menu */}
          <div className="w-48 shrink-0 overflow-y-auto border-r border-[#e2e8f0] bg-[#f8fafc] py-2">
            {QFT_15_TOPICS.map((t) => {
              const active = activeTopic === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveTopic(t.key)}
                  className={`flex w-full items-center border-l-2 px-4 py-2.5 text-left text-[12.5px] transition ${
                    active
                      ? 'border-[#245ce5] bg-white font-semibold text-[#245ce5]'
                      : 'border-transparent text-[#4f5368] hover:bg-white/70 hover:text-[#191b2e]'
                  }`}
                >
                  {t.title}
                </button>
              );
            })}
          </div>

          {/* Right Config Panel */}
          <div className="flex-1 overflow-y-auto p-5 text-[12.5px]">
            {errorMsg && (
              <div className="mb-3 rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">
                {errorMsg}
              </div>
            )}
            {notice && (
              <div className="mb-3 flex items-center gap-1.5 rounded-[8px] border border-[#bfe5d2] bg-[#edf8f2] px-3 py-2 text-[12px] text-[#216c54]">
                <Check className="h-4 w-4" />
                <span>{notice}</span>
              </div>
            )}

            {activeTopic === 'code_rule' && (
              <div className="space-y-4">
                <h4 className="font-semibold text-[#191b2e]">编号设置</h4>
                <label className="block space-y-1">
                  <span className="text-[#526077]">新增房源自动前缀</span>
                  <input
                    type="text"
                    value={form.houseCodePrefix}
                    onChange={(e) => setForm({ ...form, houseCodePrefix: e.target.value })}
                    className="h-[34px] w-48 rounded-[6px] border border-[#dce4ec] px-2.5 font-mono"
                  />
                </label>
              </div>
            )}

            {activeTopic === 'default_rule' && (
              <div className="space-y-4">
                <h4 className="font-semibold text-[#191b2e]">默认设置</h4>
                <label className="block space-y-1">
                  <span className="text-[#526077]">新签租客默认付款方式</span>
                  <MwSelect
                    size="sm"
                    value={form.defaultPayMethod}
                    onChange={(e) => setForm({ ...form, defaultPayMethod: e.target.value })}
                    className="w-52"
                  >
                    <option value="monthly">押一付一</option>
                    <option value="quarterly">押一付三</option>
                    <option value="half_yearly">押一付六</option>
                    <option value="yearly">年付</option>
                  </MwSelect>
                </label>
                <div className="grid grid-cols-2 gap-4">
                  <label className="block space-y-1">
                    <span className="text-[#526077]">常规空置提示天数</span>
                    <input
                      type="number"
                      min={1}
                      value={form.vacantAlertDays}
                      onChange={(e) => setForm({ ...form, vacantAlertDays: Number(e.target.value || 7) })}
                      className="h-[34px] w-full rounded-[6px] border border-[#dce4ec] px-2.5 font-mono"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[#526077]">烧房超期红警天数</span>
                    <input
                      type="number"
                      min={1}
                      value={form.burnHouseWarnDays}
                      onChange={(e) => setForm({ ...form, burnHouseWarnDays: Number(e.target.value || 15) })}
                      className="h-[34px] w-full rounded-[6px] border border-[#dce4ec] px-2.5 font-mono"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <label className="space-y-1">
                    <span className="text-[#526077]">默认左侧冻结列数 (0~5)</span>
                    <MwSelect
                      size="sm"
                      value={String(form.defaultFrozenCols)}
                      onChange={(e) => setForm({ ...form, defaultFrozenCols: Number(e.target.value) })}
                      className="w-full"
                    >
                      {[0, 1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={String(n)}>
                          冻结 {n} 列
                        </option>
                      ))}
                    </MwSelect>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#526077]">默认表格行高</span>
                    <MwSelect
                      size="sm"
                      value={form.defaultRowDensity}
                      onChange={(e) =>
                        setForm({ ...form, defaultRowDensity: e.target.value as PreferenceTopicConfig['defaultRowDensity'] })
                      }
                      className="w-full"
                    >
                      <option value="COMPACT">小（紧凑）</option>
                      <option value="DEFAULT">中（标准）</option>
                      <option value="RELAXED">大（宽松）</option>
                    </MwSelect>
                  </label>
                </div>
              </div>
            )}

            {activeTopic === 'bill_rule' && (
              <div className="space-y-4">
                <h4 className="font-semibold text-[#191b2e]">账单设置</h4>
                <div className="grid grid-cols-2 gap-4">
                  <label className="space-y-1">
                    <span className="text-[#526077]">房租账单提前推送天数</span>
                    <input
                      type="number"
                      min={0}
                      value={form.billPreGenerateDays}
                      onChange={(e) => setForm({ ...form, billPreGenerateDays: Number(e.target.value || 7) })}
                      className="h-[34px] w-full rounded-[6px] border border-[#dce4ec] px-2.5 font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#526077]">滞纳金宽限天数</span>
                    <input
                      type="number"
                      min={0}
                      value={form.billGraceDays}
                      onChange={(e) => setForm({ ...form, billGraceDays: Number(e.target.value || 3) })}
                      className="h-[34px] w-full rounded-[6px] border border-[#dce4ec] px-2.5 font-mono"
                    />
                  </label>
                </div>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.preSignAudit}
                    onChange={(e) => setForm({ ...form, preSignAudit: e.target.checked })}
                  />
                  <span>启用签约前置审核（签前审批）</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.afterSignAudit}
                    onChange={(e) => setForm({ ...form, afterSignAudit: e.target.checked })}
                  />
                  <span>启用签约后置复核（签后审核）</span>
                </label>
              </div>
            )}

            {activeTopic === 'price_deposit' && (
              <div className="space-y-4">
                <h4 className="font-semibold text-[#191b2e]">定价 / 定金模式</h4>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.floorPriceGuardEnabled}
                    onChange={(e) => setForm({ ...form, floorPriceGuardEnabled: e.target.checked })}
                  />
                  <span>启用出房月租低于收房底价风险预警拦截</span>
                </label>
                <label className="block space-y-1">
                  <span className="text-[#526077]">下定房源最长锁房天数</span>
                  <input
                    type="number"
                    min={1}
                    value={form.earnestHoldDays}
                    onChange={(e) => setForm({ ...form, earnestHoldDays: Number(e.target.value || 7) })}
                    className="h-[34px] w-40 rounded-[6px] border border-[#dce4ec] px-2.5 font-mono"
                  />
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.earnestAutoDeduct}
                    onChange={(e) => setForm({ ...form, earnestAutoDeduct: e.target.checked })}
                  />
                  <span>定金转签约时自动冲抵首期账单</span>
                </label>
              </div>
            )}

            {activeTopic === 'lease_term' && (
              <div className="space-y-4">
                <h4 className="font-semibold text-[#191b2e]">租赁期限设置</h4>
                <div className="grid grid-cols-2 gap-4">
                  <label className="space-y-1">
                    <span className="text-[#526077]">允许最短签租月数</span>
                    <input
                      type="number"
                      min={1}
                      value={form.leaseTermMinMonths}
                      onChange={(e) => setForm({ ...form, leaseTermMinMonths: Number(e.target.value || 1) })}
                      className="h-[34px] w-full rounded-[6px] border border-[#dce4ec] px-2.5 font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#526077]">允许最长签租月数</span>
                    <input
                      type="number"
                      min={1}
                      value={form.leaseTermMaxMonths}
                      onChange={(e) => setForm({ ...form, leaseTermMaxMonths: Number(e.target.value || 36) })}
                      className="h-[34px] w-full rounded-[6px] border border-[#dce4ec] px-2.5 font-mono"
                    />
                  </label>
                </div>
              </div>
            )}

            {activeTopic === 'checkout_rule' && (
              <div className="space-y-4">
                <h4 className="font-semibold text-[#191b2e]">退房设置</h4>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.checkoutAutoClean}
                    onChange={(e) => setForm({ ...form, checkoutAutoClean: e.target.checked })}
                  />
                  <span>退房完成交割后自动标脏并触发退租保洁工单</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.checkoutPostAudit}
                    onChange={(e) => setForm({ ...form, checkoutPostAudit: e.target.checked })}
                  />
                  <span>退款类退租单须经财务退房后审确认打款</span>
                </label>
                <label className="block space-y-1">
                  <span className="text-[#526077]">提前退租默认违约扣押比例 (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={form.defaultPenaltyPct}
                    onChange={(e) => setForm({ ...form, defaultPenaltyPct: Number(e.target.value || 100) })}
                    className="h-[34px] w-40 rounded-[6px] border border-[#dce4ec] px-2.5 font-mono"
                  />
                </label>
              </div>
            )}

            {activeTopic === 'smart_iot' && (
              <div className="space-y-4">
                <h4 className="font-semibold text-[#191b2e]">智能设备</h4>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.iotAutoGrantLockPwd}
                    onChange={(e) => setForm({ ...form, iotAutoGrantLockPwd: e.target.checked })}
                  />
                  <span>新签合同激活时自动下发门锁开锁密码</span>
                </label>
                <label className="block space-y-1">
                  <span className="text-[#526077]">水电欠费宽限断电阈值 (天)</span>
                  <input
                    type="number"
                    min={0}
                    value={form.iotArrearsPowerOffDays}
                    onChange={(e) => setForm({ ...form, iotArrearsPowerOffDays: Number(e.target.value || 3) })}
                    className="h-[34px] w-40 rounded-[6px] border border-[#dce4ec] px-2.5 font-mono"
                  />
                </label>
              </div>
            )}

            {activeTopic === 'realname_verify' && (
              <div className="space-y-4">
                <h4 className="font-semibold text-[#191b2e]">身份实名认证</h4>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.realNameTenantRequired}
                    onChange={(e) => setForm({ ...form, realNameTenantRequired: e.target.checked })}
                  />
                  <span>租客签约必过实名身份核验</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.realNameLandlordRequired}
                    onChange={(e) => setForm({ ...form, realNameLandlordRequired: e.target.checked })}
                  />
                  <span>房东托管合同必过产权实名认证</span>
                </label>
              </div>
            )}

            {activeTopic === 'sms_rule' && (
              <div className="space-y-4">
                <h4 className="font-semibold text-[#191b2e]">短信设置</h4>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.smsAutoRemindRent}
                    onChange={(e) => setForm({ ...form, smsAutoRemindRent: e.target.checked })}
                  />
                  <span>开启应收账单到期前自动短信催缴</span>
                </label>
              </div>
            )}

            {activeTopic === 'weg_rule' && (
              <div className="space-y-4">
                <h4 className="font-semibold text-[#191b2e]">水电管理设置</h4>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.wegAutoReadDaily}
                    onChange={(e) => setForm({ ...form, wegAutoReadDaily: e.target.checked })}
                  />
                  <span>每日定时同步智能电表 / 冷热水表读数并计算公摊分摊</span>
                </label>
              </div>
            )}

            {activeTopic === 'required_fields' && (
              <div className="space-y-4">
                <h4 className="font-semibold text-[#191b2e]">必填项设置</h4>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.requiredContractIdCard}
                    onChange={(e) => setForm({ ...form, requiredContractIdCard: e.target.checked })}
                  />
                  <span>签约/入住登记必填租客证件号码</span>
                </label>
              </div>
            )}

            {activeTopic === 'delivery_rule' && (
              <div className="space-y-4">
                <h4 className="font-semibold text-[#191b2e]">交割单设置</h4>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.deliveryRequiredOnCheckout}
                    onChange={(e) => setForm({ ...form, deliveryRequiredOnCheckout: e.target.checked })}
                  />
                  <span>办理退房/换房前须先核对物品交割清单与水电底数</span>
                </label>
              </div>
            )}

            {activeTopic === 'entrust_rule' && (
              <div className="space-y-4">
                <h4 className="font-semibold text-[#191b2e]">轻托设置</h4>
                <label className="block space-y-1">
                  <span className="text-[#526077]">轻托管代收代付默认平台管理费率 (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={form.entrustDefaultFeeRatePct}
                    onChange={(e) => setForm({ ...form, entrustDefaultFeeRatePct: Number(e.target.value || 10) })}
                    className="h-[34px] w-40 rounded-[6px] border border-[#dce4ec] px-2.5 font-mono"
                  />
                </label>
              </div>
            )}

            {activeTopic === 'core_fields' && (
              <div className="space-y-4">
                <h4 className="font-semibold text-[#191b2e]">核心字段设置</h4>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.coreMaskPhone}
                    onChange={(e) => setForm({ ...form, coreMaskPhone: e.target.checked })}
                  />
                  <span>默认遵循岗位核心字段脱敏策略（隐藏未授权手机/底价/证件）</span>
                </label>
              </div>
            )}

            {activeTopic === 'audit_logs' && (
              <div className="space-y-3 text-[#647189]">
                <h4 className="font-semibold text-[#191b2e]">操作记录</h4>
                <p>所有对企业偏好设置的修改均自动写入 `FinancialAuditLog` 与企业规则版本快照，可在「系统设置 → 员工授权 → 操作日志」中追溯。</p>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#e2e8f0] bg-[#f8fafc] px-5 py-3">
          <button type="button" onClick={onClose} className="mw-btn-secondary px-4 py-1.5 text-[12px]">
            关闭
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="mw-btn-primary px-5 py-1.5 text-[12px] font-medium disabled:opacity-50"
          >
            {saving ? '保存中...' : '保存'}
          </button>
        </div>
      </div>
    </div>
  );
}
