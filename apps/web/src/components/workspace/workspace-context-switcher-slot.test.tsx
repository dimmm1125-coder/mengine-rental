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

  async function openTree(onSwitch: ReturnType<typeof vi.fn>) {
    await act(async () => {
      root.render(
        <WorkspaceContextSwitcherSlot
          current={{ cityId: null, storeId: null, scopeMode: 'COMPANY' }}
          cities={cities}
          stores={stores}
          canSelectCity
          canSelectCompany
          onSwitch={onSwitch}
        />,
      );
    });
    const trigger = host.querySelector<HTMLButtonElement>('[aria-label="工作城市与门店"]');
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
      const trigger = host.querySelector<HTMLButtonElement>('[aria-label="工作城市与门店"]');
      trigger?.click();
    });
    await act(async () => checkbox('全部').click());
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
});