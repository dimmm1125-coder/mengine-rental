import { describe, expect, it } from 'vitest';
import { assertApiSuccess } from '../lib/api-client.js';
import { clientFor } from '../lib/auth.js';
import { CdpBrowser } from '../lib/cdp-browser.js';
import { WEB_BASE_URL } from '../lib/env.js';

describe('QFT 流水账四 tab 壳', () => {
  it(
    '财务页展示账单、未出帐财务、流水账、冲红流水 tab',
    async () => {
    const { client } = await clientFor('adminAlpha');
    assertApiSuccess(await client.get('/api/v1/auth/me'), 200);

    const browser = await CdpBrowser.launch();
    try {
      await browser.loginWebUi('admin@demo.local', undefined, 45_000);
      await browser.goto(`${WEB_BASE_URL}/finance?tab=bills`);
      await browser.waitForSelector('.mw-saas-sheet');
      await browser.waitForText('账单');
      const tabLabels = await browser.evaluate(() =>
        Array.from(document.querySelectorAll('button')).map((b) => b.textContent?.trim()).filter(Boolean),
      );
      expect(tabLabels).toEqual(
        expect.arrayContaining(['账单', '未出帐财务', '流水账', '冲红流水']),
      );
    } finally {
      await browser.close();
    }
    },
    120_000,
  );
});