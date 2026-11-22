'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Plus, RotateCcw, Send } from 'lucide-react';
import { AUTH_CODES } from '@mengine/contracts';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiRequest } from '@/lib/api';

interface BillRow {
  id: string;
  billCode: string;
  tradeDirection: 'RECEIVABLE' | 'PAYABLE';
  counterpartyName: string;
  propertyAddressSnapshot: string | null;
  billTerm: string | null;
  tradeDate: string;
  receivableAmount: string;
  realAmount: string;
  debtAmount: string;
  lateFeeAmount: string;
  billStatus: string;
  syncStatus: string;
  isOverdue: boolean;
  overdueDays: number;
  version: number;
}

interface FlowRow {
  id: string;
  serialNumber: string;
  tradeDirection: 'RECEIVABLE' | 'PAYABLE';
  paymentMethodCode: string;
  natureCode: string;
  tradeAmount: string;
  auditStatus: string;
  reviewStatus: string;
  cashierStatus: string;
  finalAuditStatus: string;
  ledgerStatus: string;
  isReversed: boolean;
  transactionAt: string;
  version: number;
}

interface PayoutRow {
  id: string;
  orderNo: string;
  batchNo: string | null;
  financeFlowId: string;
  shouldAmount: string;
  platformFee: string;
  channelFee: string;
  finalNetAmount: string;
  payeeName: string;
  bankAccountMasked: string;
  orderStatus: string;
}

export default function FinancePage() {
  const { profile, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'bills' | 'flows' | 'payouts' | 'wallets'>('bills');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [settleTarget, setSettleTarget] = useState<BillRow | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMethod, setSettleMethod] = useState('wechat_pay');

  const [reverseTarget, setReverseTarget] = useState<FlowRow | null>(null);
  const [reverseReason, setReverseReason] = useState('收付方式录入错误，需红冲重核');

  const [payoutOpen, setPayoutOpen] = useState(false);
  const [payoutForm, setPayoutForm] = useState({
    financeFlowId: '',
    walletId: '',
    shouldAmount: '1000.00',
    platformFee: '5.00',
    channelFee: '3.00',
    payeeName: '示例房东收款人',
    bankAccountNo: '6222021001112228888',
    bankName: '中国工商银行示范支行',
  });

  const { data: bills } = useQuery({
    queryKey: ['finance-bills', profile?.companyId],
    enabled: Boolean(profile && tab === 'bills'),
    queryFn: async () => (await apiRequest<BillRow[]>('/api/v1/finance/bills?pageSize=50')).data,
  });

  const { data: flows } = useQuery({
    queryKey: ['finance-flows', profile?.companyId],
    enabled: Boolean(profile && (tab === 'flows' || payoutOpen) && hasPermission(AUTH_CODES.FINANCE_FLOW_VIEW)),
    queryFn: async () => (await apiRequest<FlowRow[]>('/api/v1/finance/flows?pageSize=50')).data,
  });

  const { data: payouts } = useQuery({
    queryKey: ['finance-payouts', profile?.companyId],
    enabled: Boolean(profile && tab === 'payouts' && hasPermission(AUTH_CODES.FINANCE_PAYOUT_MANAGE)),
    queryFn: async () => (await apiRequest<PayoutRow[]>('/api/v1/finance/payouts?pageSize=50')).data,
  });

  const { data: payoutSummary } = useQuery({
    queryKey: ['finance-payout-summary', profile?.companyId],
    enabled: Boolean(profile && tab === 'payouts' && hasPermission(AUTH_CODES.FINANCE_PAYOUT_MANAGE)),
    queryFn: async () =>
      (
        await apiRequest<{
          totalCount: number;
          totalShouldAmount: string;
          totalPlatformFee: string;
          totalChannelFee: string;
          totalFinalNetAmount: string;
        }>('/api/v1/finance/payouts/summary')
      ).data,
  });

  const { data: wallets } = useQuery({
    queryKey: ['finance-wallets', profile?.companyId],
    enabled: Boolean(profile && (tab === 'wallets' || payoutOpen) && hasPermission(AUTH_CODES.FINANCE_PAYOUT_MANAGE)),
    queryFn: async () =>
      (
        await apiRequest<
          {
            id: string;
            walletName: string;
            isLedgerEnabled: boolean;
            ableBalance: string;
            freezeBalance: string;
            settlingAbleBalance: string;
            settlingFreezeBalance: string;
          }[]
        >('/api/v1/finance/wallets')
      ).data,
  });

  const { data: invoices } = useQuery({
    queryKey: ['finance-invoices', profile?.companyId],
    enabled: Boolean(profile && tab === 'wallets' && hasPermission(AUTH_CODES.FINANCE_INVOICE_MANAGE)),
    queryFn: async () =>
      (
        await apiRequest<{ id: string; invoiceNo: string | null; buyerTitle: string; buyerTaxNo: string; invoiceAmount: string; invoiceStatus: string }[]>(
          '/api/v1/finance/invoices',
        )
      ).data,
  });

  const refreshFinance = async () => {
    await queryClient.invalidateQueries({ queryKey: ['finance-bills'] });
    await queryClient.invalidateQueries({ queryKey: ['finance-flows'] });
    await queryClient.invalidateQueries({ queryKey: ['finance-payouts'] });
    await queryClient.invalidateQueries({ queryKey: ['finance-payout-summary'] });
    await queryClient.invalidateQueries({ queryKey: ['audit-alerts'] });
  };

  const handleSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/finance/bills/${settleTarget.id}/settle`, {
        method: 'POST',
        withIdempotency: true,
        body: {
          paymentMethodCode: settleMethod,
          tradeAmount: settleAmount || settleTarget.debtAmount,
          transactionAt: new Date().toISOString(),
          evidencePictureUrls: [],
          version: settleTarget.version,
        },
      });
      setSettleTarget(null);
      await refreshFinance();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const advanceFlowStage = async (flow: FlowRow) => {
    setErrorMsg(null);
    const stage =
      flow.auditStatus === 'PENDING'
        ? 'AUDIT'
        : flow.reviewStatus === 'PENDING'
          ? 'REVIEW'
          : flow.cashierStatus === 'PENDING'
            ? 'CASHIER'
            : 'FINAL_AUDIT';
    try {
      await apiRequest(`/api/v1/finance/flows/${flow.id}/audit-transition`, {
        method: 'POST',
        body: { stage, decision: 'APPROVED', version: flow.version },
      });
      await refreshFinance();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleReverseFlow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/api/v1/finance/flows/${reverseTarget.id}/reverse`, {
        method: 'POST',
        withIdempotency: true,
        body: { reverseReason, version: reverseTarget.version },
      });
      setReverseTarget(null);
      await refreshFinance();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleSubmitPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const flowId = payoutForm.financeFlowId || flows?.[0]?.id;
      const walletId = payoutForm.walletId || wallets?.[0]?.id;
      await apiRequest('/api/v1/finance/payouts', {
        method: 'POST',
        withIdempotency: true,
        body: {
          ...payoutForm,
          financeFlowId: flowId,
          walletId,
          storeId: profile?.storeId,
          publicTag: 'PRIVATE_PERSON',
        },
      });
      setPayoutOpen(false);
      await refreshFinance();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const computedNet = (
    Number(payoutForm.shouldAmount || 0) -
    Number(payoutForm.platformFee || 0) -
    Number(payoutForm.channelFee || 0)
  ).toFixed(2);

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">财务账单、四级审核流水与代付清算</h1>
            <p className="text-sm text-slate-500">账流分离 · 幂等平账核销 · 不可变红冲强提醒 · 四段净额守恒出款</p>
          </div>
          {tab === 'payouts' && hasPermission(AUTH_CODES.FINANCE_PAYOUT_MANAGE) && (
            <button
              type="button"
              onClick={() => setPayoutOpen(true)}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              发起代付出款单
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 text-sm font-medium">
          {[
            { id: 'bills', label: '账单台账' },
            { id: 'flows', label: '资金流水与四级审核' },
            { id: 'payouts', label: '四段代付清算' },
            { id: 'wallets', label: '商户钱包与开票' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`rounded-lg px-4 py-1.5 ${
                tab === t.id ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        {/* TAB 1: BILLS */}
        {tab === 'bills' && (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">账单号 / 房源</th>
                  <th className="px-4 py-3">收付方向 / 对方</th>
                  <th className="px-4 py-3">应收付日</th>
                  <th className="px-4 py-3">应收 / 已实收 / 未结欠款</th>
                  <th className="px-4 py-3">状态 / 同步</th>
                  <th className="px-4 py-3">核销</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bills?.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs font-semibold text-indigo-700">{b.billCode}</div>
                      <div className="text-xs text-slate-500">
                        {b.propertyAddressSnapshot || '手工记账'} {b.billTerm ? `(${b.billTerm})` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span
                        className={`mr-1.5 rounded px-1.5 py-0.5 font-medium ${
                          b.tradeDirection === 'RECEIVABLE'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {b.tradeDirection === 'RECEIVABLE' ? '应收' : '应付'}
                      </span>
                      {b.counterpartyName}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {b.tradeDate}
                      {b.isOverdue && <span className="ml-1 text-rose-600">(逾期{b.overdueDays}天)</span>}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      <div>应收 ¥{b.receivableAmount}</div>
                      <div className="text-slate-500">
                        实收 ¥{b.realAmount} · <strong className="text-rose-700">欠 ¥{b.debtAmount}</strong>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">{b.billStatus}</span>
                      <div className="mt-1 text-[11px] text-slate-400">索引: {b.syncStatus}</div>
                    </td>
                    <td className="px-4 py-3">
                      {Number(b.debtAmount) > 0 && b.billStatus !== 'CANCELLED' && hasPermission(AUTH_CODES.FINANCE_BILL_SETTLE) && (
                        <button
                          type="button"
                          onClick={() => {
                            setSettleTarget(b);
                            setSettleAmount(b.debtAmount);
                          }}
                          className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          核销平账
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 2: FLOWS */}
        {tab === 'flows' && (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">流水编号 / 性质</th>
                  <th className="px-4 py-3">方式 / 金额</th>
                  <th className="px-4 py-3">四级审核流 (初审 → 复核 → 出纳 → 终审)</th>
                  <th className="px-4 py-3">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {flows?.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs font-semibold text-slate-900">{f.serialNumber}</div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {f.natureCode} {f.isReversed && <span className="font-semibold text-rose-600">(已红冲)</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-mono text-sm font-bold text-slate-900">¥{f.tradeAmount}</div>
                      <div className="text-slate-500">{f.paymentMethodCode}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="flex flex-wrap gap-1">
                        {[
                          { label: '初审', val: f.auditStatus },
                          { label: '复核', val: f.reviewStatus },
                          { label: '出纳', val: f.cashierStatus },
                          { label: '终审', val: f.finalAuditStatus },
                        ].map((s) => (
                          <span
                            key={s.label}
                            className={`rounded px-2 py-0.5 ${
                              s.val === 'APPROVED'
                                ? 'bg-emerald-50 text-emerald-700'
                                : s.val === 'REJECTED'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {s.label}: {s.val}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {f.finalAuditStatus === 'PENDING' && !f.isReversed && f.natureCode !== 'REVERSAL' && (
                          <button
                            type="button"
                            onClick={() => void advanceFlowStage(f)}
                            className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                          >
                            <Send className="h-3 w-3" />
                            推进下一审级
                          </button>
                        )}
                        {!f.isReversed && f.natureCode !== 'REVERSAL' && hasPermission(AUTH_CODES.FINANCE_FLOW_REVERSE) && (
                          <button
                            type="button"
                            onClick={() => setReverseTarget(f)}
                            className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs text-rose-700 hover:bg-rose-100"
                          >
                            <RotateCcw className="h-3 w-3" />
                            反平账红冲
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

        {/* TAB 3: PAYOUTS */}
        {tab === 'payouts' && (
          <div className="space-y-4">
            {payoutSummary && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">应付总额 (Should)</div>
                  <div className="mt-1 font-mono text-lg font-bold">¥{payoutSummary.totalShouldAmount}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">平台服务费</div>
                  <div className="mt-1 font-mono text-lg font-bold text-amber-600">-¥{payoutSummary.totalPlatformFee}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">通道手续费</div>
                  <div className="mt-1 font-mono text-lg font-bold text-amber-600">-¥{payoutSummary.totalChannelFee}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">实际到账净额 (FinalNet)</div>
                  <div className="mt-1 font-mono text-lg font-bold text-emerald-700">¥{payoutSummary.totalFinalNetAmount}</div>
                </div>
              </div>
            )}
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">代付单号 / 批次</th>
                    <th className="px-4 py-3">收款人 / 掩码银行卡</th>
                    <th className="px-4 py-3">四段金额拆解 (应付 - 平台 - 通道 = 净额)</th>
                    <th className="px-4 py-3">出款状态</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payouts?.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono text-xs">
                        <div className="font-semibold text-slate-900">{p.orderNo}</div>
                        <div className="text-slate-400">{p.batchNo}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-medium text-slate-900">{p.payeeName}</div>
                        <div className="font-mono text-slate-500">{p.bankAccountMasked}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        ¥{p.shouldAmount} - ¥{p.platformFee} - ¥{p.channelFee} ={' '}
                        <strong className="text-emerald-700">¥{p.finalNetAmount}</strong>
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                          {p.orderStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: WALLETS & INVOICES */}
        {tab === 'wallets' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-bold text-slate-900">企业支付商户四维钱包余额</h3>
              {wallets?.map((w) => (
                <div key={w.id} className="rounded-lg border border-slate-200 p-4 text-xs space-y-2">
                  <div className="flex justify-between font-semibold text-slate-800">
                    <span>{w.walletName}</span>
                    <span className="text-emerald-700">{w.isLedgerEnabled ? '已开通分账' : '普通商户'}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 font-mono">
                    <div>可用余额: ¥{w.ableBalance}</div>
                    <div>冻结余额: ¥{w.freezeBalance}</div>
                    <div>在途可用: ¥{w.settlingAbleBalance}</div>
                    <div>在途冻结: ¥{w.settlingFreezeBalance}</div>
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-bold text-slate-900">电子开票申请记录</h3>
              {invoices?.length ? (
                invoices.map((inv) => (
                  <div key={inv.id} className="rounded-lg border border-slate-200 p-3 text-xs flex justify-between">
                    <div>
                      <div className="font-medium text-slate-900">{inv.buyerTitle}</div>
                      <div className="text-slate-500">税号: {inv.buyerTaxNo}</div>
                    </div>
                    <div className="text-right font-mono">
                      <div>¥{inv.invoiceAmount}</div>
                      <div className="text-slate-500">{inv.invoiceStatus}</div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-xs text-slate-400">暂无开票记录</div>
              )}
            </div>
          </div>
        )}

        {/* Settle Modal */}
        {settleTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
            <form onSubmit={(e) => void handleSettle(e)} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl">
              <h3 className="text-base font-bold text-slate-900">核销平账 — {settleTarget.billCode}</h3>
              <div>
                <label className="text-xs font-medium text-slate-600">核销金额 (当前欠款 ¥{settleTarget.debtAmount})</label>
                <input
                  required
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600">收支方式</label>
                <select
                  value={settleMethod}
                  onChange={(e) => setSettleMethod(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="wechat_pay">微信线上支付</option>
                  <option value="alipay">支付宝</option>
                  <option value="bank_transfer">银行转账</option>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSettleTarget(null)} className="rounded-lg border px-3.5 py-2 text-sm">
                  取消
                </button>
                <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white">
                  幂等确认入账
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Reverse Flow Modal */}
        {reverseTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
            <form onSubmit={(e) => void handleReverseFlow(e)} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl">
              <h3 className="text-base font-bold text-rose-700">反平账红冲 — {reverseTarget.serialNumber}</h3>
              <p className="text-xs text-slate-600">
                红冲将生成不可变负向冲正记录，重新打开原账单欠款，并向顶部通知中心推送「高敏感账务强制待办提醒」。
              </p>
              <div>
                <label className="text-xs font-medium text-slate-600">红冲原因（必填，至少4字）</label>
                <input
                  required
                  minLength={4}
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReverseTarget(null)} className="rounded-lg border px-3.5 py-2 text-sm">
                  取消
                </button>
                <button type="submit" className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white">
                  确认红冲
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Submit 4-stage Payout Modal */}
        {payoutOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
            <form onSubmit={(e) => void handleSubmitPayout(e)} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-xl">
              <h3 className="text-base font-bold text-slate-900">提交四段净额守恒代付单</h3>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-xs text-slate-600">应付金额</label>
                  <input value={payoutForm.shouldAmount} onChange={(e) => setPayoutForm({ ...payoutForm, shouldAmount: e.target.value })} className="mt-1 w-full rounded border px-2 py-1.5 text-sm font-mono" />
                </div>
                <div>
                  <label className="text-xs text-slate-600">平台费</label>
                  <input value={payoutForm.platformFee} onChange={(e) => setPayoutForm({ ...payoutForm, platformFee: e.target.value })} className="mt-1 w-full rounded border px-2 py-1.5 text-sm font-mono" />
                </div>
                <div>
                  <label className="text-xs text-slate-600">通道费</label>
                  <input value={payoutForm.channelFee} onChange={(e) => setPayoutForm({ ...payoutForm, channelFee: e.target.value })} className="mt-1 w-full rounded border px-2 py-1.5 text-sm font-mono" />
                </div>
              </div>
              <div className="rounded bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                实际出款净额校验值：¥{computedNet}
              </div>
              <div>
                <label className="text-xs text-slate-600">收款人姓名</label>
                <input value={payoutForm.payeeName} onChange={(e) => setPayoutForm({ ...payoutForm, payeeName: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 text-sm" />
              </div>
              <div>
                <label className="text-xs text-slate-600">银行卡号 (自动 AES-256-GCM 加密存库)</label>
                <input value={payoutForm.bankAccountNo} onChange={(e) => setPayoutForm({ ...payoutForm, bankAccountNo: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 text-sm font-mono" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPayoutOpen(false)} className="rounded-lg border px-3.5 py-2 text-sm">
                  取消
                </button>
                <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white">
                  确认代付排队
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}
