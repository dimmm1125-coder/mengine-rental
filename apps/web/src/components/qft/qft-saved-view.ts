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

/**
 * 当前视图列表是否已经成功读取。
 *
 * `undefined` 既可能是请求还没回来，也可能是读取失败；两种情况下都不能打开
 * 或保存列设置，否则会拿默认草稿 POST 出一个新的个人视图，覆盖用户原有配置。
 * 读取成功但没有个人视图时接口返回 `[]`，此时才允许保存并新建。
 */
export function canOpenQftColumnSettings(
  views: ReadonlyArray<QftSavedViewLike> | undefined,
): boolean {
  return views !== undefined;
}

export type QftColumnViewSaveTarget =
  | { method: 'PUT'; viewId: string }
  | { method: 'POST' };

/** 视图列表未就绪（undefined）时没有保存目标，调用方不得发请求。 */
export function resolveQftColumnViewSaveTarget<T extends QftSavedViewLike>(
  views: ReadonlyArray<T> | undefined,
): QftColumnViewSaveTarget | null {
  if (views === undefined) return null;
  const personalView = resolvePersonalSavedView(views);
  return personalView
    ? { method: 'PUT', viewId: personalView.id }
    : { method: 'POST' };
}

export type QftColumnViewSend = (
  url: string,
  init: { method: 'PUT' | 'POST'; body: QftPersonalColumnViewPayload },
) => Promise<unknown>;

/**
 * 读取完成后再决定 PUT 个人视图 / POST 新视图。
 * 未就绪时返回 null 且绝不调用 `send`，把「不得用默认草稿覆盖」锁在数据层。
 */
export async function savePersonalColumnView(
  views: ReadonlyArray<QftSavedViewLike> | undefined,
  viewCode: string,
  draft: {
    columns: QftRentColumnDef[];
    frozenColCount: number;
    rowDensity: 'COMPACT' | 'DEFAULT' | 'RELAXED';
  },
  send: QftColumnViewSend,
): Promise<QftColumnViewSaveTarget | null> {
  const target = resolveQftColumnViewSaveTarget(views);
  if (!target) return null;
  const body = buildPersonalColumnViewPayload(draft);
  const url =
    target.method === 'PUT'
      ? `/api/v1/views/${viewCode}/${target.viewId}`
      : `/api/v1/views/${viewCode}`;
  await send(url, { method: target.method, body });
  return target;
}

/**
 * 保存请求期间用户点了取消（或关闭遮罩）时，成功回调不得再把旧草稿写回页面。
 * 会话号每次打开 / 取消都会递增，只有发起保存时的会话仍然有效才应用结果。
 */
export function applyPersonalColumnViewIfCurrent(
  session: number,
  getCurrentSession: () => number,
  apply: () => void,
): boolean {
  if (session !== getCurrentSession()) return false;
  apply();
  return true;
}