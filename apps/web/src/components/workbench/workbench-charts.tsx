'use client';

import React from 'react';

export function formatQftMoneyParts(raw: string | number | undefined): {
  symbol: string;
  value: string;
  unit: string;
} {
  const num = Number(raw || 0);
  if (!Number.isFinite(num)) return { symbol: '¥', value: '0.00', unit: '元' };
  const abs = Math.abs(num);
  if (abs >= 10000) {
    return {
      symbol: '¥',
      value: (num / 10000).toFixed(2),
      unit: '万',
    };
  }
  return {
    symbol: '¥',
    value: num.toFixed(2),
    unit: '元',
  };
}

export function formatQftCompactMoney(raw: string | number | undefined): string {
  const parts = formatQftMoneyParts(raw);
  return `${parts.value}${parts.unit}`;
}

export interface DonutSegment {
  label: string;
  count: number;
  color: string;
}

export function QftDonutRing({
  segments,
  centerTopLabel,
  centerBottomLabel,
  pointerLabel,
}: {
  segments: DonutSegment[];
  centerTopLabel: string;
  centerBottomLabel: string;
  pointerLabel?: string;
}) {
  const total = segments.reduce((acc, s) => acc + s.count, 0);
  const radius = 44;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;
  const arcs = segments.map((s) => {
    const ratio = total > 0 ? s.count / total : 0;
    const strokeDasharray = `${ratio * circumference} ${circumference}`;
    const strokeDashoffset = -cumulative * circumference;
    cumulative += ratio;
    return { ...s, strokeDasharray, strokeDashoffset, pct: Math.round(ratio * 100) };
  });

  const dominant = arcs.slice().sort((a, b) => b.count - a.count)[0];

  return (
    <div className="flex flex-col items-center">
      <div className="relative flex h-[156px] w-[180px] items-center justify-center">
        <svg viewBox="0 0 120 120" className="h-[136px] w-[136px] -rotate-90">
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke="#eef2f8"
            strokeWidth="12"
          />
          {total > 0 &&
            arcs.map((a) =>
              a.count > 0 ? (
                <circle
                  key={a.label}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={a.color}
                  strokeWidth="12"
                  strokeDasharray={a.strokeDasharray}
                  strokeDashoffset={a.strokeDashoffset}
                  strokeLinecap="butt"
                />
              ) : null,
            )}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center leading-snug">
          <span className="text-[11px] text-[#526077] tabular-nums">{centerTopLabel}</span>
          <span className="text-[11px] font-medium text-[#e0484d] tabular-nums">{centerBottomLabel}</span>
        </div>
        {total > 0 && dominant && dominant.count > 0 && (
          <div className="pointer-events-none absolute bottom-0 right-1 rounded bg-white/90 px-1 text-[10px] text-[#647189] tabular-nums">
            {pointerLabel || `${dominant.label} ${dominant.pct}%`}
          </div>
        )}
      </div>

      <div className="mt-2 grid w-full grid-cols-3 gap-1.5 rounded-[10px] bg-[#f7f9fc] px-2 py-2.5 text-center">
        {segments.map((s) => (
          <div key={s.label} className="min-w-0">
            <div className="flex items-center justify-center gap-1 text-[11px] text-[#647189]">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
              <span className="truncate">{s.label}</span>
            </div>
            <div className="mt-0.5 text-[15px] font-semibold text-[#191b2e] tabular-nums">{s.count}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface ProgressRowItem {
  label: string;
  metaText?: string;
  rightText: string;
  pct: number;
  barColor?: string;
}

export function QftHeroProgressCard({
  heroValue,
  heroUnit,
  heroPillLabel,
  rows,
}: {
  heroValue: string | number;
  heroUnit?: string;
  heroPillLabel: string;
  rows: ProgressRowItem[];
}) {
  return (
    <div className="flex flex-col justify-between gap-3">
      <div className="flex flex-col items-center justify-center rounded-[10px] bg-[#edf3ff] px-3 py-3 text-center">
        <div className="flex items-baseline gap-0.5 font-semibold text-[#3066e5] tabular-nums">
          <span className="text-[22px] leading-tight tracking-tight">{heroValue}</span>
          {heroUnit && <span className="text-[12px] font-medium">{heroUnit}</span>}
        </div>
        <span className="mt-1.5 inline-block rounded-full bg-[#3b70f6] px-3 py-0.5 text-[10.5px] font-medium text-white">
          {heroPillLabel}
        </span>
      </div>

      <div className="space-y-3">
        {rows.map((row) => (
          <div key={row.label} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <div className="min-w-0 truncate">
                <span className="font-medium text-[#191b2e]">{row.label}</span>
                {row.metaText && (
                  <span className="ml-1 text-[11px] text-[#7a8699] tabular-nums">{row.metaText}</span>
                )}
              </div>
              <span className="shrink-0 font-semibold text-[#191b2e] tabular-nums">{row.rightText}</span>
            </div>
            <div className="h-[5px] w-full overflow-hidden rounded-full bg-[#eef2f7]">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${Math.min(100, Math.max(0, row.pct))}%`,
                  backgroundColor: row.barColor || '#3b70f6',
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface BarDatum {
  label: string;
  primary: number;
  secondary?: number;
}

export function QftBarChart({
  data,
  unitLabel,
  primaryLegend,
  secondaryLegend,
  primaryColor = '#3f72f8',
  secondaryColor = '#5ad8a6',
}: {
  data: BarDatum[];
  unitLabel: string;
  primaryLegend?: string;
  secondaryLegend?: string;
  primaryColor?: string;
  secondaryColor?: string;
}) {
  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.primary || 0, d.secondary || 0)),
  );
  // Display chronological oldest -> newest (left to right) or match QFT bar chart cleanly
  const yTicks = [maxVal, Math.round(maxVal * 0.66), Math.round(maxVal * 0.33), 0];

  return (
    <div className="flex h-full flex-col justify-between">
      <div className="mb-1 flex items-center justify-end gap-3 text-[11px] text-[#647189]">
        {primaryLegend && (
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: primaryColor }} />
            {primaryLegend}
          </span>
        )}
        {secondaryLegend && (
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: secondaryColor }} />
            {secondaryLegend}
          </span>
        )}
        <span className="text-[#7a8699]">{unitLabel}</span>
      </div>

      <div className="relative flex flex-1 items-end gap-2 pt-4 pb-1">
        {/* Y-axis scale */}
        <div className="flex h-[132px] w-7 shrink-0 flex-col justify-between pb-5 text-right text-[10px] text-[#9aa5b5] tabular-nums">
          {yTicks.map((t, i) => (
            <span key={i}>{t}</span>
          ))}
        </div>

        {/* Plot grid + bars */}
        <div className="relative flex flex-1 flex-col">
          <div className="relative flex h-[112px] items-end justify-around gap-1.5 border-b border-[#e5ecf5]">
            <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
              <div className="border-t border-dashed border-[#eef2f7]" />
              <div className="border-t border-dashed border-[#eef2f7]" />
              <div className="border-t border-dashed border-[#eef2f7]" />
              <div />
            </div>

            {data.map((d) => {
              const pPct = maxVal > 0 ? Math.round((d.primary / maxVal) * 100) : 0;
              const sPct =
                d.secondary !== undefined && maxVal > 0
                  ? Math.round((d.secondary / maxVal) * 100)
                  : 0;
              return (
                <div
                  key={d.label}
                  className="relative z-10 flex h-full flex-1 items-end justify-center gap-1"
                >
                  <div className="flex h-full flex-col items-center justify-end">
                    <span className="mb-0.5 text-[10px] font-medium text-[#526077] tabular-nums">
                      {d.primary}
                    </span>
                    <div
                      className="w-3.5 rounded-t-[4px] transition-all duration-500"
                      style={{
                        height: `${d.primary > 0 ? Math.max(6, pPct * 0.85) : 2}%`,
                        backgroundColor: primaryColor,
                        opacity: d.primary > 0 ? 1 : 0.25,
                      }}
                    />
                  </div>
                  {d.secondary !== undefined && (
                    <div className="flex h-full flex-col items-center justify-end">
                      <span className="mb-0.5 text-[10px] font-medium text-[#526077] tabular-nums">
                        {d.secondary}
                      </span>
                      <div
                        className="w-3.5 rounded-t-[4px] transition-all duration-500"
                        style={{
                          height: `${d.secondary > 0 ? Math.max(6, sPct * 0.85) : 2}%`,
                          backgroundColor: secondaryColor,
                          opacity: d.secondary > 0 ? 1 : 0.25,
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex justify-around gap-1.5 pt-1.5">
            {data.map((d) => (
              <span
                key={d.label}
                className="flex-1 truncate text-center text-[10.5px] text-[#7a8699] tabular-nums"
              >
                {d.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
