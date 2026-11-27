import { describe, expect, it } from 'vitest';
import { QFT_SPEC_VISIBLE_LABELS, resolveQftRentColumns } from './qft-rent-columns';

describe('qft-rent-columns', () => {
  it.each([
    ['WHOLE', 'WHOLE'],
    ['JOINT', 'JOINT'],
    ['CENTRALIZED', 'CENTRALIZED'],
  ] as const)('默认可见列与规格一致：%s', (biz, key) => {
    const cols = resolveQftRentColumns(biz);
    const visibleLabels = cols.filter((c) => c.visible).map((c) => c.label).sort();
    expect(visibleLabels).toEqual([...QFT_SPEC_VISIBLE_LABELS[key]].sort());
  });

  it('集中列表保留委托模式为可选列', () => {
    const cols = resolveQftRentColumns('CENTRALIZED');
    const entrust = cols.find((c) => c.key === 'entrustMode');
    expect(entrust).toBeTruthy();
    expect(entrust?.visible).toBe(false);
  });
});