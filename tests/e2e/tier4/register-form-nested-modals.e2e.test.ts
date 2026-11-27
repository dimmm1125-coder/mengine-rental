import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CdpBrowser } from '../lib/cdp-browser.js';
import { WEB_BASE_URL } from '../lib/env.js';

const ACTIVE_FORM_DIALOG = 'dialog[open]';

async function closeTopRegisterDialog(browser: CdpBrowser): Promise<void> {
  await browser.evaluate(() => {
    const dlg = document.querySelector('dialog[open]');
    const close =
      (dlg?.querySelector('button[aria-label="关闭表单"]') as HTMLElement | null) ??
      (Array.from(dlg?.querySelectorAll('button') ?? []).find((b) => (b.textContent ?? '').trim() === '取消') as
        | HTMLElement
        | undefined);
    close?.click();
  });

  try {
    await browser.waitForText('放弃未保存', 1500);
    await browser.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) => {
        const t = (b.textContent ?? '').trim();
        return t === '确认关闭' || t === '放弃更改';
      }) as HTMLElement | undefined;
      btn?.click();
    });
  } catch {
    // 未弹出脏数据确认层时直接继续
  }

  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const stillOpen = await browser.evaluate(() => Boolean(document.querySelector('dialog[open]')));
    if (!stillOpen) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('登记大表单 dialog 未关闭');
}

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

      await closeTopRegisterDialog(browser);
      await browser.waitForSelector('.mw-qft-table', 8000);

      const openTenant = await browser.evaluate(() => {
        const tableSign = Array.from(document.querySelectorAll('.mw-qft-table tbody button')).find(
          (b) => (b.textContent ?? '').trim() === '登记',
        ) as HTMLElement | undefined;
        if (tableSign) {
          tableSign.click();
          return 'table-register';
        }
        const gridSign = Array.from(document.querySelectorAll('button')).find(
          (b) => (b.textContent ?? '').trim() === '+签',
        ) as HTMLElement | undefined;
        if (gridSign) {
          gridSign.click();
          return 'grid-sign';
        }
        return null;
      });
      expect(openTenant, '列表行操作「登记」或房态图「+签」').toBeTruthy();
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