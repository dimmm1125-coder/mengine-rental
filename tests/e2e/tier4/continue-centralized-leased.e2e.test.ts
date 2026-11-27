import { describe, expect, it } from 'vitest';
import { assertApiSuccess } from '../lib/api-client.js';
import { clientFor } from '../lib/auth.js';
import { CdpBrowser } from '../lib/cdp-browser.js';
import { DEMO_IDS, WEB_BASE_URL } from '../lib/env.js';
import { ResourceTracker, uniqueTag } from '../lib/fixtures.js';

const ACTIVE_FORM_DIALOG = 'dialog[open]';
const STRICT_CLICK = { strict: true as const };

async function strictClick(browser: CdpBrowser, selector: string): Promise<void> {
  await browser.click(selector, STRICT_CLICK);
}

async function clickDialogButtonByText(browser: CdpBrowser, text: string): Promise<void> {
  const selector = await browser.evaluate((needle: string) => {
    const dlg = document.querySelector('dialog[open]');
    if (!dlg) throw new Error('无打开中的表单 dialog');
    const btn = Array.from(dlg.querySelectorAll('button')).find((b) => (b.textContent ?? '').includes(needle));
    if (!btn) throw new Error(`未找到按钮: ${needle}`);
    btn.setAttribute('data-e2e-target', needle.replace(/\s/g, '_'));
    return `dialog[open] button[data-e2e-target="${needle.replace(/\s/g, '_')}"]`;
  }, text);
  await strictClick(browser, selector);
}

async function selectCommunityByName(browser: CdpBrowser, communityName: string): Promise<void> {
  const comboboxSel = 'dialog[open] button[aria-label="所属小区"]';
  await strictClick(browser, comboboxSel);
  await browser.waitForText(communityName, 8000);
  const optionSel = await browser.evaluate((name) => {
    const option = Array.from(document.querySelectorAll('[role="option"]')).find((el) =>
      (el.textContent ?? '').trim() === name,
    ) as HTMLElement | undefined;
    if (!option) return null;
    option.setAttribute('data-e2e-community-opt', '1');
    return '[data-e2e-community-opt]';
  }, communityName);
  expect(optionSel).toBeTruthy();
  await strictClick(browser, optionSel!);
}

async function openCentralizedRegisterProject(browser: CdpBrowser): Promise<void> {
  await browser.goto(`${WEB_BASE_URL}/renting/centralized-house`);
  await browser.waitForSelector('.mw-qft-table', 15000);
  await browser.waitForText('登记项目', 15000);
  const opened = await browser.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button.mw-btn-primary')) as HTMLElement[];
    const target = btns.find((b) => (b.textContent ?? '').includes('登记项目'));
    if (!target) return false;
    target.setAttribute('data-e2e-open-cent-reg', '1');
    return true;
  });
  expect(opened).toBe(true);
  await strictClick(browser, 'button[data-e2e-open-cent-reg]');
  await browser.waitForSelector(ACTIVE_FORM_DIALOG, 8000);
}

describe('集中式租赁项目继续登记', () => {
  it('登记→保存并结束→继续登记→核对账单并完成', async () => {
    const tracker = new ResourceTracker();
    const { client } = await clientFor('adminAlpha');
    const houseCode = uniqueTag('E2E-CONT');
    const joePrice = '2925.00';
    const depositMoney = '3450.00';
    const roomNo = `R${Date.now().toString().slice(-4)}`;

    const browser = await CdpBrowser.launch();
    try {
      await browser.loginWebUi();

      await openCentralizedRegisterProject(browser);

      await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        dlg?.querySelector<HTMLInputElement>('input[value="LEASED_FROM_LANDLORD"]')?.click();
      });

      await selectCommunityByName(browser, '示例未来公寓');

      const houseCodeSel = await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        const label = Array.from(dlg?.querySelectorAll('label') ?? []).find((l) =>
          (l.textContent ?? '').includes('房源编号'),
        );
        const input = label?.parentElement?.querySelector('input') as HTMLInputElement | null;
        if (!input) return null;
        input.setAttribute('data-e2e-house-code', '1');
        return 'dialog[open] input[data-e2e-house-code]';
      });
      expect(houseCodeSel).toBeTruthy();
      await browser.fill(houseCodeSel!, houseCode);

      const fillMoney = async (labelText: string, value: string) => {
        const sel = await browser.evaluate((needle) => {
          const dlg = document.querySelector('dialog[open]');
          if (!dlg) return null;

          const findInputNear = (el: Element | null | undefined): HTMLInputElement | null => {
            if (!el) return null;
            const fromParent = el.parentElement?.querySelector(
              'input:not([type="hidden"])',
            ) as HTMLInputElement | null;
            if (fromParent) return fromParent;
            return el.parentElement?.parentElement?.querySelector(
              'input:not([type="hidden"])',
            ) as HTMLInputElement | null;
          };

          const label = Array.from(dlg.querySelectorAll('label')).find((l) =>
            (l.textContent ?? '').includes(needle),
          );
          let input = findInputNear(label);

          if (!input) {
            const span = Array.from(dlg.querySelectorAll('span')).find((s) =>
              (s.textContent ?? '').includes(needle),
            );
            input = findInputNear(span);
          }

          if (!input) return null;
          input.setAttribute('data-e2e-money', needle);
          return `dialog[open] input[data-e2e-money="${needle}"]`;
        }, labelText);
        expect(sel, labelText).toBeTruthy();
        await browser.fill(sel!, value);
      };

      await browser.fill('dialog[open] input[placeholder="请输入真实姓名"]', 'E2E租属房东');
      await browser.fill('dialog[open] input[placeholder="请输入手机号"]', '13800139091');

      await fillMoney('收房价格', joePrice);
      await fillMoney('房东押金', depositMoney);

      const startSel = await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        const inputs = Array.from(dlg?.querySelectorAll('input[type="date"]') ?? []) as HTMLInputElement[];
        if (inputs.length < 2) return null;
        inputs[0]!.setAttribute('data-e2e-host-start', '1');
        inputs[1]!.setAttribute('data-e2e-host-end', '1');
        return { start: 'dialog[open] input[data-e2e-host-start]', end: 'dialog[open] input[data-e2e-host-end]' };
      });
      expect(startSel).toBeTruthy();
      await browser.fill(startSel!.start, '2026-04-01');
      await browser.fill(startSel!.end, '2027-03-31');

      await clickDialogButtonByText(browser, '保存并结束');
      await browser.waitForText('已保存集中式项目', 25000);

      const deadline = Date.now() + 25000;
      while (Date.now() < deadline) {
        const open = await browser.evaluate(() => Boolean(document.querySelector('dialog[open]')));
        if (!open) break;
        await new Promise((r) => setTimeout(r, 150));
      }

      const projectTabSel = await browser.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find(
          (b) => (b.textContent ?? '').trim() === '项目信息',
        ) as HTMLButtonElement | undefined;
        if (!btn) return null;
        btn.setAttribute('data-e2e-cent-project-tab', '1');
        return 'button[data-e2e-cent-project-tab]';
      });
      expect(projectTabSel, '应存在项目信息子页签').toBeTruthy();
      await strictClick(browser, projectTabSel!);
      await browser.waitForSelector('.mw-qft-table', 15000);
      await browser.waitForText(houseCode, 30000);

      let continueSel: string | null = null;
      const continueDeadline = Date.now() + 30000;
      while (Date.now() < continueDeadline) {
        continueSel = await browser.evaluate((code) => {
          const rows = Array.from(document.querySelectorAll('tr, tbody tr'));
          const host = rows.find((r) => (r.textContent ?? '').includes(code));
          if (!host) return null;
          const btn = Array.from(host.querySelectorAll('button')).find((b) =>
            (b.textContent ?? '').trim() === '继续登记',
          ) as HTMLButtonElement | undefined;
          if (!btn) return null;
          btn.setAttribute('data-e2e-continue-reg', '1');
          return 'button[data-e2e-continue-reg]';
        }, houseCode);
        if (continueSel) break;
        await new Promise((r) => setTimeout(r, 300));
      }
      expect(continueSel, '列表应出现继续登记').toBeTruthy();
      await strictClick(browser, continueSel!);
      await browser.waitForSelector(ACTIVE_FORM_DIALOG, 8000);
      await browser.waitForText('第 2 步：集中式项目房型配置', 15000);

      const roomNumsSel = await browser.evaluate(() => {
        const dlg = document.querySelector('dialog[open]');
        const input = dlg?.querySelector('input[placeholder*="201"]') as HTMLInputElement | null;
        if (!input) return null;
        input.setAttribute('data-e2e-room-nums', '1');
        return 'dialog[open] input[data-e2e-room-nums]';
      });
      expect(roomNumsSel).toBeTruthy();
      await browser.fill(roomNumsSel!, roomNo);

      await clickDialogButtonByText(browser, '下一步：分配房间');
      await browser.waitForText('第 3 步：集中式项目房间分配预览', 15000);

      await clickDialogButtonByText(browser, '核对账单后保存');
      const overlapContinue = await browser
        .evaluate(() => {
          const btn = Array.from(document.querySelectorAll('button')).find((b) =>
            (b.textContent ?? '').includes('继续核对账单'),
          ) as HTMLButtonElement | undefined;
          if (!btn) return null;
          btn.setAttribute('data-e2e-overlap-continue', '1');
          return 'button[data-e2e-overlap-continue]';
        })
        .catch(() => null);
      if (overlapContinue) {
        await strictClick(browser, overlapContinue);
      }
      await browser.waitForText('核对房东应付账单明细', 60000);

      const previewDeposit = await browser.evaluate(() => {
        const text = document.body.innerText;
        const m = text.match(/押金：¥([\d.]+)/);
        return m?.[1] ?? null;
      });
      expect(previewDeposit).toBe('3450.00');

      await clickDialogButtonByText(browser, '确认登记并生成账单');
      await browser.waitForText('已成功登记集中式项目', 45000);

      const listRes = assertApiSuccess(
        await client.get<Array<{ id: string; houseCode: string }>>(
          `/api/v1/housings?businessType=CENTRALIZED&pageSize=50&storeId=${DEMO_IDS.storePudong}`,
        ),
        200,
      );
      const housing = listRes.find((h) => h.houseCode === houseCode);
      expect(housing?.id).toBeTruthy();
      const housingId = housing!.id;
      tracker.trackHousing(housingId, client);

      const detail = assertApiSuccess(
        await client.get<{
          landlordContract: { id: string; depositMoney?: string; rentPrice?: string; bills: unknown[] } | null;
          roomCount?: number;
        }>(`/api/v1/housings/${housingId}/landlord-detail`),
        200,
      );
      expect(detail.landlordContract?.id).toBeTruthy();
      expect(detail.landlordContract?.depositMoney).toBe('3450.00');
      expect(detail.landlordContract?.rentPrice).toBe('2925.00');
      const bills = detail.landlordContract?.bills ?? [];
      expect(bills.length).toBeGreaterThan(0);
    } finally {
      await browser.close();
      await tracker.cleanupAll();
    }
  });
});