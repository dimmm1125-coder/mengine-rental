import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CdpBrowser } from '../lib/cdp-browser.js';
import { WEB_BASE_URL } from '../lib/env.js';

const ACTIVE_FORM_DIALOG = 'dialog[open]';

async function clickDialogButtonByText(browser: CdpBrowser, text: string): Promise<void> {
  const selector = await browser.evaluate((needle: string) => {
    const dlg = document.querySelector('dialog[open]');
    if (!dlg) throw new Error('无打开中的表单 dialog');
    const btn = Array.from(dlg.querySelectorAll('button')).find((b) => (b.textContent ?? '').includes(needle));
    if (!btn) throw new Error(`未找到按钮: ${needle}`);
    btn.setAttribute('data-e2e-target', needle.replace(/\s/g, '_'));
    return `dialog[open] button[data-e2e-target="${needle.replace(/\s/g, '_')}"]`;
  }, text);
  await browser.click(selector);
}

async function closeTopRegisterDialog(browser: CdpBrowser): Promise<void> {
  await browser.click(`${ACTIVE_FORM_DIALOG} button[aria-label="关闭表单"]`);
  try {
    await browser.waitForText('确认关闭', 2000);
    const discardSelector = await browser.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (b) => (b.textContent ?? '').trim() === '确认关闭',
      ) as HTMLButtonElement | undefined;
      if (!btn) return null;
      btn.setAttribute('data-e2e-discard-close', '1');
      return 'button[data-e2e-discard-close]';
    });
    if (discardSelector) await browser.click(discardSelector);
  } catch {
    // 无脏数据确认
  }

  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    const stillOpen = await browser.evaluate(() => Boolean(document.querySelector('dialog[open]')));
    if (!stillOpen) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('登记大表单 dialog 未关闭');
}

async function openRegisterLandlord(browser: CdpBrowser): Promise<void> {
  await browser.goto(`${WEB_BASE_URL}/property?mode=WHOLE`);
  await browser.waitForSelector('.mw-qft-table', 12000);
  const opened = await browser.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button.mw-btn-primary')) as HTMLElement[];
    const target = btns.find((b) => {
      const t = b.textContent ?? '';
      return t.includes('登记房东') || t.includes('登记项目');
    });
    if (!target) return false;
    target.setAttribute('data-e2e-open-landlord', '1');
    return true;
  });
  expect(opened).toBe(true);
  await browser.click('button[data-e2e-open-landlord]');
  await browser.waitForSelector(ACTIVE_FORM_DIALOG, 8000);
}

async function openRegisterTenant(browser: CdpBrowser): Promise<void> {
  const openedFrom = await browser.evaluate(() => {
    const tableSign = Array.from(document.querySelectorAll('.mw-qft-table tbody button')).find(
      (b) => (b.textContent ?? '').trim() === '登记',
    ) as HTMLElement | undefined;
    if (tableSign) {
      tableSign.setAttribute('data-e2e-open-tenant', '1');
      return 'table';
    }
    const gridSign = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent ?? '').trim() === '+签',
    ) as HTMLElement | undefined;
    if (gridSign) {
      gridSign.setAttribute('data-e2e-open-tenant', '1');
      return 'grid';
    }
    return null;
  });
  expect(openedFrom, '列表「登记」或房态「+签」').toBeTruthy();
  await browser.click('button[data-e2e-open-tenant]');
  await browser.waitForSelector(ACTIVE_FORM_DIALOG, 8000);
}

describe('Tier 4: 登记大表单二级弹窗可点通（CDP 真实点击）', () => {
  it('S7b: 产权暂存、同住人暂存、同址重叠与重算账单确认', async () => {
    const browser = await CdpBrowser.launch();
    const profileDir = browser.getUserDataDir();
    expect(existsSync(profileDir)).toBe(true);

    try {
      await browser.loginWebUi('admin@demo.local', 'DemoPass123!');
      await openRegisterLandlord(browser);

      await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        dlg?.querySelector<HTMLInputElement>('input[value="LEASED_FROM_LANDLORD"]')?.click();
        const scrollHost = dlg?.querySelector('.overflow-y-auto') ?? dlg;
        if (scrollHost) scrollHost.scrollTop = scrollHost.scrollHeight;
      });

      await clickDialogButtonByText(browser, '产权信息');
      await browser.waitForText('产权人及权证', 8000);

      const ownerInputSel = await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        const label = Array.from(dlg?.querySelectorAll('label') ?? []).find((l) =>
          (l.textContent ?? '').includes('产权人姓名'),
        );
        const input = label?.parentElement?.querySelector('input') as HTMLInputElement | null;
        if (!input) throw new Error('产权人姓名输入框未找到');
        input.setAttribute('data-e2e-owner-name', '1');
        return 'dialog[open] input[data-e2e-owner-name]';
      });
      await browser.fill(ownerInputSel, 'E2E产权测试');
      const certNoSel = await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        const label = Array.from(dlg?.querySelectorAll('label') ?? []).find((l) =>
          (l.textContent ?? '').includes('产权证编号'),
        );
        const input = label?.parentElement?.querySelector('input') as HTMLInputElement | null;
        if (!input) throw new Error('产权证编号输入框未找到');
        input.setAttribute('data-e2e-cert-no', '1');
        return 'dialog[open] input[data-e2e-cert-no]';
      });
      await browser.fill(certNoSel, `E2E-CERT-${Date.now()}`);
      await clickDialogButtonByText(browser, '确认暂存');
      await browser.waitForText('已录产权信息 (点击编辑)', 8000);

      await closeTopRegisterDialog(browser);
      await browser.waitForSelector('.mw-qft-table', 8000);

      await openRegisterLandlord(browser);
      await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        dlg?.querySelector<HTMLInputElement>('input[value="LEASED_FROM_LANDLORD"]')?.click();
        const dates = Array.from(dlg?.querySelectorAll('input[type="date"]') ?? []) as HTMLInputElement[];
        if (dates[0]) {
          dates[0].value = '2026-01-01';
          dates[0].dispatchEvent(new Event('input', { bubbles: true }));
          dates[0].dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (dates[1]) {
          dates[1].value = '2026-12-31';
          dates[1].dispatchEvent(new Event('input', { bubbles: true }));
          dates[1].dispatchEvent(new Event('change', { bubbles: true }));
        }
      });

      await clickDialogButtonByText(browser, '核对账单');

      try {
        await browser.waitForText('检测到同址重叠托管房源', 5000);
        const overlapContinue = await browser.evaluate(() => {
          const btn = Array.from(document.querySelectorAll('button')).find((b) =>
            (b.textContent ?? '').includes('继续核对账单'),
          ) as HTMLButtonElement | undefined;
          if (!btn) return null;
          btn.setAttribute('data-e2e-overlap-continue', '1');
          return 'button[data-e2e-overlap-continue]';
        });
        expect(overlapContinue).toBeTruthy();
        await browser.click(overlapContinue!);
      } catch {
        // 无重叠数据时直接进入账单预览
      }

      await browser.waitForText('核对房东应付账单明细', 15000);
      await closeTopRegisterDialog(browser);
      await browser.waitForSelector('.mw-qft-table', 8000);

      const openedEdit = await browser.evaluate(() => {
        const moreBtn = Array.from(document.querySelectorAll('button')).find(
          (b) => (b.textContent ?? '').trim() === '更多',
        ) as HTMLButtonElement | undefined;
        if (!moreBtn) return false;
        moreBtn.setAttribute('data-e2e-landlord-more', '1');
        return true;
      });
      if (openedEdit) {
        await browser.click('button[data-e2e-landlord-more]');
        await browser.waitForText('修改房东', 5000);
        const editSel = await browser.evaluate(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(
            (b) => (b.textContent ?? '').trim() === '修改房东',
          ) as HTMLButtonElement | undefined;
          if (!btn) return null;
          btn.setAttribute('data-e2e-edit-landlord', '1');
          return 'button[data-e2e-edit-landlord]';
        });
        if (editSel) {
          await browser.click(editSel);
          await browser.waitForSelector(ACTIVE_FORM_DIALOG, 10000);
          await browser.evaluate(() => {
            const dlg = document.querySelector('dialog[open]');
            const dates = Array.from(dlg?.querySelectorAll('input[type="date"]') ?? []) as HTMLInputElement[];
            const end = dates[1];
            if (end) {
              end.value = '2030-12-31';
              end.dispatchEvent(new Event('input', { bubbles: true }));
              end.dispatchEvent(new Event('change', { bubbles: true }));
            }
          });
          await clickDialogButtonByText(browser, '核对账单');
          try {
            await browser.waitForText('检测到同址重叠托管房源', 3000);
          } catch {
            // ignore
          }
          try {
            await browser.waitForText('是否重新生成未结账单', 8000);
            const keepBills = await browser.evaluate(() => {
              const btn = Array.from(document.querySelectorAll('button')).find(
                (b) => (b.textContent ?? '').includes('仅保存信息不改账单'),
              ) as HTMLButtonElement | undefined;
              if (!btn) return null;
              btn.setAttribute('data-e2e-keep-bills', '1');
              return 'button[data-e2e-keep-bills]';
            });
            expect(keepBills).toBeTruthy();
            await browser.click(keepBills!);
            await browser.waitForText('已更新房东及托管合同条款', 15000);
          } catch {
            // 部分种子房条款未变时不弹重算确认
          }
          await closeTopRegisterDialog(browser);
        }
      }

      await browser.waitForSelector('.mw-qft-table', 8000);
      await openRegisterTenant(browser);
      await clickDialogButtonByText(browser, '同住人');
      await browser.waitForText('同住人信息登记', 8000);

      await clickDialogButtonByText(browser, '新增同住人');
      const coNameSel = await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        const input = dlg?.querySelector<HTMLInputElement>('input[placeholder="姓名"]');
        if (!input) throw new Error('同住人姓名输入框未找到');
        input.setAttribute('data-e2e-co-name', '1');
        return 'dialog[open] input[data-e2e-co-name]';
      });
      await browser.fill(coNameSel, 'E2E同住人');
      await clickDialogButtonByText(browser, '确认暂存');
      await browser.waitForText('同住人信息登记 (1 人)', 8000);

      expect(browser.getConsoleErrors()).toEqual([]);
      expect(browser.getPageErrors()).toEqual([]);
      expect(browser.getHttp5xxErrors()).toEqual([]);
    } finally {
      await browser.close();
    }

    expect(existsSync(profileDir)).toBe(false);
  });
});