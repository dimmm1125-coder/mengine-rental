import type { QftRoomDetailModalData } from './qft-room-detail-types';

export type QftTenantIntentKey = keyof QftRoomDetailModalData['tenantIntent'];

/** 全房通「租客意向」固定四个选项，UI 与测试均以此顺序为准 */
export const QFT_TENANT_INTENT_OPTIONS: Array<{ key: QftTenantIntentKey; label: string }> = [
  { key: 'treatCheckOut', label: '待退' },
  { key: 'treatSublease', label: '待转' },
  { key: 'treatBarter', label: '待换' },
  { key: 'treatRenew', label: '待续' },
];

/**
 * 展示层单选：后端历史数据可能同时置位多个标记，按全房通选项顺序取第一个作为当前意向。
 * 四个标记全为 false 时返回 null（界面不选中任何一项）。
 */
export function resolveQftTenantIntent(intent: QftRoomDetailModalData['tenantIntent']): QftTenantIntentKey | null {
  return QFT_TENANT_INTENT_OPTIONS.find((option) => Boolean(intent[option.key]))?.key ?? null;
}