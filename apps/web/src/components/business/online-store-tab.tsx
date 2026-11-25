'use client';

import React, { useState } from 'react';
import { CheckCircle2, CreditCard, Package, Receipt, ShoppingBag, Trash2, X } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { MwConfirmDialog } from '@/components/mw-confirm-dialog';
import { MwSelect } from '@/components/mw-select';
import type { BusinessOrderRow, BusinessOverviewPayload, BusinessSkuRow } from './types';

const PAY_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  UNPAID: { label: '待付款', cls: 'bg-[#fff7ea] text-[#9a5b10]' },
  PAID: { label: '已付款', cls: 'bg-[#edf9f2] text-[#17784d]' },
  CANCELLED: { label: '已取消', cls: 'bg-[#f4f5f8] text-[#7a8699]' },
  REFUNDED: { label: '已退款', cls: 'bg-[#fff1f0] text-[#a43e42]' },
};

const PAY_CHANNEL_LABELS: Record<string, string> = {
  ALIPAY: '支付宝企业付',
  WECHAT_PAY: '微信商户支付',
  BANK_TRANSFER: '对公银行汇款',
  SANDBOX_BALANCE: '沙箱体验余额',
};

export function BusinessOnlineStoreTab({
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
  const [buyTarget, setBuyTarget] = useState<BusinessSkuRow | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [payChannel, setPayChannel] = useState<'ALIPAY' | 'WECHAT_PAY' | 'BANK_TRANSFER' | 'SANDBOX_BALANCE'>('ALIPAY');
  const [payImmediately, setPayImmediately] = useState(true);
  const [remark, setRemark] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<BusinessOrderRow | null>(null);
  const [busy, setBusy] = useState(false);

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buyTarget) return;
    onError(null);
    setBusy(true);
    try {
      const qty = Math.max(1, Number(quantity) || 1);
      await apiRequest('/api/v1/business/orders', {
        method: 'POST',
        body: {
          orderCategory: 'ONLINE_STORE',
          skuCode: buyTarget.skuCode,
          quantity: qty,
          payChannel,
          payImmediately,
          remark: remark.trim() || null,
        },
      });
      setBuyTarget(null);
      onNotify(
        payImmediately
          ? `已完成购买【${buyTarget.skuName} × ${qty}】并模拟结算入账`
          : `已创建待付款采购单【${buyTarget.skuName} × ${qty}】`,
      );
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : '下单失败');
    } finally {
      setBusy(false);
    }
  };

  const storeOrders = (data?.orders || []).filter((o) => o.orderCategory === 'ONLINE_STORE');

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {(data?.storeCatalog || []).map((sku) => (
          <div key={sku.skuCode} className="mw-card flex flex-col justify-between p-4">
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 shrink-0 text-[#245ce5]" />
                  <h3 className="text-[14px] font-semibold text-[#191b2e]">{sku.skuName}</h3>
                </div>
                <span className="shrink-0 rounded bg-[#eff4ff] px-2 py-0.5 text-[10px] font-medium text-[#245ce5]">
                  {sku.tag}
                </span>
              </div>
              <p className="text-[12px] leading-relaxed text-[#526077]">{sku.subTitle}</p>
              <div className="rounded-[8px] bg-[#f7f9fc] px-2.5 py-1.5 text-[11px] text-[#647189]">{sku.specLabel}</div>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-[#eceff5] pt-3">
              <div>
                <span className="text-[20px] font-bold text-[#245ce5] tabular-nums">¥{sku.unitPrice}</span>
                <span className="text-[11px] text-[#7a8699]"> / {sku.unitLabel}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBuyTarget(sku);
                  setQuantity('1');
                  setPayImmediately(true);
                  setRemark('');
                }}
                className="mw-btn mw-btn-primary text-[12px]"
              >
                <ShoppingBag className="h-3.5 w-3.5" /> 立即选购
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="mw-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#eceff5] px-4 py-3">
          <span className="text-[13px] font-semibold text-[#191b2e]">在线商城采购订单台账（{storeOrders.length} 笔）</span>
          <span className="text-[11px] text-[#7a8699]">支持沙箱模拟结算、对公转账标记及电子发票开具</span>
        </div>
        <div className="overflow-x-auto">
          <table className="mw-table">
            <thead>
              <tr>
                <th>订单编号</th>
                <th>商品名称</th>
                <th className="text-right">数量 × 单价</th>
                <th className="text-right">订单总额</th>
                <th>支付方式 / 流水号</th>
                <th>支付与发票状态</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {storeOrders.map((o) => {
                const st = PAY_STATUS_MAP[o.payStatus] ?? PAY_STATUS_MAP.UNPAID;
                return (
                  <tr key={o.id}>
                    <td className="font-mono text-[12px] font-semibold text-[#191b2e]">{o.orderNo}</td>
                    <td>
                      <div className="font-medium text-[#191b2e]">{o.skuName}</div>
                      {o.remark && <div className="text-[11px] text-[#7a8699]">{o.remark}</div>}
                    </td>
                    <td className="text-right text-[12px] text-[#526077] tabular-nums">
                      {o.quantity} × ¥{o.unitPrice}
                    </td>
                    <td className="text-right font-semibold text-[#245ce5] tabular-nums">¥{o.totalAmount}</td>
                    <td className="text-[12px] text-[#526077]">
                      <div>{PAY_CHANNEL_LABELS[o.payChannel] ?? o.payChannel}</div>
                      {o.paySerialNo && <div className="font-mono text-[11px] text-[#7a8699]">{o.paySerialNo}</div>}
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${st.cls}`}>
                          {st.label}
                        </span>
                        {o.invoiceStatus === 'ISSUED' && (
                          <span className="rounded bg-[#edf9f2] px-1.5 py-0.5 text-[10px] text-[#17784d]">已开电票</span>
                        )}
                      </div>
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1">
                        {o.payStatus === 'UNPAID' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiRequest(`/api/v1/business/orders/${o.id}/pay`, {
                                method: 'POST',
                                body: { payChannel: 'SANDBOX_BALANCE' },
                              });
                              onNotify(`订单 ${o.orderNo} 已完成模拟付款`);
                              await onRefresh();
                            }}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[#245ce5] hover:bg-[#eff4ff]"
                          >
                            <CreditCard className="h-3.5 w-3.5" /> 模拟支付
                          </button>
                        )}
                        {o.payStatus === 'PAID' && o.invoiceStatus !== 'ISSUED' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiRequest(`/api/v1/business/orders/${o.id}/invoice`, { method: 'POST' });
                              onNotify(`订单 ${o.orderNo} 已开具电子发票`);
                              await onRefresh();
                            }}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[#17784d] hover:bg-[#edf9f2]"
                          >
                            <Receipt className="h-3.5 w-3.5" /> 申请开票
                          </button>
                        )}
                        {o.payStatus !== 'PAID' && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(o)}
                            className="rounded px-2 py-1 text-[11px] text-[#a43e42] hover:bg-[#fff1f0]"
                            title="取消并删除"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {o.payStatus === 'PAID' && o.invoiceStatus === 'ISSUED' && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#17784d]">
                            <CheckCircle2 className="h-3.5 w-3.5" /> 已归档
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {storeOrders.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[12px] text-[#7a8699]">
                    暂无在线商城采购记录
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {buyTarget && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-[#191b2e]/40 p-4" onClick={() => setBuyTarget(null)}>
          <form
            onSubmit={handleCheckout}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-[16px] bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#eceff5] pb-2.5">
              <h3 className="text-[15px] font-semibold text-[#191b2e]">在线商城下单确认</h3>
              <button type="button" onClick={() => setBuyTarget(null)} className="text-[#7a8699]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="rounded-[10px] bg-[#f7f9fc] p-3 text-[12px]">
              <div className="font-semibold text-[#191b2e]">{buyTarget.skuName}</div>
              <div className="mt-0.5 text-[#647189]">
                单价 ¥{buyTarget.unitPrice} / {buyTarget.unitLabel}
                {buyTarget.quotaType ? ` · 每份含配额 +${buyTarget.quotaPerUnit}` : ''}
              </div>
            </div>
            <div className="space-y-2.5 text-[12px]">
              <div>
                <label className="mb-1 block font-medium text-[#526077]">购买数量（{buyTarget.unitLabel}）</label>
                <input
                  required
                  type="number"
                  min={1}
                  max={1000}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="mw-input w-full"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">支付渠道</label>
                <MwSelect
                  value={payChannel}
                  onChange={(e) =>
                    setPayChannel(e.target.value as 'ALIPAY' | 'WECHAT_PAY' | 'BANK_TRANSFER' | 'SANDBOX_BALANCE')
                  }
                  options={[
                    { value: 'ALIPAY', label: '支付宝企业付（沙箱模拟）' },
                    { value: 'WECHAT_PAY', label: '微信商户支付（沙箱模拟）' },
                    { value: 'BANK_TRANSFER', label: '对公银行转账' },
                    { value: 'SANDBOX_BALANCE', label: '沙箱体验余额直扣' },
                  ]}
                />
              </div>
              <label className="flex items-center gap-2 text-[#526077]">
                <input
                  type="checkbox"
                  checked={payImmediately}
                  onChange={(e) => setPayImmediately(e.target.checked)}
                />
                <span>立即模拟付款并即时写入企业配额/订单台账</span>
              </label>
              <div>
                <label className="mb-1 block font-medium text-[#526077]">收货门店 / 订单备注</label>
                <input
                  value={remark}
                  onChange={(e) => setRemark(e.target.value)}
                  placeholder="如：浦东张江示范店收货安装"
                  className="mw-input w-full"
                />
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-[#eceff5] pt-3">
              <div className="text-[12px] text-[#526077]">
                应付总额：
                <span className="text-[16px] font-bold text-[#245ce5] tabular-nums">
                  ¥{(Number(buyTarget.unitPrice) * Math.max(1, Number(quantity) || 1)).toFixed(2)}
                </span>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setBuyTarget(null)} className="mw-btn mw-btn-outline text-[12px]">
                  取消
                </button>
                <button type="submit" disabled={busy} className="mw-btn mw-btn-primary text-[12px]">
                  {busy ? '处理中...' : payImmediately ? '确认并模拟付款' : '生成待付款单'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <MwConfirmDialog
        open={Boolean(deleteTarget)}
        title="取消待付款订单"
        description={`确认取消并删除未付款订单 ${deleteTarget?.orderNo ?? ''}（${deleteTarget?.skuName ?? ''}）？`}
        confirmText="确认删除"
        tone="danger"
        loading={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setBusy(true);
          try {
            await apiRequest(`/api/v1/business/orders/${deleteTarget.id}`, { method: 'DELETE' });
            onNotify(`已删除订单 ${deleteTarget.orderNo}`);
            setDeleteTarget(null);
            await onRefresh();
          } catch (err) {
            onError(err instanceof Error ? err.message : '删除订单失败');
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
