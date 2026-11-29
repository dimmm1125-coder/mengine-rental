import { describe, expect, it } from 'vitest';
import { assertApiSuccess } from '../lib/api-client.js';
import { clientFor } from '../lib/auth.js';
import { CdpBrowser } from '../lib/cdp-browser.js';
import { DEMO_IDS, WEB_BASE_URL } from '../lib/env.js';
import { ResourceTracker, uniqueTag } from '../lib/fixtures.js';

describe('顶栏工作城市与门店切换', () => {
  it('超管可在城市树多选并按「确定」应用，受限员工的城市树隐藏无权门店所在城市', async () => {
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
      await browser.waitForSelector('[aria-label="工作城市与门店"]');

      // 城市树：全部 → 城市 → 各店，未点「确定」不应用勾选。
      await browser.click('[aria-label="工作城市与门店"]');
      await browser.waitForSelector('#qft-city-tree, [data-testid="qft-city-tree"]');
      const labels = await browser.evaluate(() =>
        Array.from(document.querySelectorAll('[data-testid="qft-city-tree"] input[type="checkbox"]')).map(
          (el) => el.getAttribute('aria-label') ?? '',
        ),
      );
      expect(labels).toContain('全部');
      expect(labels).toContain(cityName);
      expect(labels).toContain(storeName);

      const clickTreeCheckbox = async (label: string) => {
        await browser.evaluate((target: string) => {
          const input = document.querySelector(
            `[data-testid="qft-city-tree"] input[aria-label="${target}"]`,
          ) as HTMLInputElement | null;
          input?.click();
        }, label);
      };
      const clickConfirm = async () => {
        await browser.evaluate(() => {
          const dialog = document.querySelector('[data-testid="qft-city-tree"]');
          const button = Array.from(dialog?.querySelectorAll('button') ?? []).find(
            (el) => el.textContent?.trim() === '确定',
          );
          button?.click();
        });
      };
      const triggerText = () => browser.evaluate(
        () => document.querySelector('[aria-label="工作城市与门店"]')?.textContent?.trim() ?? '',
      );

      // 先取消全选，只勾目标城市的门店，确定后落到城市范围。
      await clickTreeCheckbox('全部');
      await clickTreeCheckbox(cityName);
      await clickConfirm();
      await expect.poll(triggerText, { timeout: 15_000 }).toContain('该城市全部门店');

      // 再取消全选，只勾新建门店，确定后落到单个门店。
      await browser.waitForSelector('[aria-label="工作城市与门店"]');
      await browser.click('[aria-label="工作城市与门店"]');
      await browser.waitForSelector('[data-testid="qft-city-tree"]');
      await clickTreeCheckbox('全部');
      const cityBoxAlreadyChecked = await browser.evaluate((target: string) => {
        const input = document.querySelector(
          `[data-testid="qft-city-tree"] input[aria-label="${target}"]`,
        ) as HTMLInputElement | null;
        return input?.checked ?? false;
      }, cityName);
      if (cityBoxAlreadyChecked) await clickTreeCheckbox(cityName);
      await clickTreeCheckbox(storeName);
      await clickConfirm();
      await expect.poll(triggerText, { timeout: 15_000 }).toContain(storeName);

      await browser.evaluate(() => localStorage.clear());
      await browser.loginWebUi('agent@demo.local');
      await browser.goto(`${WEB_BASE_URL}/dashboard`);
      await browser.waitForSelector('[aria-label="工作城市与门店"]');
      await browser.click('[aria-label="工作城市与门店"]');
      await browser.waitForSelector('[data-testid="qft-city-tree"]');

      const { client: agentClient } = await clientFor('agentAlpha');
      const agentCtx = assertApiSuccess(
        await agentClient.get<{ stores: { cityName: string }[] }>('/api/v1/auth/work-context'),
        200,
      );
      const agentCityNames = [...new Set(agentCtx.stores.map((s) => s.cityName))];
      expect(agentCityNames.length).toBeGreaterThan(0);

      const agentLabels = await browser.evaluate(() =>
        Array.from(document.querySelectorAll('[data-testid="qft-city-tree"] input[type="checkbox"]')).map(
          (el) => el.getAttribute('aria-label') ?? '',
        ),
      );
      for (const allowedCity of agentCityNames) {
        expect(agentLabels).toContain(allowedCity);
      }
      expect(agentLabels).not.toContain(cityName);
      expect(agentLabels).not.toContain('全部');
    } finally {
      await browser.close();
      await tracker.cleanupAll();
    }
  });
});