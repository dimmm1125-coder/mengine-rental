'use client';

import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, FileText, KeyRound } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { BUSINESS_TYPE_LABELS, ROOM_LEASE_BADGES } from '@/lib/labels';

export interface ClassicRoomSummary {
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
  wegArrearsDays?: number;
  insideAreaSqm?: string | null;
  orientation?: string | null;
  floorNumber?: number | null;
  roomTypeName?: string | null;
  hasSmartLock?: boolean;
  hasSmartElec?: boolean;
  hasSmartWater?: boolean;
  activeContractEnd?: string | null;
}

export interface ClassicHousingGroup {
  housingId: string;
  title: string;
  subtitle: string;
  businessType: string;
  rooms: ClassicRoomSummary[];
}

interface ClassicBundleData {
  housing: {
    id: string;
    houseCode: string;
    doorNumber: string;
    communityName: string;
    address: string | null;
    storeName: string;
    businessType: string;
    huxing: string | null;
    ownerFloorPrice: string | null;
  };
  rooms: ClassicRoomSummary[];
  landlordContracts: Array<{
    id: string;
    contractNo: string;
    counterpartyName: string;
    contractStart: string;
    contractEnd: string;
    rentPrice: string;
    contractStatus: string;
  }>;
  tenantContracts: Array<{
    id: string;
    roomNumber: string;
    contractNo: string;
    counterpartyName: string;
    contractStart: string;
    contractEnd: string;
    rentPrice: string;
    contractStatus: string;
  }>;
  tenantBills: Array<{
    id: string;
    billCode: string;
    counterpartyName: string;
    tradeDate: string;
    receivableAmount: string;
    debtAmount: string;
    billStatus: string;
    summary: string;
  }>;
  landlordBills: Array<{
    id: string;
    billCode: string;
    counterpartyName: string;
    tradeDate: string;
    receivableAmount: string;
    debtAmount: string;
    billStatus: string;
    summary: string;
  }>;
  arrearsBills: Array<{
    id: string;
    billCode: string;
    counterpartyName: string;
    tradeDate: string;
    debtAmount: string;
    overdueDays: number;
    billStatus: string;
  }>;
  flows: Array<{
    id: string;
    serialNumber: string;
    paymentMethodCode: string;
    tradeAmount: string;
    finalAuditStatus: string;
    transactionAt: string;
  }>;
  deliveryAssets: Array<{
    id: string;
    roomNumber: string;
    itemName: string;
    quantity: number;
    unitValue: string;
    condition: string;
    isVerified: boolean;
  }>;
  repairs: Array<{
    id: string;
    orderNo: string;
    roomNumber: string;
    description: string;
    orderStatus: string;
    collectCost: string;
  }>;
  cleanings: Array<{
    id: string;
    orderNo: string;
    roomNumber: string;
    description: string;
    orderStatus: string;
    collectCost: string;
  }>;
  patrols: Array<{
    id: string;
    taskNo: string;
    roomAddress: string;
    inspectorName: string;
    scheduledDate: string;
    status: string;
    score: number;
    issueSummary: string | null;
  }>;
  followUps: Array<{
    id: string;
    roomNumber: string;
    followType: string;
    content: string;
    authorName: string;
    createdAt: string;
  }>;
  memos: Array<{
    id: string;
    roomNumber: string;
    title: string;
    remindAt: string;
    priority: string;
    isCompleted: boolean;
  }>;
  auditLogs: Array<{
    id: string;
    actionCode: string;
    deltaAmount: string | null;
    createdAt: string;
  }>;
}

type ClassicTabKey =
  | 'rooms'
  | 'tenantContracts'
  | 'landlordContracts'
  | 'tenantBills'
  | 'landlordBills'
  | 'arrearsBills'
  | 'flows'
  | 'deliveryAssets'
  | 'repairs'
  | 'cleanings'
  | 'patrols'
  | 'followUps'
  | 'memos'
  | 'auditLogs';

const CLASSIC_TABS: Array<{ key: ClassicTabKey; label: string }> = [
  { key: 'rooms', label: '房间明细' },
  { key: 'tenantContracts', label: '租客合同' },
  { key: 'landlordContracts', label: '业主合同' },
  { key: 'tenantBills', label: '租客账单' },
  { key: 'landlordBills', label: '业主账单' },
  { key: 'arrearsBills', label: '欠费待缴' },
  { key: 'flows', label: '收支流水' },
  { key: 'deliveryAssets', label: '房屋交割' },
  { key: 'repairs', label: '维修记录' },
  { key: 'cleanings', label: '保洁记录' },
  { key: 'patrols', label: '巡房记录' },
  { key: 'followUps', label: '房源跟进' },
  { key: 'memos', label: '备忘提醒' },
  { key: 'auditLogs', label: '操作日志' },
];

export function ClassicSplitView({
  groupedHousings,
  onSelectRoomById,
}: {
  groupedHousings: ClassicHousingGroup[];
  onSelectRoomById: (roomId: string) => void;
}) {
  const [selectedHousingId, setSelectedHousingId] = useState<string>(groupedHousings[0]?.housingId ?? '');
  const [activeTab, setActiveTab] = useState<ClassicTabKey>('rooms');

  useEffect(() => {
    if (groupedHousings.length === 0) {
      setSelectedHousingId('');
      return;
    }
    if (!groupedHousings.some((g) => g.housingId === selectedHousingId)) {
      setSelectedHousingId(groupedHousings[0].housingId);
    }
  }, [groupedHousings, selectedHousingId]);

  const { data: bundle, isLoading } = useQuery({
    queryKey: ['housing-classic-bundle', selectedHousingId],
    enabled: Boolean(selectedHousingId),
    queryFn: async () => (await apiRequest<ClassicBundleData>(`/api/v1/housings/${selectedHousingId}/classic-bundle`)).data,
  });

  if (groupedHousings.length === 0) {
    return (
      <div className="px-4 py-16 text-center text-[12.5px] text-[#8b8fa3]">
        暂无符合当前筛选条件的房源套房
      </div>
    );
  }

  const getTabCount = (k: ClassicTabKey): number => {
    if (!bundle) return 0;
    return (bundle[k] as unknown[])?.length ?? 0;
  };

  return (
    <div className="flex flex-col divide-y divide-[#dce4ec]">
      {/* TOP PANE: Master Housing Table */}
      <div className="max-h-[260px] overflow-auto">
        <table className="w-full text-left text-[12px]">
          <thead className="sticky top-0 z-10 border-b border-[#e2e8f0] bg-[#f8fafc] font-semibold text-[#475569]">
            <tr>
              <th className="whitespace-nowrap px-3 py-2">房源编号 / 小区门牌</th>
              <th className="whitespace-nowrap px-3 py-2">门店 / 业态</th>
              <th className="whitespace-nowrap px-3 py-2">房间状态矩阵</th>
              <th className="whitespace-nowrap px-3 py-2">挂牌月租合计</th>
              <th className="whitespace-nowrap px-3 py-2">收房底价</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f1f5f9]">
            {groupedHousings.map((hg) => {
              const selected = hg.housingId === selectedHousingId;
              const totalRent = hg.rooms.reduce((s, r) => s + Number(r.pricingAmount || 0), 0);
              const floor = hg.rooms.find((r) => r.ownerFloorPrice !== null)?.ownerFloorPrice ?? null;
              return (
                <tr
                  key={hg.housingId}
                  onClick={() => setSelectedHousingId(hg.housingId)}
                  className={`cursor-pointer transition ${
                    selected ? 'bg-[#e8f0fe]' : 'hover:bg-[#f8fbff]'
                  }`}
                >
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5 font-semibold text-[#191b2e]">
                      <Building2 className="h-3.5 w-3.5 text-[#245ce5]" />
                      {hg.title}
                    </div>
                    <div className="text-[11px] text-[#647189]">{hg.subtitle}</div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-[#4f5368]">
                    {BUSINESS_TYPE_LABELS[hg.businessType] || hg.businessType} · 共 {hg.rooms.length} 间
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {hg.rooms.map((r) => {
                        const badge = ROOM_LEASE_BADGES[r.leaseState];
                        return (
                          <span
                            key={r.id}
                            className={`rounded px-1.5 py-0.5 text-[10.5px] font-medium ${badge.className}`}
                          >
                            {r.roomNumber} · {badge.label}
                          </span>
                        );
                      })}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-[#191b2e] tabular-nums">
                    ¥{totalRent.toFixed(2)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[#526077] tabular-nums">
                    {floor !== null ? `¥${floor}` : '***'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* BOTTOM PANE: 14-Tab Detail Panel */}
      <div className="bg-[#fbfcfe]">
        <div className="flex items-center justify-between gap-2 border-b border-[#e2e8f0] bg-[#f4f7fc] px-3 py-2">
          <div className="flex items-center gap-2 text-[12px] font-semibold text-[#191b2e]">
            <span>经典分屏联查：</span>
            <span className="text-[#245ce5]">
              {bundle ? `${bundle.housing.communityName} ${bundle.housing.doorNumber} (${bundle.housing.houseCode})` : '加载中...'}
            </span>
            {bundle?.housing.huxing && (
              <span className="rounded bg-white px-2 py-0.5 text-[11px] font-normal text-[#526077] border border-[#dce4ec]">
                {bundle.housing.huxing}
              </span>
            )}
          </div>
          <span className="text-[11px] text-[#647189]">
            点击下方任意页签可跨合同 / 财务 / 交割 / 工单 / 巡房实时下钻
          </span>
        </div>

        <div className="flex flex-wrap gap-1 border-b border-[#e2e8f0] bg-white px-3 py-1.5">
          {CLASSIC_TABS.map((t) => {
            const count = getTabCount(t.key);
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={`inline-flex items-center gap-1 rounded-[7px] px-2.5 py-1 text-[11.5px] font-medium transition ${
                  active
                    ? 'bg-[#245ce5] text-white shadow-xs'
                    : 'text-[#526077] hover:bg-[#f2f5fb] hover:text-[#191b2e]'
                }`}
              >
                <span>{t.label}</span>
                <span
                  className={`rounded-full px-1.5 text-[10px] tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-[#eef2f8] text-[#526077]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="max-h-[320px] min-h-[200px] overflow-auto bg-white p-3 text-[12px]">
          {isLoading || !bundle ? (
            <div className="py-10 text-center text-[#8b8fa3]">正在同步套房 14 维业务联查数据...</div>
          ) : (
            <>
              {activeTab === 'rooms' && (
                <table className="w-full text-left text-[12px]">
                  <thead className="border-b border-[#e2e8f0] bg-[#f8fafc] text-[#475569]">
                    <tr>
                      <th className="px-2.5 py-2">房号</th>
                      <th className="px-2.5 py-2">出租态</th>
                      <th className="px-2.5 py-2">挂牌月租</th>
                      <th className="px-2.5 py-2">收房底价</th>
                      <th className="px-2.5 py-2">空置天数</th>
                      <th className="px-2.5 py-2">智能设备 / 标记</th>
                      <th className="px-2.5 py-2 text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f1f5f9]">
                    {bundle.rooms.map((r) => {
                      const badge = ROOM_LEASE_BADGES[r.leaseState];
                      return (
                        <tr key={r.id} className="hover:bg-[#f8fbff]">
                          <td className="px-2.5 py-2 font-semibold text-[#191b2e]">{r.roomNumber}</td>
                          <td className="px-2.5 py-2">
                            <span className={badge.className}>{badge.label}</span>
                          </td>
                          <td className="px-2.5 py-2 font-mono">¥{r.pricingAmount}</td>
                          <td className="px-2.5 py-2 font-mono text-[#647189]">
                            {r.ownerFloorPrice !== null ? `¥${r.ownerFloorPrice}` : '***'}
                          </td>
                          <td className="px-2.5 py-2 tabular-nums">{r.vacantDays} 天</td>
                          <td className="px-2.5 py-2">
                            <div className="flex flex-wrap gap-1 text-[10.5px]">
                              {r.isDirty && <span className="rounded bg-[#fef7ec] px-1.5 py-0.5 text-[#9a5b10]">脏房</span>}
                              {r.isFrozen && <span className="rounded bg-[#fff6f5] px-1.5 py-0.5 text-[#a43e42]">冻结</span>}
                              {r.hasSmartLock && <span className="inline-flex items-center gap-0.5 rounded bg-[#e4eeff] px-1.5 py-0.5 text-[#185bb1]"><KeyRound className="h-2.5 w-2.5" />门锁</span>}
                            </div>
                          </td>
                          <td className="px-2.5 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => onSelectRoomById(r.id)}
                              className="mw-btn-secondary px-2 py-0.5 text-[11px] font-medium text-[#245ce5]"
                            >
                              房间360°详情
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}

              {activeTab === 'tenantContracts' && (
                <SimpleListTable
                  emptyText="暂无关联租客合同"
                  headers={['合同编号', '房间', '租客', '租期', '月租', '状态']}
                  rows={bundle.tenantContracts.map((c) => [
                    c.contractNo,
                    c.roomNumber,
                    c.counterpartyName,
                    `${c.contractStart} ~ ${c.contractEnd}`,
                    `¥${c.rentPrice}`,
                    c.contractStatus,
                  ])}
                />
              )}

              {activeTab === 'landlordContracts' && (
                <SimpleListTable
                  emptyText="暂无业主收房合同"
                  headers={['合同编号', '业主', '委托周期', '收房月租', '状态']}
                  rows={bundle.landlordContracts.map((c) => [
                    c.contractNo,
                    c.counterpartyName,
                    `${c.contractStart} ~ ${c.contractEnd}`,
                    `¥${c.rentPrice}`,
                    c.contractStatus,
                  ])}
                />
              )}

              {activeTab === 'tenantBills' && (
                <SimpleListTable
                  emptyText="暂无租客应收账单"
                  headers={['账单号', '租客', '应收日', '应收金额', '待收欠款', '状态', '摘要']}
                  rows={bundle.tenantBills.map((b) => [
                    b.billCode,
                    b.counterpartyName,
                    b.tradeDate,
                    `¥${b.receivableAmount}`,
                    `¥${b.debtAmount}`,
                    b.billStatus,
                    b.summary,
                  ])}
                />
              )}

              {activeTab === 'landlordBills' && (
                <SimpleListTable
                  emptyText="暂无业主应付账单"
                  headers={['账单号', '业主', '应付日', '应付金额', '待付余额', '状态', '摘要']}
                  rows={bundle.landlordBills.map((b) => [
                    b.billCode,
                    b.counterpartyName,
                    b.tradeDate,
                    `¥${b.receivableAmount}`,
                    `¥${b.debtAmount}`,
                    b.billStatus,
                    b.summary,
                  ])}
                />
              )}

              {activeTab === 'arrearsBills' && (
                <SimpleListTable
                  emptyText="当前套房无欠费逾期账单"
                  headers={['账单号', '对方姓名', '应收日', '欠费金额', '逾期天数', '状态']}
                  rows={bundle.arrearsBills.map((b) => [
                    b.billCode,
                    b.counterpartyName,
                    b.tradeDate,
                    `¥${b.debtAmount}`,
                    `${b.overdueDays} 天`,
                    b.billStatus,
                  ])}
                />
              )}

              {activeTab === 'flows' && (
                <SimpleListTable
                  emptyText="暂无收支流水"
                  headers={['流水号', '支付方式', '交易金额', '财务复核', '交易时间']}
                  rows={bundle.flows.map((f) => [
                    f.serialNumber,
                    f.paymentMethodCode,
                    `¥${f.tradeAmount}`,
                    f.finalAuditStatus,
                    f.transactionAt,
                  ])}
                />
              )}

              {activeTab === 'deliveryAssets' && (
                <SimpleListTable
                  emptyText="暂无房屋物品交割清单"
                  headers={['房间', '物品名称', '数量', '单价估值', '成色状况', '核验']}
                  rows={bundle.deliveryAssets.map((d) => [
                    d.roomNumber,
                    d.itemName,
                    String(d.quantity),
                    d.unitValue === '-' ? '-' : `¥${d.unitValue}`,
                    d.condition,
                    d.isVerified ? '已确认' : '待核对',
                  ])}
                />
              )}

              {activeTab === 'repairs' && (
                <SimpleListTable
                  emptyText="暂无维修工单记录"
                  headers={['工单号', '房间', '故障描述', '状态', '收费金额']}
                  rows={bundle.repairs.map((w) => [w.orderNo, w.roomNumber, w.description, w.orderStatus, `¥${w.collectCost}`])}
                />
              )}

              {activeTab === 'cleanings' && (
                <SimpleListTable
                  emptyText="暂无保洁工单记录"
                  headers={['工单号', '房间', '保洁需求', '状态', '收费金额']}
                  rows={bundle.cleanings.map((w) => [w.orderNo, w.roomNumber, w.description, w.orderStatus, `¥${w.collectCost}`])}
                />
              )}

              {activeTab === 'patrols' && (
                <SimpleListTable
                  emptyText="暂无巡房任务记录"
                  headers={['巡房单号', '房间地址', '巡房人', '计划日期', '评分', '状态', '隐患汇总']}
                  rows={bundle.patrols.map((p) => [
                    p.taskNo,
                    p.roomAddress,
                    p.inspectorName,
                    p.scheduledDate,
                    `${p.score}分`,
                    p.status,
                    p.issueSummary || '正常',
                  ])}
                />
              )}

              {activeTab === 'followUps' && (
                <SimpleListTable
                  emptyText="暂无房源跟进记录"
                  headers={['房间', '类型', '跟进内容', '记录人', '时间']}
                  rows={bundle.followUps.map((f) => [f.roomNumber, f.followType, f.content, f.authorName, f.createdAt])}
                />
              )}

              {activeTab === 'memos' && (
                <SimpleListTable
                  emptyText="暂无备忘提醒"
                  headers={['房间', '提醒标题', '提醒时间', '优先级', '完成态']}
                  rows={bundle.memos.map((m) => [
                    m.roomNumber,
                    m.title,
                    m.remindAt,
                    m.priority,
                    m.isCompleted ? '已完成' : '待提醒',
                  ])}
                />
              )}

              {activeTab === 'auditLogs' && (
                <SimpleListTable
                  emptyText="暂无关键操作审计日志"
                  headers={['动作编码', '变动金额', '操作时间']}
                  rows={bundle.auditLogs.map((l) => [
                    l.actionCode,
                    l.deltaAmount ? `¥${l.deltaAmount}` : '-',
                    l.createdAt,
                  ])}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function SimpleListTable({
  headers,
  rows,
  emptyText,
}: {
  headers: string[];
  rows: string[][];
  emptyText: string;
}) {
  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-1 py-10 text-[12px] text-[#8b8fa3]">
        <FileText className="h-5 w-5 opacity-40" />
        <span>{emptyText}</span>
      </div>
    );
  }
  return (
    <table className="w-full text-left text-[12px]">
      <thead className="border-b border-[#e2e8f0] bg-[#f8fafc] text-[#475569]">
        <tr>
          {headers.map((h) => (
            <th key={h} className="whitespace-nowrap px-2.5 py-2">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-[#f1f5f9]">
        {rows.map((row, idx) => (
          <tr key={idx} className="hover:bg-[#f8fbff]">
            {row.map((cell, ci) => (
              <td key={ci} className="px-2.5 py-2 text-[#191b2e]">
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
