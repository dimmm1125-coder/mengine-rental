// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/app-shell', () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { WalletPageContent } from './page';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('钱包账户页（9.6 D14）', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    document.body.innerHTML = '';
  });

  it('左菜单按已采结构铺齐，资金按钮未接入只提示待接入', async () => {
    await act(async () => root.render(<WalletPageContent />));

    const text = host.textContent ?? '';
    for (const label of [
      '钱包账户',
      '收支明细',
      '财务汇总',
      '交易管理',
      '收款历史',
      '充值历史',
      '提现历史',
      '账户管理',
      '商户信息',
      '支付渠道认证',
      '结算管理',
      '代付验证管理',
    ]) {
      expect(text).toContain(label);
    }
    expect(text).toContain('钱包概览');
    expect(text).toContain('资金银行存管接收中');
    expect(text).not.toContain('贵州万寓');

    const withdraw = Array.from(host.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '转账(代付)',
    );
    if (!withdraw) throw new Error('找不到转账(代付)按钮');
    await act(async () => withdraw.click());
    expect(host.textContent).toContain('待接入：转账(代付)尚未接入资金通道，本次不发请求');
  });
});