import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CdpBrowser } from '../lib/cdp-browser.js';
import { WEB_BASE_URL } from '../lib/env.js';

const ACTIVE_FORM_DIALOG = 'dialog[open]';

describe('Tier 4: 登记大表单二级弹窗可点通（dialog showModal 内嵌）', () => {
  it('S7b: 登记房东产权子层、登记租客同住人子层均在主 dialog 内可交互', async () => {
    const browser = await CdpBrowser.launch();
    const profileDir = browser.getUserDataDir();
    expect(existsSync(profileDir)).toBe(true);

    try {
      await browser.loginWebUi('admin@demo.local', 'DemoPass123!');
      await browser.goto(`${WEB_BASE_URL}/property?mode=WHOLE`);
      await browser.waitForSelector('.mw-qft-table', 8000);

      const openedLandlord = await browser.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button.mw-btn-primary')) as HTMLElement[];
        const target = btns.find((b) => (b.textContent ?? '').includes('登记房东'));
        if (!target) return false;
        target.click();
        return true;
      });
      expect(openedLandlord).toBe(true);
      await browser.waitForSelector(ACTIVE_FORM_DIALOG, 8000);

      const foundOwnershipBtn = await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        if (!dlg) return false;
        const leasedRadio = dlg.querySelector<HTMLInputElement>('input[value="LEASED_FROM_LANDLORD"]');
        leasedRadio?.click();
        const scrollHost = dlg.querySelector('.overflow-y-auto') ?? dlg;
        scrollHost.scrollTop = scrollHost.scrollHeight;
        return Array.from(dlg.querySelectorAll('button')).some((b) => (b.textContent ?? '').includes('产权信息'));
      });
      expect(foundOwnershipBtn).toBe(true);

      await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        if (!dlg) return;
        const scrollHost = dlg.querySelector('.overflow-y-auto') ?? dlg;
        scrollHost.scrollTop = scrollHost.scrollHeight;
        const btn = Array.from(dlg.querySelectorAll('button')).find((b) =>
          (b.textContent ?? '').includes('产权信息'),
        ) as HTMLElement | undefined;
        btn?.scrollIntoView({ block: 'center' });
        btn?.click();
      });
      await browser.waitForText('产权人及权证', 8000);

      const ownershipInsideDialog = await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        const overlayTitle = Array.from(dlg?.querySelectorAll('h4') ?? []).find((h) =>
          (h.textContent ?? '').includes('产权人及权证'),
        );
        return Boolean(overlayTitle && dlg?.contains(overlayTitle));
      });
      expect(ownershipInsideDialog).toBe(true);

      await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        const btn = Array.from(dlg?.querySelectorAll('button') ?? []).find((b) =>
          (b.textContent ?? '').includes('确认暂存'),
        ) as HTMLElement | undefined;
        btn?.click();
      });

      await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        const closeBtn = Array.from(dlg?.querySelectorAll('button') ?? []).find((b) => {
          const t = (b.textContent ?? '').trim();
          const al = b.getAttribute('aria-label') ?? '';
          return t === '取消' || al.includes('关闭');
        }) as HTMLElement | undefined;
        closeBtn?.click();
      });

      await browser.waitForSelector('.mw-qft-btn-view', 6000);
      await browser.click('.mw-qft-btn-view');
      await browser.waitForSelector('div[role="dialog"][aria-modal="true"]', 6000);

      const openTenant = await browser.evaluate(() => {
        const detail = document.querySelector('div[role="dialog"][aria-modal="true"]');
        const btn = Array.from(detail?.querySelectorAll('button') ?? []).find((b) =>
          (b.textContent ?? '').includes('登记租客'),
        ) as HTMLElement | undefined;
        if (!btn) return false;
        btn.click();
        return true;
      });
      expect(openTenant).toBe(true);
      await browser.waitForSelector(ACTIVE_FORM_DIALOG, 8000);

      await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        const btn = Array.from(dlg?.querySelectorAll('button') ?? []).find((b) =>
          (b.textContent ?? '').includes('同住人'),
        ) as HTMLElement | undefined;
        btn?.scrollIntoView({ block: 'center' });
        btn?.click();
      });
      await browser.waitForText('同住人信息登记', 8000);

      const cohabitantInsideDialog = await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        const title = Array.from(dlg?.querySelectorAll('h4') ?? []).find((h) =>
          (h.textContent ?? '').includes('同住人信息登记'),
        );
        return Boolean(title && dlg?.contains(title));
      });
      expect(cohabitantInsideDialog).toBe(true);

      expect(browser.getConsoleErrors()).toEqual([]);
      expect(browser.getPageErrors()).toEqual([]);
      expect(browser.getHttp5xxErrors()).toEqual([]);
    } finally {
      await browser.close();
    }

    expect(existsSync(profileDir)).toBe(false);
  });
});