import { describe, expect, it, vi } from 'vitest';
import {
  applyPersonalColumnViewIfCurrent,
  buildPersonalColumnViewSavedNotice,
  buildPersonalColumnViewPayload,
  canOpenQftColumnSettings,
  resolveDefaultSavedView,
  resolvePersonalSavedView,
  resolveQftColumnViewsForSave,
  savePersonalColumnView,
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