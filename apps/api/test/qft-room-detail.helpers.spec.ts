import { describe, expect, it } from 'vitest';
import {
  classifyBillItem,
  isBillExcludedFromSummary,
  splitReceivableBillAmounts,
} from '../src/modules/property/qft-room-detail.helpers';

describe('qft-room-detail.helpers', () => {
  it('按费用科目拆分房租/押金/其他，mask 时全额 ***', () => {
    const split = splitReceivableBillAmounts(
      {
        sourceType: 'CONTRACT_CYCLE',
        items: [
          { level2Code: 'rent', amount: '3000.00' },
          { level2Code: 'deposit', amount: '1000.00' },
          { level2Code: 'property_mgmt', amount: '120.00', subjectName: '物业费' },
        ],
      },
      false,
    );
    expect(split).toEqual({ rent: '3000.00', deposit: '1000.00', other: '120.00' });
    expect(splitReceivableBillAmounts({ sourceType: 'CONTRACT_CYCLE', items: [] }, true)).toEqual({
      rent: '***',
      deposit: '***',
      other: '***',
    });
  });

  it('classifyBillItem 识别 rent / deposit', () => {
    expect(classifyBillItem({ level2Code: 'rent', amount: 1 })).toBe('rent');
    expect(classifyBillItem({ level2Code: 'deposit', amount: 1 })).toBe('deposit');
    expect(classifyBillItem({ level2Code: 'x', amount: 1, subjectName: '房屋押金' })).toBe('deposit');
    expect(classifyBillItem({ level2Code: 'repair_charge', subjectName: '维修赔偿/收费', amount: 1 })).toBe('other');
    expect(classifyBillItem({ level2Code: 'electricity_fee', subjectName: '电费', amount: 1 })).toBe('other');
  });

  it('汇总排除已作废账单', () => {
    expect(isBillExcludedFromSummary('CANCELLED')).toBe(true);
    expect(isBillExcludedFromSummary('INVALID')).toBe(true);
    expect(isBillExcludedFromSummary('PENDING')).toBe(false);
  });
});