'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Building2, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { QftDetailModal } from '@/components/qft-detail-modal';
import { apiRequest } from '@/lib/api';
import {
  BILL_STATUS_BADGES,
  BUSINESS_TYPE_LABELS,
  CONTRACT_STATUS_BADGES,
  FLOW_STAGE_BADGES,
  PAYMENT_METHOD_LABELS,
  ROOM_AUDIT_ACTION_LABELS,
  ROOM_FOLLOW_TYPE_LABELS,
  ROOM_LEASE_BADGES,
  ROOM_MEMO_PRIORITY_LABELS,
  WORK_ORDER_STATUS_BADGES,
} from '@/lib/labels';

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
    totalAreaSqm: string | null;
    entrustMode: string;
    landlordName: string;
    landlordContractStart: string | null;
    landlordContractEnd: string | null;
    salesmanName: string | null;
    butlerName: string | null;
    ownerFloorPrice: string | null;
  };
  rooms: Array<{
    id: string;
    houseCode: string;
    roomNumber: string;
    leaseState: 'VACANT' | 'RESERVED' | 'LEASED' | 'EXPIRED';
    pricingAmount: string;
    activeTenantNameMasked: string | null;
  }>;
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
  otherPlans: Array<{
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
  renewalRecords: Array<{
    id: string;
    roomNumber: string;
    contractNo: string;
    counterpartyName: string;
    contractStart: string;
    contractEnd: string;
    rentPrice: string;
    contractStatus: string;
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
  renovationRecords: Array<{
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

export type LandlordDetailTabKey =
  | 'info'
  | 'landlord_bills'
  | 'other_plans'
  | 'flows'
  | 'arrears'
  | 'renewals'
  | 'assets'
  | 'follow_ups'
  | 'memos'
  | 'renovations'
  | 'repairs'
  | 'cleanings'
  | 'audit_logs'
  | 'contracts'
  | 'patrols';

const PATROL_STATUS_LABELS: Record<string, string> = {
  PENDING: '待巡房',
  SCHEDULED: '待巡房',
  IN_PROGRESS: '巡房中',
  COMPLETED: '已完成',
  ISSUE_FOUND: '发现异常',
};

const SOURCE_LABELS: Record<string, string> = {
  CONTRACT_CYCLE: '合同周期',
  DEPOSIT_EARNEST: '定金',
  CHECKOUT_SETTLEMENT: '退房结算',
  WORK_ORDER: '工单维修',
  UTILITY_METER: '水电抄表',
  MANUAL_ENTRY: '手工记账',
  OTHER_INCOME_EXPEND: '其他收支',
};

function EmptyBox({ text }: { text: string }) {
  return (
    <div className="rounded-[12px] border border-dashed border-[#dce4ec] bg-[#fafcff] py-10 text-center text-[13px] text-[#8b8fa3]">
      {text}
    </div>
  );
}

/**
 * Centered QFT 1:1 15-tab Landlord Dossier Modal (`房东信息 -> 查看`).
 */
export function LandlordDetailModal({
  housingId,
  initialTab = 'info',
  canWrite,
  canTrash,
  onClose,
  onOpenRoom,
  onAddRoom,
  onDeleteHousing,
}: {
  housingId: string;
  initialTab?: LandlordDetailTabKey;
  canWrite: boolean;
  canTrash: boolean;
  onClose: () => void;
  onOpenRoom: (roomId: string) => void;
  onAddRoom: (housingId: string, title: string, defaultPrice: string, nextRoomCount: number) => void;
  onDeleteHousing: (housingId: string, title: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<LandlordDetailTabKey>(initialTab);

  const { data: bundle, isLoading } = useQuery({
    queryKey: ['housing-classic-bundle', housingId],
    enabled: Boolean(housingId),
    queryFn: async () => (await apiRequest<ClassicBundleData>(`/api/v1/housings/${housingId}/classic-bundle`)).data,
  });

  const h = bundle?.housing;
  const title = h ? `${h.communityName} · ${h.doorNumber}` : '房东资产详情';

  const tabs = [
    { key: 'info', label: '房东信息' },
    { key: 'landlord_bills', label: '房东账单', count: bundle?.landlordBills.length },
    { key: 'other_plans', label: '其他收支计划', count: bundle?.otherPlans.length },
    { key: 'flows', label: '财务记录', count: bundle?.flows.length },
    { key: 'arrears', label: '欠款记录', count: bundle?.arrearsBills.length },
    { key: 'renewals', label: '续约记录', count: bundle?.renewalRecords.length },
    { key: 'assets', label: '物品增减', count: bundle?.deliveryAssets.length },
    { key: 'follow_ups', label: '跟进记录', count: bundle?.followUps.length },
    { key: 'memos', label: '备忘提醒', count: bundle?.memos.length },
    { key: 'renovations', label: '装修记录', count: bundle?.renovationRecords.length },
    { key: 'repairs', label: '维修记录', count: bundle?.repairs.length },
    { key: 'cleanings', label: '保洁记录', count: bundle?.cleanings.length },
    { key: 'audit_logs', label: '修改记录', count: bundle?.auditLogs.length },
    { key: 'contracts', label: '电子合同', count: (bundle?.landlordContracts.length ?? 0) + (bundle?.tenantContracts.length ?? 0) },
    { key: 'patrols', label: '巡房管理', count: bundle?.patrols.length },
  ];

  const rightRail = h && bundle && (
    <div className="space-y-4 text-[12px]">
      <div className="rounded-[12px] border border-[#dce4ec] bg-white p-3.5">
        <div className="mb-2 flex items-center justify-between font-semibold text-[#191b2e]">
          <span>房间分配（共 {bundle.rooms.length} 间）</span>
          <Building2 className="h-3.5 w-3.5 text-[#245ce5]" />
        </div>
        <div className="space-y-1.5">
          {bundle.rooms.map((rm) => {
            const lb = ROOM_LEASE_BADGES[rm.leaseState];
            return (
              <button
                key={rm.id}
                type="button"
                onClick={() => onOpenRoom(rm.id)}
                className="flex w-full items-center justify-between rounded-[8px] border border-[#edf1f7] bg-[#fafbfd] px-2.5 py-2 text-left transition hover:border-[#3b70f6]/40 hover:bg-[#eef4ff]"
              >
                <div>
                  <div className="font-medium text-[#191b2e]">{rm.roomNumber}</div>
                  <div className="text-[11px] text-[#647189]">
                    {rm.activeTenantNameMasked || `¥${rm.pricingAmount}/月`}
                  </div>
                </div>
                <span className={lb?.className || ''}>{lb?.label || rm.leaseState}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-[12px] border border-[#dce4ec] bg-white p-3.5 space-y-2">
        <div className="font-semibold text-[#191b2e]">责任与物业归属</div>
        <div className="flex justify-between text-[#526077]">
          <span>所属店面</span>
          <span className="font-medium text-[#191b2e]">{h.storeName}</span>
        </div>
        <div className="flex justify-between text-[#526077]">
          <span>业务员</span>
          <span className="font-medium text-[#191b2e]">{h.salesmanName || '—'}</span>
        </div>
        <div className="flex justify-between text-[#526077]">
          <span>房源管家</span>
          <span className="font-medium text-[#191b2e]">{h.butlerName || '—'}</span>
        </div>
      </div>
    </div>
  );

  return (
    <QftDetailModal
      open={Boolean(housingId)}
      title={title}
      badges={
        h ? (
          <>
            <span className="rounded bg-[#f2f5fb] px-2 py-0.5 font-mono text-[11px] text-[#526077]">{h.houseCode}</span>
            <span className="rounded-full border border-[#bfd6ff] bg-[#eef4ff] px-2 py-0.5 text-[11px] font-medium text-[#185bb1]">
              {h.entrustMode}
            </span>
            <span className="rounded-full border border-[#dce4ec] bg-[#fafbfd] px-2 py-0.5 text-[11px] text-[#526077]">
              {BUSINESS_TYPE_LABELS[h.businessType] || h.businessType}
            </span>
          </>
        ) : null
      }
      subtitle={h?.address || undefined}
      headerActions={
        h ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href="/contracts?tab=landlord"
              className="mw-btn-secondary inline-flex h-[30px] items-center gap-1 px-2.5 text-[12px] text-[#245ce5]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              房东合同
            </Link>
            {canWrite && (
              <button
                type="button"
                onClick={() =>
                  onAddRoom(h.id, title, bundle?.rooms[0]?.pricingAmount || '2500.00', bundle?.rooms.length ?? 0)
                }
                className="mw-btn-primary inline-flex h-[30px] items-center gap-1 px-2.5 text-[12px]"
              >
                <Plus className="h-3.5 w-3.5" />
                加房间
              </button>
            )}
            {canTrash && (
              <button
                type="button"
                onClick={() => onDeleteHousing(h.id, title)}
                className="inline-flex h-[30px] items-center gap-1 rounded-[7px] border border-[#f3c9cb] bg-[#fff6f5] px-2.5 text-[12px] text-[#a43e42] hover:bg-[#feeae8]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                移入回收站
              </button>
            )}
          </div>
        ) : null
      }
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={(k) => setActiveTab(k as LandlordDetailTabKey)}
      rightRail={rightRail}
      maxWidthClass="max-w-[1220px]"
      onClose={onClose}
    >
      {isLoading || !bundle || !h ? (
        <div className="py-12 text-center text-[13px] text-[#647189]">正在加载房东 15 维托管档案...</div>
      ) : (
        <>
          {activeTab === 'info' && (
            <div className="space-y-4 text-[13px]">
              <section className="rounded-[12px] border border-[#dce4ec] bg-[#fafcff] p-4">
                <h3 className="mb-3 text-[13.5px] font-semibold text-[#191b2e]">基本信息与托管规格</h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">房源编号</div>
                    <div className="font-mono font-medium text-[#191b2e]">{h.houseCode}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">物业地址 / 门牌号</div>
                    <div className="font-medium text-[#191b2e]">{h.communityName} · {h.doorNumber}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">委托模式 / 业态</div>
                    <div className="text-[#191b2e]">{h.entrustMode} · {BUSINESS_TYPE_LABELS[h.businessType] || h.businessType}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">户型 / 建筑面积</div>
                    <div className="text-[#191b2e]">{h.huxing || '—'} · {h.totalAreaSqm ? `${h.totalAreaSqm}㎡` : '—'}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">收房底价</div>
                    <div className="font-mono font-semibold text-[#191b2e]">{h.ownerFloorPrice ? `¥${h.ownerFloorPrice}/月` : '无权查看'}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">所属门店</div>
                    <div className="text-[#191b2e]">{h.storeName}</div>
                  </div>
                </div>
              </section>

              <section className="rounded-[12px] border border-[#dce4ec] bg-white p-4">
                <h3 className="mb-3 text-[13.5px] font-semibold text-[#191b2e]">房东合同与托管期限</h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">房东姓名</div>
                    <div className="font-medium text-[#191b2e]">{h.landlordName}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">托管期限</div>
                    <div className="font-mono text-[#191b2e]">
                      {h.landlordContractStart ? `${h.landlordContractStart} ~ ${h.landlordContractEnd || ''}` : '暂未录入'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#8b8fa3]">房东合同份数</div>
                    <div className="font-mono text-[#245ce5]">{bundle.landlordContracts.length} 份</div>
                  </div>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'landlord_bills' &&
            (bundle.landlordBills.length === 0 ? (
              <EmptyBox text="暂无房东应付账单记录" />
            ) : (
              <div className="overflow-x-auto rounded-[10px] border border-[#e5ebf3]">
                <table className="mw-qft-table">
                  <thead>
                    <tr>
                      <th>账单编号</th>
                      <th>收款方</th>
                      <th>费用摘要</th>
                      <th>应收付日期</th>
                      <th className="text-right">应付金额</th>
                      <th className="text-right">未结金额</th>
                      <th>状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.landlordBills.map((b) => {
                      const sb = BILL_STATUS_BADGES[b.billStatus] || BILL_STATUS_BADGES.PENDING;
                      return (
                        <tr key={b.id}>
                          <td className="font-mono font-semibold text-[#245ce5]">{b.billCode}</td>
                          <td>{b.counterpartyName}</td>
                          <td>{SOURCE_LABELS[b.summary] || b.summary}</td>
                          <td className="font-mono">{b.tradeDate}</td>
                          <td className="text-right font-mono">¥{b.receivableAmount}</td>
                          <td className="text-right font-mono text-[#a43e42]">¥{b.debtAmount}</td>
                          <td><span className={sb.className}>{sb.label}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}

          {activeTab === 'other_plans' &&
            (bundle.otherPlans.length === 0 ? (
              <EmptyBox text="暂无其他收支计划" />
            ) : (
              <div className="overflow-x-auto rounded-[10px] border border-[#e5ebf3]">
                <table className="mw-qft-table">
                  <thead>
                    <tr>
                      <th>账单编号</th>
                      <th>收付款人</th>
                      <th>摘要说明</th>
                      <th>应缴日期</th>
                      <th className="text-right">计划金额</th>
                      <th>状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.otherPlans.map((b) => {
                      const sb = BILL_STATUS_BADGES[b.billStatus] || BILL_STATUS_BADGES.PENDING;
                      return (
                        <tr key={b.id}>
                          <td className="font-mono font-semibold text-[#245ce5]">{b.billCode}</td>
                          <td>{b.counterpartyName}</td>
                          <td>{SOURCE_LABELS[b.summary] || b.summary}</td>
                          <td className="font-mono">{b.tradeDate}</td>
                          <td className="text-right font-mono">¥{b.receivableAmount}</td>
                          <td><span className={sb.className}>{sb.label}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}

          {activeTab === 'flows' &&
            (bundle.flows.length === 0 ? (
              <EmptyBox text="暂无关联财务实收付流水" />
            ) : (
              <div className="overflow-x-auto rounded-[10px] border border-[#e5ebf3]">
                <table className="mw-qft-table">
                  <thead>
                    <tr>
                      <th>流水号</th>
                      <th>交易方式</th>
                      <th className="text-right">交易金额</th>
                      <th>交易时间</th>
                      <th>终审状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.flows.map((f) => {
                      const fb = FLOW_STAGE_BADGES[f.finalAuditStatus] || FLOW_STAGE_BADGES.PENDING;
                      return (
                        <tr key={f.id}>
                          <td className="font-mono font-semibold text-[#191b2e]">{f.serialNumber}</td>
                          <td>{PAYMENT_METHOD_LABELS[f.paymentMethodCode] || f.paymentMethodCode}</td>
                          <td className="text-right font-mono font-semibold">¥{f.tradeAmount}</td>
                          <td className="font-mono">{f.transactionAt}</td>
                          <td><span className={fb.className}>{fb.label}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}

          {activeTab === 'arrears' &&
            (bundle.arrearsBills.length === 0 ? (
              <EmptyBox text="暂无欠款记录" />
            ) : (
              <div className="overflow-x-auto rounded-[10px] border border-[#e5ebf3]">
                <table className="mw-qft-table">
                  <thead>
                    <tr>
                      <th>账单编号</th>
                      <th>对象</th>
                      <th>应收日期</th>
                      <th>逾期天数</th>
                      <th className="text-right">剩余欠款</th>
                      <th>状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.arrearsBills.map((b) => {
                      const sb = BILL_STATUS_BADGES[b.billStatus] || BILL_STATUS_BADGES.OVERDUE;
                      return (
                        <tr key={b.id}>
                          <td className="font-mono font-semibold text-[#245ce5]">{b.billCode}</td>
                          <td>{b.counterpartyName}</td>
                          <td className="font-mono">{b.tradeDate}</td>
                          <td className="font-mono text-[#a43e42]">{b.overdueDays > 0 ? `${b.overdueDays} 天` : '未逾期'}</td>
                          <td className="text-right font-mono font-semibold text-[#a43e42]">¥{b.debtAmount}</td>
                          <td><span className={sb.className}>{sb.label}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}

          {activeTab === 'renewals' &&
            (bundle.renewalRecords.length === 0 ? (
              <EmptyBox text="暂无续约记录" />
            ) : (
              <div className="overflow-x-auto rounded-[10px] border border-[#e5ebf3]">
                <table className="mw-qft-table">
                  <thead>
                    <tr>
                      <th>合同编号</th>
                      <th>房号</th>
                      <th>签约人</th>
                      <th>租期</th>
                      <th className="text-right">月租</th>
                      <th>状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.renewalRecords.map((c) => {
                      const cb = CONTRACT_STATUS_BADGES[c.contractStatus] || CONTRACT_STATUS_BADGES.ACTIVE;
                      return (
                        <tr key={c.id}>
                          <td className="font-mono font-semibold text-[#245ce5]">{c.contractNo}</td>
                          <td>{c.roomNumber}</td>
                          <td>{c.counterpartyName}</td>
                          <td className="font-mono">{c.contractStart} ~ {c.contractEnd}</td>
                          <td className="text-right font-mono">¥{c.rentPrice}</td>
                          <td><span className={cb.className}>{cb.label}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}

          {activeTab === 'assets' &&
            (bundle.deliveryAssets.length === 0 ? (
              <EmptyBox text="暂无物品增减与交割资产记录" />
            ) : (
              <div className="overflow-x-auto rounded-[10px] border border-[#e5ebf3]">
                <table className="mw-qft-table">
                  <thead>
                    <tr>
                      <th>房间</th>
                      <th>物品名称</th>
                      <th>数量</th>
                      <th>单价估值</th>
                      <th>成色说明</th>
                      <th>核验状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.deliveryAssets.map((a) => (
                      <tr key={a.id}>
                        <td>{a.roomNumber}</td>
                        <td className="font-medium">{a.itemName}</td>
                        <td className="font-mono">{a.quantity}</td>
                        <td className="font-mono">¥{a.unitValue}</td>
                        <td>{a.condition}</td>
                        <td>{a.isVerified ? '已核验' : '待核验'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}

          {activeTab === 'follow_ups' &&
            (bundle.followUps.length === 0 ? (
              <EmptyBox text="暂无跟进记录" />
            ) : (
              <div className="overflow-x-auto rounded-[10px] border border-[#e5ebf3]">
                <table className="mw-qft-table">
                  <thead>
                    <tr>
                      <th>房间</th>
                      <th>跟进类型</th>
                      <th>跟进内容</th>
                      <th>跟进人</th>
                      <th>时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.followUps.map((f) => (
                      <tr key={f.id}>
                        <td>{f.roomNumber}</td>
                        <td>{ROOM_FOLLOW_TYPE_LABELS[f.followType] || f.followType}</td>
                        <td>{f.content}</td>
                        <td>{f.authorName}</td>
                        <td className="font-mono">{f.createdAt}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}

          {activeTab === 'memos' &&
            (bundle.memos.length === 0 ? (
              <EmptyBox text="暂无备忘提醒记录" />
            ) : (
              <div className="overflow-x-auto rounded-[10px] border border-[#e5ebf3]">
                <table className="mw-qft-table">
                  <thead>
                    <tr>
                      <th>房间</th>
                      <th>提醒事项</th>
                      <th>优先级</th>
                      <th>提醒时间</th>
                      <th>状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.memos.map((m) => (
                      <tr key={m.id}>
                        <td>{m.roomNumber}</td>
                        <td className="font-medium">{m.title}</td>
                        <td>{ROOM_MEMO_PRIORITY_LABELS[m.priority] || m.priority}</td>
                        <td className="font-mono">{m.remindAt}</td>
                        <td>{m.isCompleted ? '已完成' : '待处理'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}

          {(activeTab === 'renovations' || activeTab === 'repairs' || activeTab === 'cleanings') && (() => {
            const list =
              activeTab === 'renovations'
                ? bundle.renovationRecords
                : activeTab === 'repairs'
                  ? bundle.repairs
                  : bundle.cleanings;
            if (list.length === 0) return <EmptyBox text="暂无相关工单记录" />;
            return (
              <div className="overflow-x-auto rounded-[10px] border border-[#e5ebf3]">
                <table className="mw-qft-table">
                  <thead>
                    <tr>
                      <th>单号</th>
                      <th>房间</th>
                      <th>内容描述</th>
                      <th className="text-right">费用</th>
                      <th>状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((w) => {
                      const wb = WORK_ORDER_STATUS_BADGES[w.orderStatus];
                      return (
                        <tr key={w.id}>
                          <td className="font-mono font-semibold text-[#245ce5]">{w.orderNo}</td>
                          <td>{w.roomNumber}</td>
                          <td>{w.description}</td>
                          <td className="text-right font-mono">¥{w.collectCost}</td>
                          <td>
                            <span className={wb?.className || ''}>{wb?.label || w.orderStatus}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })()}

          {activeTab === 'audit_logs' &&
            (bundle.auditLogs.length === 0 ? (
              <EmptyBox text="暂无修改记录" />
            ) : (
              <div className="overflow-x-auto rounded-[10px] border border-[#e5ebf3]">
                <table className="mw-qft-table">
                  <thead>
                    <tr>
                      <th>操作类型</th>
                      <th>金额变化</th>
                      <th>操作时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.auditLogs.map((l) => (
                      <tr key={l.id}>
                        <td>{ROOM_AUDIT_ACTION_LABELS[l.actionCode] || l.actionCode}</td>
                        <td className="font-mono">{l.deltaAmount ? `¥${l.deltaAmount}` : '—'}</td>
                        <td className="font-mono">{l.createdAt.slice(0, 16).replace('T', ' ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}

          {activeTab === 'contracts' &&
            (bundle.landlordContracts.length === 0 && bundle.tenantContracts.length === 0 ? (
              <EmptyBox text="暂无关联电子或纸质合同" />
            ) : (
              <div className="overflow-x-auto rounded-[10px] border border-[#e5ebf3]">
                <table className="mw-qft-table">
                  <thead>
                    <tr>
                      <th>合同类别</th>
                      <th>合同编号</th>
                      <th>签约对象</th>
                      <th>合同起止</th>
                      <th className="text-right">月租金</th>
                      <th>状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.landlordContracts.map((c) => {
                      const cb = CONTRACT_STATUS_BADGES[c.contractStatus] || CONTRACT_STATUS_BADGES.ACTIVE;
                      return (
                        <tr key={c.id}>
                          <td><span className="rounded bg-[#eef4ff] px-2 py-0.5 text-[11px] text-[#185bb1]">房东合同</span></td>
                          <td className="font-mono font-semibold text-[#245ce5]">{c.contractNo}</td>
                          <td>{c.counterpartyName}</td>
                          <td className="font-mono">{c.contractStart} ~ {c.contractEnd}</td>
                          <td className="text-right font-mono">¥{c.rentPrice}</td>
                          <td><span className={cb.className}>{cb.label}</span></td>
                        </tr>
                      );
                    })}
                    {bundle.tenantContracts.map((c) => {
                      const cb = CONTRACT_STATUS_BADGES[c.contractStatus] || CONTRACT_STATUS_BADGES.ACTIVE;
                      return (
                        <tr key={c.id}>
                          <td><span className="rounded bg-[#edf8f2] px-2 py-0.5 text-[11px] text-[#216c54]">租客({c.roomNumber})</span></td>
                          <td className="font-mono font-semibold text-[#245ce5]">{c.contractNo}</td>
                          <td>{c.counterpartyName}</td>
                          <td className="font-mono">{c.contractStart} ~ {c.contractEnd}</td>
                          <td className="text-right font-mono">¥{c.rentPrice}</td>
                          <td><span className={cb.className}>{cb.label}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}

          {activeTab === 'patrols' &&
            (bundle.patrols.length === 0 ? (
              <EmptyBox text="暂无巡房记录" />
            ) : (
              <div className="overflow-x-auto rounded-[10px] border border-[#e5ebf3]">
                <table className="mw-qft-table">
                  <thead>
                    <tr>
                      <th>巡房单号</th>
                      <th>巡房房间</th>
                      <th>巡房人</th>
                      <th>计划日期</th>
                      <th>评分</th>
                      <th>状态</th>
                      <th>异常摘要</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.patrols.map((p) => (
                      <tr key={p.id}>
                        <td className="font-mono font-semibold text-[#245ce5]">{p.taskNo}</td>
                        <td>{p.roomAddress}</td>
                        <td>{p.inspectorName}</td>
                        <td className="font-mono">{p.scheduledDate}</td>
                        <td className="font-mono">{p.score}</td>
                        <td>{PATROL_STATUS_LABELS[p.status] || p.status}</td>
                        <td>{p.issueSummary || '正常'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
        </>
      )}
    </QftDetailModal>
  );
}
