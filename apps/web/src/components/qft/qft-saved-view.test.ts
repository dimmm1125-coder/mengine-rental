import { describe, expect, it, vi } from 'vitest';
import {
  applyPersonalColumnViewIfCurrent,
  buildPersonalColumnViewPayload,
  canOpenQftColumnSettings,
  resolveDefaultSavedView,
  resolvePersonalSavedView,
  savePersonalColumnView,
  type QftColumnViewSend,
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

  it('视图列表已读取后：有个人视图 PUT 该视图，无个人视图才 POST 新视图', async () => {
    const draft = {
      columns: [{ key: 'storeName', label: '店面', visible: true }],
      frozenColCount: 1,
      rowDensity: 'COMPACT' as const,
    };

    const putSend = vi.fn<QftColumnViewSend>(async () => undefined);
    const put = await savePersonalColumnView([companyView, personalView], 'ROOM_WHOLE', draft, putSend);
    expect(put).toEqual({ method: 'PUT', viewId: 'view-personal' });
    expect(putSend).toHaveBeenCalledTimes(1);
    expect(putSend.mock.calls[0]?.[0]).toBe('/api/v1/views/ROOM_WHOLE/view-personal');
    expect(putSend.mock.calls[0]?.[1].method).toBe('PUT');
    expect(putSend.mock.calls[0]?.[1].body.scope).toBe('PERSONAL');

    const postSend = vi.fn<QftColumnViewSend>(async () => undefined);
    const post = await savePersonalColumnView([companyView], 'ROOM_WHOLE', draft, postSend);
    expect(post).toEqual({ method: 'POST' });
    expect(postSend.mock.calls[0]?.[0]).toBe('/api/v1/views/ROOM_WHOLE');
    expect(postSend.mock.calls[0]?.[1].method).toBe('POST');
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