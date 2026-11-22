'use client';

import React, { useId } from 'react';

const RING =
  'M3.75 20.00a16.25 9.57 0 1 0 32.50 0a16.25 9.57 0 1 0 -32.50 0ZM5.25 18.95a14.75 7.62 0 1 0 29.50 0a14.75 7.62 0 1 0 -29.50 0Z';

const DOTS: [number, number, number][] = [
  [35.12, 21.38, 0.96],
  [32.74, 24.38, 1.14],
  [29.42, 26.3, 1.27],
  [25.75, 27.46, 1.34],
  [21.89, 28.01, 1.38],
  [18.06, 28.01, 1.38],
  [14.2, 27.45, 1.34],
  [10.54, 26.29, 1.27],
  [7.24, 24.35, 1.14],
  [4.87, 21.35, 0.96],
  [4.88, 17.57, 0.73],
  [7.26, 14.57, 0.57],
  [10.58, 12.65, 0.55],
  [14.25, 11.49, 0.55],
  [18.11, 10.94, 0.55],
  [21.94, 10.94, 0.55],
  [25.8, 11.5, 0.55],
  [29.46, 12.66, 0.55],
  [32.76, 14.6, 0.57],
  [35.13, 17.6, 0.73],
];

const CROSSINGS: [number, number, 'w' | 'e'][] = [
  [20.0, 9.37, 'w'],
  [20.0, 30.63, 'w'],
  [9.37, 20.0, 'e'],
  [30.63, 20.0, 'w'],
];

function Ring({ fill }: { fill: string }) {
  return <path fillRule="evenodd" fill={fill} transform="rotate(45 20 20)" d={RING} />;
}

function Dots({ fill }: { fill: string }) {
  return (
    <g transform="rotate(-45 20 20)" fill={fill}>
      {DOTS.map(([cx, cy, r], i) => (
        <circle key={i} cx={cx} cy={cy} r={r} />
      ))}
    </g>
  );
}

/**
 * Official Mengine crescent mark matching the MengineWork design system.
 */
export function MengineLogo({ className = 'h-8 w-8' }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  const strand = (which: 'w' | 'e', fill: string) =>
    which === 'w' ? <Dots fill={fill} /> : <Ring fill={fill} />;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      viewBox="0 0 40 40"
      fill="none"
      overflow="visible"
      role="img"
      aria-label="Mengine"
    >
      <defs>
        <filter id={`${id}s`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="0.9" />
        </filter>
        {(['w', 'e'] as const).map((w) => (
          <mask key={w} id={`${id}o${w}`} maskUnits="userSpaceOnUse" x="0" y="0" width="40" height="40">
            {strand(w, '#fff')}
          </mask>
        ))}
        {CROSSINGS.map(([cx, cy], k) => (
          <clipPath key={k} id={`${id}c${k}`}>
            <circle cx={cx} cy={cy} r="3.6" />
          </clipPath>
        ))}
      </defs>
      {strand('w', 'var(--mark-work, #eb9b12)')}
      {strand('e', 'var(--mark-evolve, #3a7af0)')}
      {CROSSINGS.map(([, , up], k) => (
        <g key={k} clipPath={`url(#${id}c${k})`}>
          <g mask={`url(#${id}o${up === 'w' ? 'e' : 'w'})`}>
            <g
              filter={`url(#${id}s)`}
              transform="translate(0.4 0.9)"
              style={{ opacity: 'var(--mark-shadow-opacity, 0.35)' }}
            >
              {strand(up, 'var(--mark-shadow, #1b1f3a)')}
            </g>
          </g>
          {strand(up, up === 'w' ? 'var(--mark-work, #eb9b12)' : 'var(--mark-evolve, #3a7af0)')}
        </g>
      ))}
      <path
        d="M17.6 19.15v1.7M22.4 19.15v1.7"
        stroke="var(--mark-eyes, #1b1f3a)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
