// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from './page';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const pushMock = vi.hoisted(() => vi.fn());
const loginMock = vi.hoisted(() => vi.fn<(account: string, password: string) => Promise<boolean>>());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock('@/components/auth-provider', () => ({
  useAuth: () => ({
    login: loginMock,
  }),
}));

describe('登录页并发登录被取代时不跳转（#6）', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    pushMock.mockReset();
    loginMock.mockReset();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    document.body.innerHTML = '';
  });

  it('login 返回 false 时不跳转到 /dashboard 并提示未生效', async () => {
    loginMock.mockResolvedValueOnce(false);
    await act(async () => {
      root.render(<LoginPage />);
    });

    const form = host.querySelector('form');
    expect(form).not.toBeNull();
    await act(async () => {
      form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });

    expect(loginMock).toHaveBeenCalledTimes(1);
    expect(pushMock).not.toHaveBeenCalled();
    expect(host.textContent?.includes('本次登录未生效')).toBe(true);
  });

  it('login 返回 true 时才跳转到 /dashboard', async () => {
    loginMock.mockResolvedValueOnce(true);
    await act(async () => {
      root.render(<LoginPage />);
    });

    const form = host.querySelector('form');
    expect(form).not.toBeNull();
    await act(async () => {
      form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });

    expect(loginMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith('/dashboard');
  });
});
