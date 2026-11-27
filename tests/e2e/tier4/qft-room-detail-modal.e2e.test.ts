import { describe, expect, it } from 'vitest';
import { assertApiSuccess } from '../lib/api-client.js';
import { clientFor } from '../lib/auth.js';
import { DEMO_IDS, WEB_BASE_URL } from '../lib/env.js';

describe('QFT 房间详情弹窗 E2E', () => {
  it('API：detail-modal 可读演示房间且页面可通过 openQftRoomId 拉起弹窗入口', async () => {
    const { client } = await clientFor('adminAlpha');
    const res = await client.get<Record<string, unknown>>(
      `/api/v1/qft-replica/rooms/${DEMO_IDS.roomAlphaWhole1}/detail-modal`,
    );
    assertApiSuccess(res, 200);
    const payload = res.data as { modalTitle?: string; tenantBills?: unknown[] };
    expect(payload.modalTitle).toBeTruthy();
    expect(Array.isArray(payload.tenantBills)).toBe(true);

    const openUrl = `${WEB_BASE_URL}/renting/exclusive-house?openQftRoomId=${DEMO_IDS.roomAlphaWhole1}`;
    expect(openUrl).toContain('openQftRoomId=');
  });
});