'use client';

import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { QftRoomDetailModal } from './qft-room-detail-modal';
import type { QftRoomDetailTabKey } from './qft-room-detail-tabs';

type OpenOptions = {
  initialTab?: QftRoomDetailTabKey;
};

type QftRoomDetailContextValue = {
  /** 按房间 id 打开全房通风格房间详情弹窗 */
  openRoomDetailById: (roomId: string, options?: OpenOptions) => void;
  closeRoomDetail: () => void;
  isOpen: boolean;
  activeRoomId: string | null;
};

const QftRoomDetailContext = createContext<QftRoomDetailContextValue | null>(null);

export function QftRoomDetailProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ roomId: string; initialTab?: QftRoomDetailTabKey } | null>(null);

  const openRoomDetailById = useCallback((roomId: string, options?: OpenOptions) => {
    if (!roomId) return;
    setState({ roomId, initialTab: options?.initialTab });
  }, []);

  const closeRoomDetail = useCallback(() => setState(null), []);

  const value = useMemo<QftRoomDetailContextValue>(
    () => ({
      openRoomDetailById,
      closeRoomDetail,
      isOpen: Boolean(state),
      activeRoomId: state?.roomId ?? null,
    }),
    [closeRoomDetail, openRoomDetailById, state],
  );

  return (
    <QftRoomDetailContext.Provider value={value}>
      {children}
      {state ? (
        <QftRoomDetailModal
          key={state.roomId}
          roomId={state.roomId}
          initialTab={state.initialTab}
          onClose={closeRoomDetail}
        />
      ) : null}
    </QftRoomDetailContext.Provider>
  );
}

export function useQftRoomDetail() {
  const ctx = useContext(QftRoomDetailContext);
  if (!ctx) {
    throw new Error('useQftRoomDetail 必须在 QftRoomDetailProvider 内使用');
  }
  return ctx;
}

/** 仅供测试或 E2E：未包裹 Provider 时返回 null，不抛错 */
export function useQftRoomDetailOptional() {
  return useContext(QftRoomDetailContext);
}