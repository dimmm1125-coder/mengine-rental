export function invalidPhoneWritebacks(mask: string): string[] {
  return [
    mask,
    ` ${mask} `,
    `\u0085${mask}\u0085`,
    `\u2002\u200e${mask}\u2060\u2029`,
    mask.replace('****', '**\u0085**'),
    '𝟙2\n****8901',
    mask.replace('****', '**\u2060**'),
    mask.replace('****', '**\uFE0F**'),
    `${mask}\u200b`,
    `${mask}\u3000`,
    ' '.repeat(6),
    '\u2060'.repeat(6),
    '\u0085'.repeat(6),
    '\u00a0\u1680\u2007\u202f\u205f\u3000',
    '\u0085\u2003\u2028\u200b\u2060\uFE0F',
  ];
}

export function unsupportedPhoneUpdates(phone: string): string[] {
  return [
    `${phone}\u0085`,
    `${phone.slice(0, 3)}\u2007${phone.slice(3)}`,
    `${phone.slice(0, 3)}\u2028${phone.slice(3)}`,
  ];
}
