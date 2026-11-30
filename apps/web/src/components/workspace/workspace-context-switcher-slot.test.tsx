// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resolveWorkspaceContextSwitch,
  WorkspaceContextSwitcherSlot,
} from './workspace-context-switcher-slot';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const cities = [
  { id: 'city-a', cityName: '贵阳市' },
  { id: 'city-b', cityName: '遵义市' },
];
const stores = [
  { id: 'store-a1', cityId: 'city-a', storeName: '总部' },
  { id: 'store-a2', cityId: 'city-a', storeName: '云关新城店' },
  { id: 'store-b1', cityId: 'city-b', storeName: '遵义店' },
];

describe('顶栏城市树（9.6 D14）', () => {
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

  function checkbox(label: string): HTMLInputElement {
    const found = host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
    if (!found) throw new Error(`找不到复选框：${label}`);
    return found;
  }

  async function openTree(
    onSwitch: ReturnType<typeof vi.fn>,
    overrides: Partial<React.ComponentProps<typeof WorkspaceContextSwitcherSlot>> = {},
  ) {
    await act(async () => {
      root.render(
        <WorkspaceContextSwitcherSlot
          current={{ cityId: null, storeId: null, scopeMode: 'COMPANY' }}
          cities={cities}
          stores={stores}
          canSelectCity
          canSelectCompany
          onSwitch={onSwitch}
          {...overrides}
        />,
      );
    });
    const trigger = host.querySelector<HTMLButtonElement>('[aria-label="城市树多选"]');
    if (!trigger) throw new Error('找不到城市树入口');
    await act(async () => trigger.click());
  }

  it('默认全勾；勾选未点确定不调用 onSwitch，点确定才应用', async () => {
    const onSwitch = vi.fn();
    await openTree(onSwitch);

    expect(checkbox('全部').checked).toBe(true);
    expect(checkbox('贵阳市').checked).toBe(true);
    expect(checkbox('遵义市').checked).toBe(true);
    expect(checkbox('总部').checked).toBe(true);

    await act(async () => checkbox('全部').click());
    expect(checkbox('总部').checked).toBe(false);
    expect(onSwitch).not.toHaveBeenCalled();

    await act(async () => checkbox('云关新城店').click());
    expect(onSwitch).not.toHaveBeenCalled();

    const confirm = Array.from(host.querySelectorAll('button')).find((button) => button.textContent?.trim() === '确定');
    if (!confirm) throw new Error('找不到确定按钮');
    await act(async () => confirm.click());
    expect(onSwitch).toHaveBeenCalledWith({ scopeMode: 'STORE', cityId: 'city-a', storeId: 'store-a2' });
  });

  it('整城勾选提交城市范围；全选提交公司范围', async () => {
    const onSwitch = vi.fn();
    await openTree(onSwitch);
    await act(async () => checkbox('全部').click());
    await act(async () => checkbox('贵阳市').click());
    const confirm = () => Array.from(host.querySelectorAll('button')).find((button) => button.textContent?.trim() === '确定')!;
    await act(async () => confirm().click());
    expect(onSwitch).toHaveBeenLastCalledWith({ scopeMode: 'CITY', cityId: 'city-a', storeId: null });

    await act(async () => {
      const trigger = host.querySelector<HTMLButtonElement>('[aria-label="城市树多选"]');
      trigger?.click();
    });
    // 重新打开按已生效范围重新初始化；本次 current 仍为全公司，所以默认全选。
    expect(checkbox('全部').checked).toBe(true);
    await act(async () => confirm().click());
    expect(onSwitch).toHaveBeenLastCalledWith({ scopeMode: 'COMPANY', cityId: null, storeId: null });
  });

  it('受限员工不显示「全部」，跨城多选只能落到单店范围（接口限制）', () => {
    expect(resolveWorkspaceContextSwitch(['store-a1', 'store-b1'], stores, false)).toEqual({
      scopeMode: 'STORE',
      cityId: 'city-a',
      storeId: 'store-a1',
    });
    expect(resolveWorkspaceContextSwitch(['store-a1', 'store-a2'], stores, true)).toEqual({
      scopeMode: 'CITY',
      cityId: 'city-a',
      storeId: null,
    });
    expect(resolveWorkspaceContextSwitch([], stores, true)).toBeNull();
  });

  it('Esc 关闭丢弃未确认勾选，重新打开按已生效范围重新初始化', async () => {
    const onSwitch = vi.fn();
    await openTree(onSwitch);

    await act(async () => checkbox('全部').click());
    await act(async () => checkbox('总部').click());
    expect(checkbox('总部').checked).toBe(true);
    expect(checkbox('云关新城店').checked).toBe(false);
    expect(onSwitch).not.toHaveBeenCalled();

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(host.querySelector('[data-testid="qft-city-tree"]')).toBeNull();

    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="城市树多选"]')?.click());
    expect(checkbox('全部').checked).toBe(true);
    expect(checkbox('总部').checked).toBe(true);
    expect(checkbox('云关新城店').checked).toBe(true);

    const confirm = Array.from(host.querySelectorAll('button')).find((button) => button.textContent?.trim() === '确定');
    if (!confirm) throw new Error('找不到确定按钮');
    await act(async () => confirm.click());
    // 没有提交之前被 Esc 放弃的「只勾总部」草稿。
    expect(onSwitch).toHaveBeenLastCalledWith({ scopeMode: 'COMPANY', cityId: null, storeId: null });
  });

  it('点空白关闭同样丢弃草稿，再打开不保留未确认勾选', async () => {
    const onSwitch = vi.fn();
    await openTree(onSwitch);
    await act(async () => checkbox('全部').click());
    await act(async () => checkbox('云关新城店').click());
    expect(checkbox('总部').checked).toBe(false);
    expect(checkbox('云关新城店').checked).toBe(true);

    await act(async () => {
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(host.querySelector('[data-testid="qft-city-tree"]')).toBeNull();

    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="城市树多选"]')?.click());
    expect(checkbox('全部').checked).toBe(true);
    expect(checkbox('总部').checked).toBe(true);
    expect(checkbox('云关新城店').checked).toBe(true);
  });

  it('canSelectCity=false 时同城多选在确定前落到单店范围并提示，不提交 CITY', async () => {
    const onSwitch = vi.fn();
    await openTree(onSwitch, {
      current: { cityId: 'city-a', storeId: 'store-a1', scopeMode: 'STORE' },
      canSelectCity: false,
      canSelectCompany: false,
    });

    expect(checkbox('总部').checked).toBe(true);
    expect(checkbox('云关新城店').checked).toBe(false);
    await act(async () => checkbox('云关新城店').click());
    expect(checkbox('总部').checked).toBe(true);
    expect(checkbox('云关新城店').checked).toBe(true);

    const confirm = Array.from(host.querySelectorAll('button')).find((button) => button.textContent?.trim() === '确定');
    if (!confirm) throw new Error('找不到确定按钮');
    await act(async () => confirm.click());

    expect(onSwitch).toHaveBeenCalledTimes(1);
    expect(onSwitch).toHaveBeenCalledWith({ scopeMode: 'STORE', cityId: 'city-a', storeId: 'store-a1' });
    expect(host.querySelector('[role="status"]')?.textContent).toContain('无城市范围权限');
    expect(host.querySelector('[role="status"]')?.textContent).toContain('单店范围');
  });

  it('受限账号跨城多选在确定前明确提示将生效的门店，不静默落到首个店', async () => {
    const onSwitch = vi.fn();
    await openTree(onSwitch, {
      current: { cityId: 'city-a', storeId: 'store-a1', scopeMode: 'STORE' },
      canSelectCity: false,
      canSelectCompany: false,
    });

    await act(async () => checkbox('遵义店').click());
    expect(checkbox('总部').checked).toBe(true);
    expect(checkbox('遵义店').checked).toBe(true);
    const warning = host.querySelector('[data-testid="workspace-downgrade-target"]');
    expect(warning?.textContent).toBe(
      '当前选择 2 家门店，当前账号无城市范围权限，确定后将按「总部」单店范围生效，不会提交城市范围。',
    );
    expect(onSwitch).not.toHaveBeenCalled();

    const confirm = Array.from(host.querySelectorAll('button')).find((button) => button.textContent?.trim() === '确定');
    if (!confirm) throw new Error('找不到确定按钮');
    await act(async () => confirm.click());
    expect(onSwitch).toHaveBeenCalledTimes(1);
    expect(onSwitch).toHaveBeenCalledWith({ scopeMode: 'STORE', cityId: 'city-a', storeId: 'store-a1' });
    expect(onSwitch).not.toHaveBeenCalledWith({ scopeMode: 'CITY', cityId: 'city-a', storeId: null });
    expect(host.querySelector('[role="status"]')?.textContent).toBe(
      '当前账号无城市范围权限，已按「总部」单店范围提交',
    );
  });

  it('受限解析函数不会在同城多选时返回 CITY', () => {
    expect(resolveWorkspaceContextSwitch(['store-a1', 'store-a2'], stores, false, false)).toEqual({
      scopeMode: 'STORE',
      cityId: 'city-a',
      storeId: 'store-a1',
    });
    expect(resolveWorkspaceContextSwitch(['store-a1', 'store-a2'], stores, false, true)).toEqual({
      scopeMode: 'CITY',
      cityId: 'city-a',
      storeId: null,
    });
  });
});