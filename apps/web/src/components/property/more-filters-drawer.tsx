'use client';

import React from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { MwSelect } from '@/components/mw-select';

export interface ExtendedRoomFilters {
  businessType: string;
  leaseState: string;
  subState: string;
  storeId: string;
  keyword: string;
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
            <h3 className="text-[15px] font-semibold text-[#191b2e]">全房通 33 维高级筛选</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onReset}
              className="mw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[12px]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              重置全部
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[#647189] hover:bg-[#f2f5fb]"
              aria-label="关闭高级筛选抽屉"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 text-[12px]">
          {/* Section 1: 归属门店与房态 */}
          <section className="space-y-2.5">
            <div className="text-[12.5px] font-semibold text-[#191b2e]">1. 组织门店与房态状态 (4维)</div>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-[#526077]">所属门店</span>
                <MwSelect
                  size="sm"
                  value={filters.storeId}
                  onChange={(e) => setField('storeId', e.target.value)}
                  className="w-full"
                >
                  <option value="">全部门店</option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.storeName}
                    </option>
                  ))}
                </MwSelect>
              </label>
              <label className="space-y-1">
                <span className="text-[#526077]">业态模式</span>
                <MwSelect
                  size="sm"
                  value={filters.businessType}
                  onChange={(e) => setField('businessType', e.target.value)}
                  className="w-full"
                >
                  <option value="">全部业态</option>
                  <option value="JOINT">合租</option>
                  <option value="WHOLE">整租</option>
                  <option value="CENTRALIZED">集中式</option>
                </MwSelect>
              </label>
              <label className="space-y-1">
                <span className="text-[#526077]">主出租态</span>
                <MwSelect
                  size="sm"
                  value={filters.leaseState}
                  onChange={(e) => setField('leaseState', e.target.value)}
                  className="w-full"
                >
                  <option value="">全部状态</option>
                  <option value="VACANT">空置可租</option>
                  <option value="RESERVED">已下定</option>
                  <option value="LEASED">在租中</option>
                  <option value="EXPIRED">已到期</option>
                </MwSelect>
              </label>
              <label className="space-y-1">
                <span className="text-[#526077]">运营子状态</span>
                <MwSelect
                  size="sm"
                  value={filters.subState}
                  onChange={(e) => setField('subState', e.target.value)}
                  className="w-full"
                >
                  <option value="ALL">不限</option>
                  <option value="FROZEN">冻结锁房</option>
                  <option value="DIRTY">脏房待洁</option>
                  <option value="CONFIGURING">配置装修中</option>
                  <option value="TREAT_CHECKOUT">待退房</option>
                  <option value="TREAT_BARTER">待换房</option>
                  <option value="TREAT_SUBLEASE">待转租</option>
                </MwSelect>
              </label>
            </div>
          </section>

          {/* Section 2: 价格与底价区间 */}
          <section className="space-y-2.5 border-t border-[#edf1f7] pt-4">
            <div className="text-[12.5px] font-semibold text-[#191b2e]">2. 出房挂牌价与收房底价 (4维)</div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <span className="text-[#526077]">出房挂牌月租 (元)</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    placeholder="最低价"
                    value={filters.minPrice}
                    onChange={(e) => setField('minPrice', e.target.value)}
                    className="h-[32px] w-full rounded-[7px] border border-[#dce4ec] px-2 font-mono"
                  />
                  <span className="text-[#8b8fa3]">~</span>
                  <input
                    type="number"
                    placeholder="最高价"
                    value={filters.maxPrice}
                    onChange={(e) => setField('maxPrice', e.target.value)}
                    className="h-[32px] w-full rounded-[7px] border border-[#dce4ec] px-2 font-mono"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <span className="text-[#526077]">收房底价区间 (元)</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    placeholder="最低底价"
                    value={filters.minFloorPrice}
                    onChange={(e) => setField('minFloorPrice', e.target.value)}
                    className="h-[32px] w-full rounded-[7px] border border-[#dce4ec] px-2 font-mono"
                  />
                  <span className="text-[#8b8fa3]">~</span>
                  <input
                    type="number"
                    placeholder="最高底价"
                    value={filters.maxFloorPrice}
                    onChange={(e) => setField('maxFloorPrice', e.target.value)}
                    className="h-[32px] w-full rounded-[7px] border border-[#dce4ec] px-2 font-mono"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Section 3: 物理空间与户型属性 */}
          <section className="space-y-2.5 border-t border-[#edf1f7] pt-4">
            <div className="text-[12.5px] font-semibold text-[#191b2e]">3. 空间面积、楼层、朝向与标签 (7维)</div>
            <div className="grid grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="text-[#526077]">朝向</span>
                <MwSelect
                  size="sm"
                  value={filters.orientation}
                  onChange={(e) => setField('orientation', e.target.value)}
                  className="w-full"
                >
                  <option value="">不限朝向</option>
                  <option value="朝南">朝南</option>
                  <option value="南">南</option>
                  <option value="南北通透">南北通透</option>
                  <option value="朝东">朝东</option>
                  <option value="朝西">朝西</option>
                  <option value="朝北">朝北</option>
                </MwSelect>
              </label>
              <label className="space-y-1">
                <span className="text-[#526077]">房型关键词</span>
                <input
                  type="text"
                  placeholder="如 主卧 / 1室1厅"
                  value={filters.roomTypeName}
                  onChange={(e) => setField('roomTypeName', e.target.value)}
                  className="h-[32px] w-full rounded-[7px] border border-[#dce4ec] px-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#526077]">特色标签</span>
                <input
                  type="text"
                  placeholder="如 近地铁 / 电梯房"
                  value={filters.houseTag}
                  onChange={(e) => setField('houseTag', e.target.value)}
                  className="h-[32px] w-full rounded-[7px] border border-[#dce4ec] px-2"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <span className="text-[#526077]">所在楼层</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    placeholder="最低层"
                    value={filters.minFloor}
                    onChange={(e) => setField('minFloor', e.target.value)}
                    className="h-[32px] w-full rounded-[7px] border border-[#dce4ec] px-2 font-mono"
                  />
                  <span className="text-[#8b8fa3]">~</span>
                  <input
                    type="number"
                    placeholder="最高层"
                    value={filters.maxFloor}
                    onChange={(e) => setField('maxFloor', e.target.value)}
                    className="h-[32px] w-full rounded-[7px] border border-[#dce4ec] px-2 font-mono"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <span className="text-[#526077]">套内面积 (㎡)</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    placeholder="最小面积"
                    value={filters.minArea}
                    onChange={(e) => setField('minArea', e.target.value)}
                    className="h-[32px] w-full rounded-[7px] border border-[#dce4ec] px-2 font-mono"
                  />
                  <span className="text-[#8b8fa3]">~</span>
                  <input
                    type="number"
                    placeholder="最大面积"
                    value={filters.maxArea}
                    onChange={(e) => setField('maxArea', e.target.value)}
                    className="h-[32px] w-full rounded-[7px] border border-[#dce4ec] px-2 font-mono"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Section 4: 设施与智能硬件 */}
          <section className="space-y-2.5 border-t border-[#edf1f7] pt-4">
            <div className="text-[12.5px] font-semibold text-[#191b2e]">4. 房间配套与智能硬件 (5维)</div>
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { key: 'hasPrivateBath' as const, label: '独立卫生间' },
                { key: 'hasBalcony' as const, label: '独立阳台' },
                { key: 'hasAirConditioner' as const, label: '配空调' },
                { key: 'hasSmartLock' as const, label: '已绑智能门锁' },
                { key: 'hasSmartMeter' as const, label: '已绑智能水电表' },
              ].map((item) => (
                <label
                  key={item.key}
                  className={`flex cursor-pointer items-center gap-2 rounded-[8px] border px-2.5 py-2 ${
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
          </section>

          {/* Section 5: 运营风险与预警 */}
          <section className="space-y-2.5 border-t border-[#edf1f7] pt-4">
            <div className="text-[12.5px] font-semibold text-[#191b2e]">5. 空置烧房与风控预警 (7维)</div>
            <div className="flex items-center gap-3">
              <span className="text-[#526077]">最低空置满 (天)：</span>
              <input
                type="number"
                min={0}
                placeholder="例如 15"
                value={filters.minVacantDays}
                onChange={(e) => setField('minVacantDays', e.target.value)}
                className="h-[32px] w-28 rounded-[7px] border border-[#dce4ec] px-2 font-mono"
              />
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { key: 'onlyDirty' as const, label: '仅脏房待洁' },
                { key: 'onlyFrozen' as const, label: '仅锁房冻结' },
                { key: 'onlyConfiguring' as const, label: '仅配置中' },
                { key: 'onlyExpired' as const, label: '仅合约已到期' },
                { key: 'burnHouseOnly' as const, label: '仅烧房超时预警' },
                { key: 'onlyWegArrears' as const, label: '仅水电欠费房' },
              ].map((item) => (
                <label
                  key={item.key}
                  className={`flex cursor-pointer items-center gap-2 rounded-[8px] border px-2.5 py-2 ${
                    filters[item.key] ? 'border-[#a43e42] bg-[#fff6f5] text-[#a43e42]' : 'border-[#dce4ec] text-[#4f5368]'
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
          </section>

          {/* Section 6: 责任人与综合搜索 */}
          <section className="space-y-2.5 border-t border-[#edf1f7] pt-4">
            <div className="text-[12.5px] font-semibold text-[#191b2e]">6. 责任人与综合检索 (6维)</div>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-[#526077]">收房 / 录房销售员</span>
                <MwSelect
                  size="sm"
                  value={filters.salesmanMemberId}
                  onChange={(e) => setField('salesmanMemberId', e.target.value)}
                  className="w-full"
                >
                  <option value="">全部员工</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName}
                    </option>
                  ))}
                </MwSelect>
              </label>
              <label className="space-y-1">
                <span className="text-[#526077]">责任业务管家</span>
                <MwSelect
                  size="sm"
                  value={filters.butlerMemberId}
                  onChange={(e) => setField('butlerMemberId', e.target.value)}
                  className="w-full"
                >
                  <option value="">全部管家</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName}
                    </option>
                  ))}
                </MwSelect>
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-[#526077]">房源编号 / 小区 / 门牌 / 房号关键词</span>
              <input
                type="text"
                placeholder="输入关键词即时联合检索"
                value={filters.keyword}
                onChange={(e) => setField('keyword', e.target.value)}
                className="h-[34px] w-full rounded-[7px] border border-[#dce4ec] px-3"
              />
            </label>
          </section>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#e2e8f0] bg-[#f8fafc] px-5 py-3">
          <button type="button" onClick={onReset} className="mw-btn-secondary px-3.5 py-2 text-[12px]">
            清空条件
          </button>
          <button type="button" onClick={onClose} className="mw-btn-primary px-4 py-2 text-[12px] font-medium">
            确定查看结果
          </button>
        </div>
      </div>
    </div>
  );
}
