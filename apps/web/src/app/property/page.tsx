'use client';

import React, { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function qftRentPathForBusinessType(mode: string): string {
  if (mode === 'WHOLE') return '/renting/exclusive-house';
  if (mode === 'CENTRALIZED') return '/renting/centralized-house';
  return '/renting/shared-house';
}

function PropertyLegacyRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const mode = searchParams.get('mode') || 'JOINT';
    const next = new URLSearchParams(searchParams.toString());
    next.delete('mode');
    const qs = next.toString();
    router.replace(`${qftRentPathForBusinessType(mode)}${qs ? `?${qs}` : ''}`);
  }, [router, searchParams]);

  return <div className="p-8 text-sm text-[#647189]">正在跳转到租赁列表…</div>;
}

export default function PropertyPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-[#647189]">正在加载房态看板...</div>}>
      <PropertyLegacyRedirect />
    </Suspense>
  );
}