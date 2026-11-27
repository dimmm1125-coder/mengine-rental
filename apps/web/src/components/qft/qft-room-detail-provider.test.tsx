import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('QftRoomDetailProvider', () => {
  it('按 roomId 设置 modal key，切换房间时重新挂载', () => {
    const src = readFileSync(path.join(__dirname, 'qft-room-detail-provider.tsx'), 'utf8');
    expect(src).toMatch(/key=\{state\.roomId\}/);
  });
});