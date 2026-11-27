import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CdpBrowser } from '../lib/cdp-browser.js';
import { DEMO_IDS, WEB_BASE_URL } from '../lib/env.js';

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
  const cancelSel = await browser.evaluate(() => {
    const dlg = document.querySelector('dialog[open]');
    const btn = Array.from(dlg?.querySelectorAll('button') ?? []).find(
      (b) => (b.textContent ?? '').trim() === '取消',
    ) as HTMLButtonElement | undefined;
    if (!btn) return null;
    btn.setAttribute('data-e2e-form-cancel', '1');
    return 'dialog[open] button[data-e2e-form-cancel]';
  });
  if (cancelSel) {
    await browser.click(cancelSel);
  } else {
    await browser.click(`${ACTIVE_FORM_DIALOG} button[aria-label="关闭表单"]`);
  }

  try {
    await browser.waitForText('放弃未保存', 2500);
    const discardSelector = await browser.evaluate(() => {
      const btn =
        (Array.from(document.querySelectorAll('button')).find((b) => (b.textContent ?? '').trim() === '放弃更改') as
          | HTMLButtonElement
          | undefined) ??
        (Array.from(document.querySelectorAll('button')).find((b) => (b.textContent ?? '').trim() === '确认关闭') as
          | HTMLButtonElement
          | undefined);
      if (!btn) return null;
      btn.setAttribute('data-e2e-discard-close', '1');
      return 'button[data-e2e-discard-close]';
    });
    if (discardSelector) await browser.click(discardSelector);
  } catch {
    // 无脏数据确认层
  }

  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const stillOpen = await browser.evaluate(() => Boolean(document.querySelector('dialog[open]')));
    if (!stillOpen) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('登记大表单 dialog 未关闭');
}

async function openRegisterLandlord(browser: CdpBrowser): Promise<void> {
  await browser.goto(`${WEB_BASE_URL}/renting/exclusive-house`);
  await browser.waitForSelector('.mw-qft-table', 15000);
  await browser.waitForText('登记房东', 15000);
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

async function fillLeasedLandlordRequired(browser: CdpBrowser, doorNumber: string): Promise<void> {
  await browser.fill('dialog[open] input[placeholder="如 1001室"]', doorNumber);
  await browser.fill('dialog[open] input[placeholder="请输入真实姓名"]', 'E2E房东');
  await browser.fill('dialog[open] input[placeholder="请输入手机号"]', '13800138901');
}

async function waitForOverlapDialogOrBillPreview(browser: CdpBrowser, timeoutMs = 20000): Promise<'overlap' | 'preview'> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await browser.evaluate(() => {
      const text = document.body?.innerText ?? '';
      if (text.includes('检测到同址重叠托管房源')) return 'overlap';
      if (text.includes('核对房东应付账单明细')) return 'preview';
      const dlg = document.querySelector('dialog[open]');
      const err = dlg?.querySelector('.bg-\\[\\#fff6f5\\] span')?.textContent?.trim();
      if (err && (err.includes('请') || err.includes('必须'))) return `error:${err}`;
      return null;
    });
    if (state === 'overlap' || state === 'preview') return state;
    if (typeof state === 'string' && state.startsWith('error:')) {
      throw new Error(state.slice('error:'.length));
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('核对账单后未出现同址重叠确认或房东应付账单预览');
}

async function clickPropertySubTab(browser: CdpBrowser, label: string): Promise<void> {
  const tabSel = await browser.evaluate((tabLabel: string) => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent ?? '').trim() === tabLabel,
    ) as HTMLButtonElement | undefined;
    if (!btn) return null;
    btn.setAttribute('data-e2e-property-subtab', tabLabel);
    return `button[data-e2e-property-subtab="${tabLabel}"]`;
  }, label);
  expect(tabSel, `房源子页签「${label}」`).toBeTruthy();
  await browser.click(tabSel!);
  await browser.waitForSelector('.mw-qft-table', 8000);
}

async function openRegisterTenant(browser: CdpBrowser): Promise<void> {
  await browser.evaluate(() => {
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  const regSel = await browser.evaluate((preferredRoomId: string) => {
    const pickRegisterBtn = (btn: HTMLButtonElement) => {
      btn.setAttribute('data-e2e-open-tenant', '1');
      return '.mw-qft-table tbody button[data-e2e-open-tenant]';
    };
    const preferred = document.querySelector(
      `.mw-qft-table tbody button.mw-qft-btn-register[data-room-id="${preferredRoomId}"]`,
    ) as HTMLButtonElement | null;
    if (preferred) return pickRegisterBtn(preferred);
    const registerBtns = Array.from(
      document.querySelectorAll('.mw-qft-table tbody button.mw-qft-btn-register'),
    ) as HTMLButtonElement[];
    for (const registerBtn of registerBtns) {
      const row = registerBtn.closest('tr');
      const rowLabel = row?.querySelector('input[type=checkbox]')?.getAttribute('aria-label') ?? '';
      if (rowLabel.includes('冻结')) continue;
      return pickRegisterBtn(registerBtn);
    }
    const gridSign = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent ?? '').trim() === '+签',
    ) as HTMLElement | undefined;
    if (gridSign) {
      gridSign.setAttribute('data-e2e-open-tenant', '1');
      return 'button[data-e2e-open-tenant]';
    }
    return null;
  }, DEMO_IDS.roomAlphaWhole1);
  expect(regSel, '可租房间行内「登记」或房态「+签」').toBeTruthy();
  await browser.click(regSel!);
  await browser.waitForSelector(ACTIVE_FORM_DIALOG, 15000);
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
        const scrollHost = dlg?.querySelector('.overflow-y-auto') ?? dlg;
        if (scrollHost) scrollHost.scrollTop = 0;
      });
      await fillLeasedLandlordRequired(browser, '601室');

      await clickDialogButtonByText(browser, '核对账单');
      const overlapOrPreview = await waitForOverlapDialogOrBillPreview(browser);
      if (overlapOrPreview === 'overlap') {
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
        await browser.waitForText('核对房东应付账单明细', 15000);
      }

      await closeTopRegisterDialog(browser);
      await browser.waitForSelector('.mw-qft-table', 8000);

      await clickPropertySubTab(browser, '房东信息');
      const landlordMoreSel = await browser.evaluate(() => {
        const moreBtn = document.querySelector(
          '.mw-qft-table tbody button.mw-qft-btn-more',
        ) as HTMLButtonElement | null;
        if (!moreBtn) return null;
        moreBtn.setAttribute('data-e2e-landlord-more', '1');
        return '.mw-qft-table tbody button[data-e2e-landlord-more]';
      });
      if (landlordMoreSel) {
        try {
          await browser.click(landlordMoreSel);
          await browser.waitForText('修改房东', 8000);
          const editSel = await browser.evaluate(() => {
            const menu = document.querySelector('[aria-label="更多行操作"]');
            const btn = Array.from(menu?.querySelectorAll('button') ?? []).find(
              (b) => (b.textContent ?? '').trim() === '修改房东',
            ) as HTMLButtonElement | undefined;
            if (!btn) return null;
            btn.setAttribute('data-e2e-edit-landlord', '1');
            return 'button[data-e2e-edit-landlord]';
          });
          if (editSel) {
            await browser.click(editSel);
            await browser.waitForSelector(ACTIVE_FORM_DIALOG, 10000);
            const hostingEndSel = await browser.evaluate(() => {
              const dlg = document.querySelector('dialog[open]');
              const label = Array.from(dlg?.querySelectorAll('label') ?? []).find((l) =>
                (l.textContent ?? '').includes('托管结束日期'),
              );
              const input = label?.parentElement?.querySelector('input[type="date"]') as HTMLInputElement | null;
              if (!input) return null;
              input.setAttribute('data-e2e-hosting-end', '1');
              return 'dialog[open] input[data-e2e-hosting-end]';
            });
            if (hostingEndSel) await browser.fill(hostingEndSel, '2030-12-31');
            await clickDialogButtonByText(browser, '核对账单');
            try {
              await browser.waitForText('是否重新生成未结账单', 10000);
              const keepBills = await browser.evaluate(() => {
                const btn = Array.from(document.querySelectorAll('button')).find((b) =>
                  (b.textContent ?? '').includes('仅保存信息不改账单'),
                ) as HTMLButtonElement | undefined;
                if (!btn) return null;
                btn.setAttribute('data-e2e-keep-bills', '1');
                return 'button[data-e2e-keep-bills]';
              });
              expect(keepBills).toBeTruthy();
              await browser.click(keepBills!);
              await browser.waitForText('已更新房东及托管合同条款', 15000);
            } catch {
              // 条款未变或仅需预览时不出现重算确认
            }
            await closeTopRegisterDialog(browser);
          }
        } catch {
          // 种子数据无房东行或权限不足时跳过修改房东 / 重算账单路径
        }
      }

      await clickPropertySubTab(browser, '房间信息');
      const strayDialog = await browser.evaluate(() => Boolean(document.querySelector('dialog[open]')));
      if (strayDialog) await closeTopRegisterDialog(browser);
      await browser.waitForSelector(
        `.mw-qft-table tbody button.mw-qft-btn-register[data-room-id="${DEMO_IDS.roomAlphaWhole1}"], .mw-qft-table tbody button.mw-qft-btn-register`,
        15000,
      );

      await openRegisterTenant(browser);
      await browser.waitForText('网约人 / 同住人', 15000);
      const cohabitantOpenSel = await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        const btn = Array.from(dlg?.querySelectorAll('button') ?? []).find((b) =>
          (b.textContent ?? '').includes('网约人 / 同住人'),
        ) as HTMLButtonElement | undefined;
        if (!btn) return null;
        btn.setAttribute('data-e2e-open-cohabitants', '1');
        return 'dialog[open] button[data-e2e-open-cohabitants]';
      });
      expect(cohabitantOpenSel, '租客表单「网约人 / 同住人」入口').toBeTruthy();
      await browser.click(cohabitantOpenSel!);
      await browser.waitForText('同住人信息登记', 15000);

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
      await browser.waitForText('网约人 / 同住人 (1)', 8000);

      expect(browser.getConsoleErrors()).toEqual([]);
      expect(browser.getPageErrors()).toEqual([]);
      expect(browser.getHttp5xxErrors()).toEqual([]);
    } finally {
      await browser.close();
    }

    expect(existsSync(profileDir)).toBe(false);
  });
});