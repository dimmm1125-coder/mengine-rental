import { describe, expect, it } from 'vitest';
import {
  buildPersonalColumnViewPayload,
  resolveDefaultSavedView,
  resolvePersonalSavedView,
} from './qft-saved-view';

const companyView = {
  id: 'view-company',
  scope: 'COMPANY' as const,
  isDefault: true,
  columnConfig: [],
};
const personalView = {
  id: 'view-personal',
  scope: 'PERSONAL' as const,
  isDefault: false,
  columnConfig: [],
};

describe('列设置保存目标（9.6 复审 #1）', () => {
  it('首项是公司共享视图时只选中真正的个人视图，绝不拿 savedViews[0]', () => {
    expect(resolvePersonalSavedView([companyView, personalView])).toBe(personalView);
    expect(resolvePersonalSavedView([companyView])).toBeUndefined();
  });

  it('页面初始展示优先个人默认视图，其次公司默认视图', () => {
    expect(resolveDefaultSavedView([companyView, personalView])).toBe(companyView);
    expect(
      resolveDefaultSavedView([companyView, { ...personalView, isDefault: true }])?.id,
    ).toBe('view-personal');
  });

  it('个人保存载荷固定 scope=PERSONAL，并丢弃默认隐藏的未采旧列', () => {
    const payload = buildPersonalColumnViewPayload({
      columns: [
        { key: 'storeName', label: '店面', visible: true },
        { key: 'butlerName', label: '房源管家', visible: false, pendingCollection: true },
        { key: 'wegArrearsDays', label: '水电欠费', visible: true, pendingCollection: true },
      ],
      frozenColCount: 2,
      rowDensity: 'RELAXED',
    });
    expect(payload.scope).toBe('PERSONAL');
    expect(payload.filterConfig).toEqual({ frozenColCount: 2 });
    expect(payload.rowHeight).toBe('RELAXED');
    expect(payload.columnConfig.map((column) => column.key)).toEqual(['storeName', 'wegArrearsDays']);
  });
});