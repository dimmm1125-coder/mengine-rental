import { addMoney, toMoneyStr } from '@mengine/domain-rules';

export type QftBillItemSlice = {
  level2Code?: string | null;
  remark?: string | null;
  subjectName?: string | null;
  amount: string | number;
};

export type QftBillRowInput = {
  id: string;
  billTerm?: string | null;
  tradeDate: string;
  billPeriodStart?: Date | null;
  billPeriodEnd?: Date | null;
  sourceType: string;
  receivableAmount: string;
  realAmount: string;
  debtAmount: string;
  billStatus: string;
  isOverdue: boolean;
  lateFeeAmount?: string | number | null;
  items: QftBillItemSlice[];
  maskAmounts: boolean;
};

export function classifyBillItem(item: QftBillItemSlice): 'rent' | 'deposit' | 'other' {
  const code = (item.level2Code ?? '').toLowerCase();
  const name = `${item.subjectName ?? ''}${item.remark ?? ''}`;
  if (
    code === 'deposit' ||
    code.includes('deposit') ||
    name.includes('押') ||
    name.includes('定金')
  ) {
    return 'deposit';
  }
  if (code === 'rent' || code.includes('rent') || name.includes('房租') || name.includes('租金')) {
    return 'rent';
  }
  return 'other';
}

export function splitReceivableBillAmounts(
  bill: Pick<QftBillRowInput, 'sourceType' | 'items'>,
  maskAmounts: boolean,
): { rent: string; deposit: string; other: string } {
  if (maskAmounts) {
    return { rent: '***', deposit: '***', other: '***' };
  }
  if (bill.sourceType === 'DEPOSIT_EARNEST') {
    const total = bill.items.reduce((sum, it) => addMoney(sum, String(it.amount)), '0.00');
    return { rent: '0.00', deposit: total, other: '0.00' };
  }
  let rent = '0.00';
  let deposit = '0.00';
  let other = '0.00';
  for (const it of bill.items) {
    const bucket = classifyBillItem(it);
    const amt = toMoneyStr(it.amount);
    if (bucket === 'rent') rent = addMoney(rent, amt);
    else if (bucket === 'deposit') deposit = addMoney(deposit, amt);
    else other = addMoney(other, amt);
  }
  return { rent, deposit, other };
}

export function isBillExcludedFromSummary(billStatus: string): boolean {
  return billStatus === 'CANCELLED' || billStatus === 'INVALID';
}

export function formatBillValidityPeriod(start?: Date | null, end?: Date | null): string {
  if (!start && !end) return '—';
  const s = start ? start.toISOString().slice(0, 10) : '?';
  const e = end ? end.toISOString().slice(0, 10) : '?';
  return `${s} ~ ${e}`;
}

export function collectionStatusLabel(billStatus: string, debtAmount: string): string {
  if (billStatus === 'SETTLED') return '已收款';
  if (billStatus === 'CANCELLED' || billStatus === 'INVALID') return '已作废';
  if (debtAmount === '***') return '未收';
  if (Number(debtAmount) > 0) return '未收';
  return '已收款';
}

export function payableCollectionStatusLabel(billStatus: string, debtAmount: string): string {
  if (billStatus === 'SETTLED') return '已付款';
  if (billStatus === 'CANCELLED' || billStatus === 'INVALID') return '已作废';
  if (debtAmount === '***') return '未付';
  if (Number(debtAmount) > 0) return '未付';
  return '已付款';
}