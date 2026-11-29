import { HttpStatus } from '@nestjs/common';
import { ERROR_CODES } from '@mengine/contracts';
import { DomainHttpException } from '../../common/http-envelope';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const POSITIVE_INTEGER = /^\d+$/;
const FINANCE_FLOW_CASHIER_STATUSES = ['PENDING', 'APPROVED'] as const;

export type FinanceFlowCashierStatus = (typeof FINANCE_FLOW_CASHIER_STATUSES)[number];

function badRequest(message: string): never {
  throw new DomainHttpException(HttpStatus.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, message);
}

/**
 * 财务账单 / 流水筛选日期统一校验。空串与缺省等价，视为未筛选。
 * 格式必须是 YYYY-MM-DD，且必须是真实存在的日历日期（2026-02-30 不行）。
 */
export function parseFinanceDateParam(name: 'startDate' | 'endDate', raw?: string): string | undefined {
  if (raw === undefined || raw === '') return undefined;
  const match = ISO_DATE.exec(raw);
  if (!match) badRequest(`${name} 必须为 YYYY-MM-DD 格式的合法日期`);
  const parsed = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== raw) {
    badRequest(`${name} 必须为 YYYY-MM-DD 格式的合法日期`);
  }
  return raw;
}

export function parseFinanceDateRange(startDate?: string, endDate?: string) {
  return {
    startDate: parseFinanceDateParam('startDate', startDate),
    endDate: parseFinanceDateParam('endDate', endDate),
  };
}

/**
 * 流水「出纳状态」筛选。只接受 PENDING / APPROVED，其他值（含大小写不一致）一律 400。
 * 空串与缺省等价，视为未筛选。
 */
export function parseFinanceFlowCashierStatus(raw?: string): FinanceFlowCashierStatus | undefined {
  if (raw === undefined || raw === '') return undefined;
  if (!(FINANCE_FLOW_CASHIER_STATUSES as readonly string[]).includes(raw)) {
    badRequest('cashierStatus 必须为 PENDING 或 APPROVED');
  }
  return raw as FinanceFlowCashierStatus;
}

function parsePositiveIntegerParam(name: 'page' | 'pageSize', raw: string): number {
  if (!POSITIVE_INTEGER.test(raw)) badRequest(`${name} 必须为正整数`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) badRequest(`${name} 必须为正整数`);
  return value;
}

/**
 * 账单列表 / 汇总 / 明细共用的分页校验。
 * 缺省 page=1；合法 pageSize 夹在 1..100（默认值由调用方决定）。
 */
export function parseFinancePagination(
  pageStr: string | undefined,
  pageSizeStr: string | undefined,
  defaultPageSize = 30,
): { page: number; pageSize: number } {
  const page = pageStr === undefined || pageStr === '' ? 1 : parsePositiveIntegerParam('page', pageStr);
  const pageSize =
    pageSizeStr === undefined || pageSizeStr === ''
      ? defaultPageSize
      : Math.min(100, parsePositiveIntegerParam('pageSize', pageSizeStr));
  return { page, pageSize };
}