'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, ShieldAlert, Users, X } from 'lucide-react';
import { MwSelect } from '@/components/mw-select';
import {
  flattenOrgTree,
  SALESMAN_CHANGE_SCOPE_LABELS,
  type OrgTreeNode,
} from '@/components/property/property-labels';
import { SearchableMemberSelect, type SearchableOption } from '@/components/property/searchable-member-select';
import { apiRequest } from '@/lib/api';
import { BUSINESS_TYPE_LABELS } from '@/lib/labels';

interface SalesmanPreviewResp {
  oldSalesmanMemberId?: string | null;
  businessType?: string | null;
  housingCount?: number;
  roomCount?: number;
  salesmanMemberId?: string | null;
  salesmanName?: string | null;
}

export function BatchTransferSalesmanModal({
  open,
  defaultBusinessType,
  preselectedHousingIds,
  preselectedRoomIds,
  defaultOldSalesmanId,
  defaultSide = 'LANDLORD',
  onClose,
  onSaved,
}: {
  open: boolean;
  defaultBusinessType: 'WHOLE' | 'JOINT' | 'CENTRALIZED';
  preselectedHousingIds?: string[];
  preselectedRoomIds?: string[];
  defaultOldSalesmanId?: string;
  defaultSide?: 'LANDLORD' | 'ROOM' | 'BOTH';
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [businessType, setBusinessType] = useState<'WHOLE' | 'JOINT' | 'CENTRALIZED'>(defaultBusinessType);
  const [transferSide, setTransferSide] = useState<'LANDLORD' | 'ROOM' | 'BOTH'>(defaultSide);
  const [oldSalesmanId, setOldSalesmanId] = useState(defaultOldSalesmanId || '');
  const [newSalesmanId, setNewSalesmanId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setBusinessType(defaultBusinessType);
    setTransferSide(defaultSide);
    setOldSalesmanId(defaultOldSalesmanId || '');
    setNewSalesmanId('');
    setErrorMsg(null);
  }, [open, defaultBusinessType, defaultSide, defaultOldSalesmanId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, submitting, onClose]);

  const { data: orgTree } = useQuery({
    queryKey: ['org-tree'],
    enabled: open,
    queryFn: async () => (await apiRequest<OrgTreeNode[]>('/api/v1/org/tree')).data,
  });

  const { members } = useMemo(() => flattenOrgTree(orgTree), [orgTree]);
  const memberOptions: SearchableOption[] = useMemo(
    () =>
      members.map((m) => ({
        value: m.id,
        label: m.displayName,
        subLabel: `${m.storeName}${m.roleName ? ` · ${m.roleName}` : ''}`,
        keywords: `${m.displayName} ${m.storeName} ${m.roleName}`,
      })),
    [members],
  );

  const { data: preview } = useQuery({
    queryKey: ['batch-salesman-preview', businessType, oldSalesmanId, transferSide],
    enabled: open && Boolean(oldSalesmanId),
    queryFn: async () => {
      const params = new URLSearchParams({
        businessType,
        oldSalesmanMemberId: oldSalesmanId,
        transferSide,
      });
      return (await apiRequest<SalesmanPreviewResp>(`/api/v1/housings/salesman-preview?${params.toString()}`)).data;
    },
  });

  if (!open) return null;

  const isSamePerson = Boolean(oldSalesmanId && newSalesmanId && oldSalesmanId === newSalesmanId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!oldSalesmanId) {
      setErrorMsg('请选择原业务员');
      return;
    }
    if (!newSalesmanId) {
      setErrorMsg('请选择新业务员');
      return;
    }
    if (oldSalesmanId === newSalesmanId) {
      setErrorMsg('新业务员不能与原业务员相同，请重新选择');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{
        updatedHousingCount: number;
        updatedRoomCount: number;
        updatedCount: number;
      }>('/api/v1/housings/batch-salesman', {
        method: 'POST',
        body: {
          businessType,
          transferSide,
          type: transferSide === 'LANDLORD' ? 1 : transferSide === 'ROOM' ? 2 : 'BOTH',
          oldSalesmanMemberId: oldSalesmanId,
          newSalesmanMemberId: newSalesmanId,
          ...(preselectedHousingIds && preselectedHousingIds.length > 0 ? { housingIds: preselectedHousingIds } : {}),
          ...(preselectedRoomIds && preselectedRoomIds.length > 0 ? { roomIds: preselectedRoomIds } : {}),
        },
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['rooms'] }),
        queryClient.invalidateQueries({ queryKey: ['room-profile'] }),
        queryClient.invalidateQueries({ queryKey: ['housing-classic-bundle'] }),
        queryClient.invalidateQueries({ queryKey: ['contracts'] }),
      ]);
      onSaved(
        `批量修改业务员成功：已更新房源 ${res.data.updatedHousingCount} 套、房间 ${res.data.updatedRoomCount} 间`,
      );
      onClose();
    } catch (err) {
      setErrorMsg((err as Error).message || '批量修改业务员失败');
    } finally {
      setSubmitting(false);
    }
  };

  const oldName = members.find((m) => m.id === oldSalesmanId)?.displayName || '原业务员';
  const newName = members.find((m) => m.id === newSalesmanId)?.displayName || '新业务员';

  return (
    <div
      className="fixed inset-0 z-[55] flex items-center justify-center bg-[#191b2e]/40 p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label="批量修改业务员"
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl space-y-4 rounded-[18px] border border-[#dce4ec] bg-white p-6 shadow-2xl text-[12.5px]"
      >
        <div className="flex items-center justify-between border-b border-[#edf1f7] pb-3">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="h-4 w-4 text-[#245ce5]" />
            <h3 className="text-[15.5px] font-semibold text-[#191b2e]">批量修改业务员</h3>
            <span className="rounded-full bg-[#e4eeff] px-2 py-0.5 text-[11px] font-medium text-[#185bb1]">
              {BUSINESS_TYPE_LABELS[businessType] || businessType}
            </span>
          </div>
          <button
            type="button"
            aria-label="关闭批量修改业务员弹窗"
            onClick={onClose}
            className="rounded-lg p-1 text-[#647189] hover:bg-[#f2f5fb]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[#526077]">业态范围</label>
            <MwSelect
              aria-label="业态范围"
              size="md"
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value as 'WHOLE' | 'JOINT' | 'CENTRALIZED')}
              className="w-full"
            >
              <option value="WHOLE">整租</option>
              <option value="JOINT">合租</option>
              <option value="CENTRALIZED">集中</option>
            </MwSelect>
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[#526077]">变更角色侧</label>
            <MwSelect
              aria-label="变更角色侧"
              size="md"
              value={transferSide}
              onChange={(e) => setTransferSide(e.target.value as 'LANDLORD' | 'ROOM' | 'BOTH')}
              className="w-full"
            >
              <option value="LANDLORD">{SALESMAN_CHANGE_SCOPE_LABELS.LANDLORD}</option>
              <option value="ROOM">{SALESMAN_CHANGE_SCOPE_LABELS.ROOM}</option>
              <option value="BOTH">{SALESMAN_CHANGE_SCOPE_LABELS.BOTH}</option>
            </MwSelect>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[#526077]">
              <span className="text-[#a43e42]">* </span>原业务员
            </label>
            <SearchableMemberSelect
              aria-label="原业务员"
              value={oldSalesmanId}
              onChange={(val) => setOldSalesmanId(val)}
              options={memberOptions}
              placeholder="选择原业务员..."
              size="md"
            />
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[#526077]">
              <span className="text-[#a43e42]">* </span>新业务员
            </label>
            <SearchableMemberSelect
              aria-label="新业务员"
              value={newSalesmanId}
              onChange={(val) => setNewSalesmanId(val)}
              options={memberOptions}
              placeholder="选择新业务员..."
              size="md"
            />
          </div>
        </div>

        {isSamePerson && (
          <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">
            新业务员与原业务员不能为同一人，请重新选择目标业务员。
          </div>
        )}

        {((preselectedHousingIds && preselectedHousingIds.length > 0) ||
          (preselectedRoomIds && preselectedRoomIds.length > 0)) && (
          <div className="rounded-[10px] border border-[#bfd6ff] bg-[#f4f8ff] px-3 py-2 text-[12px] text-[#185bb1]">
            已限定选中范围：
            {preselectedHousingIds?.length ? `房源 ${preselectedHousingIds.length} 套` : ''}
            {preselectedRoomIds?.length ? `房间 ${preselectedRoomIds.length} 间` : ''}
          </div>
        )}

        <div className="rounded-[12px] border border-[#f3d9a8] bg-[#fef7ec] p-3.5 text-[12px] text-[#9a5b10]">
          <div className="font-semibold">功能说明</div>
          <p className="mt-1 text-[11.5px] leading-relaxed text-[#7c4a0d]">
            本功能是将本房业务员名下的所有房源全部更换为新的业务员，并非只针对本条，请谨慎操作。如只是修改本房的业务员，请使用“修改房东、租客信息”权限。
          </p>
          {oldSalesmanId && preview && (
            <div className="mt-1.5 text-[11.5px] text-[#9a5b10]">
              当前预计影响：{BUSINESS_TYPE_LABELS[businessType]}业态下「{oldName}」名下房源{' '}
              <strong className="font-mono">{preview.housingCount ?? 0}</strong> 套、房间{' '}
              <strong className="font-mono">{preview.roomCount ?? 0}</strong> 间 → 将全部更换为「{newName}」。
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-[#edf1f7] pt-3">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="mw-btn-secondary px-4 py-2 text-[12.5px]"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting || !oldSalesmanId || !newSalesmanId || isSamePerson}
            className="mw-btn-primary px-4 py-2 text-[12.5px] font-medium disabled:opacity-50"
          >
            {submitting ? '批量提交中...' : '确认批量修改'}
          </button>
        </div>
      </form>
    </div>
  );
}

export interface SingleStaffTarget {
  scope: 'HOUSING' | 'ROOM';
  housingId: string;
  roomId?: string;
  title: string;
  salesmanMemberId?: string | null;
  helperMemberId?: string | null;
  butlerMemberId?: string | null;
  roomButlerMemberId?: string | null;
}

export function SingleStaffEditModal({
  open,
  target,
  onClose,
  onSaved,
}: {
  open: boolean;
  target: SingleStaffTarget | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [salesmanId, setSalesmanId] = useState('');
  const [helperId, setHelperId] = useState('');
  const [butlerId, setButlerId] = useState('');
  const [roomButlerId, setRoomButlerId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !target) return;
    setSalesmanId(target.salesmanMemberId || '');
    setHelperId(target.helperMemberId || '');
    setButlerId(target.butlerMemberId || '');
    setRoomButlerId(target.roomButlerMemberId || '');
    setErrorMsg(null);
  }, [open, target]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, submitting, onClose]);

  const { data: orgTree } = useQuery({
    queryKey: ['org-tree'],
    enabled: open,
    queryFn: async () => (await apiRequest<OrgTreeNode[]>('/api/v1/org/tree')).data,
  });

  const { members } = useMemo(() => flattenOrgTree(orgTree), [orgTree]);
  const memberOptions: SearchableOption[] = useMemo(
    () =>
      members.map((m) => ({
        value: m.id,
        label: m.displayName,
        subLabel: `${m.storeName}${m.roleName ? ` · ${m.roleName}` : ''}`,
        keywords: `${m.displayName} ${m.storeName} ${m.roleName}`,
      })),
    [members],
  );

  if (!open || !target) return null;

  const isRoom = target.scope === 'ROOM';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const url = isRoom
        ? `/api/v1/rooms/${target.roomId || target.housingId}/staff`
        : `/api/v1/housings/${target.housingId}/staff`;
      await apiRequest(url, {
        method: 'PATCH',
        body: {
          salesmanMemberId: salesmanId || null,
          helperMemberId: helperId || null,
          butlerMemberId: butlerId || null,
          ...(isRoom ? { roomButlerMemberId: roomButlerId || null } : {}),
        },
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['rooms'] }),
        queryClient.invalidateQueries({ queryKey: ['room-profile'] }),
        queryClient.invalidateQueries({ queryKey: ['housing-classic-bundle'] }),
      ]);
      onSaved(`已更新「${target.title}」的归属员工配置`);
      onClose();
    } catch (err) {
      setErrorMsg((err as Error).message || '更新归属员工失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[55] flex items-center justify-center bg-[#191b2e]/40 p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={isRoom ? '调整房间人员归属' : '调整房源人员归属'}
        onSubmit={(e) => void handleSave(e)}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg space-y-4 rounded-[18px] border border-[#dce4ec] bg-white p-6 shadow-2xl text-[12.5px]"
      >
        <div className="flex items-center justify-between border-b border-[#edf1f7] pb-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#245ce5]" />
            <h3 className="text-[15px] font-semibold text-[#191b2e]">
              {isRoom ? '修改房间归属人员（出房侧）' : '修改房源归属人员（收房侧）'}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-[#647189] hover:bg-[#f2f5fb]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-[10px] bg-[#f8fafc] px-3 py-2 text-[12px] text-[#526077]">
          目标对象：<strong className="text-[#191b2e]">{target.title}</strong>
        </div>

        {errorMsg && (
          <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[#526077]">
              {isRoom ? '出房业务员' : '收房业务员'}
            </label>
            <SearchableMemberSelect
              aria-label={isRoom ? '出房业务员' : '收房业务员'}
              value={salesmanId}
              onChange={(val) => setSalesmanId(val)}
              options={memberOptions}
              placeholder="选择业务员..."
              size="md"
            />
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[#526077]">
              {isRoom ? '出房协助人员' : '收房协助人员'}
            </label>
            <SearchableMemberSelect
              aria-label={isRoom ? '出房协助人员' : '收房协助人员'}
              value={helperId}
              onChange={(val) => setHelperId(val)}
              options={memberOptions}
              placeholder="可选协助人员..."
              size="md"
            />
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[#526077]">房源管家</label>
            <SearchableMemberSelect
              aria-label="房源管家"
              value={butlerId}
              onChange={(val) => setButlerId(val)}
              options={memberOptions}
              placeholder="选择房源管家..."
              size="md"
            />
          </div>
          {isRoom && (
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#526077]">出房管家</label>
              <SearchableMemberSelect
                aria-label="出房管家"
                value={roomButlerId}
                onChange={(val) => setRoomButlerId(val)}
                options={memberOptions}
                placeholder="选择出房管家..."
                size="md"
              />
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-[#edf1f7] pt-3">
          <button type="button" onClick={onClose} className="mw-btn-secondary px-4 py-1.5 text-[12.5px]">
            取消
          </button>
          <button type="submit" disabled={submitting} className="mw-btn-primary px-4 py-1.5 text-[12.5px] font-medium">
            {submitting ? '保存中...' : '保存调整'}
          </button>
        </div>
      </form>
    </div>
  );
}
