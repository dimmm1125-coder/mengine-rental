import { describe, expect, it } from 'vitest';
import { buildUrlWithoutOpenQftRoomId } from './use-open-qft-room-from-query';

describe('buildUrlWithoutOpenQftRoomId', () => {
  it('移除 openQftRoomId 并保留其余 query', () => {
    const params = new URLSearchParams('mode=JOINT&openQftRoomId=abc&roomId=x');
    expect(buildUrlWithoutOpenQftRoomId('/property', params)).toBe('/property?mode=JOINT&roomId=x');
  });

  it('仅含 openQftRoomId 时返回纯 pathname', () => {
    const params = new URLSearchParams('openQftRoomId=abc');
    expect(buildUrlWithoutOpenQftRoomId('/property', params)).toBe('/property');
  });
});