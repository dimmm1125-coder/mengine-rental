'use client';

import React, { Suspense } from 'react';
import { QFT_RENT_ROUTE_PRESETS, QftRentListProvider } from '@/components/qft/qft-rent-list-context';
import { PropertyRentListContent } from '@/app/property/property-rent-list-inner';

export default function CentralizedHouseRentPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-[#647189]">正在加载集中管理…</div>}>
      <QftRentListProvider
        value={{
          businessType: 'CENTRALIZED',
          ...QFT_RENT_ROUTE_PRESETS.CENTRALIZED,
        }}
      >
        <PropertyRentListContent />
      </QftRentListProvider>
    </Suspense>
  );
}