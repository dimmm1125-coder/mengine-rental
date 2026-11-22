import Decimal from 'decimal.js';

export type DecimalInput = Decimal.Value | { toString(): string };

export function toDecimal(value: DecimalInput): Decimal {
  return new Decimal(typeof value === 'object' && value !== null ? value.toString() : value);
}

export function toMoneyStr(value: DecimalInput): string {
  return toDecimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

export function toRateStr(value: DecimalInput): string {
  return toDecimal(value).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4);
}

export function addMoney(a: DecimalInput, b: DecimalInput): string {
  return toMoneyStr(toDecimal(a).plus(toDecimal(b)));
}

export function subMoney(a: DecimalInput, b: DecimalInput): string {
  return toMoneyStr(toDecimal(a).minus(toDecimal(b)));
}

export function compareMoney(a: DecimalInput, b: DecimalInput): number {
  return toDecimal(a).comparedTo(toDecimal(b));
}

export function assertNonNegativeMoney(value: DecimalInput, fieldName: string): Decimal {
  const d = toDecimal(value);
  if (d.isNegative()) {
    throw new Error(`${fieldName} must be non-negative, got ${d.toString()}`);
  }
  return d;
}

export interface FourStagePayoutResult {
  shouldAmount: string;
  platformFee: string;
  channelFee: string;
  finalNetAmount: string;
}

/**
 * Enforces the 4-stage net payout decomposition conservation law:
 *   finalNetAmount = shouldAmount - platformFee - channelFee >= 0
 */
export function computeAndValidateFourStagePayout(
  shouldAmountInput: DecimalInput,
  platformFeeInput: DecimalInput,
  channelFeeInput: DecimalInput,
): FourStagePayoutResult {
  const shouldAmount = assertNonNegativeMoney(shouldAmountInput, 'shouldAmount');
  const platformFee = assertNonNegativeMoney(platformFeeInput, 'platformFee');
  const channelFee = assertNonNegativeMoney(channelFeeInput, 'channelFee');
  const finalNetAmount = shouldAmount.minus(platformFee).minus(channelFee);

  if (finalNetAmount.isNegative()) {
    throw new Error(
      `Invalid 4-stage payout decomposition: should(${shouldAmount.toFixed(2)}) - platform(${platformFee.toFixed(2)}) - channel(${channelFee.toFixed(2)}) < 0`,
    );
  }

  return {
    shouldAmount: shouldAmount.toFixed(2),
    platformFee: platformFee.toFixed(2),
    channelFee: channelFee.toFixed(2),
    finalNetAmount: finalNetAmount.toFixed(2),
  };
}
