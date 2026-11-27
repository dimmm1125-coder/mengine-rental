'use client';

import React, { createContext, useContext } from 'react';

export type QftRentBusinessType = 'WHOLE' | 'JOINT' | 'CENTRALIZED';

export type RoomDetailIntegration = 'stub' | 'legacy-modal';

export interface QftRentListRouteConfig {
  businessType: QftRentBusinessType;
  /** 工作区页签 / 路由键 */
  routeKey: string;
  roomDetailIntegration: RoomDetailIntegration;
}

const QftRentListContext = createContext<QftRentListRouteConfig | null>(null);

export function QftRentListProvider({
  value,
  children,
}: {
  value: QftRentListRouteConfig;
  children: React.ReactNode;
}) {
  return <QftRentListContext.Provider value={value}>{children}</QftRentListContext.Provider>;
}

export function useQftRentListRoute(): QftRentListRouteConfig | null {
  return useContext(QftRentListContext);
}

export const QFT_RENT_ROUTE_PRESETS: Record<QftRentBusinessType, Omit<QftRentListRouteConfig, 'businessType'>> = {
  WHOLE: {
    routeKey: '/renting/exclusive-house',
    roomDetailIntegration: 'stub',
  },
  JOINT: {
    routeKey: '/renting/shared-house',
    roomDetailIntegration: 'stub',
  },
  CENTRALIZED: {
    routeKey: '/renting/centralized-house',
    roomDetailIntegration: 'stub',
  },
};