'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Boxes,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  PackagePlus,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';
import { QftDetailModal } from '@/components/qft-detail-modal';
import { QftPagination } from '@/components/qft-pagination';
import { apiDownloadFile, apiRequest } from '@/lib/api';
import { normalizeMoneyInput } from '@/lib/format';
import {
  ASSET_CATEGORY_LABELS,
  ASSET_SOURCE_LABELS,
  ASSET_STATUS_BADGES,
  GOODS_CHANNEL_SOURCE_LABELS,
  GOODS_OPERATION_LABELS,
  GOODS_ORDER_STATUS_BADGES,
} from '@/lib/labels';

interface AssetRow {
  id: string;
  assetCode: string;
  storeId: string | null;
  storeName: string | null;
  housingId: string | null;
  roomId: string | null;
  roomAddress: string | null;
  assetName: string;
  categoryCode: string;
  brandModel: string | null;
  sourceType: string;
  quantity: number;
  unitPrice: string;
  totalValue: string;
  assetStatus: string;
  purchaseDate: string | null;
  warrantyUntil: string | null;
  remark: string | null;
  createdAt: string;
  updatedAt: string;
}

interface AssetSummary {
  totalCount: number;
  totalQuantity: number;
  totalValue: string;
  byStatus: { IN_USE: number; IDLE: number; DAMAGED: number; SCRAPPED: number };
  byCategory: Record<string, { count: number; quantity: number; totalValue: string }>;
}

interface GoodsWorkOrderRow {
  id: string;
  orderNo: string;
  storeId: string | null;
  storeName: string | null;
  housingId: string | null;
  roomId: string | null;
  targetRoomId: string | null;
  roomAddress: string;
  operationType: 'ADD_ITEM' | 'REMOVE_ITEM' | 'REPLACE_ITEM';
  channelSource: string;
  channelSourceLabel: string;
  assetId: string | null;
  itemName: string;
  quantity: number;
  unitPrice: string;
  totalAmount: string;
  orderStatus: 'PENDING' | 'COMPLETED' | 'CANCELLED';
  handlerMemberId: string | null;
  handlerName: string | null;
  executedAt: string | null;
  remark: string | null;
  createdAt: string;
  updatedAt: string;
}

interface GoodsStatistics {
  totalCount: number;
  total: number;
  pendingCount: number;
  completedCount: number;
  cancelledCount: number;
  totalAmount: string;
  byOperationType: { ADD_ITEM: number; REMOVE_ITEM: number; REPLACE_ITEM: number };
  byChannelSource: Record<string, number>;
}

interface RoomOption {
  id: string;
  storeId: string;
  housingId: string;
  businessType: string;
  houseCode: string;
  communityName?: string;
  doorNumber?: string;
  roomNumber?: string;
}

interface ImportDraftItem {
  assetName: string;
  categoryCode: string;
  brandModel?: string;
  sourceType: string;
  quantity: number;
  unitPrice: string;
  assetStatus: string;
  roomAddress?: string;
}

function AssetsContent() {
  const { profile, hasPermission } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const urlTab = searchParams.get('tab') === 'goods-orders' ? 'goods-orders' : 'assets';
  const [tab, setTab] = useState<'assets' | 'goods-orders'>(urlTab);
  useEffect(() => {
    setTab(urlTab);
  }, [urlTab]);

  // Tab 1: Assets state
  const [assetStoreFilter, setAssetStoreFilter] = useState('');
  const [assetCategoryFilter, setAssetCategoryFilter] = useState('');
  const [assetStatusFilter, setAssetStatusFilter] = useState('');
  const [assetRoomFilter, setAssetRoomFilter] = useState('');
  const [assetKeyword, setAssetKeyword] = useState('');
  const [assetPage, setAssetPage] = useState(1);
  const [assetPageSize, setAssetPageSize] = useState(20);

  // Tab 2: Goods work orders state
  const [goodsStoreFilter, setGoodsStoreFilter] = useState('');
  const [goodsOpFilter, setGoodsOpFilter] = useState('');
  const [goodsChannelFilter, setGoodsChannelFilter] = useState('');
  const [goodsStatusFilter, setGoodsStatusFilter] = useState('');
  const [goodsKeyword, setGoodsKeyword] = useState('');
  const [goodsPage, setGoodsPage] = useState(1);
  const [goodsPageSize, setGoodsPageSize] = useState(20);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Asset Modals
  const [assetFormOpen, setAssetFormOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<AssetRow | null>(null);
  const [savingAsset, setSavingAsset] = useState(false);
  const [assetForm, setAssetForm] = useState({
    assetCode: '',
    assetName: '',
    categoryCode: 'APPLIANCE',
    brandModel: '',
    storeId: '',
    housingId: '',
    roomId: '',
    roomAddress: '',
    sourceType: 'NEW_PURCHASE',
    quantity: '1',
    unitPrice: '1200.00',
    assetStatus: 'IN_USE',
    purchaseDate: '',
    warrantyUntil: '',
    remark: '',
  });
  const [detailAsset, setDetailAsset] = useState<AssetRow | null>(null);
  const [deleteAssetTarget, setDeleteAssetTarget] = useState<AssetRow | null>(null);

  // Batch Import Modal
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState(
    '滚筒洗衣机,APPLIANCE,海尔EG100,NEW_PURCHASE,1,1899.00,IN_USE,集中式公寓301室\n双人实木床,FURNITURE,源氏木语1.5m,NEW_PURCHASE,1,1299.00,IN_USE,集中式公寓301室',
  );
  const [importRows, setImportRows] = useState<ImportDraftItem[]>([]);
  const [importing, setImporting] = useState(false);

  // Goods Work Order Modals
  const [goodsFormOpen, setGoodsFormOpen] = useState(false);
  const [savingGoods, setSavingGoods] = useState(false);
  const [goodsForm, setGoodsForm] = useState({
    roomId: '',
    targetRoomId: '',
    storeId: '',
    housingId: '',
    roomAddress: '',
    operationType: 'ADD_ITEM' as 'ADD_ITEM' | 'REMOVE_ITEM' | 'REPLACE_ITEM',
    channelSource: 'NEW_PURCHASE',
    assetId: '',
    itemName: '',
    quantity: '1',
    unitPrice: '500.00',
    handlerMemberId: '',
    handlerName: '',
    remark: '',
  });
  const [detailGoods, setDetailGoods] = useState<GoodsWorkOrderRow | null>(null);
  const [deleteGoodsTarget, setDeleteGoodsTarget] = useState<GoodsWorkOrderRow | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const canAssetImport = hasPermission(AUTH_CODES.ASSET_IMPORT) || hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE);
  const canAssetExport = hasPermission(AUTH_CODES.ASSET_EXPORT) || hasPermission(AUTH_CODES.ASSET_VIEW);
  const canAssetDelete = hasPermission(AUTH_CODES.ASSET_DELETE) || hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE);
  const canGoodsOperate =
    hasPermission(AUTH_CODES.GOODS_WORK_ORDER_OPERATE) || hasPermission(AUTH_CODES.LEASE_HOUSING_WRITE);
  const canGoodsExport =
    hasPermission(AUTH_CODES.GOODS_WORK_ORDER_EXPORT) || hasPermission(AUTH_CODES.GOODS_WORK_ORDER_VIEW);

  const switchTab = (next: 'assets' | 'goods-orders') => {
    setTab(next);
    setErrorMsg(null);
    router.replace(next === 'goods-orders' ? '/assets?tab=goods-orders' : '/assets');
  };

  // Queries
  const { data: stores } = useQuery({
    queryKey: ['assets-stores', profile?.companyId],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<Array<{ id: string; storeName: string }>>('/api/v1/org/stores?pageSize=100')).data,
  });

  const { data: allRooms } = useQuery({
    queryKey: ['assets-rooms-all', profile?.companyId],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<RoomOption[]>('/api/v1/rooms?pageSize=100')).data,
  });

  const { data: centralizedRooms } = useQuery({
    queryKey: ['assets-rooms-centralized', profile?.companyId],
    enabled: Boolean(profile && (goodsFormOpen || tab === 'goods-orders')),
    queryFn: async () =>
      (await apiRequest<RoomOption[]>('/api/v1/rooms?businessType=CENTRALIZED&pageSize=100')).data,
  });

  const { data: members } = useQuery({
    queryKey: ['assets-members', profile?.companyId],
    enabled: Boolean(profile && goodsFormOpen),
    queryFn: async () =>
      (await apiRequest<Array<{ id: string; displayName: string }>>('/api/v1/org/members?pageSize=100')).data,
  });

  // Assets Queries
  const assetQueryParams = new URLSearchParams({
    page: String(Math.max(1, assetPage)),
    pageSize: String(Math.min(100, Math.max(1, assetPageSize))),
  });
  if (assetStoreFilter) assetQueryParams.set('storeId', assetStoreFilter);
  if (assetCategoryFilter) assetQueryParams.set('categoryCode', assetCategoryFilter);
  if (assetStatusFilter) assetQueryParams.set('assetStatus', assetStatusFilter);
  if (assetRoomFilter) assetQueryParams.set('roomId', assetRoomFilter);
  if (assetKeyword.trim()) assetQueryParams.set('keyword', assetKeyword.trim());

  const assetExportParams = new URLSearchParams();
  if (assetStoreFilter) assetExportParams.set('storeId', assetStoreFilter);
  if (assetCategoryFilter) assetExportParams.set('categoryCode', assetCategoryFilter);
  if (assetStatusFilter) assetExportParams.set('assetStatus', assetStatusFilter);
  if (assetRoomFilter) assetExportParams.set('roomId', assetRoomFilter);
  if (assetKeyword.trim()) assetExportParams.set('keyword', assetKeyword.trim());

  const { data: assetSummary } = useQuery({
    queryKey: ['assets-summary', profile?.companyId, assetStoreFilter, assetRoomFilter],
    enabled: Boolean(profile && tab === 'assets'),
    queryFn: async () => {
      const sp = new URLSearchParams();
      if (assetStoreFilter) sp.set('storeId', assetStoreFilter);
      if (assetRoomFilter) sp.set('roomId', assetRoomFilter);
      return (await apiRequest<AssetSummary>(`/api/v1/assets/summary?${sp.toString()}`)).data;
    },
  });

  const { data: assetListRes, isLoading: assetLoading } = useQuery({
    queryKey: [
      'assets-list',
      profile?.companyId,
      assetStoreFilter,
      assetCategoryFilter,
      assetStatusFilter,
      assetRoomFilter,
      assetKeyword,
      assetPage,
      assetPageSize,
    ],
    enabled: Boolean(profile && tab === 'assets'),
    queryFn: async () => apiRequest<AssetRow[]>(`/api/v1/assets?${assetQueryParams.toString()}`),
  });

  // Goods Work Orders Queries
  const goodsQueryParams = new URLSearchParams({
    page: String(Math.max(1, goodsPage)),
    pageSize: String(Math.min(100, Math.max(1, goodsPageSize))),
  });
  if (goodsStoreFilter) goodsQueryParams.set('storeId', goodsStoreFilter);
  if (goodsOpFilter) goodsQueryParams.set('operationType', goodsOpFilter);
  if (goodsChannelFilter) goodsQueryParams.set('channelSource', goodsChannelFilter);
  if (goodsStatusFilter) goodsQueryParams.set('orderStatus', goodsStatusFilter);
  if (goodsKeyword.trim()) goodsQueryParams.set('keyword', goodsKeyword.trim());

  const goodsExportParams = new URLSearchParams();
  if (goodsStoreFilter) goodsExportParams.set('storeId', goodsStoreFilter);
  if (goodsOpFilter) goodsExportParams.set('operationType', goodsOpFilter);
  if (goodsChannelFilter) goodsExportParams.set('channelSource', goodsChannelFilter);
  if (goodsStatusFilter) goodsExportParams.set('orderStatus', goodsStatusFilter);
  if (goodsKeyword.trim()) goodsExportParams.set('keyword', goodsKeyword.trim());

  const { data: goodsStats } = useQuery({
    queryKey: ['goods-orders-stats', profile?.companyId, goodsStoreFilter],
    enabled: Boolean(profile && tab === 'goods-orders'),
    queryFn: async () => {
      const sp = new URLSearchParams();
      if (goodsStoreFilter) sp.set('storeId', goodsStoreFilter);
      return (await apiRequest<GoodsStatistics>(`/api/v1/goods-work-orders/statistics?${sp.toString()}`)).data;
    },
  });

  const { data: goodsListRes, isLoading: goodsLoading } = useQuery({
    queryKey: [
      'goods-orders-list',
      profile?.companyId,
      goodsStoreFilter,
      goodsOpFilter,
      goodsChannelFilter,
      goodsStatusFilter,
      goodsKeyword,
      goodsPage,
      goodsPageSize,
    ],
    enabled: Boolean(profile && tab === 'goods-orders'),
    queryFn: async () => apiRequest<GoodsWorkOrderRow[]>(`/api/v1/goods-work-orders?${goodsQueryParams.toString()}`),
  });

  const assets = assetListRes?.data ?? [];
  const assetTotal = assetListRes?.meta?.pagination?.total ?? assets.length;
  const goodsOrders = goodsListRes?.data ?? [];
  const goodsTotal = goodsListRes?.meta?.pagination?.total ?? goodsOrders.length;

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['assets-list'] }),
      queryClient.invalidateQueries({ queryKey: ['assets-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['goods-orders-list'] }),
      queryClient.invalidateQueries({ queryKey: ['goods-orders-stats'] }),
    ]);
  };

  // Asset Handlers
  const openCreateAsset = () => {
    setEditingAsset(null);
    setModalError(null);
    setAssetForm({
      assetCode: '',
      assetName: '',
      categoryCode: 'APPLIANCE',
      brandModel: '',
      storeId: stores?.[0]?.id || '',
      housingId: '',
      roomId: '',
      roomAddress: '',
      sourceType: 'NEW_PURCHASE',
      quantity: '1',
      unitPrice: '1200.00',
      assetStatus: 'IN_USE',
      purchaseDate: new Date().toISOString().slice(0, 10),
      warrantyUntil: '',
      remark: '',
    });
    setAssetFormOpen(true);
  };

  const openEditAsset = (a: AssetRow) => {
    setEditingAsset(a);
    setModalError(null);
    setAssetForm({
      assetCode: a.assetCode,
      assetName: a.assetName,
      categoryCode: a.categoryCode,
      brandModel: a.brandModel || '',
      storeId: a.storeId || '',
      housingId: a.housingId || '',
      roomId: a.roomId || '',
      roomAddress: a.roomAddress || '',
      sourceType: a.sourceType,
      quantity: String(a.quantity),
      unitPrice: a.unitPrice,
      assetStatus: a.assetStatus,
      purchaseDate: a.purchaseDate ? a.purchaseDate.slice(0, 10) : '',
      warrantyUntil: a.warrantyUntil ? a.warrantyUntil.slice(0, 10) : '',
      remark: a.remark || '',
    });
    setAssetFormOpen(true);
  };

  const handlePickAssetRoom = (roomId: string) => {
    const r = allRooms?.find((item) => item.id === roomId);
    if (!r) {
      setAssetForm((prev) => ({ ...prev, roomId: '' }));
      return;
    }
    const addr = [r.communityName, r.doorNumber, r.roomNumber].filter(Boolean).join(' ');
    setAssetForm((prev) => ({
      ...prev,
      roomId: r.id,
      housingId: r.housingId,
      storeId: r.storeId || prev.storeId,
      roomAddress: addr || prev.roomAddress,
    }));
  };

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!assetForm.assetName.trim()) {
      setModalError('请填写资产名称');
      return;
    }
    setSavingAsset(true);
    try {
      const payload = {
        ...(assetForm.assetCode.trim() ? { assetCode: assetForm.assetCode.trim() } : {}),
        assetName: assetForm.assetName.trim(),
        categoryCode: assetForm.categoryCode,
        brandModel: assetForm.brandModel.trim() || null,
        storeId: assetForm.storeId || null,
        housingId: assetForm.housingId || null,
        roomId: assetForm.roomId || null,
        roomAddress: assetForm.roomAddress.trim() || null,
        sourceType: assetForm.sourceType,
        quantity: Math.max(1, Number(assetForm.quantity || 1)),
        unitPrice: normalizeMoneyInput(assetForm.unitPrice),
        assetStatus: assetForm.assetStatus,
        purchaseDate: assetForm.purchaseDate || null,
        warrantyUntil: assetForm.warrantyUntil || null,
        remark: assetForm.remark.trim() || null,
      };
      if (editingAsset) {
        await apiRequest(`/api/v1/assets/${editingAsset.id}`, { method: 'PATCH', body: payload });
        setNotice(`已更新资产「${assetForm.assetName.trim()}」`);
      } else {
        const res = await apiRequest<AssetRow>('/api/v1/assets', { method: 'POST', body: payload });
        setNotice(`已登记资产 ${res.data.assetCode}（${res.data.assetName}）`);
      }
      setAssetFormOpen(false);
      await refreshAll();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setSavingAsset(false);
    }
  };

  const handleConfirmDeleteAsset = async () => {
    if (!deleteAssetTarget) return;
    setModalError(null);
    setConfirmLoading(true);
    try {
      await apiRequest(`/api/v1/assets/${deleteAssetTarget.id}`, { method: 'DELETE' });
      setNotice(`已删除资产 ${deleteAssetTarget.assetCode}`);
      setDeleteAssetTarget(null);
      setDetailAsset(null);
      await refreshAll();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setConfirmLoading(false);
    }
  };

  // Batch Import Handlers
  const parseImportPreview = () => {
    setModalError(null);
    const trimmed = importText.trim();
    if (!trimmed) {
      setModalError('请粘贴 JSON 数组或 CSV 文本行');
      return;
    }
    try {
      if (trimmed.startsWith('[')) {
        const parsed = JSON.parse(trimmed) as Array<Partial<ImportDraftItem>>;
        if (!Array.isArray(parsed) || parsed.length === 0) {
          setModalError('JSON 数组中没有有效的资产条目');
          return;
        }
        setImportRows(
          parsed.map((r) => ({
            assetName: String(r.assetName || '').trim(),
            categoryCode: String(r.categoryCode || 'APPLIANCE'),
            brandModel: r.brandModel ? String(r.brandModel) : '',
            sourceType: String(r.sourceType || 'NEW_PURCHASE'),
            quantity: Math.max(1, Number(r.quantity || 1)),
            unitPrice: normalizeMoneyInput(String(r.unitPrice || '0.00')),
            assetStatus: String(r.assetStatus || 'IN_USE'),
            roomAddress: r.roomAddress ? String(r.roomAddress) : '',
          })),
        );
        return;
      }

      const lines = trimmed
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const parsedRows: ImportDraftItem[] = lines.map((line) => {
        const cols = line.split(/[,，\t]/).map((c) => c.trim());
        return {
          assetName: cols[0] || '',
          categoryCode: cols[1] || 'APPLIANCE',
          brandModel: cols[2] || '',
          sourceType: cols[3] || 'NEW_PURCHASE',
          quantity: Math.max(1, Number(cols[4] || 1)),
          unitPrice: normalizeMoneyInput(cols[5] || '0.00'),
          assetStatus: cols[6] || 'IN_USE',
          roomAddress: cols[7] || '',
        };
      });
      setImportRows(parsedRows.filter((r) => r.assetName.length > 0));
    } catch (err) {
      setModalError(`解析失败：${(err as Error).message}`);
    }
  };

  const handleSubmitImport = async () => {
    if (importRows.length === 0) {
      setModalError('请先解析预览或添加至少一行资产记录');
      return;
    }
    setModalError(null);
    setImporting(true);
    try {
      const res = await apiRequest<{ importedCount: number }>('/api/v1/assets/import', {
        method: 'POST',
        body: {
          items: importRows.map((r) => ({
            assetName: r.assetName.trim(),
            categoryCode: r.categoryCode || 'OTHER',
            brandModel: r.brandModel?.trim() || null,
            sourceType: r.sourceType || 'NEW_PURCHASE',
            quantity: Math.max(1, Number(r.quantity || 1)),
            unitPrice: normalizeMoneyInput(r.unitPrice),
            assetStatus: r.assetStatus || 'IN_USE',
            roomAddress: r.roomAddress?.trim() || null,
          })),
        },
      });
      setImportOpen(false);
      setNotice(`批量导入成功：共入库 ${res.data.importedCount} 项房间资产`);
      await refreshAll();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setImporting(false);
    }
  };

  // Goods Work Order Handlers
  const openCreateGoodsOrder = () => {
    setModalError(null);
    const firstCent = centralizedRooms?.[0];
    const addr = firstCent
      ? [firstCent.communityName, firstCent.doorNumber, firstCent.roomNumber].filter(Boolean).join(' ')
      : '';
    setGoodsForm({
      roomId: firstCent?.id || '',
      targetRoomId: '',
      storeId: firstCent?.storeId || stores?.[0]?.id || '',
      housingId: firstCent?.housingId || '',
      roomAddress: addr,
      operationType: 'ADD_ITEM',
      channelSource: 'NEW_PURCHASE',
      assetId: '',
      itemName: '',
      quantity: '1',
      unitPrice: '500.00',
      handlerMemberId: profile?.memberId || '',
      handlerName: profile?.displayName || '',
      remark: '',
    });
    setGoodsFormOpen(true);
  };

  const handlePickCentralizedRoom = (roomId: string) => {
    const r = centralizedRooms?.find((item) => item.id === roomId);
    if (!r) {
      setGoodsForm((prev) => ({ ...prev, roomId: '' }));
      return;
    }
    const addr = [r.communityName, r.doorNumber, r.roomNumber].filter(Boolean).join(' ');
    setGoodsForm((prev) => ({
      ...prev,
      roomId: r.id,
      housingId: r.housingId,
      storeId: r.storeId || prev.storeId,
      roomAddress: addr || prev.roomAddress,
    }));
  };

  const handleSaveGoodsOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!goodsForm.roomId && !goodsForm.housingId) {
      setModalError('集中物品工单必须关联集中式房源/房间');
      return;
    }
    if (!goodsForm.roomAddress.trim() || !goodsForm.itemName.trim()) {
      setModalError('请填写集中房间地址与物品名称');
      return;
    }
    setSavingGoods(true);
    try {
      const pickedMember = members?.find((m) => m.id === goodsForm.handlerMemberId);
      const res = await apiRequest<GoodsWorkOrderRow>('/api/v1/goods-work-orders', {
        method: 'POST',
        body: {
          storeId: goodsForm.storeId || null,
          housingId: goodsForm.housingId || null,
          roomId: goodsForm.roomId || null,
          targetRoomId: goodsForm.targetRoomId || null,
          roomAddress: goodsForm.roomAddress.trim(),
          operationType: goodsForm.operationType,
          channelSource: goodsForm.channelSource,
          assetId: goodsForm.assetId || null,
          itemName: goodsForm.itemName.trim(),
          quantity: Math.max(1, Number(goodsForm.quantity || 1)),
          unitPrice: normalizeMoneyInput(goodsForm.unitPrice),
          handlerMemberId: goodsForm.handlerMemberId || null,
          handlerName: pickedMember?.displayName || goodsForm.handlerName.trim() || null,
          remark: goodsForm.remark.trim() || null,
        },
      });
      setGoodsFormOpen(false);
      setNotice(`已新建集中物品工单 ${res.data.orderNo}`);
      await refreshAll();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setSavingGoods(false);
    }
  };

  const handleTransitionGoodsStatus = async (row: GoodsWorkOrderRow, nextStatus: 'COMPLETED' | 'CANCELLED') => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/goods-work-orders/${row.id}`, {
        method: 'PATCH',
        body: {
          orderStatus: nextStatus,
          ...(nextStatus === 'COMPLETED' ? { executedAt: new Date().toISOString() } : {}),
        },
      });
      setNotice(`物品工单 ${row.orderNo} 已更新为「${GOODS_ORDER_STATUS_BADGES[nextStatus]?.label}」`);
      setDetailGoods(null);
      await refreshAll();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleConfirmDeleteGoods = async () => {
    if (!deleteGoodsTarget) return;
    setModalError(null);
    setConfirmLoading(true);
    try {
      await apiRequest(`/api/v1/goods-work-orders/${deleteGoodsTarget.id}`, { method: 'DELETE' });
      setNotice(`已删除集中物品工单 ${deleteGoodsTarget.orderNo}`);
      setDeleteGoodsTarget(null);
      setDetailGoods(null);
      await refreshAll();
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setConfirmLoading(false);
    }
  };

  return (
    <AppShell>
      <div className="mw-saas-sheet">
        <h1 className="sr-only">资产管理</h1>

        {/* Toolbar (QFT 72566 资产管理 & QFT 42598 物品工单) */}
        <div className="mw-saas-sheet-toolbar">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => switchTab('assets')}
              className={`relative inline-flex items-center gap-1.5 whitespace-nowrap py-1.5 text-[13.5px] transition ${
                tab === 'assets'
                  ? 'font-semibold text-[#245ce5] after:absolute after:inset-x-0 after:-bottom-[10px] after:h-[2px] after:bg-[#245ce5]'
                  : 'text-[#526077] hover:text-[#191b2e]'
              }`}
            >
              <Boxes className="h-3.5 w-3.5" />
              资产管理
            </button>
            <button
              type="button"
              onClick={() => switchTab('goods-orders')}
              className={`relative inline-flex items-center gap-1.5 whitespace-nowrap py-1.5 text-[13.5px] transition ${
                tab === 'goods-orders'
                  ? 'font-semibold text-[#245ce5] after:absolute after:inset-x-0 after:-bottom-[10px] after:h-[2px] after:bg-[#245ce5]'
                  : 'text-[#526077] hover:text-[#191b2e]'
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5" />
              物品工单
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tab === 'assets' ? (
              <>
                {canAssetImport && (
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setImportRows([]);
                      setImportOpen(true);
                    }}
                    className="mw-btn mw-btn-primary"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    批量导入
                  </button>
                )}
                {canAssetExport && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      void apiDownloadFile(
                        `/api/v1/assets/export?${assetExportParams.toString()}`,
                        '资产导出.xlsx',
                      ).catch((err) => setErrorMsg((err as Error).message));
                    }}
                    className="mw-btn mw-btn-outline"
                  >
                    <Download className="h-3.5 w-3.5 text-[#245ce5]" />
                    资产导出
                  </button>
                )}
                {canAssetImport && (
                  <button type="button" onClick={openCreateAsset} className="mw-btn mw-btn-outline">
                    <Plus className="h-3.5 w-3.5 text-[#245ce5]" />
                    添加
                  </button>
                )}
              </>
            ) : (
              <>
                {canGoodsExport && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      void apiDownloadFile(
                        `/api/v1/goods-work-orders/export?${goodsExportParams.toString()}`,
                        '物品工单.xlsx',
                      ).catch((err) => setErrorMsg((err as Error).message));
                    }}
                    className="mw-btn mw-btn-outline"
                  >
                    <Download className="h-3.5 w-3.5 text-[#245ce5]" />
                    导出
                  </button>
                )}
                {canGoodsOperate && (
                  <button type="button" onClick={openCreateGoodsOrder} className="mw-btn mw-btn-primary">
                    <PackagePlus className="h-3.5 w-3.5" />
                    物品增配
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Summary & Filters */}
        {tab === 'assets' ? (
          <div className="mw-saas-sheet-filters flex-col items-stretch">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] tabular-nums">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[#dce4ec] bg-white px-3 py-0.5 text-[#526077]">
                  资产总项数 <strong className="text-[#191b2e]">{assetSummary?.totalCount ?? 0}</strong>
                </span>
                <span className="rounded-full border border-[#dce4ec] bg-white px-3 py-0.5 text-[#526077]">
                  总件数 <strong className="text-[#191b2e]">{assetSummary?.totalQuantity ?? 0}</strong>
                </span>
                <span className="rounded-full border border-[#bfe5d2] bg-[#edf8f2] px-3 py-0.5 text-[#216c54]">
                  使用中 {assetSummary?.byStatus?.IN_USE ?? 0}
                </span>
                <span className="rounded-full border border-[#bfd6ff] bg-[#e4eeff] px-3 py-0.5 text-[#185bb1]">
                  闲置 {assetSummary?.byStatus?.IDLE ?? 0}
                </span>
                <span className="rounded-full border border-[#f3d9a8] bg-[#fef7ec] px-3 py-0.5 text-[#9a5b10]">
                  故障损坏 {assetSummary?.byStatus?.DAMAGED ?? 0}
                </span>
                <span className="rounded-full border border-[#f3c9cb] bg-[#fff6f5] px-3 py-0.5 text-[#a43e42]">
                  已报废 {assetSummary?.byStatus?.SCRAPPED ?? 0}
                </span>
              </div>
              <div className="font-mono text-[#526077]">
                资产总价值：<strong className="text-[#185bb1]">¥{assetSummary?.totalValue ?? '0.00'}</strong>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <MwSelect
                aria-label="筛选门店"
                size="xs"
                value={assetStoreFilter}
                onChange={(e) => {
                  setAssetStoreFilter(e.target.value);
                  setAssetPage(1);
                }}
                className="w-36"
              >
                <option value="">全部门店</option>
                {(stores ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.storeName}
                  </option>
                ))}
              </MwSelect>

              <MwSelect
                aria-label="筛选分类"
                size="xs"
                value={assetCategoryFilter}
                onChange={(e) => {
                  setAssetCategoryFilter(e.target.value);
                  setAssetPage(1);
                }}
                className="w-32"
              >
                <option value="">全部分类</option>
                {Object.entries(ASSET_CATEGORY_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </MwSelect>

              <MwSelect
                aria-label="筛选资产状态"
                size="xs"
                value={assetStatusFilter}
                onChange={(e) => {
                  setAssetStatusFilter(e.target.value);
                  setAssetPage(1);
                }}
                className="w-32"
              >
                <option value="">全部状态</option>
                {Object.entries(ASSET_STATUS_BADGES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </MwSelect>

              <MwSelect
                aria-label="筛选关联房间"
                size="xs"
                value={assetRoomFilter}
                onChange={(e) => {
                  setAssetRoomFilter(e.target.value);
                  setAssetPage(1);
                }}
                className="w-44"
              >
                <option value="">全部房间</option>
                {(allRooms ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.houseCode} · {r.roomNumber || ''}
                  </option>
                ))}
              </MwSelect>

              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#8b8fa3]" />
                <input
                  type="text"
                  value={assetKeyword}
                  onChange={(e) => {
                    setAssetKeyword(e.target.value);
                    setAssetPage(1);
                  }}
                  placeholder="搜资产编码 / 名称 / 品牌 / 房间"
                  className="mw-input w-56 pl-8"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setAssetStoreFilter('');
                  setAssetCategoryFilter('');
                  setAssetStatusFilter('');
                  setAssetRoomFilter('');
                  setAssetKeyword('');
                  setAssetPage(1);
                }}
                className="mw-btn mw-btn-outline"
              >
                <RotateCcw className="h-3 w-3" />
                重置
              </button>
            </div>
          </div>
        ) : (
          <div className="mw-saas-sheet-filters flex-col items-stretch">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] tabular-nums">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[#dce4ec] bg-white px-3 py-0.5 text-[#526077]">
                  工单总数 <strong className="text-[#191b2e]">{goodsStats?.totalCount ?? 0}</strong>
                </span>
                <span className="rounded-full border border-[#f3d9a8] bg-[#fef7ec] px-3 py-0.5 text-[#9a5b10]">
                  待处理 {goodsStats?.pendingCount ?? 0}
                </span>
                <span className="rounded-full border border-[#bfe5d2] bg-[#edf8f2] px-3 py-0.5 text-[#216c54]">
                  已完成 {goodsStats?.completedCount ?? 0}
                </span>
                <span className="rounded-full border border-[#dce4ec] bg-[#f3f6fa] px-3 py-0.5 text-[#647189]">
                  已取消 {goodsStats?.cancelledCount ?? 0}
                </span>
                <span className="rounded-full border border-[#bfd6ff] bg-[#e4eeff] px-3 py-0.5 text-[#185bb1]">
                  增配 {goodsStats?.byOperationType?.ADD_ITEM ?? 0} · 搬出{' '}
                  {goodsStats?.byOperationType?.REMOVE_ITEM ?? 0} · 置换{' '}
                  {goodsStats?.byOperationType?.REPLACE_ITEM ?? 0}
                </span>
              </div>
              <div className="font-mono text-[#526077]">
                物品总金额：<strong className="text-[#185bb1]">¥{goodsStats?.totalAmount ?? '0.00'}</strong>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <MwSelect
                aria-label="筛选门店"
                size="xs"
                value={goodsStoreFilter}
                onChange={(e) => {
                  setGoodsStoreFilter(e.target.value);
                  setGoodsPage(1);
                }}
                className="w-36"
              >
                <option value="">全部门店</option>
                {(stores ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.storeName}
                  </option>
                ))}
              </MwSelect>

              <MwSelect
                aria-label="筛选操作类型"
                size="xs"
                value={goodsOpFilter}
                onChange={(e) => {
                  setGoodsOpFilter(e.target.value);
                  setGoodsPage(1);
                }}
                className="w-32"
              >
                <option value="">全部操作</option>
                <option value="ADD_ITEM">物品增配</option>
                <option value="REMOVE_ITEM">物品搬出</option>
                <option value="REPLACE_ITEM">物品置换</option>
              </MwSelect>

              <MwSelect
                aria-label="筛选渠道来源"
                size="xs"
                value={goodsChannelFilter}
                onChange={(e) => {
                  setGoodsChannelFilter(e.target.value);
                  setGoodsPage(1);
                }}
                className="w-36"
              >
                <option value="">全部渠道来源</option>
                {Object.entries(GOODS_CHANNEL_SOURCE_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </MwSelect>

              <MwSelect
                aria-label="筛选工单状态"
                size="xs"
                value={goodsStatusFilter}
                onChange={(e) => {
                  setGoodsStatusFilter(e.target.value);
                  setGoodsPage(1);
                }}
                className="w-28"
              >
                <option value="">全部状态</option>
                <option value="PENDING">待处理</option>
                <option value="COMPLETED">已完成</option>
                <option value="CANCELLED">已取消</option>
              </MwSelect>

              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#8b8fa3]" />
                <input
                  type="text"
                  value={goodsKeyword}
                  onChange={(e) => {
                    setGoodsKeyword(e.target.value);
                    setGoodsPage(1);
                  }}
                  placeholder="搜工单号 / 物品名 / 集中房间"
                  className="mw-input w-56 pl-8"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setGoodsStoreFilter('');
                  setGoodsOpFilter('');
                  setGoodsChannelFilter('');
                  setGoodsStatusFilter('');
                  setGoodsKeyword('');
                  setGoodsPage(1);
                }}
                className="mw-btn mw-btn-outline"
              >
                <RotateCcw className="h-3 w-3" />
                重置
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mx-4 mt-2.5 rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-4 py-2 text-[12px] text-[#a43e42]">
            {errorMsg}
          </div>
        )}
        {notice && (
          <div className="mx-4 mt-2.5 rounded-[10px] border border-[#bfe5d2] bg-[#edf8f2] px-4 py-2 text-[12px] text-[#216c54]">
            {notice}
          </div>
        )}

        {/* Tab Tables */}
        {tab === 'assets' ? (
          <>
            <div className="mw-saas-sheet-body">
              <table className="mw-qft-table">
                <thead>
                  <tr>
                    <th>物业地址</th>
                    <th>一类</th>
                    <th>品格型号</th>
                    <th>名称</th>
                    <th>数量</th>
                    <th>采购价</th>
                    <th>状态</th>
                    <th>备注说明</th>
                    <th className="mw-qft-sticky-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {assetLoading ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-12 text-center text-[#8b8fa3]">
                        正在加载...
                      </td>
                    </tr>
                  ) : assets.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-12 text-center text-[#8b8fa3]">
                        暂无数据
                      </td>
                    </tr>
                  ) : (
                    assets.map((a) => {
                      const badge = ASSET_STATUS_BADGES[a.assetStatus] || ASSET_STATUS_BADGES.IN_USE;
                      return (
                        <tr key={a.id}>
                          <td className="max-w-[200px] truncate font-medium text-[#191b2e]" title={a.roomAddress || ''}>
                            <button type="button" onClick={() => setDetailAsset(a)} className="text-[#245ce5] hover:underline">
                              {a.roomAddress || a.storeName || '—'}
                            </button>
                          </td>
                          <td className="whitespace-nowrap text-[#4f5368]">
                            {ASSET_CATEGORY_LABELS[a.categoryCode] || a.categoryCode}
                          </td>
                          <td className="text-[#526077]">{a.brandModel || '—'}</td>
                          <td className="font-medium text-[#191b2e]">{a.assetName}</td>
                          <td className="font-mono tabular-nums">{a.quantity}</td>
                          <td className="font-mono tabular-nums">¥{a.unitPrice}</td>
                          <td className="whitespace-nowrap">
                            <span className={badge.className}>{badge.label}</span>
                          </td>
                          <td className="max-w-[180px] truncate text-[#647189]" title={a.remark || ''}>
                            {a.remark || '—'}
                          </td>
                          <td className="mw-qft-sticky-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button type="button" onClick={() => setDetailAsset(a)} className="mw-qft-btn-view">
                                查看
                              </button>
                              {canAssetImport && (
                                <button type="button" onClick={() => openEditAsset(a)} className="mw-qft-btn-view">
                                  <Edit3 className="h-3 w-3" />
                                  编辑
                                </button>
                              )}
                              {canAssetDelete && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalError(null);
                                    setDeleteAssetTarget(a);
                                  }}
                                  className="inline-flex h-[26px] items-center rounded-[5px] border border-[#f3c9cb] bg-[#fff6f5] px-2 text-[#a43e42] hover:bg-[#fee2e2]"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <QftPagination
              page={assetPage}
              pageSize={assetPageSize}
              total={assetTotal}
              onPageChange={setAssetPage}
              onPageSizeChange={(n) => {
                setAssetPageSize(n);
                setAssetPage(1);
              }}
            />
          </>
        ) : (
          <>
            <div className="mw-saas-sheet-body">
              <table className="mw-qft-table">
                <thead>
                  <tr>
                    <th>工单编号</th>
                    <th>状态</th>
                    <th>任务类型</th>
                    <th>物业地址</th>
                    <th>物品来源</th>
                    <th>物品名称</th>
                    <th>待交付数量</th>
                    <th>发起人 / 完成人</th>
                    <th>完成时间</th>
                    <th className="mw-qft-sticky-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {goodsLoading ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-12 text-center text-[#8b8fa3]">
                        正在加载...
                      </td>
                    </tr>
                  ) : goodsOrders.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-12 text-center text-[#8b8fa3]">
                        暂无数据
                      </td>
                    </tr>
                  ) : (
                    goodsOrders.map((g) => {
                      const badge = GOODS_ORDER_STATUS_BADGES[g.orderStatus] || GOODS_ORDER_STATUS_BADGES.PENDING;
                      return (
                        <tr key={g.id}>
                          <td className="font-mono font-semibold text-[#245ce5] tabular-nums">
                            <button type="button" onClick={() => setDetailGoods(g)} className="hover:underline">
                              {g.orderNo}
                            </button>
                          </td>
                          <td className="whitespace-nowrap">
                            <span className={badge.className}>{badge.label}</span>
                          </td>
                          <td className="whitespace-nowrap font-medium text-[#191b2e]">
                            {GOODS_OPERATION_LABELS[g.operationType] || g.operationType}
                          </td>
                          <td className="max-w-[200px] truncate text-[#191b2e]" title={g.roomAddress}>
                            {g.roomAddress}
                          </td>
                          <td className="whitespace-nowrap text-[#4f5368]">
                            {g.channelSourceLabel || GOODS_CHANNEL_SOURCE_LABELS[g.channelSource] || g.channelSource}
                          </td>
                          <td className="font-medium text-[#191b2e]">{g.itemName}</td>
                          <td className="font-mono tabular-nums">{g.quantity}</td>
                          <td className="whitespace-nowrap text-[#4f5368]">{g.handlerName || '—'}</td>
                          <td className="whitespace-nowrap font-mono text-[#647189] tabular-nums">
                            {g.executedAt ? g.executedAt.slice(0, 16).replace('T', ' ') : '—'}
                          </td>
                          <td className="mw-qft-sticky-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button type="button" onClick={() => setDetailGoods(g)} className="mw-qft-btn-view">
                                查看
                              </button>
                              {canGoodsOperate && g.orderStatus === 'PENDING' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleTransitionGoodsStatus(g, 'COMPLETED')}
                                    className="mw-qft-btn-more"
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    交差
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleTransitionGoodsStatus(g, 'CANCELLED')}
                                    className="mw-qft-btn-view"
                                  >
                                    <XCircle className="h-3 w-3" />
                                    取消
                                  </button>
                                </>
                              )}
                              {canGoodsOperate && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalError(null);
                                    setDeleteGoodsTarget(g);
                                  }}
                                  className="inline-flex h-[26px] items-center rounded-[5px] border border-[#f3c9cb] bg-[#fff6f5] px-2 text-[#a43e42] hover:bg-[#fee2e2]"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <QftPagination
              page={goodsPage}
              pageSize={goodsPageSize}
              total={goodsTotal}
              onPageChange={setGoodsPage}
              onPageSizeChange={(n) => {
                setGoodsPageSize(n);
                setGoodsPage(1);
              }}
            />
          </>
        )}

        {/* Asset Create / Edit Modal */}
        {assetFormOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form
              onSubmit={(e) => void handleSaveAsset(e)}
              className="w-full max-w-lg space-y-3 rounded-[16px] border border-[#dce4ec] bg-white p-6 text-[12.5px] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[#edf1f7] pb-2.5">
                <h3 className="text-[15.5px] font-semibold text-[#191b2e]">
                  {editingAsset ? `编辑资产 · ${editingAsset.assetCode}` : '新增房间资产'}
                </h3>
                <button type="button" onClick={() => setAssetFormOpen(false)} className="rounded p-1 text-[#8b8fa3]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {modalError && (
                <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">
                  {modalError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">资产名称 *</span>
                  <input
                    required
                    placeholder="如：美的1.5P变频空调"
                    value={assetForm.assetName}
                    onChange={(e) => setAssetForm({ ...assetForm, assetName: e.target.value })}
                    className="mw-input w-full"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">资产分类 *</span>
                  <MwSelect
                    size="sm"
                    value={assetForm.categoryCode}
                    onChange={(e) => setAssetForm({ ...assetForm, categoryCode: e.target.value })}
                    className="w-full"
                  >
                    {Object.entries(ASSET_CATEGORY_LABELS).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </MwSelect>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">关联房间</span>
                  <MwSelect
                    size="sm"
                    value={assetForm.roomId}
                    onChange={(e) => handlePickAssetRoom(e.target.value)}
                    className="w-full"
                  >
                    <option value="">暂不绑定具体房间</option>
                    {(allRooms ?? []).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.houseCode} · {r.communityName || ''} {r.doorNumber || ''} {r.roomNumber || ''}
                      </option>
                    ))}
                  </MwSelect>
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">归属门店</span>
                  <MwSelect
                    size="sm"
                    value={assetForm.storeId}
                    onChange={(e) => setAssetForm({ ...assetForm, storeId: e.target.value })}
                    className="w-full"
                  >
                    <option value="">公司公用资产</option>
                    {(stores ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.storeName}
                      </option>
                    ))}
                  </MwSelect>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">品牌型号</span>
                  <input
                    placeholder="如：美的KFR-35GW"
                    value={assetForm.brandModel}
                    onChange={(e) => setAssetForm({ ...assetForm, brandModel: e.target.value })}
                    className="mw-input w-full"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">资产来源</span>
                  <MwSelect
                    size="sm"
                    value={assetForm.sourceType}
                    onChange={(e) => setAssetForm({ ...assetForm, sourceType: e.target.value })}
                    className="w-full"
                  >
                    {Object.entries(ASSET_SOURCE_LABELS).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </MwSelect>
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">当前状态</span>
                  <MwSelect
                    size="sm"
                    value={assetForm.assetStatus}
                    onChange={(e) => setAssetForm({ ...assetForm, assetStatus: e.target.value })}
                    className="w-full"
                  >
                    {Object.entries(ASSET_STATUS_BADGES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </MwSelect>
                </label>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">数量</span>
                  <input
                    type="number"
                    min={1}
                    value={assetForm.quantity}
                    onChange={(e) => setAssetForm({ ...assetForm, quantity: e.target.value })}
                    className="mw-input w-full font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">单价 (元)</span>
                  <input
                    value={assetForm.unitPrice}
                    onChange={(e) => setAssetForm({ ...assetForm, unitPrice: e.target.value })}
                    className="mw-input w-full font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">采购日期</span>
                  <input
                    type="date"
                    value={assetForm.purchaseDate}
                    onChange={(e) => setAssetForm({ ...assetForm, purchaseDate: e.target.value })}
                    className="mw-input w-full"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">质保截止</span>
                  <input
                    type="date"
                    value={assetForm.warrantyUntil}
                    onChange={(e) => setAssetForm({ ...assetForm, warrantyUntil: e.target.value })}
                    className="mw-input w-full"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[11.5px] text-[#526077]">房间地址 / 位置说明</span>
                <input
                  placeholder="房间门牌或库房货位"
                  value={assetForm.roomAddress}
                  onChange={(e) => setAssetForm({ ...assetForm, roomAddress: e.target.value })}
                  className="mw-input w-full"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAssetFormOpen(false)} className="mw-btn mw-btn-outline">
                  取消
                </button>
                <button type="submit" disabled={savingAsset} className="mw-btn mw-btn-primary">
                  {savingAsset ? '保存中...' : '保存资产'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Batch Import Modal */}
        {importOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <div className="max-h-[90vh] w-full max-w-3xl space-y-3.5 overflow-y-auto rounded-[16px] border border-[#dce4ec] bg-white p-6 text-[12.5px] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#edf1f7] pb-2.5">
                <h3 className="text-[15.5px] font-semibold text-[#191b2e]">批量导入</h3>
                <button type="button" onClick={() => setImportOpen(false)} className="rounded p-1 text-[#8b8fa3]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {modalError && (
                <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">
                  {modalError}
                </div>
              )}
              <div className="text-[11.5px] text-[#526077]">
                支持 CSV（格式：<code className="font-mono">资产名称,分类代码,品牌型号,来源类型,数量,单价,状态,房间地址</code>）或 JSON 数组粘贴后解析预览：
              </div>
              <textarea
                rows={4}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                className="w-full rounded-[8px] border border-[#dce4ec] p-2.5 font-mono text-[12px] focus:border-[#245ce5] focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <button type="button" onClick={parseImportPreview} className="mw-btn mw-btn-outline">
                  解析生成预览行
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setImportRows((prev) => [
                      ...prev,
                      {
                        assetName: '新购置资产',
                        categoryCode: 'FURNITURE',
                        brandModel: '',
                        sourceType: 'NEW_PURCHASE',
                        quantity: 1,
                        unitPrice: '500.00',
                        assetStatus: 'IN_USE',
                        roomAddress: '',
                      },
                    ])
                  }
                  className="mw-btn mw-btn-outline"
                >
                  + 手动新增预览行
                </button>
                <span className="ml-auto text-[12px] text-[#526077] tabular-nums">
                  待导入 <strong className="text-[#245ce5]">{importRows.length}</strong> 条
                </span>
              </div>

              {importRows.length > 0 && (
                <div className="max-h-56 overflow-auto rounded-lg border border-[#e2e8f0]">
                  <table className="mw-qft-table">
                    <thead>
                      <tr>
                        <th>资产名称</th>
                        <th>分类</th>
                        <th>品牌型号</th>
                        <th>数量</th>
                        <th>单价</th>
                        <th>房间地址</th>
                        <th>移除</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importRows.map((r, idx) => (
                        <tr key={idx}>
                          <td className="font-medium text-[#191b2e]">{r.assetName}</td>
                          <td>{ASSET_CATEGORY_LABELS[r.categoryCode] || r.categoryCode}</td>
                          <td>{r.brandModel || '—'}</td>
                          <td className="font-mono">{r.quantity}</td>
                          <td className="font-mono">¥{r.unitPrice}</td>
                          <td>{r.roomAddress || '—'}</td>
                          <td>
                            <button
                              type="button"
                              onClick={() => setImportRows((prev) => prev.filter((_, i) => i !== idx))}
                              className="text-[#a43e42] hover:underline"
                            >
                              删行
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setImportOpen(false)} className="mw-btn mw-btn-outline">
                  取消
                </button>
                <button
                  type="button"
                  disabled={importing || importRows.length === 0}
                  onClick={() => void handleSubmitImport()}
                  className="mw-btn mw-btn-primary"
                >
                  {importing ? '导入中...' : `确认导入 (${importRows.length} 项)`}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Goods Work Order Create Modal */}
        {goodsFormOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
            <form
              onSubmit={(e) => void handleSaveGoodsOrder(e)}
              className="w-full max-w-lg space-y-3 rounded-[16px] border border-[#dce4ec] bg-white p-6 text-[12.5px] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[#edf1f7] pb-2.5">
                <h3 className="text-[15.5px] font-semibold text-[#191b2e]">物品工单</h3>
                <button type="button" onClick={() => setGoodsFormOpen(false)} className="rounded p-1 text-[#8b8fa3]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {modalError && (
                <div className="rounded-[10px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">
                  {modalError}
                </div>
              )}
              <div className="rounded-lg border border-[#bfd6ff] bg-[#e4eeff]/50 px-3 py-2 text-[11.5px] text-[#185bb1]">
                集中物品工单仅面向「集中式」业态房源/房间，支持物品增配、搬出与置换记录追踪。
              </div>

              <label className="block space-y-1">
                <span className="text-[11.5px] text-[#526077]">选择集中式房间 *</span>
                <MwSelect
                  size="sm"
                  value={goodsForm.roomId}
                  onChange={(e) => handlePickCentralizedRoom(e.target.value)}
                  className="w-full"
                >
                  <option value="">请选择集中式房源/房间</option>
                  {(centralizedRooms ?? []).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.houseCode} · {r.communityName || ''} {r.doorNumber || ''} {r.roomNumber || ''}
                    </option>
                  ))}
                </MwSelect>
              </label>

              <label className="block space-y-1">
                <span className="text-[11.5px] text-[#526077]">集中房间地址 *</span>
                <input
                  required
                  placeholder="集中公寓楼栋及房间号"
                  value={goodsForm.roomAddress}
                  onChange={(e) => setGoodsForm({ ...goodsForm, roomAddress: e.target.value })}
                  className="mw-input w-full"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">操作类型 *</span>
                  <MwSelect
                    size="sm"
                    value={goodsForm.operationType}
                    onChange={(e) =>
                      setGoodsForm({
                        ...goodsForm,
                        operationType: e.target.value as typeof goodsForm.operationType,
                      })
                    }
                    className="w-full"
                  >
                    <option value="ADD_ITEM">物品增配</option>
                    <option value="REMOVE_ITEM">物品搬出</option>
                    <option value="REPLACE_ITEM">物品置换</option>
                  </MwSelect>
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">渠道来源 / 去向 *</span>
                  <MwSelect
                    size="sm"
                    value={goodsForm.channelSource}
                    onChange={(e) => setGoodsForm({ ...goodsForm, channelSource: e.target.value })}
                    className="w-full"
                  >
                    {Object.entries(GOODS_CHANNEL_SOURCE_LABELS).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </MwSelect>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="col-span-1 space-y-1">
                  <span className="text-[11.5px] text-[#526077]">物品名称 *</span>
                  <input
                    required
                    placeholder="如：双门冰箱"
                    value={goodsForm.itemName}
                    onChange={(e) => setGoodsForm({ ...goodsForm, itemName: e.target.value })}
                    className="mw-input w-full"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">数量 *</span>
                  <input
                    type="number"
                    min={1}
                    value={goodsForm.quantity}
                    onChange={(e) => setGoodsForm({ ...goodsForm, quantity: e.target.value })}
                    className="mw-input w-full font-mono tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] text-[#526077]">单价 (元)</span>
                  <input
                    value={goodsForm.unitPrice}
                    onChange={(e) => setGoodsForm({ ...goodsForm, unitPrice: e.target.value })}
                    className="mw-input w-full font-mono tabular-nums"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[11.5px] text-[#526077]">经办人</span>
                <MwSelect
                  size="sm"
                  value={goodsForm.handlerMemberId}
                  onChange={(e) => setGoodsForm({ ...goodsForm, handlerMemberId: e.target.value })}
                  className="w-full"
                >
                  <option value="">默认当前操作人</option>
                  {(members ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName}
                    </option>
                  ))}
                </MwSelect>
              </label>

              <label className="block space-y-1">
                <span className="text-[11.5px] text-[#526077]">工单备注</span>
                <input
                  placeholder="物品型号、新旧情况或交接备注"
                  value={goodsForm.remark}
                  onChange={(e) => setGoodsForm({ ...goodsForm, remark: e.target.value })}
                  className="mw-input w-full"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setGoodsFormOpen(false)} className="mw-btn mw-btn-outline">
                  取消
                </button>
                <button type="submit" disabled={savingGoods} className="mw-btn mw-btn-primary">
                  {savingGoods ? '提交中...' : '确认创建'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Asset Detail Modal */}
        <QftDetailModal
          open={Boolean(detailAsset)}
          title={`资产档案 · ${detailAsset?.assetName || ''}`}
          subtitle={`${detailAsset?.assetCode || ''}${detailAsset?.roomAddress ? ` · ${detailAsset.roomAddress}` : ''}`}
          badges={
            detailAsset
              ? [
                  {
                    label: (ASSET_STATUS_BADGES[detailAsset.assetStatus] || ASSET_STATUS_BADGES.IN_USE).label,
                    className: (ASSET_STATUS_BADGES[detailAsset.assetStatus] || ASSET_STATUS_BADGES.IN_USE).className,
                  },
                ]
              : []
          }
          onClose={() => setDetailAsset(null)}
        >
          {detailAsset && (
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-4 text-[12.5px]">
              <div>
                <span className="text-[#647189]">资产编码：</span>
                <strong className="font-mono text-[#191b2e]">{detailAsset.assetCode}</strong>
              </div>
              <div>
                <span className="text-[#647189]">资产分类：</span>
                <span className="text-[#191b2e]">
                  {ASSET_CATEGORY_LABELS[detailAsset.categoryCode] || detailAsset.categoryCode}
                </span>
              </div>
              <div>
                <span className="text-[#647189]">品牌型号：</span>
                <span className="text-[#191b2e]">{detailAsset.brandModel || '—'}</span>
              </div>
              <div>
                <span className="text-[#647189]">资产来源：</span>
                <span className="text-[#191b2e]">
                  {ASSET_SOURCE_LABELS[detailAsset.sourceType] || detailAsset.sourceType}
                </span>
              </div>
              <div>
                <span className="text-[#647189]">数量 / 单价：</span>
                <span className="font-mono text-[#191b2e] tabular-nums">
                  {detailAsset.quantity} 件 × ¥{detailAsset.unitPrice}
                </span>
              </div>
              <div>
                <span className="text-[#647189]">总价值：</span>
                <strong className="font-mono text-[#185bb1] tabular-nums">¥{detailAsset.totalValue}</strong>
              </div>
              <div>
                <span className="text-[#647189]">采购日期：</span>
                <span className="font-mono text-[#191b2e]">
                  {detailAsset.purchaseDate ? detailAsset.purchaseDate.slice(0, 10) : '—'}
                </span>
              </div>
              <div>
                <span className="text-[#647189]">质保截止：</span>
                <span className="font-mono text-[#191b2e]">
                  {detailAsset.warrantyUntil ? detailAsset.warrantyUntil.slice(0, 10) : '—'}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-[#647189]">关联门店 / 房间：</span>
                <span className="text-[#191b2e]">
                  {[detailAsset.storeName, detailAsset.roomAddress].filter(Boolean).join(' · ') || '—'}
                </span>
              </div>
            </div>
          )}
        </QftDetailModal>

        {/* Goods Work Order Detail Modal */}
        <QftDetailModal
          open={Boolean(detailGoods)}
          title={`物品工单详情 · ${detailGoods?.orderNo || ''}`}
          subtitle={`${detailGoods?.roomAddress || ''}${detailGoods?.storeName ? ` · ${detailGoods.storeName}` : ''}`}
          badges={
            detailGoods
              ? [
                  {
                    label: GOODS_OPERATION_LABELS[detailGoods.operationType] || detailGoods.operationType,
                    className:
                      'rounded-full border border-[#bfd6ff] bg-[#e4eeff] px-2.5 py-0.5 text-[11px] font-medium text-[#185bb1]',
                  },
                  {
                    label: (GOODS_ORDER_STATUS_BADGES[detailGoods.orderStatus] || GOODS_ORDER_STATUS_BADGES.PENDING)
                      .label,
                    className: (
                      GOODS_ORDER_STATUS_BADGES[detailGoods.orderStatus] || GOODS_ORDER_STATUS_BADGES.PENDING
                    ).className,
                  },
                ]
              : []
          }
          headerActions={
            detailGoods &&
            canGoodsOperate &&
            detailGoods.orderStatus === 'PENDING' && (
              <>
                <button
                  type="button"
                  onClick={() => void handleTransitionGoodsStatus(detailGoods, 'COMPLETED')}
                  className="mw-btn mw-btn-primary"
                >
                  标记已完成
                </button>
                <button
                  type="button"
                  onClick={() => void handleTransitionGoodsStatus(detailGoods, 'CANCELLED')}
                  className="mw-btn mw-btn-outline"
                >
                  取消工单
                </button>
              </>
            )
          }
          onClose={() => setDetailGoods(null)}
        >
          {detailGoods && (
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-4 text-[12.5px]">
              <div>
                <span className="text-[#647189]">工单编号：</span>
                <strong className="font-mono text-[#191b2e]">{detailGoods.orderNo}</strong>
              </div>
              <div>
                <span className="text-[#647189]">渠道来源：</span>
                <span className="text-[#191b2e]">
                  {detailGoods.channelSourceLabel ||
                    GOODS_CHANNEL_SOURCE_LABELS[detailGoods.channelSource] ||
                    detailGoods.channelSource}
                </span>
              </div>
              <div>
                <span className="text-[#647189]">物品名称：</span>
                <strong className="text-[#191b2e]">{detailGoods.itemName}</strong>
              </div>
              <div>
                <span className="text-[#647189]">数量 / 金额：</span>
                <span className="font-mono text-[#185bb1] tabular-nums">
                  {detailGoods.quantity} 件 · 单价 ¥{detailGoods.unitPrice} · 合计 ¥{detailGoods.totalAmount}
                </span>
              </div>
              <div>
                <span className="text-[#647189]">经办人：</span>
                <span className="text-[#191b2e]">{detailGoods.handlerName || '—'}</span>
              </div>
              <div>
                <span className="text-[#647189]">执行时间：</span>
                <span className="font-mono text-[#191b2e]">
                  {detailGoods.executedAt ? detailGoods.executedAt.slice(0, 16).replace('T', ' ') : '待执行'}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-[#647189]">工单备注：</span>
                <span className="text-[#475569]">{detailGoods.remark || '—'}</span>
              </div>
            </div>
          )}
        </QftDetailModal>

        <MwConfirmDialog
          open={Boolean(deleteAssetTarget)}
          title="确认删除房间资产"
          description={`确认删除资产「${deleteAssetTarget?.assetCode || ''} · ${deleteAssetTarget?.assetName || ''}」吗？`}
          confirmText="确认删除"
          loading={confirmLoading}
          error={modalError}
          onConfirm={handleConfirmDeleteAsset}
          onCancel={() => setDeleteAssetTarget(null)}
        />

        <MwConfirmDialog
          open={Boolean(deleteGoodsTarget)}
          title="确认删除集中物品工单"
          description={`确认删除集中物品工单「${deleteGoodsTarget?.orderNo || ''}」吗？`}
          confirmText="确认删除"
          loading={confirmLoading}
          error={modalError}
          onConfirm={handleConfirmDeleteGoods}
          onCancel={() => setDeleteGoodsTarget(null)}
        />
      </div>
    </AppShell>
  );
}

export default function AssetsPage() {
  return (
    <Suspense fallback={<div className="mw-workspace-bg min-h-screen p-8 text-sm text-[#647189]">正在加载资产管理...</div>}>
      <AssetsContent />
    </Suspense>
  );
}
