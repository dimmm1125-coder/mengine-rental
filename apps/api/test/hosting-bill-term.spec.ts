import { describe, expect, it } from 'vitest';
import { isFirstHostingPayableCycleBill, parseHostingBillPeriodIndex } from '../src/modules/property/hosting-bill-term';

describe('hosting bill term helpers', () => {
  it('parses classic and slash period labels', () => {
    expect(parseHostingBillPeriodIndex('第1期')).toBe(1);
    expect(parseHostingBillPeriodIndex('第2期')).toBe(2);
    expect(parseHostingBillPeriodIndex('1/12期')).toBe(1);
    expect(parseHostingBillPeriodIndex('2/12期')).toBe(2);
  });

  it('detects first hosting contract cycle bills', () => {
    expect(isFirstHostingPayableCycleBill({ sourceType: 'CONTRACT_CYCLE', billTerm: '1/3期' })).toBe(true);
    expect(isFirstHostingPayableCycleBill({ sourceType: 'CONTRACT_CYCLE', billTerm: '第1期' })).toBe(true);
    expect(isFirstHostingPayableCycleBill({ sourceType: 'CONTRACT_CYCLE', billTerm: '2/3期' })).toBe(false);
    expect(isFirstHostingPayableCycleBill({ sourceType: 'MANUAL_ENTRY', billTerm: '第1期' })).toBe(false);
  });
});