import { describe, expect, it } from 'vitest';
import { assertApiSuccess } from '../lib/api-client.js';
import { clientFor } from '../lib/auth.js';
import { CdpBrowser } from '../lib/cdp-browser.js';
import { DEMO_IDS, WEB_BASE_URL } from '../lib/env.js';
import { ResourceTracker, uniqueTag } from '../lib/fixtures.js';

describe('顶栏工作城市与门店切换', () => {
  it('超管可选择授权城市与门店，受限员工的城市菜单隐藏无权门店所在城市', async () => {
    const tracker = new ResourceTracker();
    const { client } = await clientFor('adminAlpha');
    const storeName = '顶栏测试门店';
    const { id } = assertApiSuccess(await client.post<{ id: string }>('/api/v1/org/stores', {
      cityId: DEMO_IDS.cityHangzhou,
      storeCode: uniqueTag('TEST-WORK'),
      storeName,
    }), 201);
    tracker.trackStore(id, client);
    const browser = await CdpBrowser.launch();

    try {
      const options = assertApiSuccess(await client.get<{
        stores: { id: string; cityName: string }[];
      }>('/api/v1/auth/work-context'), 200);
      const cityName = options.stores.find((store) => store.id === id)!.cityName;

      await browser.loginWebUi('admin@demo.local', undefined, 30_000);
      await browser.waitForSelector('[aria-label="工作城市"]');
      const selectedStore = () => browser.evaluate(
        () => document.querySelector('[aria-label="工作门店"]')?.textContent?.trim(),
      );
      await browser.selectMwOption('工作城市', cityName);
      await expect.poll(selectedStore, { timeout: 15_000 }).toBe('该城市全部门店');
      await browser.selectMwOption('工作门店', storeName);
      await expect.poll(selectedStore, { timeout: 15_000 }).toBe(storeName);

      await browser.evaluate(() => localStorage.clear());
      await browser.loginWebUi('agent@demo.local');
      await browser.goto(`${WEB_BASE_URL}/dashboard`);
      await browser.waitForSelector('button[role="combobox"][aria-label="工作城市"]');

      const { client: agentClient } = await clientFor('agentAlpha');
      const agentCtx = assertApiSuccess(
        await agentClient.get<{ stores: { cityName: string }[] }>('/api/v1/auth/work-context'),
        200,
      );
      const agentCityNames = [...new Set(agentCtx.stores.map((s) => s.cityName))];
      expect(agentCityNames.length).toBeGreaterThan(0);

      const cityChoices = await browser.listMwOptions('工作城市');
      for (const allowedCity of agentCityNames) {
        expect(cityChoices).toContain(allowedCity);
      }
      expect(cityChoices).not.toContain(cityName);
      expect(cityChoices).not.toContain('全公司');
    } finally {
      await browser.close();
      await tracker.cleanupAll();
    }
  });
});