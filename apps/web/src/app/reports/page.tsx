'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Building2, FileText, LogOut, Wallet } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';
import { BUSINESS_TYPE_LABELS, CHECKOUT_TYPE_LABELS } from '@/lib/labels';

interface ReportsSummaryPayload {
  operationByStore: Array<{
    storeName: string;
    businessType: string;
    totalRooms: number;
    leasedRooms: number;
    vacantRooms: number;
    monthlyRentTotal: string;
    occupancyRate: number;
  }>;
  performanceBySalesman: Array<{
    salesmanName: string;
    storeName: string;
    tenantDeals: number;
    landlordDeals: number;
    activeMonthlyVolume: string;
  }>;
  financeSummary: {
    receivableTotal: string;
    receivableSettled: string;
    receivableDebt: string;
    payableTotal: string;
    payableSettled: string;
    payableDebt: string;
    validFlowCount: number;
    payoutSuccessNetTotal: string;
    payoutFeeTotal: string;
  };
  checkoutStats: {
    totalCheckouts: number;
    recentCheckouts: Array<{
      id: string;
      contractNo: string;
      rentType: string;
      counterpartyName: string;
      propertyAddress: string;
      rentPrice: string;
      checkoutAt: string | null;
      checkoutTypeCode: string | null;
    }>;
  };
}

function ReportsContent() {
  const { profile } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlTab = (searchParams.get('tab') || 'operation') as 'operation' | 'performance' | 'finance' | 'checkout';
  const [tab, setTab] = useState<'operation' | 'performance' | 'finance' | 'checkout'>(urlTab);
  useEffect(() => {
    setTab(urlTab);
  }, [urlTab]);

  const { data: report } = useQuery({
    queryKey: ['reports-summary', profile?.companyId],
    enabled: Boolean(profile),
    queryFn: async () => (await apiRequest<ReportsSummaryPayload>('/api/v1/reports/summary')).data,
  });

  const switchTab = (next: typeof tab) => {
    setTab(next);
    router.replace(`/reports?tab=${next}`);
  };

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="mw-card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <h1 className="text-[19px] font-semibold text-[#191b2e]">运营统计与多维经营分析报表</h1>
            <p className="mt-0.5 text-[12px] text-[#647189]">
              全房通四大经营报表中心：门店业态出租率统计、业务员出收房业绩榜、财务收支清算汇总与退房归档台账
            </p>
          </div>
        </div>

        <div className="mw-card flex flex-wrap gap-1 p-2 text-[12px] font-medium">
          {[
            { id: 'operation', label: '运营统计 (门店×业态)', icon: Building2 },
            { id: 'performance', label: '业绩报表 (业务员)', icon: BarChart3 },
            { id: 'finance', label: '财务收支报表', icon: Wallet },
            { id: 'checkout', label: '退房清算报表', icon: LogOut },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTab(t.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 whitespace-nowrap ${
                  tab === t.id ? 'bg-[#e4eeff] font-semibold text-[#185bb1]' : 'text-[#526077] hover:bg-[#f3f6fa]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: OPERATION */}
        {tab === 'operation' && (
          <div className="mw-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                <tr>
                  <th className="px-3 py-2.5">门店名称</th>
                  <th className="px-3 py-2.5">租赁业态</th>
                  <th className="px-3 py-2.5">总间数 / 已租 / 空置</th>
                  <th className="px-3 py-2.5">实时出租率</th>
                  <th className="px-3 py-2.5">预期月租盘口</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3f6fa]">
                {report?.operationByStore.map((row) => (
                  <tr key={`${row.storeName}-${row.businessType}`} className="hover:bg-[#f8fbff]">
                    <td className="px-3 py-2.5 font-semibold text-[#191b2e]">{row.storeName}</td>
                    <td className="px-3 py-2.5 text-[#4f5368]">{BUSINESS_TYPE_LABELS[row.businessType] || row.businessType}</td>
                    <td className="px-3 py-2.5 font-mono tabular-nums">
                      {row.totalRooms} / {row.leasedRooms} / {row.vacantRooms}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-24 overflow-hidden rounded-full bg-[#e4eeff]">
                          <div className="h-full rounded-full bg-[#245ce5]" style={{ width: `${row.occupancyRate}%` }} />
                        </div>
                        <span className="font-mono font-semibold text-[#245ce5]">{row.occupancyRate}%</span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono font-semibold text-[#191b2e]">¥{row.monthlyRentTotal}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 2: PERFORMANCE */}
        {tab === 'performance' && (
          <div className="mw-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                <tr>
                  <th className="px-3 py-2.5">业务人员</th>
                  <th className="px-3 py-2.5">归属门店</th>
                  <th className="px-3 py-2.5">出房签单 (租客)</th>
                  <th className="px-3 py-2.5">收房签单 (房东)</th>
                  <th className="px-3 py-2.5">当前履约月租总额</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3f6fa]">
                {report?.performanceBySalesman.map((row) => (
                  <tr key={row.salesmanName} className="hover:bg-[#f8fbff]">
                    <td className="px-3 py-2.5 font-semibold text-[#191b2e]">{row.salesmanName}</td>
                    <td className="px-3 py-2.5 text-[#4f5368]">{row.storeName}</td>
                    <td className="px-3 py-2.5 font-mono text-[#245ce5]">{row.tenantDeals} 份</td>
                    <td className="px-3 py-2.5 font-mono text-[#216c54]">{row.landlordDeals} 份</td>
                    <td className="px-3 py-2.5 font-mono font-semibold text-[#191b2e]">¥{row.activeMonthlyVolume}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 3: FINANCE */}
        {tab === 'finance' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="mw-card space-y-2 p-5">
              <div className="text-[13px] font-semibold text-[#191b2e]">应收总额与回款情况</div>
              <div className="flex justify-between text-[12px] text-[#4f5368]"><span>应收合计</span><span className="font-mono font-semibold">¥{report?.financeSummary.receivableTotal ?? '0.00'}</span></div>
              <div className="flex justify-between text-[12px] text-[#216c54]"><span>已收核销</span><span className="font-mono font-semibold">¥{report?.financeSummary.receivableSettled ?? '0.00'}</span></div>
              <div className="flex justify-between text-[12px] text-[#a43e42]"><span>待收净欠</span><span className="font-mono font-semibold">¥{report?.financeSummary.receivableDebt ?? '0.00'}</span></div>
            </div>
            <div className="mw-card space-y-2 p-5">
              <div className="text-[13px] font-semibold text-[#191b2e]">应付总额与出款情况</div>
              <div className="flex justify-between text-[12px] text-[#4f5368]"><span>应付合计</span><span className="font-mono font-semibold">¥{report?.financeSummary.payableTotal ?? '0.00'}</span></div>
              <div className="flex justify-between text-[12px] text-[#216c54]"><span>已付实出</span><span className="font-mono font-semibold">¥{report?.financeSummary.payableSettled ?? '0.00'}</span></div>
              <div className="flex justify-between text-[12px] text-[#9a5b10]"><span>待付净额</span><span className="font-mono font-semibold">¥{report?.financeSummary.payableDebt ?? '0.00'}</span></div>
            </div>
            <div className="mw-card space-y-2 p-5">
              <div className="text-[13px] font-semibold text-[#191b2e]">资金流水与四段代付</div>
              <div className="flex justify-between text-[12px] text-[#4f5368]"><span>有效非红冲流水</span><span className="font-mono font-semibold">{report?.financeSummary.validFlowCount ?? 0} 笔</span></div>
              <div className="flex justify-between text-[12px] text-[#245ce5]"><span>代付到账净额</span><span className="font-mono font-semibold">¥{report?.financeSummary.payoutSuccessNetTotal ?? '0.00'}</span></div>
              <div className="flex justify-between text-[12px] text-[#647189]"><span>累计平台/通道手续费</span><span className="font-mono">¥{report?.financeSummary.payoutFeeTotal ?? '0.00'}</span></div>
            </div>
          </div>
        )}

        {/* TAB 4: CHECKOUT */}
        {tab === 'checkout' && (
          <div className="mw-card overflow-x-auto">
            <div className="flex items-center gap-2 border-b border-[#dce4ec] px-4 py-3 text-[13px] font-semibold text-[#191b2e]">
              <FileText className="h-4 w-4 text-[#245ce5]" />
              累计已办结退房 / 归档契约 ({report?.checkoutStats.totalCheckouts ?? 0} 份)
            </div>
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#dce4ec] bg-[#f8fbff] font-semibold text-[#596b7d]">
                <tr>
                  <th className="px-3 py-2.5">合同号</th>
                  <th className="px-3 py-2.5">物业地址</th>
                  <th className="px-3 py-2.5">签约人</th>
                  <th className="px-3 py-2.5">月租金</th>
                  <th className="px-3 py-2.5">退房日 / 退租类型</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f3f6fa]">
                {report?.checkoutStats.recentCheckouts.map((c) => (
                  <tr key={c.id} className="hover:bg-[#f8fbff]">
                    <td className="px-3 py-2.5 font-mono font-semibold text-[#245ce5]">{c.contractNo}</td>
                    <td className="px-3 py-2.5 text-[#191b2e]">{c.propertyAddress}</td>
                    <td className="px-3 py-2.5 text-[#4f5368]">{c.counterpartyName}</td>
                    <td className="px-3 py-2.5 font-mono">¥{c.rentPrice}</td>
                    <td className="px-3 py-2.5 text-[#647189]">
                      {c.checkoutAt || '历史结清'} · {CHECKOUT_TYPE_LABELS[c.checkoutTypeCode || 'normal_expire'] || c.checkoutTypeCode || '正常到期退房'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<div className="mw-workspace-bg min-h-screen p-8 text-sm text-[#647189]">正在加载统计报表中心...</div>}>
      <ReportsContent />
    </Suspense>
  );
}
