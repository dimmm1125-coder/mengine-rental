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
  // 临时个人视图 id 只用于衔接「首次创建后仍缓存的空数组」。
  // 非空列表（尤其只有公司共享视图时）不得追加临时 id，否则会向它发 PUT，
  // 绕过「仅有公司视图零写请求」的产品口径。
  if (views.length > 0) return views;
  return [createdPersonalView];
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
  /**
   * 会话代号：切换企业 / 成员 / viewCode 时清空会话并递增。
   * 在途响应和等待者都凭它失效，不能把旧身份的新建 id 写回已清空的会话。
   */
  epoch: number;
  created?: QftCreatedPersonalViewRef;
  pendingCreation?: {
    identityKey: string;
    promise: Promise<QftColumnViewSaveOutcome | null>;
  };
}

export function createQftPersonalViewSaveSession(): QftPersonalViewSaveSession {
  return { epoch: 0 };
}

export function clearQftPersonalViewSaveSession(session: QftPersonalViewSaveSession): void {
  // 先递增代号：晚到的成功回调与等待中的保存都会因此放弃写回 / 发送。
  session.epoch += 1;
  delete session.created;
  delete session.pendingCreation;
}

/** 等待期间身份已切换：本次保存必须放弃，不能带新凭据去写旧视图 id。 */
export class QftColumnViewIdentityChangedError extends Error {
  constructor() {
    super('身份已切换，已取消本次列设置保存');
    this.name = 'QftColumnViewIdentityChangedError';
  }
}

export interface QftPersonalViewSaveOptions {
  /**
   * 真正发送写请求前的身份复核。调用方传入「当前企业 + 成员 + viewCode」，
   * 与本次保存身份不一致时直接放弃，避免用切换后的凭据向旧视图发 PUT。
   */
  getCurrentIdentityKey?: () => string;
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
  options?: QftPersonalViewSaveOptions,
): Promise<QftColumnViewSaveOutcome | null> {
  const identityKey = qftColumnViewIdentityKey(identity);
  const epoch = session.epoch;
  const isCurrent = () =>
    session.epoch === epoch &&
    (options?.getCurrentIdentityKey
      ? options.getCurrentIdentityKey() === identityKey
      : true);

  // 等待同身份在途创建。首次请求失败后，如果另一个等待者已经发起重试，
  // 继续等待那次重试，保证失败后的重试也走同一条串行链，不会各自 POST。
  while (isCurrent()) {
    const pending = session.pendingCreation;
    if (!pending || pending.identityKey !== identityKey) break;
    try {
      await pending.promise;
    } catch {
      // 失败由发起方处理；这里只负责继续排队。
    }
    if (!isCurrent()) throw new QftColumnViewIdentityChangedError();
    // 发起方在 finally 里清理 pendingCreation；若仍指向同一 promise，
    // 说明它已 settle 但没有新的在途请求，防御性跳出避免死循环。
    if (session.pendingCreation?.promise === pending.promise) break;
  }
  if (!isCurrent()) throw new QftColumnViewIdentityChangedError();

  const viewsForSave = resolveQftColumnViewsForIdentity(
    views,
    session.created,
    identity,
  );
  const target = resolveQftColumnViewSaveTarget(viewsForSave);
  if (!target) return null;
  // 真正调用 send 前再复核一次身份：等待期间可能已经切换企业，
  // 此时 apiRequest 会读取新凭据，绝不能拿它去写旧身份的视图 id。
  const guardedSend: QftColumnViewSend = (url, init) => {
    if (!isCurrent()) {
      return Promise.reject(new QftColumnViewIdentityChangedError());
    }
    return send(url, init);
  };
  const savePromise = savePersonalColumnView(
    viewsForSave,
    identity.viewCode,
    draft,
    guardedSend,
  );
  if (target.method !== 'POST') return savePromise;

  const tracked = savePromise.then((outcome) => {
    // 会话已清空（身份切换）时不得把晚到的 id 写回，否则新身份会拿它 PUT。
    if (outcome?.savedView && isCurrent()) {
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