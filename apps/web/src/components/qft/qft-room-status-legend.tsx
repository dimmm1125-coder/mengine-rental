import React from 'react';

/**
 * 房态图例结构占位（规格缺口：完整色块图待补采集，本 PR 不做视觉签收）。
 */
export function QftRoomStatusLegend({ businessType }: { businessType: 'WHOLE' | 'JOINT' | 'CENTRALIZED' }) {
  const items =
    businessType === 'CENTRALIZED'
      ? [
          { key: 'vacant', label: '空置', note: '粉色边框（待补图）' },
          { key: 'leased', label: '已租', note: '色块待补' },
          { key: 'reserved', label: '已定', note: '色块待补' },
          { key: 'frozen', label: '冻结', note: '色块待补' },
        ]
      : [
          { key: 'vacant', label: '空置', note: '卡片视图' },
          { key: 'leased', label: '已租', note: '卡片视图' },
        ];

  return (
    <ul className="flex flex-wrap gap-3" aria-label="房态图例（结构占位）">
      {items.map((item) => (
        <li key={item.key} className="inline-flex items-center gap-1.5 text-[var(--mw-ink-2)]">
          <span
            className="inline-block h-3 w-3 rounded-sm border border-dashed border-[var(--mw-border)] bg-[var(--mw-surface-muted)]"
            title={item.note}
          />
          <span>{item.label}</span>
          <span className="text-[10px] text-[var(--mw-ink-3)]">（{item.note}）</span>
        </li>
      ))}
      <li className="text-[10px] text-[var(--mw-ink-3)]">
        欠/未/快/已/收、待退/待转/待换/续约/定金/冻结等待补图例
      </li>
    </ul>
  );
}