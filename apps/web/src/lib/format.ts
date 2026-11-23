/**
 * Normalizes a numeric money input string (e.g. "1888" or "1888.5") into a fixed 2-decimal string
 * ("1888.00" / "1888.50"). Returns the trimmed raw string unchanged if invalid so backend validation
 * still rejects malformed text cleanly.
 */
export function normalizeMoneyInput(raw: string, fallback = '0.00'): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (!/^-?\d+(\.\d{1,2})?$/.test(trimmed)) return trimmed;
  const neg = trimmed.startsWith('-');
  const unsigned = neg ? trimmed.slice(1) : trimmed;
  const [intPart, fracPart = ''] = unsigned.split('.');
  const cleanInt = String(BigInt(intPart));
  const cleanFrac = fracPart.padEnd(2, '0');
  if (cleanInt === '0' && cleanFrac === '00') return '0.00';
  return `${neg ? '-' : ''}${cleanInt}.${cleanFrac}`;
}
