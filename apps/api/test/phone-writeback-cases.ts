export function invalidPhoneWritebacks(mask: string): string[] {
  return [
    mask,
    ` ${mask} `,
    '𝟙2\n****8901',
    mask.replace('****', '**\u2060**'),
    mask.replace('****', '**\uFE0F**'),
    `${mask}\u200b`,
    `${mask}\u3000`,
    ' '.repeat(6),
    '\u2060'.repeat(6),
  ];
}
