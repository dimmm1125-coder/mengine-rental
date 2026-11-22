'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EyeOff, Lock, Plus, Search, Sparkles, Wrench } from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';

interface RoomRow {
  id: string;
  housingId: string;
  storeId: string;
  storeName?: string;
  communityName?: string;
  doorNumber?: string;
  businessType: 'CENTRALIZED' | 'WHOLE' | 'JOINT';
  houseCode: string;
  roomNumber: string;
  leaseState: 'VACANT' | 'RESERVED' | 'LEASED' | 'EXPIRED';
  isDirty: boolean;
  isConfiguring: boolean;
  isFrozen: boolean;
  pricingAmount: string;
  ownerFloorPrice: string | null;
  activeTenantNameMasked: string | null;
  activeTenantPhoneMasked: string | null;
  vacantDays: number;
  availableActions: string[];
  _fieldPermissions: Record<string, boolean>;
  version: number;
}

interface RoomStats {
  totalRooms: number;
  vacantRooms: number;
  reservedRooms: number;
  leasedRooms: number;
  expiredRooms: number;
  frozenRooms: number;
  dirtyRooms: number;
}

export default function PropertyPage() {
  const { profile, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const [businessType, setBusinessType] = useState<string>('');
  const [leaseState, setLeaseState] = useState<string>('');
  const [keyword, setKeyword] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [formState, setFormState] = useState({
    storeId: '',
    communityId: '',
    businessType: 'WHOLE' as 'CENTRALIZED' | 'WHOLE' | 'JOINT',
    houseCode: `FY-${Date.now().toString().slice(-5)}`,
    doorNumber: '1001室',
    roomCount: 1,
    defaultPricingAmount: '3600.00',
    ownerFloorPrice: '2800.00',
  });
  const [actionError, setActionError] = useState<string | null>(null);

  const queryParams = new URLSearchParams({ pageSize: '100' });
  if (businessType) queryParams.set('businessType', businessType);
  if (leaseState) queryParams.set('leaseState', leaseState);
  if (keyword.trim()) queryParams.set('keyword', keyword.trim());

  const statsParams = new URLSearchParams();
  if (businessType) statsParams.set('businessType', businessType);

  const { data: rooms, isLoading } = useQuery({
    queryKey: ['rooms', profile?.companyId, businessType, leaseState, keyword],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<RoomRow[]>(`/api/v1/rooms?${queryParams.toString()}`)).data,
  });

  const { data: stats } = useQuery({
    queryKey: ['room-stats', profile?.companyId, businessType],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<RoomStats>(`/api/v1/rooms/statistics?${statsParams.toString()}`)).data,
  });

  const { data: communities } = useQuery({
    queryKey: ['communities', profile?.companyId],
    enabled: Boolean(profile && createOpen),
    queryFn: async () =>
      (await apiRequest<{ id: string; communityName: string }[]>('/api/v1/properties/communities')).data,
  });

  const canManageOrg = hasPermission(AUTH_CODES.SYSTEM_ORG_MANAGE);
  const { data: stores } = useQuery({
    queryKey: ['stores', profile?.companyId],
    enabled: Boolean(profile && createOpen && canManageOrg),
    queryFn: async () => (await apiRequest<{ id: string; storeName: string }[]>('/api/v1/org/stores')).data,
  });

  const toggleFlag = async (room: RoomRow, field: 'isDirty' | 'isConfiguring' | 'isFrozen') => {
    setActionError(null);
    try {
      await apiRequest(`/api/v1/rooms/${room.id}/operational-flags`, {
        method: 'POST',
        body: { [field]: !room[field], version: room.version },
      });
      await queryClient.invalidateQueries({ queryKey: ['rooms'] });
      await queryClient.invalidateQueries({ queryKey: ['room-stats'] });
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  const handleCreateHousing = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    try {
      const targetStoreId = formState.storeId || stores?.[0]?.id || profile?.storeId;
      const targetCommunityId = formState.communityId || communities?.[0]?.id;
      await apiRequest('/api/v1/housings', {
        method: 'POST',
        body: {
          ...formState,
          storeId: targetStoreId,
          communityId: targetCommunityId,
          roomCount: Number(formState.roomCount),
        },
      });
      setCreateOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['rooms'] });
      await queryClient.invalidateQueries({ queryKey: ['room-stats'] });
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  const leaseBadge = (state: RoomRow['leaseState']) => {
    const map: Record<RoomRow['leaseState'], string> = {
      VACANT: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      RESERVED: 'bg-amber-50 text-amber-700 border-amber-200',
      LEASED: 'bg-blue-50 text-blue-700 border-blue-200',
      EXPIRED: 'bg-rose-50 text-rose-700 border-rose-200',
    };
    const label: Record<RoomRow['leaseState'], string> = {
      VACANT: '空置可租',
      RESERVED: '已交定金',
      LEASED: '在租中',
      EXPIRED: '合同到期',
    };
    return <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-medium ${map[state]}`}>{label[state]}</span>;
  };

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">统一多业态房态看板</h1>
            <p className="text-sm text-slate-500">集中式 / 整租 / 合租统一模型 · 统计与列表严格共享 16 维 DataScope 谓词</p>
          </div>
          {hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE) && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              录入新房源
            </button>
          )}
        </div>

        {/* KPI Bar */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
          {[
            { label: '可见总数', val: stats?.totalRooms ?? 0 },
            { label: '空置可租', val: stats?.vacantRooms ?? 0 },
            { label: '已定房源', val: stats?.reservedRooms ?? 0 },
            { label: '在租房源', val: stats?.leasedRooms ?? 0 },
            { label: '到期未退', val: stats?.expiredRooms ?? 0 },
            { label: '冻结管控', val: stats?.frozenRooms ?? 0 },
          ].map((k) => (
            <div key={k.label} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="text-xs text-slate-500">{k.label}</div>
              <div className="mt-1 text-lg font-bold text-slate-900">{k.val}</div>
            </div>
          ))}
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex rounded-lg border border-slate-200 p-0.5 text-xs font-medium">
            {[
              { code: '', label: '全部业态' },
              { code: 'CENTRALIZED', label: '集中式' },
              { code: 'WHOLE', label: '整租' },
              { code: 'JOINT', label: '合租' },
            ].map((t) => (
              <button
                key={t.code}
                type="button"
                onClick={() => setBusinessType(t.code)}
                className={`rounded-md px-3 py-1.5 ${
                  businessType === t.code ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <select
            value={leaseState}
            onChange={(e) => setLeaseState(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="">全部出租状态</option>
            <option value="VACANT">空置可租</option>
            <option value="RESERVED">已定</option>
            <option value="LEASED">在租</option>
            <option value="EXPIRED">已到期</option>
          </select>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="搜索房源编号、小区或房号..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        {actionError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
            {actionError}
          </div>
        )}

        {/* Room Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">门店 / 小区房号</th>
                <th className="px-4 py-3">业态</th>
                <th className="px-4 py-3">主出租态</th>
                <th className="px-4 py-3">挂牌价 (元)</th>
                <th className="px-4 py-3">收房底价 (脱敏控制)</th>
                <th className="px-4 py-3">在租租客</th>
                <th className="px-4 py-3">正交运营控制标</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    正在加载房态数据...
                  </td>
                </tr>
              )}
              {rooms?.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">
                      {r.communityName} · {r.doorNumber} · {r.roomNumber}
                    </div>
                    <div className="text-xs text-slate-500">
                      {r.storeName} · {r.houseCode}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs font-medium text-slate-600">{r.businessType}</td>
                  <td className="px-4 py-3">{leaseBadge(r.leaseState)}</td>
                  <td className="px-4 py-3 font-mono text-slate-900">¥{r.pricingAmount}</td>
                  <td className="px-4 py-3">
                    {r.ownerFloorPrice !== null ? (
                      <span className="font-mono text-slate-700">¥{r.ownerFloorPrice}</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
                        <EyeOff className="h-3 w-3" />
                        无权查看 (服务端已抹除)
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {r.activeTenantNameMasked ? (
                      <div>
                        <div>{r.activeTenantNameMasked}</div>
                        <div className="text-slate-400">{r.activeTenantPhoneMasked}</div>
                      </div>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => void toggleFlag(r, 'isDirty')}
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs ${
                          r.isDirty ? 'border-amber-300 bg-amber-50 text-amber-700' : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                        }`}
                      >
                        <Sparkles className="h-3 w-3" />
                        {r.isDirty ? '脏房' : '洁净'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleFlag(r, 'isConfiguring')}
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs ${
                          r.isConfiguring ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                        }`}
                      >
                        <Wrench className="h-3 w-3" />
                        {r.isConfiguring ? '配置中' : '已配'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleFlag(r, 'isFrozen')}
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs ${
                          r.isFrozen ? 'border-rose-300 bg-rose-50 text-rose-700' : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                        }`}
                      >
                        <Lock className="h-3 w-3" />
                        {r.isFrozen ? '已冻结' : '正常'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Create Housing Modal */}
        {createOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
            <form
              onSubmit={(e) => void handleCreateHousing(e)}
              className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl"
            >
              <h3 className="text-base font-bold text-slate-900">新建房源录房（自动核扣 ROOM_COUNT 配额）</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-600">业态模式</label>
                  <select
                    value={formState.businessType}
                    onChange={(e) =>
                      setFormState({ ...formState, businessType: e.target.value as 'CENTRALIZED' | 'WHOLE' | 'JOINT' })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  >
                    <option value="WHOLE">整租</option>
                    <option value="JOINT">合租</option>
                    <option value="CENTRALIZED">集中式</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600">所属门店</label>
                  <select
                    value={formState.storeId || stores?.[0]?.id || profile?.storeId || ''}
                    onChange={(e) => setFormState({ ...formState, storeId: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  >
                    {stores?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.storeName}
                      </option>
                    )) ?? <option value={profile?.storeId}>当前所属门店</option>}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600">所属小区 / 公寓项目</label>
                <select
                  value={formState.communityId || communities?.[0]?.id || ''}
                  onChange={(e) => setFormState({ ...formState, communityId: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                >
                  {communities?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.communityName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-600">房源编号</label>
                  <input
                    required
                    value={formState.houseCode}
                    onChange={(e) => setFormState({ ...formState, houseCode: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600">门牌号</label>
                  <input
                    required
                    value={formState.doorNumber}
                    onChange={(e) => setFormState({ ...formState, doorNumber: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-600">间数</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={formState.roomCount}
                    onChange={(e) => setFormState({ ...formState, roomCount: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600">挂牌月租</label>
                  <input
                    required
                    value={formState.defaultPricingAmount}
                    onChange={(e) => setFormState({ ...formState, defaultPricingAmount: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600">收房底价</label>
                  <input
                    required
                    value={formState.ownerFloorPrice}
                    onChange={(e) => setFormState({ ...formState, ownerFloorPrice: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-700"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  确认录房
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}
