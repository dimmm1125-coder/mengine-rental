// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AuthProvider,
  useAuth,
  type SessionProfile,
} from './auth-provider';
import { ApiClientError, getAuthSessionEpoch, getStoredTokens, startAuthSession } from '@/lib/api';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function profile(companyId: string, memberId: string): SessionProfile {
  return {
    userId: `user-${companyId}`,
    memberId,
    companyId,
    displayName: companyId,
    phoneMasked: '138****0000',
    storeId: 'store-1',
    workContext: {} as SessionProfile['workContext'],
    groupId: null,
    positionId: 'position-1',
    isSuperManager: true,
    dataRange: 'COMPANY',
    authCodes: [],
    fieldMaskingConfig: {},
    visibleRangePolicy: {} as SessionProfile['visibleRangePolicy'],
    availableCompanies: [],
  };
}

function success<T>(data: T) {
  return {
    success: true,
    data,
    meta: { requestId: 'test', timestamp: '', pagination: null },
  };
}

function response(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    json: async () => body,
    headers: new Headers(),
    blob: async () => new Blob(),
  } as unknown as Response;
}

let runSwitchCompany: (() => Promise<void>) | null = null;

function Probe() {
  const { profile: current, switchCompany } = useAuth();
  runSwitchCompany = () => switchCompany('company-b');
  return <span data-testid="profile">{current?.companyId ?? 'none'}</span>;
}

describe('切企时令牌与页面身份必须原子提交（9.6 复审 #1）', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    window.localStorage.clear();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    startAuthSession('access-a', 'refresh-a');
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('先确认新令牌对应的身份，再一次性提交令牌与 profile；中间窗口仍保持旧会话', async () => {
    let resolveNewProfile!: (value: Response) => void;
    const newProfilePending = new Promise<Response>((resolve) => {
      resolveNewProfile = resolve;
    });
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      const authorization = (init?.headers as Record<string, string> | undefined)?.Authorization;
      if (url.endsWith('/auth/switch-company')) {
        return response(200, success({ accessToken: 'access-b', refreshToken: 'refresh-b' }));
      }
      if (url.endsWith('/auth/me') && authorization === 'Bearer access-a') {
        return response(200, success(profile('company-a', 'member-a')));
      }
      if (url.endsWith('/auth/me') && authorization === 'Bearer access-b') {
        return newProfilePending;
      }
      return response(500, { success: false, error: { code: 'UNEXPECTED', message: url } });
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root.render(
        <AuthProvider>
          <Probe />
        </AuthProvider>,
      );
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(host.querySelector('[data-testid="profile"]')?.textContent).toBe('company-a');
    const epochBeforeSwitch = getAuthSessionEpoch();

    let switchPromise!: Promise<void>;
    await act(async () => {
      switchPromise = runSwitchCompany!();
      await Promise.resolve();
      await Promise.resolve();
    });

    // 已发出 B 的 /auth/me，但身份尚未返回：localStorage 与登录会话必须仍是 A，
    // 这样在途保存看到的身份与凭据一致，不会出现「A 身份 + B 凭据」。
    expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith('/auth/switch-company'))).toBe(
      true,
    );
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith('/auth/me') &&
          (init?.headers as Record<string, string> | undefined)?.Authorization === 'Bearer access-b',
      ),
    ).toBe(true);
    expect(getStoredTokens()).toEqual({
      accessToken: 'access-a',
      refreshToken: 'refresh-a',
    });
    expect(getAuthSessionEpoch()).toBe(epochBeforeSwitch);
    expect(host.querySelector('[data-testid="profile"]')?.textContent).toBe('company-a');

    await act(async () => {
      resolveNewProfile(response(200, success(profile('company-b', 'member-b'))));
      await switchPromise;
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(host.querySelector('[data-testid="profile"]')?.textContent).toBe('company-b');
    expect(getStoredTokens()).toEqual({
      accessToken: 'access-b',
      refreshToken: 'refresh-b',
    });
    // 令牌与 profile 同步提交时递增登录会话代号，立即让旧保存失效。
    expect(getAuthSessionEpoch()).toBe(epochBeforeSwitch + 1);
  });

  it('新身份读取失败时不写入 B 的令牌，旧会话保持可用', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      const authorization = (init?.headers as Record<string, string> | undefined)?.Authorization;
      if (url.endsWith('/auth/switch-company')) {
        return response(200, success({ accessToken: 'access-b', refreshToken: 'refresh-b' }));
      }
      if (url.endsWith('/auth/me') && authorization === 'Bearer access-a') {
        return response(200, success(profile('company-a', 'member-a')));
      }
      if (url.endsWith('/auth/me')) {
        return response(401, { success: false, error: { code: 'UNAUTHORIZED', message: '失效' } });
      }
      return response(500, { success: false, error: { code: 'UNEXPECTED', message: url } });
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root.render(
        <AuthProvider>
          <Probe />
        </AuthProvider>,
      );
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(host.querySelector('[data-testid="profile"]')?.textContent).toBe('company-a');
    const epochBeforeSwitch = getAuthSessionEpoch();

    await act(async () => {
      await expect(runSwitchCompany!()).rejects.toBeInstanceOf(ApiClientError);
      await Promise.resolve();
      await Promise.resolve();
    });

    // 切企失败：身份仍是 A，令牌仍是 A，登录会话代号未变，在途保存不受影响。
    expect(host.querySelector('[data-testid="profile"]')?.textContent).toBe('company-a');
    expect(getStoredTokens()).toEqual({
      accessToken: 'access-a',
      refreshToken: 'refresh-a',
    });
    expect(getAuthSessionEpoch()).toBe(epochBeforeSwitch);
  });
});