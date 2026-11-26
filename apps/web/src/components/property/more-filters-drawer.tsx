'use client';

import React from 'react';
import { RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { MwSelect } from '@/components/mw-select';
import { STAFF_ROLE_FILTER_LABELS } from '@/components/property/property-labels';
import { SearchableMemberSelect } from '@/components/property/searchable-member-select';

export interface ExtendedRoomFilters {
  businessType: string;
  leaseState: string;
  subState: string;
  storeId: string;
  keyword: string;
  searchField: string;
  searchValue: string;
  staffRole: string;
  staffMemberId: string;
  decorationState: string;
  minPrice: string;
  maxPrice: string;
  minFloorPrice: string;
  maxFloorPrice: string;
  orientation: string;
  minFloor: string;
  maxFloor: string;
  minArea: string;
  maxArea: string;
  roomTypeName: string;
  houseTag: string;
  minVacantDays: string;
  salesmanMemberId: string;
  butlerMemberId: string;
  hasPrivateBath: boolean;
  hasBalcony: boolean;
  hasAirConditioner: boolean;
  hasSmartLock: boolean;
  hasSmartMeter: boolean;
  onlyDirty: boolean;
  onlyFrozen: boolean;
  onlyConfiguring: boolean;
  onlyExpired: boolean;
  burnHouseOnly: boolean;
  onlyWegArrears: boolean;
}

export const INITIAL_EXTENDED_FILTERS: ExtendedRoomFilters = {
  businessType: '',
  leaseState: '',
  subState: 'ALL',
  storeId: '',
  keyword: '',
  searchField: 'doorNumber',
  searchValue: '',
  staffRole: 'salesman',
  staffMemberId: '',
  decorationState: '',
  minPrice: '',
  maxPrice: '',
  minFloorPrice: '',
  maxFloorPrice: '',
  orientation: '',
  minFloor: '',
  maxFloor: '',
  minArea: '',
  maxArea: '',
  roomTypeName: '',
  houseTag: '',
  minVacantDays: '',
  salesmanMemberId: '',
  butlerMemberId: '',
  hasPrivateBath: false,
  hasBalcony: false,
  hasAirConditioner: false,
  hasSmartLock: false,
  hasSmartMeter: false,
  onlyDirty: false,
  onlyFrozen: false,
  onlyConfiguring: false,
  onlyExpired: false,
  burnHouseOnly: false,
  onlyWegArrears: false,
};

export function MoreFiltersDrawer({
  open,
  filters,
  stores,
  members,
  onChange,
  onReset,
  onClose,
}: {
  open: boolean;
  filters: ExtendedRoomFilters;
  stores: Array<{ id: string; storeName: string }>;
  members: Array<{ id: string; displayName: string }>;
  onChange: (next: ExtendedRoomFilters) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  if (!open) return null;

  const setField = <K extends keyof ExtendedRoomFilters>(key: K, value: ExtendedRoomFilters[K]) => {
    onChange({ ...filters, [key]: value });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#191b2e]/30">
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#e2e8f0] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#245ce5]" />
            <h3 className="text-[15px] font-semibold text-[#191b2e]">筛选</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onReset}
              className="mw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[12px]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              清空
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-[#647189] hover:bg-[#f2f5fb]"
              aria-label="关闭筛选抽屉"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-[12px]">
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-[#526077]">店面</span>
              <MwSelect
                size="sm"
                value={filters.storeId}
                onChange={(e) => setField('storeId', e.target.value)}
                className="w-full"
              >
                <option value="">全部店面</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.storeName}
                  </option>
                ))}
              </MwSelect>
            </label>
            <label className="space-y-1">
              <span className="text-[#526077]">运营状态</span>
              <MwSelect
                size="sm"
                value={filters.subState}
                onChange={(e) => setField('subState', e.target.value)}
                className="w-full"
              >
                <option value="ALL">全部</option>
                <option value="FROZEN">冻结房间</option>
                <option value="DIRTY">脏房</option>
                <option value="CONFIGURING">配置中</option>
                <option value="TREAT_CHECKOUT">待退房</option>
                <option value="TREAT_BARTER">待换房</option>
                <option value="TREAT_SUBLEASE">待转租</option>
              </MwSelect>
            </label>
            <label className="space-y-1">
              <span className="text-[#526077]">物业地址 / 关键词</span>
              <input
                type="text"
                placeholder="输入小区/楼盘/门牌号"
                value={filters.keyword}
                onChange={(e) => setField('keyword', e.target.value)}
                className="h-[32px] w-full rounded-[6px] border border-[#dce4ec] px-2.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#526077]">装修状态</span>
              <MwSelect
                size="sm"
                value={filters.decorationState}
                onChange={(e) => setField('decorationState', e.target.value)}
                className="w-full"
              >
                <option value="">不限装修</option>
                <option value="FINE">精装</option>
                <option value="SIMPLE">简装</option>
                <option value="ROUGH">毛坯</option>
                <option value="NEW">新装待配置</option>
              </MwSelect>
            </label>
            <label className="space-y-1">
              <span className="text-[#526077]">房型</span>
              <input
                type="text"
                placeholder="如 主卧 / 一室一厅"
                value={filters.roomTypeName}
                onChange={(e) => setField('roomTypeName', e.target.value)}
                className="h-[32px] w-full rounded-[6px] border border-[#dce4ec] px-2.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#526077]">特色标签</span>
              <input
                type="text"
                placeholder="如 近地铁 / 独卫"
                value={filters.houseTag}
                onChange={(e) => setField('houseTag', e.target.value)}
                className="h-[32px] w-full rounded-[6px] border border-[#dce4ec] px-2.5"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-[#edf1f7] pt-3">
            <div className="space-y-1">
              <span className="text-[#526077]">定金/出房定价 (元)</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  placeholder="最低"
                  value={filters.minPrice}
                  onChange={(e) => setField('minPrice', e.target.value)}
                  className="h-[32px] w-full rounded-[6px] border border-[#dce4ec] px-2 font-mono"
                />
                <span className="text-[#8b8fa3]">~</span>
                <input
                  type="number"
                  placeholder="最高"
                  value={filters.maxPrice}
                  onChange={(e) => setField('maxPrice', e.target.value)}
                  className="h-[32px] w-full rounded-[6px] border border-[#dce4ec] px-2 font-mono"
                />
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-[#526077]">收房底价 (元)</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  placeholder="最低"
                  value={filters.minFloorPrice}
                  onChange={(e) => setField('minFloorPrice', e.target.value)}
                  className="h-[32px] w-full rounded-[6px] border border-[#dce4ec] px-2 font-mono"
                />
                <span className="text-[#8b8fa3]">~</span>
                <input
                  type="number"
                  placeholder="最高"
                  value={filters.maxFloorPrice}
                  onChange={(e) => setField('maxFloorPrice', e.target.value)}
                  className="h-[32px] w-full rounded-[6px] border border-[#dce4ec] px-2 font-mono"
                />
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-[#526077]">套内面积 (㎡)</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  placeholder="最小"
                  value={filters.minArea}
                  onChange={(e) => setField('minArea', e.target.value)}
                  className="h-[32px] w-full rounded-[6px] border border-[#dce4ec] px-2 font-mono"
                />
                <span className="text-[#8b8fa3]">~</span>
                <input
                  type="number"
                  placeholder="最大"
                  value={filters.maxArea}
                  onChange={(e) => setField('maxArea', e.target.value)}
                  className="h-[32px] w-full rounded-[6px] border border-[#dce4ec] px-2 font-mono"
                />
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-[#526077]">楼层区间</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  placeholder="最低层"
                  value={filters.minFloor}
                  onChange={(e) => setField('minFloor', e.target.value)}
                  className="h-[32px] w-full rounded-[6px] border border-[#dce4ec] px-2 font-mono"
                />
                <span className="text-[#8b8fa3]">~</span>
                <input
                  type="number"
                  placeholder="最高层"
                  value={filters.maxFloor}
                  onChange={(e) => setField('maxFloor', e.target.value)}
                  className="h-[32px] w-full rounded-[6px] border border-[#dce4ec] px-2 font-mono"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-[#edf1f7] pt-3">
            <label className="space-y-1">
              <span className="text-[#526077]">朝向</span>
              <MwSelect
                size="sm"
                value={filters.orientation}
                onChange={(e) => setField('orientation', e.target.value)}
                className="w-full"
              >
                <option value="">不限</option>
                <option value="朝南">朝南</option>
                <option value="南北通透">南北通透</option>
                <option value="朝东">朝东</option>
                <option value="朝西">朝西</option>
                <option value="朝北">朝北</option>
              </MwSelect>
            </label>
            <label className="space-y-1">
              <span className="text-[#526077]">空置时间大于 (天)</span>
              <input
                type="number"
                min={0}
                placeholder="如 15"
                value={filters.minVacantDays}
                onChange={(e) => setField('minVacantDays', e.target.value)}
                className="h-[32px] w-full rounded-[6px] border border-[#dce4ec] px-2.5 font-mono"
              />
            </label>
            <div className="space-y-1">
              <span className="text-[#526077]">按角色筛选归属人</span>
              <div className="flex gap-1.5">
                <MwSelect
                  size="sm"
                  aria-label="筛选归属角色"
                  value={filters.staffRole}
                  onChange={(e) => setField('staffRole', e.target.value)}
                  className="w-32 shrink-0"
                >
                  {Object.entries(STAFF_ROLE_FILTER_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </MwSelect>
                <SearchableMemberSelect
                  aria-label="选择归属人"
                  size="sm"
                  value={filters.staffMemberId}
                  onChange={(val) => setField('staffMemberId', val)}
                  options={members.map((m) => ({ value: m.id, label: m.displayName }))}
                  placeholder="全部人员"
                />
              </div>
            </div>
            <label className="space-y-1">
              <span className="text-[#526077]">出房业务员</span>
              <SearchableMemberSelect
                aria-label="出房业务员"
                size="sm"
                value={filters.salesmanMemberId}
                onChange={(val) => setField('salesmanMemberId', val)}
                options={members.map((m) => ({ value: m.id, label: m.displayName }))}
                placeholder="请选择员工"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#526077]">房源管家</span>
              <SearchableMemberSelect
                aria-label="房源管家"
                size="sm"
                value={filters.butlerMemberId}
                onChange={(val) => setField('butlerMemberId', val)}
                options={members.map((m) => ({ value: m.id, label: m.displayName }))}
                placeholder="请选择管家"
              />
            </label>
          </div>

          <div className="space-y-2 border-t border-[#edf1f7] pt-3">
            <div className="text-[#526077]">配套设施与风控标记</div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'hasPrivateBath' as const, label: '独卫' },
                { key: 'hasBalcony' as const, label: '阳台' },
                { key: 'hasAirConditioner' as const, label: '空调' },
                { key: 'hasSmartLock' as const, label: '智能门锁' },
                { key: 'hasSmartMeter' as const, label: '智能水电表' },
                { key: 'onlyDirty' as const, label: '仅脏房' },
                { key: 'onlyFrozen' as const, label: '仅冻结' },
                { key: 'onlyConfiguring' as const, label: '仅配置中' },
                { key: 'onlyExpired' as const, label: '仅已到期' },
                { key: 'burnHouseOnly' as const, label: '烧房预警' },
                { key: 'onlyWegArrears' as const, label: '水电欠费' },
              ].map((item) => (
                <label
                  key={item.key}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-[6px] border px-2.5 py-1.5 ${
                    filters[item.key] ? 'border-[#245ce5] bg-[#eef4ff] text-[#185bb1]' : 'border-[#dce4ec] text-[#4f5368]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={filters[item.key]}
                    onChange={(e) => setField(item.key, e.target.checked)}
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#e2e8f0] bg-[#f8fafc] px-5 py-3">
          <button type="button" onClick={onClose} className="mw-btn-secondary px-4 py-1.5 text-[12px]">
            取消
          </button>
          <button
            type="button"
            onClick={onClose}
            className="mw-btn-primary inline-flex items-center gap-1 px-4 py-1.5 text-[12px] font-medium"
          >
            <Search className="h-3.5 w-3.5" />
            搜索
          </button>
        </div>
      </div>
    </div>
  );
}
