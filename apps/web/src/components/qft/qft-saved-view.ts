import type { QftRentColumnDef } from './qft-rent-columns';

export interface QftSavedViewLike {
  id: string;
  scope?: 'PERSONAL' | 'COMPANY';
  isDefault?: boolean;
  rowHeight?: 'COMPACT' | 'DEFAULT' | 'RELAXED';
  filterConfig?: { frozenColCount?: number };
  columnConfig?: QftRentColumnDef[];
}

/**
 * 保存列设置只能命中当前用户的个人视图。
 * 列表接口按 `isDefault desc, sortOrder asc` 返回，首项可能是公司共享视图；
 * 绝不能拿 `savedViews[0]` 去 PUT，否则会把共享配置改成 PERSONAL。
 */
export function resolvePersonalSavedView<T extends QftSavedViewLike>(
  views: ReadonlyArray<T> | undefined,
): T | undefined {
  return views?.find((view) => view.scope === 'PERSONAL');
}

/** 页面初始展示优先个人默认视图，其次公司默认，再退回任意个人/首项。 */
export function resolveDefaultSavedView<T extends QftSavedViewLike>(
  views: ReadonlyArray<T> | undefined,
): T | undefined {
  return (
    views?.find((view) => view.scope === 'PERSONAL' && view.isDefault) ||
    views?.find((view) => view.isDefault) ||
    resolvePersonalSavedView(views) ||
    views?.[0]
  );
}

export interface QftPersonalColumnViewPayload {
  scope: 'PERSONAL';
  viewName: string;
  isDefault: boolean;
  rowHeight: 'COMPACT' | 'DEFAULT' | 'RELAXED';
  filterConfig: { frozenColCount: number };
  columnConfig: QftRentColumnDef[];
}

/** 只把已采列和用户仍启用的旧列写回，隐藏的未采旧列不再扩散到下次存档。 */
export function buildPersonalColumnViewPayload(draft: {
  columns: QftRentColumnDef[];
  frozenColCount: number;
  rowDensity: 'COMPACT' | 'DEFAULT' | 'RELAXED';
}): QftPersonalColumnViewPayload {
  return {
    scope: 'PERSONAL',
    viewName: '默认房态列',
    isDefault: true,
    rowHeight: draft.rowDensity,
    filterConfig: { frozenColCount: draft.frozenColCount },
    columnConfig: draft.columns.filter(
      (column) => !column.pendingCollection || column.visible,
    ),
  };
}