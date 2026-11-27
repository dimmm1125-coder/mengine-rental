import { describe, expect, it } from 'vitest';
import { qftFlowAuditCellLabel } from './labels';

describe('qftFlowAuditCellLabel', () => {
  it('出纳待审按收付方向显示未收入/未支出', () => {
    expect(qftFlowAuditCellLabel('cashier', 'PENDING', 'RECEIVABLE')).toBe('未收入');
    expect(qftFlowAuditCellLabel('cashier', 'PENDING', 'PAYABLE')).toBe('未支出');
    expect(qftFlowAuditCellLabel('audit', 'PENDING', 'RECEIVABLE')).toBe('未审核');
  });

  it('通过后出纳列显示已收入或已支出', () => {
    expect(qftFlowAuditCellLabel('cashier', 'APPROVED', 'RECEIVABLE')).toBe('已收入');
    expect(qftFlowAuditCellLabel('cashier', 'APPROVED', 'PAYABLE')).toBe('已支出');
  });
});