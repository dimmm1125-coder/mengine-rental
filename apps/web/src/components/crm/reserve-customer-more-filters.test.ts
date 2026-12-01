import { describe, expect, it } from 'vitest';
import {
  EMPTY_RESERVE_CUSTOMER_MORE_FILTERS,
  applyReserveCustomerMoreFilters,
  countActiveMoreFilters,
  parseReserveCustomerBand,
} from './reserve-customer-more-filters';
import type { ReserveCustomerRow } from './crm-types';

const NOW = Date.parse('2026-11-30T00:00:00.000Z');

function row(overrides: Partial<ReserveCustomerRow> = {}): ReserveCustomerRow {
  return {
    id: overrides.id ?? 'r-1',
    storeId: 's-1',
    storeName: '测试-勿用 门店',
    demandKind: 'RENT',
    clientSurname: '测试-勿用 王',
    salutation: '先生',
    phoneMasked: '138****0000',
    seekRentAddress: '测试-勿用 张江',
    businessType: 'WHOLE',
    rentScope: 'WHOLE',
    layoutRooms: '2室',
    minArea: '60.00',
    maxArea: '90.00',
    minMoney: '1500.00',
    maxMoney: '2200.00',
    urgencyLevel: 'HIGH',
    clientState: 'NOT_RENTED',
    publicOrPrivate: 1,
    salesmanMemberId: 'm-1',
    sourceChannelCode: '58同城',
    decorationDemand: '精装',
    contactType: 'PHONE',
    followUpAt: '2026-11-28T00:00:00.000Z',
    followUpCount: 1,
    createdAt: '2026-11-27T08:00:00.000Z',
    ...overrides,
  };
}

describe('更多筛选纯函数', () => {
  it('区间档位解析：以下 / 区间 / 以上，不限与全部不筛', () => {
    expect(parseReserveCustomerBand('50以下')).toEqual({ min: 0, max: 50 });
    expect(parseReserveCustomerBand('50-100')).toEqual({ min: 50, max: 100 });
    expect(parseReserveCustomerBand('300以上')).toEqual({ min: 300, max: Number.POSITIVE_INFINITY });
    expect(parseReserveCustomerBand('不限')).toBeNull();
    expect(parseReserveCustomerBand('全部')).toBeNull();
    expect(parseReserveCustomerBand('')).toBeNull();
  });

  it('空筛选不改变列表，计数为 0', () => {
    const rows = [row(), row({ id: 'r-2', clientSurname: '测试-勿用 李' })];
    expect(applyReserveCustomerMoreFilters(rows, EMPTY_RESERVE_CUSTOMER_MORE_FILTERS, NOW)).toEqual(rows);
    expect(countActiveMoreFilters(EMPTY_RESERVE_CUSTOMER_MORE_FILTERS)).toBe(0);
  });

  it('装修 / 求租类型 / 着急程度 / 联系方式 / 业务员 / 客户来源逐项生效', () => {
    const rows = [
      row(),
      row({
        id: 'r-2',
        decorationDemand: '毛坯',
        rentScope: 'JOINT',
        urgencyLevel: 'LOW',
        contactType: 'WECHAT',
        salesmanMemberId: 'm-2',
      }),
    ];
    const ids = (filters: Partial<typeof EMPTY_RESERVE_CUSTOMER_MORE_FILTERS>) =>
      applyReserveCustomerMoreFilters(rows, { ...EMPTY_RESERVE_CUSTOMER_MORE_FILTERS, ...filters }, NOW).map((r) => r.id);
    expect(ids({ decorationDemand: '毛坯' })).toEqual(['r-2']);
    expect(ids({ rentScope: 'WHOLE' })).toEqual(['r-1']);
    expect(ids({ urgencyLevel: 'LOW' })).toEqual(['r-2']);
    expect(ids({ contactType: 'WECHAT' })).toEqual(['r-2']);
    expect(ids({ salesmanMemberId: 'm-1' })).toEqual(['r-1']);
    expect(ids({ salesmanMemberId: 'm-2' })).toEqual(['r-2']);
    expect(ids({ sourceChannelCode: '58同城' })).toEqual(['r-1', 'r-2']);
    expect(ids({ sourceChannelCode: '闲鱼' })).toEqual([]);
  });

  it('面积 / 价格按区间有交集命中，不换算金额', () => {
    const rows = [row({ id: 'r-lo', minArea: '30.00', maxArea: '55.00', minMoney: '800.00', maxMoney: '1200.00' }), row()];
    expect(
      applyReserveCustomerMoreFilters(rows, { ...EMPTY_RESERVE_CUSTOMER_MORE_FILTERS, areaBand: '50以下' }, NOW).map((r) => r.id),
    ).toEqual(['r-lo']);
    expect(
      applyReserveCustomerMoreFilters(rows, { ...EMPTY_RESERVE_CUSTOMER_MORE_FILTERS, priceBand: '1000以下' }, NOW).map(
        (r) => r.id,
      ),
    ).toEqual(['r-lo']);
    expect(
      applyReserveCustomerMoreFilters(rows, { ...EMPTY_RESERVE_CUSTOMER_MORE_FILTERS, priceBand: '2000-5000' }, NOW).map(
        (r) => r.id,
      ),
    ).toEqual(['r-1']);
  });

  it('混合列表价格筛选按行单位：求租元档不命中求购万元行，求购万元档不命中求租元行', () => {
    const rows = [
      row({ id: 'rent-cheap', demandKind: 'RENT', minMoney: '800.00', maxMoney: '900.00' }),
      row({ id: 'buy-100-150', demandKind: 'BUY', minMoney: '100.00', maxMoney: '150.00' }),
    ];
    const ids = (priceBand: string) =>
      applyReserveCustomerMoreFilters(rows, { ...EMPTY_RESERVE_CUSTOMER_MORE_FILTERS, priceBand }, NOW).map(
        (r) => r.id,
      );
    // 求租「1000以下」只命中 800-900 元的求租行，不能把 100–150 万元的求购行当成 100 元。
    expect(ids('1000以下')).toEqual(['rent-cheap']);
    // 求购「100-150」万元档只命中求购行，不拿求租行的 800-900 元去比较。
    expect(ids('100-150')).toEqual(['buy-100-150']);
    // 求购「50以下」万元档不会命中百万元级的行，也不会命中数百元的求租行。
    expect(ids('50以下')).toEqual([]);
  });

  it('登记时间按天闭区间；跟进周期按未跟进与天数档位', () => {
    const rows = [
      row({ id: 'r-new', createdAt: '2026-11-30T01:00:00.000Z', followUpAt: '2026-11-29T00:00:00.000Z', followUpCount: 1 }),
      row({ id: 'r-old', createdAt: '2026-11-01T01:00:00.000Z', followUpAt: null, followUpCount: 0 }),
      row({ id: 'r-zero-with-time', createdAt: '2026-11-15T01:00:00.000Z', followUpAt: '2026-11-29T00:00:00.000Z', followUpCount: 0 }),
    ];
    const ids = (filters: Partial<typeof EMPTY_RESERVE_CUSTOMER_MORE_FILTERS>) =>
      applyReserveCustomerMoreFilters(rows, { ...EMPTY_RESERVE_CUSTOMER_MORE_FILTERS, ...filters }, NOW).map((r) => r.id);
    expect(ids({ createdFrom: '2026-11-20' })).toEqual(['r-new']);
    expect(ids({ createdTo: '2026-11-10' })).toEqual(['r-old']);
    expect(ids({ followUpCycle: '未跟进' })).toEqual(['r-old', 'r-zero-with-time']);
    expect(ids({ followUpCycle: '0-7天' })).toEqual(['r-new']);
    expect(ids({ followUpCycle: '8-15天' })).toEqual([]);
  });

  it('登记日期按北京时间日界计算：北京 11 月 30 日 00:30 只命中 11 月 30 日', () => {
    // 2026-11-29T16:30:00.000Z = 北京时间 2026-11-30 00:30。
    const rows = [
      row({
        id: 'bj-early',
        createdAt: '2026-11-29T16:30:00.000Z',
        followUpAt: null,
        followUpCount: 0,
      }),
    ];
    const ids = (filters: Partial<typeof EMPTY_RESERVE_CUSTOMER_MORE_FILTERS>) =>
      applyReserveCustomerMoreFilters(rows, { ...EMPTY_RESERVE_CUSTOMER_MORE_FILTERS, ...filters }, NOW).map((r) => r.id);
    expect(ids({ createdFrom: '2026-11-30', createdTo: '2026-11-30' })).toEqual(['bj-early']);
    expect(ids({ createdFrom: '2026-11-29', createdTo: '2026-11-29' })).toEqual([]);
    expect(ids({ createdTo: '2026-11-29' })).toEqual([]);
    expect(ids({ createdFrom: '2026-11-30' })).toEqual(['bj-early']);
  });

  it('旧行 contactType 为空但号码已被精确命中时，选电话 / 微信 / QQ 不会被前端滤空', () => {
    const legacy = row({ id: 'legacy', contactType: null });
    const phoneHit = (filters: Partial<typeof EMPTY_RESERVE_CUSTOMER_MORE_FILTERS>) =>
      applyReserveCustomerMoreFilters(
        [legacy],
        { ...EMPTY_RESERVE_CUSTOMER_MORE_FILTERS, phone: '13900000000', ...filters },
        NOW,
      ).map((r) => r.id);
    expect(phoneHit({ contactType: 'PHONE' })).toEqual(['legacy']);
    expect(phoneHit({ contactType: 'WECHAT' })).toEqual(['legacy']);
    expect(phoneHit({ contactType: 'QQ' })).toEqual(['legacy']);
    const withoutPhone = applyReserveCustomerMoreFilters(
      [legacy],
      { ...EMPTY_RESERVE_CUSTOMER_MORE_FILTERS, contactType: 'PHONE' },
      NOW,
    );
    expect(withoutPhone).toEqual([]);
  });

  it('求购重复的「1室1厅」筛选值可用同一值过滤', () => {
    const rows = [row({ id: 'r-2', layoutRooms: '1室1厅' }), row({ id: 'r-1', layoutRooms: '2室' })];
    expect(
      applyReserveCustomerMoreFilters(rows, { ...EMPTY_RESERVE_CUSTOMER_MORE_FILTERS, layoutRooms: '1室1厅' }, NOW).map(
        (r) => r.id,
      ),
    ).toEqual(['r-2']);
  });
});