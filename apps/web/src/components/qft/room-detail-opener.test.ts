import { describe, expect, it } from 'vitest';
import {
  createStubRoomDetailOpener,
  peekLastRoomDetailOpenRequest,
  resetRoomDetailOpenRequestForTests,
} from './room-detail-opener';

describe('room-detail-opener stub', () => {
  it('记录最近一次打开请求供 PR5 接线', () => {
    resetRoomDetailOpenRequestForTests();
    const opener = createStubRoomDetailOpener();
    opener.openRoomDetail({
      roomId: '00000000-0000-4000-8000-000000000001',
      housingId: '00000000-0000-4000-8000-000000000002',
      initialTab: 'info',
    });
    expect(peekLastRoomDetailOpenRequest()).toMatchObject({
      roomId: '00000000-0000-4000-8000-000000000001',
      initialTab: 'info',
    });
  });
});