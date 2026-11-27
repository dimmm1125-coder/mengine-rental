/**
 * 房间详情弹窗打开接口（PR5 将实现具体弹窗组件，本 PR 仅保留调用点）。
 */
export type RoomDetailOpenRequest = {
  roomId: string;
  housingId: string;
  initialTab?: string;
};

export type RoomDetailOpener = {
  openRoomDetail: (request: RoomDetailOpenRequest) => void;
};

/** PR4 占位：记录最近一次请求，供 PR5 单测与接线 */
let lastOpenRequest: RoomDetailOpenRequest | null = null;

export function peekLastRoomDetailOpenRequest(): RoomDetailOpenRequest | null {
  return lastOpenRequest;
}

export function resetRoomDetailOpenRequestForTests(): void {
  lastOpenRequest = null;
}

export function createStubRoomDetailOpener(onNotify?: (request: RoomDetailOpenRequest) => void): RoomDetailOpener {
  return {
    openRoomDetail(request) {
      lastOpenRequest = request;
      onNotify?.(request);
    },
  };
}