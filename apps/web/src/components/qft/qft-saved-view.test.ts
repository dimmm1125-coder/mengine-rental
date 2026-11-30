import { describe, expect, it, vi } from 'vitest';
import {
  applyPersonalColumnViewIfCurrent,
  buildPersonalColumnViewSavedNotice,
  buildPersonalColumnViewPayload,
  canOpenQftColumnSettings,
  clearQftPersonalViewSaveSession,
  createQftPersonalViewSaveSession,
  QftColumnViewIdentityChangedError,
  qftColumnViewIdentityKey,
  resolveDefaultSavedView,
  resolvePersonalSavedView,
  resolveQftColumnViewsForIdentity,
  resolveQftColumnViewsForSave,
  savePersonalColumnView,
  savePersonalColumnViewForIdentity,
  type QftColumnViewSend,
  type QftSavedViewLike,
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

  it('视图尚未返回（undefined）时不允许打开列设置，也不发 PUT/POST', async () => {
    expect(canOpenQftColumnSettings(undefined)).toBe(false);
    expect(canOpenQftColumnSettings([])).toBe(true);

    const send = vi.fn<QftColumnViewSend>(async () => undefined);
    const result = await savePersonalColumnView(
      undefined,
      'ROOM_WHOLE',
      {
        columns: [{ key: 'storeName', label: '店面', visible: true }],
        frozenColCount: 2,
        rowDensity: 'COMPACT',
      },
      send,
    );
    expect(result).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it('视图列表已读取后：有个人视图 PUT 该视图，无个人视图且列表为空才 POST 新视图', async () => {
    const draft = {
      columns: [{ key: 'storeName', label: '店面', visible: true }],
      frozenColCount: 1,
      rowDensity: 'COMPACT' as const,
    };

    const putSend = vi.fn<QftColumnViewSend>(async () => undefined);
    const put = await savePersonalColumnView(
      [companyView, personalView],
      'ROOM_WHOLE',
      draft,
      putSend,
    );
    expect(put?.target).toEqual({ method: 'PUT', viewId: 'view-personal' });
    expect(putSend).toHaveBeenCalledTimes(1);
    expect(putSend.mock.calls[0]?.[0]).toBe('/api/v1/views/ROOM_WHOLE/view-personal');
    expect(putSend.mock.calls[0]?.[1].method).toBe('PUT');
    expect(putSend.mock.calls[0]?.[1].body.scope).toBe('PERSONAL');

    const postSend = vi.fn<QftColumnViewSend>(async () => undefined);
    const post = await savePersonalColumnView([], 'ROOM_WHOLE', draft, postSend);
    expect(post?.target).toEqual({ method: 'POST' });
    expect(postSend.mock.calls[0]?.[0]).toBe('/api/v1/views/ROOM_WHOLE');
    expect(postSend.mock.calls[0]?.[1].method).toBe('POST');
  });

  it('仅有公司共享视图时不 POST 也不 PUT，公司视图保持原样', async () => {
    const send = vi.fn<QftColumnViewSend>(async () => undefined);
    const snapshot = JSON.stringify([companyView]);
    const result = await savePersonalColumnView(
      [companyView],
      'ROOM_WHOLE',
      {
        columns: [{ key: 'storeName', label: '店面', visible: true }],
        frozenColCount: 2,
        rowDensity: 'COMPACT',
      },
      send,
    );
    expect(result).toBeNull();
    expect(send).not.toHaveBeenCalled();
    // 公司共享记录没有被改写。
    expect(JSON.stringify([companyView])).toBe(snapshot);
    expect(companyView.scope).toBe('COMPANY');
    expect(companyView.columnConfig).toEqual([]);
  });

  it('取消首次保存后仍同步新建记录身份：重开保存 PUT 该记录，不得第二次 POST', async () => {
    const draft = {
      columns: [{ key: 'storeName', label: '店面', visible: true }],
      frozenColCount: 1,
      rowDensity: 'COMPACT' as const,
    };
    const createdView: QftSavedViewLike = {
      id: 'view-created',
      scope: 'PERSONAL',
      isDefault: true,
      columnConfig: [],
    };
    let views: ReadonlyArray<QftSavedViewLike> | undefined = [];
    const send = vi.fn<QftColumnViewSend>(async () => createdView);

    const first = await savePersonalColumnView(views, 'ROOM_WHOLE', draft, send);
    expect(first?.target).toEqual({ method: 'POST' });
    expect(first?.savedView).toBe(createdView);

    // 请求返回前已取消：旧草稿不写回页面，但身份仍并入后续保存用的视图列表。
    const apply = vi.fn();
    expect(applyPersonalColumnViewIfCurrent(1, () => 2, apply)).toBe(false);
    expect(apply).not.toHaveBeenCalled();
    views = resolveQftColumnViewsForSave(views, first?.savedView);

    // 重新打开后保存：改 PUT 已创建的那条个人视图。
    const second = await savePersonalColumnView(views, 'ROOM_WHOLE', draft, send);
    expect(second?.target).toEqual({ method: 'PUT', viewId: 'view-created' });
    expect(send.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1);
    expect(send.mock.calls.filter(([, init]) => init.method === 'PUT')).toHaveLength(1);
    expect(send.mock.calls.at(-1)?.[0]).toBe('/api/v1/views/ROOM_WHOLE/view-created');
  });

  it('首次保存未返回就取消重开再保存：第二次等待同一创建请求并 PUT，只有 1 次 POST', async () => {
    const draft = {
      columns: [{ key: 'storeName', label: '店面', visible: true }],
      frozenColCount: 1,
      rowDensity: 'COMPACT' as const,
    };
    const createdView: QftSavedViewLike = {
      id: 'view-created',
      scope: 'PERSONAL',
      isDefault: true,
      columnConfig: [],
    };
    const identity = {
      companyId: 'company-a',
      memberId: 'member-1',
      viewCode: 'ROOM_JOINT',
    };
    const session = createQftPersonalViewSaveSession();
    let resolveFirst: ((value: QftSavedViewLike) => void) | undefined;
    const send = vi.fn<QftColumnViewSend>((_url, init) => {
      if (init.method === 'POST') {
        return new Promise<QftSavedViewLike>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve(createdView);
    });

    // 保存（首次 POST 尚未返回）→ 取消 → 重开 → 保存。
    const first = savePersonalColumnViewForIdentity(session, identity, [], draft, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[1].method).toBe('POST');
    const second = savePersonalColumnViewForIdentity(session, identity, [], draft, send);
    await Promise.resolve();
    // 第二次保存必须等待同一视图正在进行的创建请求，不能抢先再 POST。
    expect(send).toHaveBeenCalledTimes(1);

    // 首次响应在第二次保存之后才返回。
    resolveFirst?.(createdView);
    const [firstOutcome, secondOutcome] = await Promise.all([first, second]);
    expect(firstOutcome?.target).toEqual({ method: 'POST' });
    expect(secondOutcome?.target).toEqual({ method: 'PUT', viewId: 'view-created' });
    expect(send.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1);
    expect(send.mock.calls.filter(([, init]) => init.method === 'PUT')).toHaveLength(1);
    expect(send.mock.calls.at(-1)?.[0]).toBe('/api/v1/views/ROOM_JOINT/view-created');
  });

  it('等待首次创建期间切企业：晚到的 A 视图不写回会话，等待者不用 B 凭据发 PUT', async () => {
    const draft = {
      columns: [{ key: 'storeName', label: '店面', visible: true }],
      frozenColCount: 1,
      rowDensity: 'COMPACT' as const,
    };
    const createdA: QftSavedViewLike = {
      id: 'view-created-a',
      scope: 'PERSONAL',
      isDefault: true,
      columnConfig: [],
    };
    const identityA = {
      companyId: 'company-a',
      memberId: 'member-1',
      viewCode: 'ROOM_JOINT',
    };
    const identityB = { ...identityA, companyId: 'company-b' };
    let currentIdentityKey = qftColumnViewIdentityKey(identityA);
    const getCurrentIdentityKey = () => currentIdentityKey;
    const session = createQftPersonalViewSaveSession();
    let resolveFirst: ((value: QftSavedViewLike) => void) | undefined;
    const send = vi.fn<QftColumnViewSend>((_url, init) => {
      if (init.method === 'POST') {
        return new Promise<QftSavedViewLike>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve(createdA);
    });

    // A 首次保存未返回 → 取消 → 重开并再次保存（等待首次 POST）。
    const first = savePersonalColumnViewForIdentity(
      session,
      identityA,
      [],
      draft,
      send,
      { getCurrentIdentityKey },
    );
    const second = savePersonalColumnViewForIdentity(
      session,
      identityA,
      [],
      draft,
      send,
      { getCurrentIdentityKey },
    );
    const secondSettled = second.catch((error) => error);
    await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(1);

    // 此时再取消并切到仅有公司共享视图的企业 B：清空会话使旧响应与等待者同时失效。
    currentIdentityKey = qftColumnViewIdentityKey(identityB);
    clearQftPersonalViewSaveSession(session);
    const third = savePersonalColumnViewForIdentity(
      session,
      identityB,
      [companyView],
      draft,
      send,
      { getCurrentIdentityKey },
    );
    // 企业 A 的 POST 在切换之后才成功返回。
    resolveFirst?.(createdA);

    const [firstOutcome, secondResult, thirdOutcome] = await Promise.all([
      first,
      secondSettled,
      third,
    ]);
    expect(firstOutcome?.target).toEqual({ method: 'POST' });
    expect(secondResult).toBeInstanceOf(QftColumnViewIdentityChangedError);
    expect(thirdOutcome).toBeNull();
    // 晚到回调没有把 A 的 id 写回已清空的会话。
    expect(session.created).toBeUndefined();
    // A 的 POST 之外零写请求：既没有向 A 的 id 发 PUT，也没有改写公司视图。
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls.filter(([, init]) => init.method === 'PUT')).toHaveLength(0);
    expect(send.mock.calls.some(([url]) => url.includes('view-created-a'))).toBe(false);
    expect(companyView.scope).toBe('COMPANY');
    expect(companyView.columnConfig).toEqual([]);
  });

  it('即使尚未清空会话，发送前复核身份也会阻止旧等待者用新凭据发 PUT', async () => {
    const draft = {
      columns: [{ key: 'storeName', label: '店面', visible: true }],
      frozenColCount: 1,
      rowDensity: 'COMPACT' as const,
    };
    const createdA: QftSavedViewLike = {
      id: 'view-created-a',
      scope: 'PERSONAL',
      isDefault: true,
      columnConfig: [],
    };
    const identityA = {
      companyId: 'company-a',
      memberId: 'member-1',
      viewCode: 'ROOM_JOINT',
    };
    const identityB = { ...identityA, companyId: 'company-b' };
    let currentIdentityKey = qftColumnViewIdentityKey(identityA);
    const session = createQftPersonalViewSaveSession();
    let resolveFirst: ((value: QftSavedViewLike) => void) | undefined;
    const send = vi.fn<QftColumnViewSend>((_url, init) => {
      if (init.method === 'POST') {
        return new Promise<QftSavedViewLike>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve(createdA);
    });

    const first = savePersonalColumnViewForIdentity(session, identityA, [], draft, send, {
      getCurrentIdentityKey: () => currentIdentityKey,
    });
    const second = savePersonalColumnViewForIdentity(session, identityA, [], draft, send, {
      getCurrentIdentityKey: () => currentIdentityKey,
    });
    const secondSettled = second.catch((error) => error);
    await Promise.resolve();

    // 只切换了身份、尚未执行清空 effect：发送前复核仍必须拦住 PUT。
    currentIdentityKey = qftColumnViewIdentityKey(identityB);
    resolveFirst?.(createdA);

    const [firstOutcome, secondResult] = await Promise.all([first, secondSettled]);
    expect(firstOutcome?.target).toEqual({ method: 'POST' });
    expect(secondResult).toBeInstanceOf(QftColumnViewIdentityChangedError);
    expect(session.created).toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls.filter(([, init]) => init.method === 'PUT')).toHaveLength(0);
  });

  it('临时个人视图 id 只衔接仍缓存的空数组，仅有公司共享视图时零写请求', async () => {
    const draft = {
      columns: [{ key: 'storeName', label: '店面', visible: true }],
      frozenColCount: 1,
      rowDensity: 'COMPACT' as const,
    };
    const createdView: QftSavedViewLike = {
      id: 'view-created',
      scope: 'PERSONAL',
      isDefault: true,
      columnConfig: [],
    };
    const identity = {
      companyId: 'company-a',
      memberId: 'member-1',
      viewCode: 'ROOM_JOINT',
    };
    const session = createQftPersonalViewSaveSession();
    const send = vi.fn<QftColumnViewSend>(async () => createdView);

    const first = await savePersonalColumnViewForIdentity(session, identity, [], draft, send);
    expect(first?.target).toEqual({ method: 'POST' });
    expect(session.created?.view.id).toBe('view-created');

    // 取消后重新读到的列表只有公司共享视图：临时 id 不得追加进非空列表。
    expect(resolveQftColumnViewsForSave([companyView], createdView)).toEqual([companyView]);
    expect(resolveQftColumnViewsForSave([], createdView)).toEqual([createdView]);
    const second = await savePersonalColumnViewForIdentity(
      session,
      identity,
      [companyView],
      draft,
      send,
    );
    expect(second).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls.some(([url]) => url.includes('view-created'))).toBe(false);
    expect(companyView.scope).toBe('COMPANY');
    expect(companyView.columnConfig).toEqual([]);
  });

  it('首次创建失败后多个等待者仍串行重试：只留一次成功创建', async () => {
    const draft = {
      columns: [{ key: 'storeName', label: '店面', visible: true }],
      frozenColCount: 1,
      rowDensity: 'COMPACT' as const,
    };
    const createdRetry: QftSavedViewLike = {
      id: 'view-retry',
      scope: 'PERSONAL',
      isDefault: true,
      columnConfig: [],
    };
    const identity = {
      companyId: 'company-a',
      memberId: 'member-1',
      viewCode: 'ROOM_JOINT',
    };
    const session = createQftPersonalViewSaveSession();
    let postCount = 0;
    let rejectFirst: ((error: Error) => void) | undefined;
    let resolveRetry: ((value: QftSavedViewLike) => void) | undefined;
    const send = vi.fn<QftColumnViewSend>((_url, init) => {
      if (init.method === 'POST') {
        postCount += 1;
        if (postCount === 1) {
          return new Promise<QftSavedViewLike>((_resolve, reject) => {
            rejectFirst = reject;
          });
        }
        return new Promise<QftSavedViewLike>((resolve) => {
          resolveRetry = resolve;
        });
      }
      return Promise.resolve(createdRetry);
    });

    // 首次 POST 未返回期间连续两次取消、重开并保存，留下两个等待者。
    const first = savePersonalColumnViewForIdentity(session, identity, [], draft, send);
    const second = savePersonalColumnViewForIdentity(session, identity, [], draft, send);
    const third = savePersonalColumnViewForIdentity(session, identity, [], draft, send);
    const firstSettled = first.catch((error) => error);
    expect(send).toHaveBeenCalledTimes(1);

    // 首次请求失败：两个等待者只能共用一次重试，不能各自再 POST。
    rejectFirst?.(new Error('first failed'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(send.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(2);
    expect(send.mock.calls.filter(([, init]) => init.method === 'PUT')).toHaveLength(0);

    resolveRetry?.(createdRetry);
    const [firstResult, secondOutcome, thirdOutcome] = await Promise.all([
      firstSettled,
      second,
      third,
    ]);
    expect(firstResult).toBeInstanceOf(Error);
    expect(secondOutcome?.target).toEqual({ method: 'POST' });
    expect(secondOutcome?.savedView).toBe(createdRetry);
    expect(thirdOutcome?.target).toEqual({ method: 'PUT', viewId: 'view-retry' });
    // 总共 2 次 POST（首次失败 + 一次成功），只留下一条个人视图。
    expect(send.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(2);
    expect(send.mock.calls.filter(([, init]) => init.method === 'PUT')).toHaveLength(1);
    expect(send.mock.calls.filter(([url]) => url.includes('view-retry'))).toHaveLength(1);
    expect(session.created?.view.id).toBe('view-retry');
  });

  it('临时个人视图身份按企业、成员、viewCode 隔离；切企业后仅有公司视图零写请求', async () => {
    const draft = {
      columns: [{ key: 'storeName', label: '店面', visible: true }],
      frozenColCount: 1,
      rowDensity: 'COMPACT' as const,
    };
    const createdView: QftSavedViewLike = {
      id: 'view-company-a-personal',
      scope: 'PERSONAL',
      isDefault: true,
      columnConfig: [],
    };
    const identityA = {
      companyId: 'company-a',
      memberId: 'member-1',
      viewCode: 'ROOM_JOINT',
    };
    const send = vi.fn<QftColumnViewSend>(async () => createdView);
    const session = createQftPersonalViewSaveSession();

    const first = await savePersonalColumnViewForIdentity(session, identityA, [], draft, send);
    expect(first?.target).toEqual({ method: 'POST' });
    const callsAfterA = send.mock.calls.length;

    // 企业 A 的个人视图 id 不得串到企业 B；B 仅公司共享视图时不得发 PUT。
    const identityBCompany = { ...identityA, companyId: 'company-b' };
    expect(
      resolveQftColumnViewsForIdentity(
        [companyView],
        { identityKey: qftColumnViewIdentityKey(identityA), view: createdView },
        identityBCompany,
      ),
    ).toEqual([companyView]);
    const bCompany = await savePersonalColumnViewForIdentity(
      session,
      identityBCompany,
      [companyView],
      draft,
      send,
    );
    expect(bCompany).toBeNull();
    expect(send.mock.calls).toHaveLength(callsAfterA);

    // 同企业换成员、同成员换业态同样隔离。
    const bMember = await savePersonalColumnViewForIdentity(
      session,
      { ...identityA, memberId: 'member-2' },
      [companyView],
      draft,
      send,
    );
    expect(bMember).toBeNull();
    expect(send.mock.calls).toHaveLength(callsAfterA);
    const bViewCode = await savePersonalColumnViewForIdentity(
      session,
      { ...identityA, viewCode: 'ROOM_WHOLE' },
      [companyView],
      draft,
      send,
    );
    expect(bViewCode).toBeNull();
    expect(send.mock.calls).toHaveLength(callsAfterA);
    expect(send.mock.calls.some(([url]) => url.includes('view-company-a-personal'))).toBe(false);
    expect(companyView.scope).toBe('COMPANY');
    expect(companyView.columnConfig).toEqual([]);
  });

  it('清空保存会话后旧临时身份不再生效', async () => {
    const draft = {
      columns: [{ key: 'storeName', label: '店面', visible: true }],
      frozenColCount: 1,
      rowDensity: 'COMPACT' as const,
    };
    const identity = {
      companyId: 'company-a',
      memberId: 'member-1',
      viewCode: 'ROOM_JOINT',
    };
    const createdView: QftSavedViewLike = { id: 'view-created', scope: 'PERSONAL' };
    const session = createQftPersonalViewSaveSession();
    const send = vi.fn<QftColumnViewSend>(async () => createdView);
    await savePersonalColumnViewForIdentity(session, identity, [], draft, send);
    clearQftPersonalViewSaveSession(session);
    const views = resolveQftColumnViewsForIdentity(
      [companyView],
      session.created,
      identity,
    );
    expect(views).toEqual([companyView]);
  });

  it('视图未就绪时不并入任何新建身份', () => {
    expect(resolveQftColumnViewsForSave(undefined, { id: 'view-created', scope: 'PERSONAL' })).toBeUndefined();
  });

  it('成功提示的冻结列数与弹层同源，按实际可见冻结集合计数', () => {
    const notice = buildPersonalColumnViewSavedNotice({
      columns: [
        { key: 'storeName', label: '店面', visible: true },
        { key: 'roomNumber', label: '房间号', visible: true },
        { key: 'butlerName', label: '房源管家', visible: false },
        { key: 'wegArrearsDays', label: '水电欠费', visible: false },
      ],
      frozenColCount: 5,
    });
    // 配置值 5 偏大，实际只有 2 个可见列参与冻结。
    expect(notice).toBe('已保存列显示、前 2 列冻结及行高配置');
    expect(
      buildPersonalColumnViewSavedNotice({
        columns: [
          { key: 'storeName', label: '店面', visible: true },
          { key: 'roomNumber', label: '房间号', visible: false },
        ],
        frozenColCount: 5,
      }),
    ).toBe('已保存列显示、前 1 列冻结及行高配置');
  });

  it('保存请求进行中取消后，成功回调不再写回旧草稿', () => {
    let session = 1;
    const apply = vi.fn();
    expect(applyPersonalColumnViewIfCurrent(1, () => session, apply)).toBe(true);
    expect(apply).toHaveBeenCalledTimes(1);

    session = 2;
    expect(applyPersonalColumnViewIfCurrent(1, () => session, apply)).toBe(false);
    expect(apply).toHaveBeenCalledTimes(1);
  });
});