import {
  resolveQftFrozenVisibleColumnKeys,
  type QftRentColumnDef,
} from './qft-rent-columns';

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

/**
 * 临时个人视图身份必须按「企业 + 成员 + 视图类型」隔离。
 *
 * 仅凭 viewCode 清理会让企业 A 新建的个人视图 id 在企业 B 的同业态列表里
 * 继续生效；合并逻辑再把它追加进 B 的列表后，保存会把 PUT 发到 A 的记录上。
 */
export interface QftColumnViewIdentityScope {
  companyId?: string | null;
  memberId?: string | null;
  viewCode: string;
}

export function qftColumnViewIdentityKey(scope: QftColumnViewIdentityScope): string {
  return [scope.companyId ?? '', scope.memberId ?? '', scope.viewCode].join('::');
}

export type QftColumnViewSaveTarget =
  | { method: 'PUT'; viewId: string }
  | { method: 'POST' };

/**
 * 视图列表未就绪（undefined）时没有保存目标，调用方不得发请求。
 *
 * 只有接口成功返回空数组（`[]`）才允许 POST 新建个人视图。若列表里已有
 * 公司共享视图但没有个人视图，同样不发 POST/PUT：
 * - 不能把公司共享视图改写成个人视图（PUT 到公司视图 id）；
 * - 也不能在现有共享配置之上再叠一条个人视图，产品口径是「空数组才允许新建」。
 */
export function resolveQftColumnViewSaveTarget<T extends QftSavedViewLike>(
  views: ReadonlyArray<T> | undefined,
): QftColumnViewSaveTarget | null {
  if (views === undefined) return null;
  const personalView = resolvePersonalSavedView(views);
  if (personalView) return { method: 'PUT', viewId: personalView.id };
  // 只有空数组才允许新建；仅含公司共享视图时明确阻止请求。
  return views.length === 0 ? { method: 'POST' } : null;
}

/**
 * 首次保存可能在请求返回前被取消：此时不能把草稿写回页面，但必须记住
 * 服务端新建记录的身份，否则下次保存会按缓存的 `[]` 再 POST 出第二条个人视图。
 * 把新建记录并入保存用的视图列表（仅在确实没有个人视图时）。
 */
export function resolveQftColumnViewsForSave(
  views: ReadonlyArray<QftSavedViewLike> | undefined,
  createdPersonalView: QftSavedViewLike | undefined,
): ReadonlyArray<QftSavedViewLike> | undefined {
  if (views === undefined) return undefined;
  if (!createdPersonalView) return views;
  if (resolvePersonalSavedView(views)) return views;
  return [...views, createdPersonalView];
}

/** 带身份校验的新建记录引用；身份不匹配时视同没有临时记录。 */
export interface QftCreatedPersonalViewRef {
  identityKey: string;
  view: QftSavedViewLike;
}

/**
 * 只有临时新建记录与当前「企业 + 成员 + 视图类型」完全匹配才并入保存列表。
 * 切企业 / 切成员 / 切业态后，旧身份的个人视图 id 不得参与保存，
 * 否则仅有公司共享视图的企业 B 也会收到 PUT。
 */
export function resolveQftColumnViewsForIdentity(
  views: ReadonlyArray<QftSavedViewLike> | undefined,
  createdPersonalView: QftCreatedPersonalViewRef | undefined,
  identity: QftColumnViewIdentityScope,
): ReadonlyArray<QftSavedViewLike> | undefined {
  const identityKey = qftColumnViewIdentityKey(identity);
  return resolveQftColumnViewsForSave(
    views,
    createdPersonalView?.identityKey === identityKey
      ? createdPersonalView.view
      : undefined,
  );
}

/** 页面保存会话：记录当前身份下新建的个人视图 id，以及尚未返回的创建请求。 */
export interface QftPersonalViewSaveSession {
  created?: QftCreatedPersonalViewRef;
  pendingCreation?: {
    identityKey: string;
    promise: Promise<QftColumnViewSaveOutcome | null>;
  };
}

export function createQftPersonalViewSaveSession(): QftPersonalViewSaveSession {
  return {};
}

export function clearQftPersonalViewSaveSession(session: QftPersonalViewSaveSession): void {
  delete session.created;
  delete session.pendingCreation;
}

/**
 * 保存个人列设置，并按身份串行化首次创建。
 *
 * 场景：首次 POST 尚未返回时用户取消、重开并再次保存。第二次保存必须等待
 * 同一个身份下正在进行的创建请求，拿到返回的 id 后改走 PUT，不能按缓存的
 * 空数组再发一次 POST。
 */
export async function savePersonalColumnViewForIdentity(
  session: QftPersonalViewSaveSession,
  identity: QftColumnViewIdentityScope,
  views: ReadonlyArray<QftSavedViewLike> | undefined,
  draft: {
    columns: QftRentColumnDef[];
    frozenColCount: number;
    rowDensity: 'COMPACT' | 'DEFAULT' | 'RELAXED';
  },
  send: QftColumnViewSend,
): Promise<QftColumnViewSaveOutcome | null> {
  const identityKey = qftColumnViewIdentityKey(identity);
  const pending = session.pendingCreation;
  if (pending?.identityKey === identityKey) {
    // 首次创建失败时让本次重试重新 POST，不把上一次的失败转嫁给用户。
    try {
      await pending.promise;
    } catch {
      // pending.promise 的 rejected 状态已由首次调用方处理；这里继续走新请求。
    }
  }
  const viewsForSave = resolveQftColumnViewsForIdentity(
    views,
    session.created,
    identity,
  );
  const target = resolveQftColumnViewSaveTarget(viewsForSave);
  if (!target) return null;
  const savePromise = savePersonalColumnView(
    viewsForSave,
    identity.viewCode,
    draft,
    send,
  );
  if (target.method !== 'POST') return savePromise;

  const tracked = savePromise.then((outcome) => {
    if (outcome?.savedView) {
      session.created = { identityKey, view: outcome.savedView };
    }
    return outcome;
  });
  session.pendingCreation = { identityKey, promise: tracked };
  try {
    return await tracked;
  } finally {
    if (session.pendingCreation?.promise === tracked) {
      delete session.pendingCreation;
    }
  }
}

export type QftColumnViewSend = (
  url: string,
  init: { method: 'PUT' | 'POST'; body: QftPersonalColumnViewPayload },
) => Promise<QftSavedViewLike | undefined>;

export interface QftColumnViewSaveOutcome {
  target: QftColumnViewSaveTarget;
  /** 服务端保存后的记录；POST 时是新建的个人视图，用于同步当前个人视图 id。 */
  savedView?: QftSavedViewLike;
}

/**
 * 读取完成后再决定 PUT 个人视图 / POST 新视图。
 * 未就绪或仅有公司共享视图时返回 null 且绝不调用 `send`，
 * 把「不得用默认草稿覆盖、不得改写公司视图」锁在数据层。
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
): Promise<QftColumnViewSaveOutcome | null> {
  const target = resolveQftColumnViewSaveTarget(views);
  if (!target) return null;
  const body = buildPersonalColumnViewPayload(draft);
  const url =
    target.method === 'PUT'
      ? `/api/v1/views/${viewCode}/${target.viewId}`
      : `/api/v1/views/${viewCode}`;
  const savedView = await send(url, { method: target.method, body });
  return { target, savedView };
}

/**
 * 保存成功提示里的冻结列数必须和弹层「已冻结 N」同源：按表格实际的可见冻结集合
 * 计算，而不是草稿里可能偏大的 frozenColCount（例如只勾了 1 列却填 5）。
 */
export function buildPersonalColumnViewSavedNotice(draft: {
  columns: QftRentColumnDef[];
  frozenColCount: number;
}): string {
  const frozenCount = resolveQftFrozenVisibleColumnKeys(
    draft.columns,
    draft.frozenColCount,
  ).length;
  return `已保存列显示、前 ${frozenCount} 列冻结及行高配置`;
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