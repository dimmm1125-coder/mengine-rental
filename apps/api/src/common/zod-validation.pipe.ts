import { ArgumentMetadata, HttpStatus, PipeTransform } from '@nestjs/common';
import { ERROR_CODES, normalizeReserveCustomerStorageCompareValue } from '@mengine/contracts';
import { isMaskedPlaceholder } from '@mengine/domain-rules';
import type { ZodSchema } from 'zod';
import { DomainHttpException } from './http-envelope';

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertOptionalUuid(value: unknown, fieldName: string): string | null | undefined {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string' || !UUID_REGEX.test(value.trim())) {
    throw new DomainHttpException(
      HttpStatus.BAD_REQUEST,
      ERROR_CODES.VALIDATION_ERROR,
      `${fieldName} 必须是有效的 UUID`,
    );
  }
  return value.trim();
}

export function assertRequiredUuid(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || !UUID_REGEX.test(value.trim())) {
    throw new DomainHttpException(
      HttpStatus.BAD_REQUEST,
      ERROR_CODES.VALIDATION_ERROR,
      `${fieldName} 必须是有效的 UUID`,
    );
  }
  return value.trim();
}

export class ParseOptionalUuidPipe implements PipeTransform<unknown, string | undefined> {
  constructor(private readonly fieldName?: string) {}

  transform(value: unknown, metadata: ArgumentMetadata): string | undefined {
    if (value === undefined) return undefined;
    const name = this.fieldName ?? metadata.data ?? 'id';
    if (typeof value !== 'string' || !UUID_REGEX.test(value.trim())) {
      throw new DomainHttpException(
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
        `${name} 必须是有效的 UUID`,
      );
    }
    return value.trim();
  }
}

export function containsMaskMarkerDeep(val: unknown): boolean {
  if (typeof val === 'string' && val.includes('*')) return true;
  if (Array.isArray(val)) return val.some((item) => containsMaskMarkerDeep(item));
  if (val && typeof val === 'object') {
    for (const item of Object.values(val as Record<string, unknown>)) {
      if (containsMaskMarkerDeep(item)) return true;
    }
  }
  return false;
}

export function assertNoMaskedValue(value: unknown, fieldName: string): void {
  if (containsMaskMarkerDeep(value)) {
    throw new DomainHttpException(
      HttpStatus.BAD_REQUEST,
      ERROR_CODES.VALIDATION_ERROR,
      `${fieldName} 包含脱敏掩码字符（*），无法提交脱敏占位符`,
    );
  }
}

export function assertWritablePhone(value: string | undefined): void {
  if (value === undefined) return;
  const normalized = normalizeReserveCustomerStorageCompareValue(value);
  if (/^\p{White_Space}*$/u.test(normalized)) {
    throw new DomainHttpException(HttpStatus.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, '联系电话不能只包含空白字符');
  }
  // 兼容旧掩码：可见位可能包含规范化时被移除的字符。
  if (
    isMaskedPlaceholder(normalized, { normalizedPhone: true }) ||
    (normalized !== value && isMaskedPlaceholder(value))
  ) {
    throw new DomainHttpException(
      HttpStatus.BAD_REQUEST,
      ERROR_CODES.VALIDATION_ERROR,
      '联系电话为脱敏占位，不能写回；请填写完整号码',
    );
  }
}

export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodSchema<T>) {}

  transform(value: unknown): T {
    const parsed = this.schema.safeParse(value);
    if (!parsed.success) {
      throw new DomainHttpException(
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
        parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '),
        parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      );
    }
    return parsed.data;
  }
}
