/** Parse period index from landlord hosting bill terms (`第1期` or `1/12期`). */
export function parseHostingBillPeriodIndex(billTerm: string | null | undefined): number | null {
  if (billTerm == null || billTerm === '') return null;
  const classic = /^第(\d+)期/.exec(billTerm);
  if (classic) return Number.parseInt(classic[1]!, 10);
  const slash = /^(\d+)\/\d+期/.exec(billTerm);
  if (slash) return Number.parseInt(slash[1]!, 10);
  return null;
}

export function isFirstHostingPayableCycleBill(bill: {
  sourceType?: string;
  billTerm?: string | null;
}): boolean {
  if (bill.sourceType !== 'CONTRACT_CYCLE') return false;
  return parseHostingBillPeriodIndex(bill.billTerm) === 1;
}