'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowRightLeft,
  ArrowUpFromLine,
  Boxes,
  Download,
  History,
  Plus,
  Search,
  Trash2,
  Warehouse,
  X,
} from 'lucide-react';
import { apiDownloadFile, apiRequest } from '@/lib/api';
import { useAuth } from '@/components/auth-provider';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';

interface WarehouseRow {
  id: string;
  warehouseCode: string;
  warehouseName: string;
  storeName: string | null;
  managerName: string | null;
  address: string | null;
  itemCount: number;
  totalQty: number;
}

interface WarehouseItemRow {
  id: string;
  warehouseId: string;
  warehouseName: string;
  itemCode: string;
  itemName: string;
  goodsType: string;
  goodsSource: string;
  specModel: string | null;
  unit: string;
  unitPrice: string;
  currentQty: number;
  minAlertQty: number;
  isLowStock: boolean;
  remark: string | null;
}

interface WarehouseItemsPayload {
  summary: {
    warehouseCount: number;
    itemSkuCount: number;
    totalQty: number;
    totalValuation: string;
    lowStockCount: number;
  };
  warehouses: WarehouseRow[];
  items: WarehouseItemRow[];
}

interface WarehouseTxRow {
  id: string;
  warehouseName: string;
  targetWarehouseName: string | null;
  itemCode: string;
  itemName: string;
  unit: string;
  txType: 'IN' | 'OUT' | 'TRANSFER' | 'RETURN' | 'DAMAGED' | 'LOST';
  quantity: number;
  beforeQty: number;
  afterQty: number;
  totalAmount: string;
  relatedRoomLabel: string | null;
  handlerName: string;
  operatorName: string;
  remark: string | null;
  createdAt: string;
}

const TX_LABELS: Record<string, { label: string; cls: string }> = {
  IN: { label: '采购/验收入库', cls: 'border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]' },
  OUT: { label: '出库领用', cls: 'border-[#bfd6ff] bg-[#e4eeff] text-[#185bb1]' },
  TRANSFER: { label: '库间调拨', cls: 'border-[#d6ccf8] bg-[#f4f1fe] text-[#5b3cc4]' },
  RETURN: { label: '退回返库', cls: 'border-[#bfe5d2] bg-[#edf8f2] text-[#216c54]' },
  DAMAGED: { label: '损坏核销', cls: 'border-[#f3d9a8] bg-[#fef7ec] text-[#9a5b10]' },
  LOST: { label: '遗失核销', cls: 'border-[#f3c9cb] bg-[#fff6f5] text-[#a43e42]' },
};

export function HrWarehouseTab({ onNotify }: { onNotify: (msg: string) => void }) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [subView, setSubView] = useState<'items' | 'txs'>('items');
  const [warehouseId, setWarehouseId] = useState('');
  const [goodsType, setGoodsType] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [keyword, setKeyword] = useState('');

  // Modals
  const [whModalOpen, setWhModalOpen] = useState(false);
  const [whForm, setWhForm] = useState({ warehouseName: '', managerName: '', address: '' });

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [itemForm, setItemForm] = useState({
    warehouseId: '',
    itemName: '',
    goodsType: '家用电器',
    goodsSource: '集中采购',
    specModel: '',
    unit: '件',
    unitPrice: '100.00',
    currentQty: '10',
    minAlertQty: '5',
  });

  const [txTarget, setTxTarget] = useState<{ item: WarehouseItemRow; txType: 'IN' | 'OUT' | 'TRANSFER' | 'DAMAGED' | 'LOST' } | null>(null);
  const [txForm, setTxForm] = useState({
    quantity: '1',
    targetWarehouseId: '',
    relatedRoomLabel: '',
    handlerName: '浦东示例管家',
    remark: '',
  });
  const [txError, setTxError] = useState<string | null>(null);
  const [deleteItem, setDeleteItem] = useState<WarehouseItemRow | null>(null);

  const qs = new URLSearchParams();
  if (warehouseId) qs.set('warehouseId', warehouseId);
  if (goodsType) qs.set('goodsType', goodsType);
  if (lowStockOnly) qs.set('lowStockOnly', 'true');
  if (keyword.trim()) qs.set('keyword', keyword.trim());

  const { data } = useQuery({
    queryKey: ['hr-warehouse-items', profile?.companyId, warehouseId, goodsType, lowStockOnly, keyword],
    enabled: Boolean(profile),
    queryFn: async () =>
      (await apiRequest<WarehouseItemsPayload>(`/api/v1/hr/warehouse-items?${qs.toString()}`)).data,
  });

  const { data: txs } = useQuery({
    queryKey: ['hr-warehouse-txs', profile?.companyId, warehouseId],
    enabled: Boolean(profile && subView === 'txs'),
    queryFn: async () =>
      (await apiRequest<WarehouseTxRow[]>(`/api/v1/hr/warehouse-txs${warehouseId ? `?warehouseId=${warehouseId}` : ''}`)).data,
  });

  const refreshWarehouse = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['hr-warehouse-items'] }),
      queryClient.invalidateQueries({ queryKey: ['hr-warehouse-txs'] }),
    ]);
  };

  const handleCreateWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/api/v1/hr/warehouses', {
      method: 'POST',
      body: {
        warehouseName: whForm.warehouseName.trim(),
        managerName: whForm.managerName.trim() || null,
        address: whForm.address.trim() || null,
      },
    });
    setWhModalOpen(false);
    setWhForm({ warehouseName: '', managerName: '', address: '' });
    onNotify('已新建企业实体库房');
    await refreshWarehouse();
  };

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetWh = itemForm.warehouseId || data?.warehouses[0]?.id;
    if (!targetWh) return;
    await apiRequest('/api/v1/hr/warehouse-items', {
      method: 'POST',
      body: {
        warehouseId: targetWh,
        itemName: itemForm.itemName.trim(),
        goodsType: itemForm.goodsType,
        goodsSource: itemForm.goodsSource,
        specModel: itemForm.specModel.trim() || null,
        unit: itemForm.unit.trim() || '件',
        unitPrice: (Number(itemForm.unitPrice) || 0).toFixed(2),
        currentQty: Math.max(0, Math.floor(Number(itemForm.currentQty) || 0)),
        minAlertQty: Math.max(0, Math.floor(Number(itemForm.minAlertQty) || 0)),
      },
    });
    setItemModalOpen(false);
    setItemForm({
      warehouseId: '',
      itemName: '',
      goodsType: '家用电器',
      goodsSource: '集中采购',
      specModel: '',
      unit: '件',
      unitPrice: '100.00',
      currentQty: '10',
      minAlertQty: '5',
    });
    onNotify('已完成物资建档及期初点收入库');
    await refreshWarehouse();
  };

  const handleSubmitTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txTarget) return;
    setTxError(null);
    try {
      await apiRequest('/api/v1/hr/warehouse-txs', {
        method: 'POST',
        body: {
          itemId: txTarget.item.id,
          txType: txTarget.txType,
          quantity: Math.max(1, Math.floor(Number(txForm.quantity) || 1)),
          targetWarehouseId: txTarget.txType === 'TRANSFER' ? txForm.targetWarehouseId || null : null,
          relatedRoomLabel: txForm.relatedRoomLabel.trim() || null,
          handlerName: txForm.handlerName.trim() || profile?.displayName || '管理员',
          remark: txForm.remark.trim() || null,
        },
      });
      setTxTarget(null);
      onNotify('已完成库存变动登记并原子更新实时余量');
      await refreshWarehouse();
    } catch (err) {
      setTxError(err instanceof Error ? err.message : '库存变动登记失败');
    }
  };

  const handleExport = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const fname = await apiDownloadFile(`/api/v1/hr/warehouse-items/export?${qs.toString()}`, `库房物资库存台账_${today}.xlsx`);
    onNotify(`已导出库房物资台账：${fname}`);
  };

  return (
    <div className="space-y-3">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">在用库房数量</div>
          <div className="mt-1 text-[20px] font-bold text-[#191b2e] tabular-nums">{data?.summary.warehouseCount ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">在管物资品类 (SKU)</div>
          <div className="mt-1 text-[20px] font-bold text-[#245ce5] tabular-nums">{data?.summary.itemSkuCount ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">当前库存总件数</div>
          <div className="mt-1 text-[20px] font-bold text-[#191b2e] tabular-nums">{data?.summary.totalQty ?? 0}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">库存资产总估值</div>
          <div className="mt-1 text-[20px] font-bold text-[#216c54] tabular-nums">¥{data?.summary.totalValuation ?? '0.00'}</div>
        </div>
        <div className="mw-card p-3.5">
          <div className="text-[11px] text-[#647189]">低库存预警条目</div>
          <div className="mt-1 text-[20px] font-bold text-[#a43e42] tabular-nums">{data?.summary.lowStockCount ?? 0}</div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="mw-card flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-[8px] border border-[#dce4ec] bg-[#f8fbff] p-0.5 text-[11.5px]">
            <button
              type="button"
              onClick={() => setSubView('items')}
              className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 transition ${
                subView === 'items' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077]'
              }`}
            >
              <Boxes className="h-3.5 w-3.5" /> 物资库存台账
            </button>
            <button
              type="button"
              onClick={() => setSubView('txs')}
              className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 transition ${
                subView === 'txs' ? 'bg-white font-semibold text-[#245ce5] shadow-xs' : 'text-[#526077]'
              }`}
            >
              <History className="h-3.5 w-3.5" /> 出入库与核销流水
            </button>
          </div>

          <MwSelect size="sm" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className="w-[160px]">
            <option value="">全部库房</option>
            {data?.warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.warehouseName} ({w.totalQty})
              </option>
            ))}
          </MwSelect>

          {subView === 'items' && (
            <>
              <MwSelect size="sm" value={goodsType} onChange={(e) => setGoodsType(e.target.value)} className="w-[125px]">
                <option value="">全部物品种类</option>
                <option value="智能硬件">智能硬件</option>
                <option value="家用电器">家用电器</option>
                <option value="家具软装">家具软装</option>
                <option value="五金耗材">五金耗材</option>
                <option value="办公用品">办公用品</option>
              </MwSelect>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-[#4f5368]">
                <input type="checkbox" checked={lowStockOnly} onChange={(e) => setLowStockOnly(e.target.checked)} />
                仅看低库存预警
              </label>
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8b8fa3]" />
                <input
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="搜编号 / 物品名称 / 型号"
                  className="h-[32px] w-44 rounded-[8px] border border-[#dce4ec] pl-8 pr-2.5 text-[12px]"
                />
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void handleExport()} className="mw-btn-secondary inline-flex h-[32px] items-center gap-1.5 px-3 text-[12px] font-medium">
            <Download className="h-3.5 w-3.5 text-[#245ce5]" /> 导出 Excel
          </button>
          <button type="button" onClick={() => setWhModalOpen(true)} className="mw-btn-secondary inline-flex h-[32px] items-center gap-1.5 px-3 text-[12px] font-medium">
            <Warehouse className="h-3.5 w-3.5 text-[#245ce5]" /> 新建库房
          </button>
          <button
            type="button"
            onClick={() => {
              setItemForm({ ...itemForm, warehouseId: data?.warehouses[0]?.id || '' });
              setItemModalOpen(true);
            }}
            className="mw-btn-primary inline-flex h-[32px] items-center gap-1.5 px-3 text-[12px] font-medium"
          >
            <Plus className="h-3.5 w-3.5" /> 物品入库建档
          </button>
        </div>
      </div>

      {/* Items Table */}
      {subView === 'items' && (
        <div className="mw-card overflow-x-auto">
          <table className="w-full text-left text-[12px]">
            <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
              <tr>
                <th className="px-3 py-2.5">编号 / 物品名称</th>
                <th className="px-3 py-2.5">所属库房</th>
                <th className="px-3 py-2.5">种类 / 来源</th>
                <th className="px-3 py-2.5">单价 (元)</th>
                <th className="px-3 py-2.5">当前库存 / 预警线</th>
                <th className="px-3 py-2.5">仓储流水操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f3f6fa]">
              {data?.items.map((it) => (
                <tr key={it.id} className="hover:bg-[#f8fbff]">
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-[#191b2e]">{it.itemName}</div>
                    <div className="font-mono text-[11px] text-[#8b8fa3]">
                      {it.itemCode} {it.specModel ? `· ${it.specModel}` : ''}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-[#4f5368]">{it.warehouseName}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <div className="text-[#191b2e]">{it.goodsType}</div>
                    <div className="text-[11px] text-[#647189]">{it.goodsSource}</div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">¥{it.unitPrice}/{it.unit}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <span className={`text-[14px] font-bold ${it.isLowStock ? 'text-[#a43e42]' : 'text-[#191b2e]'}`}>
                        {it.currentQty} {it.unit}
                      </span>
                      {it.isLowStock && (
                        <span className="inline-flex items-center gap-0.5 rounded-full border border-[#f3c9cb] bg-[#fff6f5] px-1.5 py-0.2 text-[10px] font-medium text-[#a43e42]">
                          <AlertTriangle className="h-2.5 w-2.5" /> 低于 {it.minAlertQty}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setTxError(null);
                          setTxTarget({ item: it, txType: 'IN' });
                          setTxForm({ quantity: '1', targetWarehouseId: '', relatedRoomLabel: '', handlerName: profile?.displayName || '管理员', remark: '' });
                        }}
                        className="inline-flex items-center gap-1 rounded-[7px] border border-[#bfe5d2] bg-[#edf8f2] px-2 py-1 text-[11px] text-[#216c54]"
                      >
                        <ArrowDownToLine className="h-3 w-3" /> 入库
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTxError(null);
                          setTxTarget({ item: it, txType: 'OUT' });
                          setTxForm({ quantity: '1', targetWarehouseId: '', relatedRoomLabel: '', handlerName: '浦东示例管家', remark: '' });
                        }}
                        className="inline-flex items-center gap-1 rounded-[7px] border border-[#bfd6ff] bg-[#e4eeff] px-2 py-1 text-[11px] text-[#185bb1]"
                      >
                        <ArrowUpFromLine className="h-3 w-3" /> 出库领用
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTxError(null);
                          const otherWh = data?.warehouses.find((w) => w.id !== it.warehouseId)?.id || '';
                          setTxTarget({ item: it, txType: 'TRANSFER' });
                          setTxForm({ quantity: '1', targetWarehouseId: otherWh, relatedRoomLabel: '', handlerName: profile?.displayName || '管理员', remark: '' });
                        }}
                        className="inline-flex items-center gap-1 rounded-[7px] border border-[#d6ccf8] bg-[#f4f1fe] px-2 py-1 text-[11px] text-[#5b3cc4]"
                      >
                        <ArrowRightLeft className="h-3 w-3" /> 调拨
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTxError(null);
                          setTxTarget({ item: it, txType: 'DAMAGED' });
                          setTxForm({ quantity: '1', targetWarehouseId: '', relatedRoomLabel: '', handlerName: profile?.displayName || '管理员', remark: '盘点核销' });
                        }}
                        className="inline-flex items-center gap-1 rounded-[7px] border border-[#f3d9a8] bg-[#fef7ec] px-2 py-1 text-[11px] text-[#9a5b10]"
                      >
                        损/失核销
                      </button>
                      {it.currentQty === 0 && (
                        <button
                          type="button"
                          onClick={() => setDeleteItem(it)}
                          className="inline-flex items-center gap-1 rounded-[7px] border border-[#f3c9cb] bg-[#fff6f5] px-2 py-1 text-[11px] text-[#a43e42]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Transactions Table */}
      {subView === 'txs' && (
        <div className="mw-card overflow-x-auto">
          <table className="w-full text-left text-[12px]">
            <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
              <tr>
                <th className="px-3 py-2.5">时间</th>
                <th className="px-3 py-2.5">变动类型</th>
                <th className="px-3 py-2.5">库房 / 物品</th>
                <th className="px-3 py-2.5">变动数量 (前 → 后)</th>
                <th className="px-3 py-2.5">经手人 / 备注与房源</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f3f6fa]">
              {(txs || []).map((t) => {
                const meta = TX_LABELS[t.txType] || TX_LABELS.IN;
                return (
                  <tr key={t.id} className="hover:bg-[#f8fbff]">
                    <td className="whitespace-nowrap px-3 py-2.5 text-[11px] text-[#647189] tabular-nums">
                      {t.createdAt.slice(0, 16).replace('T', ' ')}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${meta.cls}`}>
                        {meta.label}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-[#191b2e]">{t.itemName}</div>
                      <div className="text-[11px] text-[#647189]">
                        {t.warehouseName} {t.targetWarehouseName ? `→ ${t.targetWarehouseName}` : ''}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                      <span className="font-semibold text-[#191b2e]">
                        {t.txType === 'IN' || t.txType === 'RETURN' ? '+' : '-'}{t.quantity} {t.unit}
                      </span>
                      <span className="ml-1.5 text-[11px] text-[#8b8fa3]">({t.beforeQty} → {t.afterQty})</span>
                    </td>
                    <td className="px-3 py-2.5 text-[11.5px] text-[#4f5368]">
                      <div>经手：{t.handlerName} · 金额：¥{t.totalAmount}</div>
                      <div className="text-[#8b8fa3]">{t.relatedRoomLabel ? `[${t.relatedRoomLabel}] ` : ''}{t.remark || '-'}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal: New Warehouse */}
      {whModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <form onSubmit={(e) => void handleCreateWarehouse(e)} className="w-full max-w-sm space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
            <h3 className="text-[15px] font-semibold text-[#191b2e]">新建实体库房</h3>
            <div>
              <label className="text-[12px] text-[#526077]">库房名称</label>
              <input required placeholder="如：静安分店备用耗材仓" value={whForm.warehouseName} onChange={(e) => setWhForm({ ...whForm, warehouseName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">库管负责人</label>
              <input placeholder="负责人姓名" value={whForm.managerName} onChange={(e) => setWhForm({ ...whForm, managerName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">库房地址</label>
              <input placeholder="详细存放位置" value={whForm.address} onChange={(e) => setWhForm({ ...whForm, address: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setWhModalOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
              <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px] font-medium">保存库房</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: New Warehouse Item */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <form onSubmit={(e) => void handleCreateItem(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
            <h3 className="text-[15px] font-semibold text-[#191b2e]">物品入库建档</h3>
            <div>
              <label className="text-[12px] text-[#526077]">所属库房</label>
              <MwSelect size="md" value={itemForm.warehouseId} onChange={(e) => setItemForm({ ...itemForm, warehouseId: e.target.value })} className="mt-1 w-full">
                {data?.warehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.warehouseName}</option>
                ))}
              </MwSelect>
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">物品名称</label>
              <input required placeholder="如：智能电磁水阀表 / 格力壁挂空调" value={itemForm.itemName} onChange={(e) => setItemForm({ ...itemForm, itemName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12px] text-[#526077]">物品种类</label>
                <MwSelect size="md" value={itemForm.goodsType} onChange={(e) => setItemForm({ ...itemForm, goodsType: e.target.value })} className="mt-1 w-full">
                  <option value="智能硬件">智能硬件</option>
                  <option value="家用电器">家用电器</option>
                  <option value="家具软装">家具软装</option>
                  <option value="五金耗材">五金耗材</option>
                  <option value="办公用品">办公用品</option>
                </MwSelect>
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">物品来源</label>
                <MwSelect size="md" value={itemForm.goodsSource} onChange={(e) => setItemForm({ ...itemForm, goodsSource: e.target.value })} className="mt-1 w-full">
                  <option value="集中采购">集中采购</option>
                  <option value="零星采购">零星采购</option>
                  <option value="房源回收">房源回收</option>
                  <option value="厂商赠送">厂商赠送</option>
                </MwSelect>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[12px] text-[#526077]">单价 (元)</label>
                <input value={itemForm.unitPrice} onChange={(e) => setItemForm({ ...itemForm, unitPrice: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">期初入库量</label>
                <input value={itemForm.currentQty} onChange={(e) => setItemForm({ ...itemForm, currentQty: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">低库存预警值</label>
                <input value={itemForm.minAlertQty} onChange={(e) => setItemForm({ ...itemForm, minAlertQty: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setItemModalOpen(false)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
              <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px] font-medium">确认入库建档</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Inventory Transaction */}
      {txTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191b2e]/35 p-4">
          <form onSubmit={(e) => void handleSubmitTx(e)} className="w-full max-w-md space-y-3 rounded-[20px] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#f0f4f9] pb-2">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">
                物资库存操作 — {txTarget.item.itemName}
              </h3>
              <button type="button" onClick={() => setTxTarget(null)} className="rounded p-1 text-[#8b8fa3]">
                <X className="h-4 w-4" />
              </button>
            </div>
            {txError && <div className="rounded-[8px] border border-[#f3c9cb] bg-[#fff6f5] px-3 py-2 text-[12px] text-[#a43e42]">{txError}</div>}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12px] text-[#526077]">操作类型</label>
                <MwSelect
                  size="md"
                  value={txTarget.txType}
                  onChange={(e) => setTxTarget({ ...txTarget, txType: e.target.value as typeof txTarget.txType })}
                  className="mt-1 w-full"
                >
                  <option value="IN">采购/验收入库</option>
                  <option value="OUT">出库领用</option>
                  <option value="TRANSFER">库间调拨</option>
                  <option value="DAMAGED">损坏核销</option>
                  <option value="LOST">遗失核销</option>
                </MwSelect>
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">操作数量（当前余 {txTarget.item.currentQty}）</label>
                <input required type="number" min={1} value={txForm.quantity} onChange={(e) => setTxForm({ ...txForm, quantity: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
            </div>
            {txTarget.txType === 'TRANSFER' && (
              <div>
                <label className="text-[12px] text-[#526077]">调入目标库房</label>
                <MwSelect size="md" value={txForm.targetWarehouseId} onChange={(e) => setTxForm({ ...txForm, targetWarehouseId: e.target.value })} className="mt-1 w-full">
                  <option value="">选择调入库房</option>
                  {data?.warehouses
                    .filter((w) => w.id !== txTarget.item.warehouseId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>{w.warehouseName}</option>
                    ))}
                </MwSelect>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12px] text-[#526077]">经手人</label>
                <input required value={txForm.handlerName} onChange={(e) => setTxForm({ ...txForm, handlerName: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
              <div>
                <label className="text-[12px] text-[#526077]">领用房源 (可选)</label>
                <input placeholder="如：FY-HZ-001" value={txForm.relatedRoomLabel} onChange={(e) => setTxForm({ ...txForm, relatedRoomLabel: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
              </div>
            </div>
            <div>
              <label className="text-[12px] text-[#526077]">备注</label>
              <input value={txForm.remark} onChange={(e) => setTxForm({ ...txForm, remark: e.target.value })} className="mt-1 h-[36px] w-full rounded-[8px] border border-[#dce4ec] px-2.5 text-[13px]" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setTxTarget(null)} className="mw-btn-secondary px-3.5 py-2 text-[12px]">取消</button>
              <button type="submit" className="mw-btn-primary px-4 py-2 text-[12px] font-medium">确认提交变动</button>
            </div>
          </form>
        </div>
      )}

      <MwConfirmDialog
        open={Boolean(deleteItem)}
        title="确认删除零库存物资档案？"
        description={`将移除物资「${deleteItem?.itemName || ''}」档案及关联流水记录。`}
        confirmText="确认删除"
        tone="danger"
        onCancel={() => setDeleteItem(null)}
        onConfirm={async () => {
          if (!deleteItem) return;
          await apiRequest(`/api/v1/hr/warehouse-items/${deleteItem.id}`, { method: 'DELETE' });
          setDeleteItem(null);
          onNotify('已移除零库存物资档案');
          await refreshWarehouse();
        }}
      />
    </div>
  );
}
