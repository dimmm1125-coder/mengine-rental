'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building, ShieldAlert, X } from 'lucide-react';
import { MwSelect } from '@/components/mw-select';
import { flattenOrgTree, type OrgTreeNode } from '@/components/property/property-labels';
import { apiRequest } from '@/lib/api';
import { BUSINESS_TYPE_LABELS } from '@/lib/labels';

interface StoreTransferPreviewResp {
  housingCount: number;
  roomCount: number;
  contractCount: number;
  workOrderCount: number;
  items: Array<{ id: string; houseCode: string; doorNumber: string }>;
}

export function TransferStoreModal({
  open,
  defaultTab = 'STORE',
  defaultBusinessType = 'WHOLE',
  defaultBeforeStoreId,
  preselectedHousingIds,
  onClose,
  onTransferred,
}: {
  open: boolean;
  defaultTab?: 'STORE' | 'GROUP';
  defaultBusinessType?: 'WHOLE' | 'JOINT' | 'CENTRALIZED';
  defaultBeforeStoreId?: string;
  preselectedHousingIds?: string[];
  onClose: () => void;
  onTransferred: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [transferTab, setTransferTab] = useState<'STORE' | 'GROUP'>(defaultTab);
  const [businessType, setBusinessType] = useState<'WHOLE' | 'JOINT' | 'CENTRALIZED'>(defaultBusinessType);
  const [beforeStoreId, setBeforeStoreId] = useState(defaultBeforeStoreId || '');
  const [afterStoreId, setAfterStoreId] = useState('');
  const [beforeGroupId, setBeforeGroupId] = useState('');
  const [afterGroupId, setAfterGroupId] = useState('');
  const [preview, setPreview] = useState<StoreTransferPreviewResp | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: orgTree } = useQuery({
    queryKey: ['org-tree'],
    enabled: open,
    queryFn: async () => (await apiRequest<OrgTreeNode[]>('/api/v1/org/tree')).data,
  });

  const { stores, groups } = useMemo(() => flattenOrgTree(orgTree), [orgTree]);

  useEffect(() => {
    if (!open) return;
    setTransferTab(defaultTab);
    setBusinessType(defaultBusinessType);
    setBeforeStoreId(defaultBeforeStoreId || stores[0]?.id || '');
    setAfterStoreId('');
    setBeforeGroupId('');
    setAfterGroupId('');
    setPreview(null);
    setErrorMsg(null);
  }, [open, defaultTab, defaultBusinessType, defaultBeforeStoreId, stores]);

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

  const beforeStoreGroups = useMemo(
    () => groups.filter((g) => g.storeId === beforeStoreId),
    [groups, beforeStoreId],
  );
  const afterStoreGroups = useMemo(
    () =>
      transferTab === 'STORE'
        ? groups.filter((g) => g.storeId === afterStoreId)
        : groups.filter((g) => g.storeId === beforeStoreId),
    [groups, transferTab, afterStoreId, beforeStoreId],
  );

  // Clear preview whenever selection changes
  useEffect(() => {
    setPreview(null);
    setErrorMsg(null);
  }, [transferTab, businessType, beforeStoreId, afterStoreId, beforeGroupId, afterGroupId]);

  if (!open) return null;

  const transferType: 1 | 2 = transferTab === 'STORE' ? 1 : 2;
  const noGroupForBeforeStore = transferType === 2 && Boolean(beforeStoreId) && beforeStoreGroups.length === 0;

  const buildPayload = () => ({
    transferType,
    businessType,
    beforeStoreId,
    ...(transferType === 1
      ? {
          afterStoreId,
          ...(afterGroupId ? { afterGroupId } : {}),
        }
      : {
          beforeGroupId,
          afterGroupId,
        }),
    ...(preselectedHousingIds && preselectedHousingIds.length > 0 ? { housingIds: preselectedHousingIds } : {}),
  });

  const validateBeforeCall = (): string | null => {
    if (!beforeStoreId) return '请选择原门店';
    if (transferType === 1) {
      if (!afterStoreId) return '请选择目标门店';
      if (beforeStoreId === afterStoreId) return '目标门店不能与原门店相同';
    } else {
      if (beforeStoreGroups.length === 0) return '当前门店暂无可用分组，无法执行本组房源转移';
      if (!beforeGroupId) return '请选择原分组';
      if (!afterGroupId) return '请选择目标分组';
      if (beforeGroupId === afterGroupId) return '目标分组不能与原分组相同';
    }
    return null;
  };

  const handlePreview = async () => {
    const err = validateBeforeCall();
    if (err) {
      setErrorMsg(err);
      return;
    }
    setErrorMsg(null);
    setPreviewLoading(true);
    try {
      const res = await apiRequest<StoreTransferPreviewResp>('/api/v1/housings/transfer-store/preview', {
        method: 'POST',
        body: buildPayload(),
      });
      setPreview(res.data);
    } catch (e) {
      setPreview(null);
      setErrorMsg((e as Error).message || '获取转移预览失败');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleExecute = async () => {
    const err = validateBeforeCall();
    if (err) {
      setErrorMsg(err);
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        transferredHousingCount: number;
        transferredRoomCount: number;
        migratedWorkOrderCount: number;
        targetStoreName: string;
      }>('/api/v1/housings/transfer-store', {
        method: 'POST',
        body: buildPayload(),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['rooms'] }),
        queryClient.invalidateQueries({ queryKey: ['room-stats'] }),
        queryClient.invalidateQueries({ queryKey: ['contracts'] }),
        queryClient.invalidateQueries({ queryKey: ['housing-classic-bundle'] }),
      ]);
      onTransferred(
        `已完成房源转移：共迁移 ${res.data.transferredHousingCount} 套房源、${res.data.transferredRoomCount} 间房间至「${res.data.targetStoreName}」（原有房源编号与历史已结流水保持不变）`,
      );
      onClose();
    } catch (e) {
      setErrorMsg((e as Error).message || '执行门店/分组转移失败');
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
      <div
        role="dialog"
        aria-modal="true"
        aria-label="房源转移"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-[18px] border border-[#dce4ec] bg-white shadow-2xl text-[12.5px]"
      >
        <div className="flex items-center justify-between border-b border-[#edf1f7] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Building className="h-4 w-4 text-[#245ce5]" />
            <h3 className="text-[15.5px] font-semibold text-[#191b2e]">房源转移</h3>
            <span className="rounded-full bg-[#e4eeff] px-2 py-0.5 text-[11px] font-medium text-[#185bb1]">
              {BUSINESS_TYPE_LABELS[businessType] || businessType}
            </span>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-[#647189] hover:bg-[#f2f5fb]">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Underline Tabs */}
        <div className="flex items-center gap-6 border-b border-[#edf1f7] bg-[#fafbfd] px-5 text-[12.5px]">
          {[
            { key: 'STORE' as const, label: '转移本店房源' },
            { key: 'GROUP' as const, label: '转移本组房源' },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTransferTab(t.key)}
              className={`relative py-2.5 font-medium transition ${
                transferTab === t.key
                  ? 'text-[#245ce5] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[#245ce5]'
                  : 'text-[#526077] hover:text-[#191b2e]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#526077]">业态类型</label>
              <MwSelect
                aria-label="业态类型"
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
              <label className="mb-1 block text-[12px] font-medium text-[#526077]">
                <span className="text-[#a43e42]">* </span>原所属门店
              </label>
              <MwSelect
                aria-label="原所属门店"
                size="md"
                value={beforeStoreId}
                onChange={(e) => {
                  setBeforeStoreId(e.target.value);
                  setBeforeGroupId('');
                }}
                className="w-full"
              >
                <option value="">请选择原门店</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.storeName}（{s.cityName}）
                  </option>
                ))}
              </MwSelect>
            </div>

            {transferTab === 'STORE' ? (
              <>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#526077]">
                    <span className="text-[#a43e42]">* </span>目标门店
                  </label>
                  <MwSelect
                    aria-label="目标门店"
                    size="md"
                    value={afterStoreId}
                    onChange={(e) => {
                      setAfterStoreId(e.target.value);
                      setAfterGroupId('');
                    }}
                    className="w-full"
                  >
                    <option value="">请选择目标门店</option>
                    {stores
                      .filter((s) => s.id !== beforeStoreId)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.storeName}（{s.cityName}）
                        </option>
                      ))}
                  </MwSelect>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#526077]">目标门店分组（可选）</label>
                  <MwSelect
                    aria-label="目标门店分组"
                    size="md"
                    value={afterGroupId}
                    onChange={(e) => setAfterGroupId(e.target.value)}
                    disabled={!afterStoreId || afterStoreGroups.length === 0}
                    className="w-full"
                  >
                    <option value="">{afterStoreGroups.length === 0 ? '该门店暂无分组' : '不指定分组'}</option>
                    {afterStoreGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.groupName}
                      </option>
                    ))}
                  </MwSelect>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#526077]">
                    <span className="text-[#a43e42]">* </span>原门店分组
                  </label>
                  <MwSelect
                    aria-label="原门店分组"
                    size="md"
                    value={beforeGroupId}
                    onChange={(e) => setBeforeGroupId(e.target.value)}
                    disabled={beforeStoreGroups.length === 0}
                    className="w-full"
                  >
                    <option value="">{beforeStoreGroups.length === 0 ? '当前门店无分组' : '请选择原分组'}</option>
                    {beforeStoreGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.groupName}
                      </option>
                    ))}
                  </MwSelect>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#526077]">
                    <span className="text-[#a43e42]">* </span>目标分组
                  </label>
                  <MwSelect
                    aria-label="目标分组"
                    size="md"
                    value={afterGroupId}
                    onChange={(e) => setAfterGroupId(e.target.value)}
                    disabled={beforeStoreGroups.length === 0}
                    className="w-full"
                  >
                    <option value="">请选择目标分组</option>
                    {beforeStoreGroups
                      .filter((g) => g.id !== beforeGroupId)
                      .map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.groupName}
                        </option>
                      ))}
                  </MwSelect>
                </div>
              </>
            )}
          </div>

          {noGroupForBeforeStore && (
            <div className="rounded-[10px] border border-[#f3d9a8] bg-[#fef7ec] px-3 py-2 text-[12px] text-[#9a5b10]">
              当前所选门店暂无门店分组，请先前往「设置 → 组织架构」维护门店分组后再执行本组房源转移。
            </div>
          )}

          <div className="rounded-[12px] border border-[#bfd6ff] bg-[#f4f8ff] p-3.5 text-[12px] text-[#4f5368]">
            <div className="font-semibold text-[#185bb1]">转移规则与编号说明</div>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-[11.5px]">
              <li>目标门店必须已配置房源编号前缀（houseCodePrefix），未配置时将提示错误码 10104 拦截。</li>
              <li>转移后保留全部既有房源编号（houseCode）不变，已结清历史流水保持原门店归属，未结清账单、有效合同与工单同步迁移。</li>
            </ul>
          </div>

          {preview && (
            <div className="space-y-2 rounded-[12px] border border-[#bfe5d2] bg-[#edf8f2] p-3.5 text-[12px]">
              <div className="font-semibold text-[#216c54]">受影响数据试算预览</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 font-mono tabular-nums text-[#191b2e]">
                <div>受影响项目/套：{preview.housingCount}</div>
                <div>受影响房间：{preview.roomCount}</div>
                <div>未完结合同：{preview.contractCount}</div>
                <div>未关闭工单：{preview.workOrderCount}</div>
              </div>
              {preview.items.length > 0 && (
                <div className="max-h-28 overflow-y-auto rounded-[8px] border border-[#bfe5d2] bg-white p-2 text-[11.5px] text-[#526077]">
                  {preview.items.map((it) => (
                    <span key={it.id} className="mr-2 inline-block font-mono">
                      [{it.houseCode}] {it.doorNumber}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#edf1f7] bg-[#f8fafc] px-5 py-3">
          <button type="button" disabled={submitting} onClick={onClose} className="mw-btn-secondary px-3.5 py-1.5 text-[12px]">
            取消
          </button>
          <button
            type="button"
            disabled={previewLoading || submitting || noGroupForBeforeStore}
            onClick={() => void handlePreview()}
            className="mw-btn-secondary px-3.5 py-1.5 text-[12px] font-medium text-[#245ce5] disabled:opacity-50"
          >
            {previewLoading ? '试算中...' : '预览影响范围'}
          </button>
          <button
            type="button"
            disabled={submitting || previewLoading || noGroupForBeforeStore}
            onClick={() => void handleExecute()}
            className="mw-btn-primary px-4 py-1.5 text-[12px] font-medium disabled:opacity-50"
          >
            {submitting ? '转移中...' : '确认转移'}
          </button>
        </div>
      </div>
    </div>
  );
}
