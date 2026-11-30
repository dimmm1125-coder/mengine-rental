import type { ReserveCustomerRow } from './crm-types';
import { reserveCustomerPriceBandKind } from './reserve-customer-columns';

/**
 * 储备客源「更多筛选」状态。字段与 batch-E 9.2 已采项一一对应；
 * 未采到选项的求租需求户型不进入此对象，界面保持待采集且不改查询。
 */
export interface ReserveCustomerMoreFilters {
  decorationDemand: string;
  rentScope: string;
  layoutRooms: string;
  areaBand: string;
  priceBand: string;
  urgencyLevel: string;
  contactType: string;
  phone: string;
  salesmanMemberId: string;
  createdFrom: string;
  createdTo: string;
  sourceChannelCode: string;
  followUpCycle: string;
}

export const EMPTY_RESERVE_CUSTOMER_MORE_FILTERS: ReserveCustomerMoreFilters = {
  decorationDemand: '',
  rentScope: '',
  layoutRooms: '',
  areaBand: '',
  priceBand: '',
  urgencyLevel: '',
  contactType: '',
  phone: '',
  salesmanMemberId: '',
  createdFrom: '',
  createdTo: '',
  sourceChannelCode: '',
  followUpCycle: '',
};

interface RangeBand {
  min: number;
  max: number;
}

/** 解析「50以下 / 50-100 / 300以上」为闭区间；空串与不限 / 全部返回 null。 */
export function parseReserveCustomerBand(label: string): RangeBand | null {
  const text = label.trim();
  if (!text || text === '不限' || text === '全部' || text === '请选择') return null;
  const below = text.match(/^(\d+(?:\.\d+)?)以下$/);
  if (below) return { min: 0, max: Number(below[1]) };
  const above = text.match(/^(\d+(?:\.\d+)?)以上$/);
  if (above) return { min: Number(above[1]), max: Number.POSITIVE_INFINITY };
  const between = text.match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/);
  if (between) return { min: Number(between[1]), max: Number(between[2]) };
  return null;
}

function numeric(value: string | null | undefined, fallback: number): number {
  if (value == null || value.trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * 区间匹配：客户需求区间与筛选档位有交集即命中。
 * 面积 / 价格只读原值，不在这里做任何金额换算。
 */
function rangeHitsBand(min: string | null | undefined, max: string | null | undefined, band: RangeBand | null): boolean {
  if (!band) return true;
  if ((min == null || min === '') && (max == null || max === '')) return false;
  const rowMin = numeric(min, 0);
  const rowMax = numeric(max, Number.POSITIVE_INFINITY);
  return rowMin <= band.max && rowMax >= band.min;
}

const SHANGHAI_DAY_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** 按北京时间（Asia/Shanghai）取自然日，避免对 UTC ISO 直接截前十位导致凌晨漏行。 */
function toDay(value: string | null | undefined): string {
  if (!value) return '';
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return '';
  const parts = SHANGHAI_DAY_FORMATTER.formatToParts(new Date(time));
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  return year && month && day ? `${year}-${month}-${day}` : '';
}

function followUpDays(row: ReserveCustomerRow, now: number): number | null {
  if (!row.followUpAt) return null;
  const time = Date.parse(row.followUpAt);
  if (!Number.isFinite(time)) return null;
  return Math.max(0, Math.floor((now - time) / 86_400_000));
}

function followUpCycleHits(row: ReserveCustomerRow, cycle: string, now: number): boolean {
  if (!cycle) return true;
  const count = row.followUpCount ?? row.followUpLogs?.length ?? 0;
  // 「未跟进」只认零记录；天数档只统计已有跟进记录的时间，档位互斥。
  if (cycle === '未跟进') return count === 0;
  const days = followUpDays(row, now);
  if (count === 0 || days === null) return false;
  if (cycle === '0-7天') return days <= 7;
  if (cycle === '8-15天') return days >= 8 && days <= 15;
  if (cycle === '16-20天') return days >= 16 && days <= 20;
  if (cycle === '21-30天') return days >= 21 && days <= 30;
  if (cycle === '31-50天') return days >= 31 && days <= 50;
  if (cycle === '50天以上') return days > 50;
  return true;
}

/**
 * 更多筛选在已拉取的列表上做纯函数过滤，避免为未采语义臆造后端查询。
 * 空值 / 不限 / 全部一律不筛。
 */
export function applyReserveCustomerMoreFilters(
  rows: ReserveCustomerRow[],
  filters: ReserveCustomerMoreFilters,
  now: number = Date.now(),
): ReserveCustomerRow[] {
  const areaBand = parseReserveCustomerBand(filters.areaBand);
  const priceBand = parseReserveCustomerBand(filters.priceBand);
  const priceBandKind = reserveCustomerPriceBandKind(filters.priceBand);
  return rows.filter((row) => {
    if (filters.decorationDemand && (row.decorationDemand ?? '') !== filters.decorationDemand) return false;
    if (filters.rentScope) {
      const scope = row.rentScope ?? (row.businessType === 'WHOLE' ? 'WHOLE' : row.businessType === 'JOINT' ? 'JOINT' : 'ANY');
      if (scope !== filters.rentScope) return false;
    }
    if (filters.layoutRooms && (row.layoutRooms ?? row.layoutLabel ?? '') !== filters.layoutRooms) return false;
    if (!rangeHitsBand(row.minArea, row.maxArea, areaBand)) return false;
    // 混合列表的价格档位带单位：求购万元档只打求购行，求租元档只打求租行，不跨单位比较原始数值。
    if (priceBandKind) {
      const rowKind = row.demandKind === 'BUY' ? 'BUY' : 'RENT';
      if (rowKind !== priceBandKind) return false;
    }
    if (!rangeHitsBand(row.minMoney, row.maxMoney, priceBand)) return false;
    if (filters.urgencyLevel && (row.urgencyLevel ?? '') !== filters.urgencyLevel) return false;
    if (filters.contactType) {
      const rowContact = row.contactType ?? '';
      // 旧行 contactType 可空；超管按完整号码精确命中后，选电话/微信/QQ 不应再被前端滤空。
      const phoneExactHit = Boolean(filters.phone.trim()) && row.contactType == null;
      if (rowContact !== filters.contactType && !phoneExactHit) return false;
    }
    if (filters.salesmanMemberId && (row.salesmanMemberId ?? '') !== filters.salesmanMemberId) return false;
    if (filters.sourceChannelCode) {
      const hit =
        (row.sourceChannelCode ?? '') === filters.sourceChannelCode ||
        (row.sourceChannelLabel ?? '') === filters.sourceChannelCode;
      if (!hit) return false;
    }
    const createdDay = toDay(row.createdAt);
    if (filters.createdFrom && (!createdDay || createdDay < filters.createdFrom)) return false;
    if (filters.createdTo && (!createdDay || createdDay > filters.createdTo)) return false;
    if (!followUpCycleHits(row, filters.followUpCycle, now)) return false;
    return true;
  });
}

export function countActiveMoreFilters(filters: ReserveCustomerMoreFilters): number {
  return Object.values(filters).filter((v) => Boolean(v)).length;
}