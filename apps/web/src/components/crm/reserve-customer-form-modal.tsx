'use client';

import React from 'react';
import { X } from 'lucide-react';
import {
  formatReserveCustomerPurposeLabel,
  RESERVE_CUSTOMER_BUY_HOUSE_TYPE_OPTIONS,
  RESERVE_CUSTOMER_BUY_LAYOUT_ROOM_OPTIONS,
  RESERVE_CUSTOMER_BUY_PURPOSE_OPTIONS,
  RESERVE_CUSTOMER_DECORATION_DEMAND_OPTIONS,
  RESERVE_CUSTOMER_LAYOUT_ROOM_OPTIONS,
  RESERVE_CUSTOMER_PAYMENT_METHOD_OPTIONS,
  RESERVE_CUSTOMER_PURPOSE_OPTIONS,
  RESERVE_CUSTOMER_RENT_DECORATION_DEMAND_OPTIONS,
  RESERVE_CUSTOMER_SALUTATION_OPTIONS,
  RESERVE_CUSTOMER_SOURCE_OPTIONS,
} from '@mengine/contracts';
import { MwSelect } from '@/components/mw-select';
import {
  RESERVE_CUSTOMER_CONTACT_TYPE_OPTIONS,
  RESERVE_CUSTOMER_SALUTATION_LABELS,
  buildReserveCustomerRentScopeOptions,
  RESERVE_CUSTOMER_URGENCY_OPTIONS,
} from './reserve-customer-columns';
import type { ReserveCustomerQftFormValues } from './reserve-customer-requests';

const FIELD_CLASS =
  'h-[32px] w-full rounded-[7px] border border-[#dce4ec] bg-white px-2 text-[12.5px] text-[#191b2e] focus:border-[#245ce5] focus:outline-none';

function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <span className="mb-0.5 block text-[11.5px] text-[#647189]">
      {required && <span className="text-[#d4380d]">*</span>}
      {children}
    </span>
  );
}

function SegmentedButtons({
  ariaLabel,
  value,
  options,
  onChange,
}: {
  ariaLabel: string;
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (next: string) => void;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="flex flex-wrap items-center gap-1">
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`h-[30px] rounded-[7px] border px-2.5 text-[12px] transition ${
              active
                ? 'border-[#245ce5]/45 bg-[#e4eeff] font-semibold text-[#185bb1]'
                : 'border-[#dce4ec] bg-white text-[#526077] hover:bg-[#f2f5fb]'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export interface ReserveCustomerFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  form: ReserveCustomerQftFormValues;
  /** 编辑打开时的求租类型 baseline；集中（旧口径）选项仅当 baseline 为 CENTRALIZED 时出现。 */
  editBaselineRentScope?: ReserveCustomerQftFormValues['rentScope'];
  onFormChange: (next: ReserveCustomerQftFormValues) => void;
  stores: Array<{ id: string; storeName: string }>;
  groups: Array<{ id: string; groupName: string }>;
  members: Array<{ id: string; displayName: string }>;
  saving?: boolean;
  error?: string | null;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

/**
 * 录入求租 / 录入求购 / 编辑储备客源弹窗（batch-E 9.2）。
 * 只铺已采字段；保存行为不在本弹窗另造向导。
 */
export function ReserveCustomerFormModal({
  open,
  mode,
  form,
  editBaselineRentScope,
  onFormChange,
  stores,
  groups,
  members,
  saving = false,
  error,
  onSubmit,
  onClose,
}: ReserveCustomerFormModalProps) {
  if (!open) return null;
  const create = mode === 'create';
  const buy = form.demandKind === 'BUY';
  const patch = (partial: Partial<ReserveCustomerQftFormValues>) => onFormChange({ ...form, ...partial });
  const title = create ? (buy ? '录入求购' : '录入求租') : buy ? '编辑求购客源' : '编辑储备客源';

  const rentScopeOptions = buildReserveCustomerRentScopeOptions(mode, editBaselineRentScope);
  const layoutOptions: ReadonlyArray<string> = buy
    ? RESERVE_CUSTOMER_BUY_LAYOUT_ROOM_OPTIONS
    : RESERVE_CUSTOMER_LAYOUT_ROOM_OPTIONS;
  const layoutSelectOptions: Array<{ value: string; label: string }> = [{ value: '', label: '请选择' }];
  if (form.layoutRooms && !layoutOptions.includes(form.layoutRooms as never)) {
    layoutSelectOptions.push({ value: form.layoutRooms, label: form.layoutRooms });
  }
  layoutSelectOptions.push(...layoutOptions.map((o) => ({ value: o, label: o })));

  const purposeOptions: ReadonlyArray<string> = buy
    ? RESERVE_CUSTOMER_BUY_PURPOSE_OPTIONS
    : RESERVE_CUSTOMER_PURPOSE_OPTIONS;
  const purposeSelectOptions: Array<{ value: string; label: string }> = purposeOptions.map((o) => ({
    value: o,
    label: o,
  }));
  if (!create && form.purposeCode && !purposeOptions.includes(form.purposeCode as never)) {
    purposeSelectOptions.unshift({
      value: form.purposeCode,
      label: formatReserveCustomerPurposeLabel(form.purposeCode) || '待采集',
    });
  }

  const salesmanName = members.find((m) => m.id === form.salesmanMemberId)?.displayName ?? '';

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#191b2e]/35 p-4">
      <form
        onSubmit={onSubmit}
        aria-label={title}
        className="my-6 w-full max-w-3xl space-y-3 rounded-[16px] bg-white p-5 text-[12.5px] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#edf1f7] pb-2">
          <h3 className="text-[15.5px] font-semibold text-[#191b2e]">{title}</h3>
          <button
            type="button"
            aria-label={`关闭${title}`}
            onClick={onClose}
            className="rounded p-1 text-[#8b8fa3] hover:bg-[#f3f6fa]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">
            {error}
          </div>
        )}

        <fieldset className="space-y-2 rounded-[10px] border border-[#e5eaf2] bg-[#fafbfd] p-3">
          <legend className="px-1.5 text-[12px] font-semibold text-[#191b2e]">基本信息</legend>

          {create && (
            <div className="grid grid-cols-3 gap-2">
              <div>
                <FieldLabel required>店面</FieldLabel>
                <div className="flex gap-1">
                  <MwSelect
                    aria-label={buy ? '录入求购店面' : '录入求租店面'}
                    size="sm"
                    required
                    value={form.storeId}
                    onChange={(e) => patch({ storeId: e.target.value, groupId: '' })}
                    className="w-full"
                  >
                    <option value="">请选择店面</option>
                    {stores.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.storeName}
                      </option>
                    ))}
                  </MwSelect>
                  <MwSelect
                    aria-label={buy ? '录入求购分组' : '录入求租分组'}
                    size="sm"
                    value={form.groupId}
                    onChange={(e) => patch({ groupId: e.target.value })}
                    className="w-full"
                  >
                    <option value="">请选择分组</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.groupName}
                      </option>
                    ))}
                  </MwSelect>
                </div>
              </div>
              <label>
                <FieldLabel required>业务员</FieldLabel>
                <MwSelect
                  aria-label="业务员"
                  size="sm"
                  required
                  value={form.salesmanMemberId}
                  onChange={(e) => patch({ salesmanMemberId: e.target.value })}
                  className="w-full"
                >
                  <option value="">请选择业务员</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName}
                    </option>
                  ))}
                </MwSelect>
              </label>
              <label>
                <FieldLabel required={buy}>客户来源</FieldLabel>
                <MwSelect
                  aria-label="客户来源"
                  size="sm"
                  value={form.sourceChannelCode}
                  onChange={(e) => patch({ sourceChannelCode: e.target.value })}
                  className="w-full"
                >
                  {buy ? <option value="">请选择</option> : <option value="全部">全部</option>}
                  {RESERVE_CUSTOMER_SOURCE_OPTIONS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </MwSelect>
              </label>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            <div>
              <FieldLabel required>客户姓氏</FieldLabel>
              <div className="flex gap-1">
                <input
                  aria-label="客户姓氏"
                  required
                  placeholder="姓氏"
                  value={form.clientSurname}
                  onChange={(e) => patch({ clientSurname: e.target.value })}
                  className={FIELD_CLASS}
                />
                <MwSelect
                  aria-label="称呼"
                  size="sm"
                  value={form.salutation}
                  onChange={(e) => patch({ salutation: e.target.value })}
                  className="w-[96px] shrink-0"
                >
                  <option value="">全部</option>
                  {RESERVE_CUSTOMER_SALUTATION_OPTIONS.map((o) => (
                    <option key={o} value={o}>
                      {RESERVE_CUSTOMER_SALUTATION_LABELS[o] ?? o}
                    </option>
                  ))}
                </MwSelect>
              </div>
            </div>
            <div className="col-span-2">
              <FieldLabel required>{buy ? '联系电话' : '联系方式'}</FieldLabel>
              <div className="flex gap-1">
                {!buy && (
                  <MwSelect
                    aria-label="联系方式类型"
                    size="sm"
                    value={form.contactType}
                    onChange={(e) => patch({ contactType: e.target.value as ReserveCustomerQftFormValues['contactType'] })}
                    className="w-[104px] shrink-0"
                  >
                    {RESERVE_CUSTOMER_CONTACT_TYPE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </MwSelect>
                )}
                <input
                  aria-label={buy ? '联系电话' : '电话号码'}
                  required={create}
                  value={form.phone}
                  onChange={(e) => patch({ phone: e.target.value })}
                  placeholder={create ? undefined : '留空表示不修改'}
                  className={`${FIELD_CLASS} font-mono`}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <FieldLabel>需求面积（㎡）</FieldLabel>
              <div className="flex items-center gap-1">
                <input
                  aria-label="需求面积下限"
                  inputMode="decimal"
                  value={form.minArea}
                  onChange={(e) => patch({ minArea: e.target.value })}
                  className={`${FIELD_CLASS} font-mono`}
                />
                <span className="text-[#8b8fa3]">-</span>
                <input
                  aria-label="需求面积上限"
                  inputMode="decimal"
                  value={form.maxArea}
                  onChange={(e) => patch({ maxArea: e.target.value })}
                  className={`${FIELD_CLASS} font-mono`}
                />
              </div>
            </div>
            {!buy && (
              <div>
                <FieldLabel required>求租类型</FieldLabel>
                <SegmentedButtons
                  ariaLabel="求租类型"
                  value={form.rentScope}
                  options={rentScopeOptions}
                  onChange={(next) => patch({ rentScope: next as ReserveCustomerQftFormValues['rentScope'] })}
                />
              </div>
            )}
            <div className={buy ? 'col-span-2' : undefined}>
              <FieldLabel required>需求户型</FieldLabel>
              <MwSelect
                aria-label="需求户型"
                size="sm"
                required
                value={form.layoutRooms}
                onChange={(e) => patch({ layoutRooms: e.target.value })}
                className="w-full"
              >
                {layoutSelectOptions.map((o) => (
                  <option key={o.value || '__empty'} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </MwSelect>
            </div>
          </div>

          {buy && (
            <div className="grid grid-cols-3 gap-2">
              <label>
                <FieldLabel required>求购房型</FieldLabel>
                <MwSelect
                  aria-label="求购房型"
                  size="sm"
                  required
                  value={form.buyHouseType}
                  onChange={(e) => patch({ buyHouseType: e.target.value })}
                  className="w-full"
                >
                  <option value="">请选择</option>
                  {RESERVE_CUSTOMER_BUY_HOUSE_TYPE_OPTIONS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </MwSelect>
              </label>
              <label>
                <FieldLabel>购买用途</FieldLabel>
                <MwSelect
                  aria-label="购买用途"
                  size="sm"
                  value={form.purposeCode}
                  onChange={(e) => patch({ purposeCode: e.target.value })}
                  className="w-full"
                >
                  <option value="">全部</option>
                  {purposeSelectOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </MwSelect>
              </label>
              <label>
                <FieldLabel>付款方式</FieldLabel>
                <MwSelect
                  aria-label="付款方式"
                  size="sm"
                  value={form.paymentMethod}
                  onChange={(e) => patch({ paymentMethod: e.target.value })}
                  className="w-full"
                >
                  <option value="">请选择</option>
                  {RESERVE_CUSTOMER_PAYMENT_METHOD_OPTIONS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </MwSelect>
              </label>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            {!buy && (
              <label>
                <FieldLabel>租赁用途</FieldLabel>
                <MwSelect
                  aria-label="租赁用途"
                  size="sm"
                  value={form.purposeCode}
                  onChange={(e) => patch({ purposeCode: e.target.value })}
                  className="w-full"
                >
                  <option value="">请选择</option>
                  {purposeSelectOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </MwSelect>
                <div className="mt-1 flex gap-1">
                  {(['自住', '办公'] as const).map((label) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => patch({ purposeCode: label })}
                      className="rounded border border-[#dce4ec] bg-white px-2 py-0.5 text-[11px] text-[#526077] hover:bg-[#f2f5fb]"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </label>
            )}
            <div>
              <FieldLabel required>价格（{buy ? '万元' : '元/月'}）</FieldLabel>
              <div className="flex items-center gap-1">
                <input
                  aria-label="价格下限"
                  required={create}
                  inputMode="decimal"
                  value={form.minMoney}
                  onChange={(e) => patch({ minMoney: e.target.value })}
                  className={`${FIELD_CLASS} font-mono`}
                />
                <span className="text-[#8b8fa3]">-</span>
                <input
                  aria-label="价格上限"
                  required={create}
                  inputMode="decimal"
                  value={form.maxMoney}
                  onChange={(e) => patch({ maxMoney: e.target.value })}
                  className={`${FIELD_CLASS} font-mono`}
                />
              </div>
            </div>
            {buy ? (
              <label>
                <FieldLabel>装修需求</FieldLabel>
                <MwSelect
                  aria-label="装修需求"
                  size="sm"
                  value={form.decorationDemand}
                  onChange={(e) => patch({ decorationDemand: e.target.value })}
                  className="w-full"
                >
                  <option value="">请选择</option>
                  {RESERVE_CUSTOMER_DECORATION_DEMAND_OPTIONS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </MwSelect>
              </label>
            ) : (
              <div>
                <FieldLabel>装修需求</FieldLabel>
                <SegmentedButtons
                  ariaLabel="装修需求"
                  value={form.decorationDemand}
                  options={RESERVE_CUSTOMER_RENT_DECORATION_DEMAND_OPTIONS.map((o) => ({ value: o, label: o }))}
                  onChange={(next) => patch({ decorationDemand: next })}
                />
              </div>
            )}
            <div>
              <FieldLabel>着急程度</FieldLabel>
              <SegmentedButtons
                ariaLabel="着急程度"
                value={form.urgencyLevel}
                options={RESERVE_CUSTOMER_URGENCY_OPTIONS}
                onChange={(next) => patch({ urgencyLevel: next as ReserveCustomerQftFormValues['urgencyLevel'] })}
              />
            </div>
          </div>

          <label className="block">
            <FieldLabel required>{buy ? '求购位置' : '求租位置'}</FieldLabel>
            <input
              aria-label={buy ? '求购位置' : '求租位置'}
              required={create}
              value={form.seekRentAddress}
              onChange={(e) => patch({ seekRentAddress: e.target.value })}
              className={FIELD_CLASS}
            />
          </label>

          {buy && (
            <label className="block">
              <FieldLabel>录入人</FieldLabel>
              <input
                aria-label="录入人"
                readOnly
                value={salesmanName}
                className={`${FIELD_CLASS} bg-[#f8fafc] text-[#647189]`}
              />
            </label>
          )}
        </fieldset>

        <label className="block">
          <FieldLabel>备注信息</FieldLabel>
          <textarea
            aria-label="备注信息"
            rows={3}
            maxLength={300}
            placeholder="限制300字以内"
            value={form.remark}
            onChange={(e) => patch({ remark: e.target.value })}
            className="w-full rounded-[7px] border border-[#dce4ec] bg-white px-2 py-1.5 text-[12.5px] text-[#191b2e] focus:border-[#245ce5] focus:outline-none"
          />
        </label>

        <div className="flex justify-end gap-2 border-t border-[#edf1f7] pt-3">
          <button type="button" onClick={onClose} className="mw-btn-secondary px-3.5 py-2 text-[12px]">
            关闭
          </button>
          <button type="submit" disabled={saving} className="mw-btn-primary px-4 py-2 text-[12px]">
            {saving ? '保存中...' : '保存'}
          </button>
        </div>
      </form>
    </div>
  );
}