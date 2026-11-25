'use client';

import React, { useState } from 'react';
import { ArrowUpRight, Coins, CreditCard, History, Receipt, Sparkles } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import type { BusinessOverviewPayload, BusinessSkuRow } from './types';

export function BusinessRechargeTab({
  data,
  onRefresh,
  onNotify,
  onError,
}: {
  data: BusinessOverviewPayload | undefined;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
  onError: (msg: string | null) => void;
}) {
  const [payingSku, setPayingSku] = useState<string | null>(null);

  const handleInstantRecharge = async (sku: BusinessSkuRow) => {
    onError(null);
    setPayingSku(sku.skuCode);
    try {
      const res = await apiRequest<{
        orderNo: string;
        paySerialNo: string;
        ledgerAfter?: { quotaType: string; totalPurchased: number; remainingAmount: number } | null;
      }>('/api/v1/business/orders', {
        method: 'POST',
        body: {
          orderCategory: 'RECHARGE',
          skuCode: sku.skuCode,
          quantity: 1,
          payChannel: 'ALIPAY',
          payImmediately: true,
          remark: `充值缴费即时加购：${sku.skuName}`,
        },
      });
      onNotify(
        `充值成功！单号 ${res.data.orderNo}（流水 ${res.data.paySerialNo}），${sku.specLabel}，当前最新可用余量 ${res.data.ledgerAfter?.remainingAmount ?? '-'}`,
      );
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '充值缴费失败');
    } finally {
      setPayingSku(null);
    }
  };

  const rechargeOrders = (data?.orders || []).filter((o) => o.orderCategory === 'RECHARGE');

  return (
    <div className="space-y-4">
      {/* 10类企业配额账本实时余量总览 */}
      <div className="mw-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Coins className="h-4 w-4 text-[#245ce5]" />
            <span className="text-[14px] font-semibold text-[#191b2e]">企业 SaaS 资源配额账本（TenantQuotaLedger 实时余量）</span>
          </div>
          <span className="text-[11px] text-[#7a8699]">充值到账实时递增总配额并记入不可变配额流水账</span>
        </div>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5">
          {(data?.quotas || []).map((q) => {
            const pct = q.totalPurchased > 0 ? Math.min(100, Math.round((q.remainingAmount / q.totalPurchased) * 100)) : 0;
            return (
              <div key={q.id} className="rounded-[10px] border border-[#e5eaf2] bg-[#fafbfe] p-3">
                <div className="text-[11px] font-medium text-[#526077]">{q.quotaLabel}</div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-[18px] font-bold text-[#191b2e] tabular-nums">{q.remainingAmount}</span>
                  <span className="text-[11px] text-[#7a8699] tabular-nums">/ {q.totalPurchased}</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#e6ecf5]">
                  <div className="h-full rounded-full bg-[#245ce5]" style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-1.5 flex justify-between text-[10px] text-[#7a8699] tabular-nums">
                  <span>已用 {q.usedAmount}</span>
                  <span>冻结 {q.reservedAmount}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 快捷充值套餐 */}
      <div className="mw-card p-4">
        <div className="mb-3 flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#245ce5]" />
          <span className="text-[14px] font-semibold text-[#191b2e]">企业配额快捷充值缴费</span>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {(data?.rechargeCatalog || []).map((sku) => (
            <div
              key={sku.skuCode}
              className="flex flex-col justify-between rounded-[12px] border border-[#e3e8f0] bg-white p-3.5 transition hover:border-[#245ce5]/50"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="text-[13px] font-semibold text-[#191b2e]">{sku.skuName}</div>
                  <span className="shrink-0 rounded bg-[#edf9f2] px-1.5 py-0.5 text-[10px] font-medium text-[#17784d]">
                    {sku.tag}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-[#647189]">{sku.subTitle}</div>
                <div className="mt-2 text-[11px] font-medium text-[#245ce5]">{sku.specLabel}</div>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-[#f0f3f8] pt-2.5">
                <span className="text-[18px] font-bold text-[#191b2e] tabular-nums">¥{sku.unitPrice}</span>
                <button
                  type="button"
                  disabled={payingSku === sku.skuCode}
                  onClick={() => handleInstantRecharge(sku)}
                  className="mw-btn mw-btn-primary text-[12px]"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  {payingSku === sku.skuCode ? '到账处理中...' : '模拟充值立即到账'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 充值记录与配额变动审计流水 */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="mw-card overflow-hidden">
          <div className="border-b border-[#eceff5] px-4 py-3 text-[13px] font-semibold text-[#191b2e]">
            充值缴费订单记录（{rechargeOrders.length} 笔）
          </div>
          <div className="overflow-x-auto">
            <table className="mw-table">
              <thead>
                <tr>
                  <th>订单号 / 套餐</th>
                  <th className="text-right">增配额度</th>
                  <th className="text-right">金额</th>
                  <th>状态 / 开票</th>
                </tr>
              </thead>
              <tbody>
                {rechargeOrders.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <div className="font-mono text-[11px] font-semibold text-[#191b2e]">{o.orderNo}</div>
                      <div className="text-[12px] text-[#526077]">{o.skuName}</div>
                    </td>
                    <td className="text-right font-semibold text-[#17784d] tabular-nums">
                      +{o.quotaDelta} {o.quotaLabel ? `(${o.quotaLabel})` : ''}
                    </td>
                    <td className="text-right font-semibold text-[#245ce5] tabular-nums">¥{o.totalAmount}</td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-full bg-[#edf9f2] px-2 py-0.5 text-[10px] font-medium text-[#17784d]">
                          {o.payStatus === 'PAID' ? '已到账' : o.payStatus}
                        </span>
                        {o.payStatus === 'PAID' && o.invoiceStatus !== 'ISSUED' ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiRequest(`/api/v1/business/orders/${o.id}/invoice`, { method: 'POST' });
                              onNotify(`已开具电子发票：${o.orderNo}`);
                              await onRefresh();
                            }}
                            className="inline-flex items-center gap-0.5 text-[11px] text-[#245ce5] hover:underline"
                          >
                            <Receipt className="h-3 w-3" /> 补开票
                          </button>
                        ) : (
                          <span className="text-[10px] text-[#7a8699]">已开票</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="mw-card overflow-hidden">
          <div className="flex items-center gap-2 border-b border-[#eceff5] px-4 py-3 text-[13px] font-semibold text-[#191b2e]">
            <History className="h-4 w-4 text-[#245ce5]" /> 配额账本变动流水（最新 30 条）
          </div>
          <div className="overflow-x-auto">
            <table className="mw-table">
              <thead>
                <tr>
                  <th>配额项</th>
                  <th className="text-right">变动量</th>
                  <th className="text-right">变动后余量</th>
                  <th>备注说明</th>
                </tr>
              </thead>
              <tbody>
                {(data?.recentTransactions || []).map((t) => (
                  <tr key={t.id}>
                    <td>
                      <div className="font-medium text-[#191b2e]">{t.quotaLabel}</div>
                      <div className="text-[10px] text-[#7a8699]">{t.createdAt.slice(0, 16).replace('T', ' ')}</div>
                    </td>
                    <td className={`text-right font-semibold tabular-nums ${t.delta >= 0 ? 'text-[#17784d]' : 'text-[#a43e42]'}`}>
                      {t.delta >= 0 ? `+${t.delta}` : t.delta}
                    </td>
                    <td className="text-right tabular-nums text-[12px] text-[#191b2e]">{t.balanceAfter}</td>
                    <td className="max-w-[200px] truncate text-[11px] text-[#647189]">
                      <span className="inline-flex items-center gap-1">
                        <ArrowUpRight className="h-3 w-3 text-[#245ce5]" />
                        {t.remark || t.bizRefType}
                      </span>
                    </td>
                  </tr>
                ))}
                {(!data?.recentTransactions || data.recentTransactions.length === 0) && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-[12px] text-[#7a8699]">
                      暂无配额变动流水
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
