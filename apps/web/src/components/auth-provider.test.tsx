// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installTestWebLocks } from '../lib/test-web-locks';
import {
  AuthProvider,
  useAuth,
  type SessionProfile,
} from './auth-provider';
import { apiRequest, ApiClientError, getAuthSessionEpoch, getStoredTokens, startAuthSession } from '@/lib/api';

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
let nextSwitchCompany = 'company-b';

function Probe() {
  const { profile: current, switchCompany } = useAuth();
  runSwitchCompany = () => switchCompany(nextSwitchCompany);
  return <span data-testid="profile">{current?.companyId ?? 'none'}</span>;
}

describe('切企时令牌与页面身份必须原子提交（9.6 复审 #1）', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    installTestWebLocks();
    window.localStorage.clear();
    nextSwitchCompany = 'company-b';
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

  it('服务端已受理切企、B 身份尚未提交时，旧 401 不登出也不刷新', async () => {
    let finishOld!: (res: Response) => void;
    let finishProfile!: (res: Response) => void;
    let readingB!: () => void;
    const profileStarted = new Promise<void>((resolve) => { readingB = resolve; });
    const fetchMock = vi.fn<typeof fetch>(async (url, init) => {
      if (url === '/old') return new Promise<Response>((resolve) => { finishOld = resolve; });
      if (url === '/api/v1/auth/switch-company') {
        return response(200, success({ accessToken: 'access-b', refreshToken: 'refresh-b' }));
      }
      if ((init?.headers as Record<string, string>).Authorization === 'Bearer access-b') {
        readingB();
        return new Promise<Response>((resolve) => { finishProfile = resolve; });
      }
      return response(200, success(profile('company-a', 'member-a')));
    });
    vi.stubGlobal('fetch', fetchMock);
    await act(async () => { root.render(<AuthProvider><Probe /></AuthProvider>); });
    const old = apiRequest('/old');
    let switching!: Promise<void>;
    await act(async () => {
      switching = runSwitchCompany!();
      await profileStarted;
    });
    finishOld(response(401, {}));
    await expect(old).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/auth/refresh')).toBe(false);
    await act(async () => {
      finishProfile(response(200, success(profile('company-b', 'member-b'))));
      await switching;
    });
    expect(host.textContent).toBe('company-b');
    expect(getStoredTokens().refreshToken).toBe('refresh-b');
  });

  it.each(['network', '5xx'])('storage 事件前晚到的 /me 失败保留 B 凭据 (%s)', async (kind) => {
    let fail!: () => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve, reject) => {
      fail = () => kind === 'network' ? reject(new Error('offline')) : resolve(response(503, {}));
    })));
    await act(async () => { root.render(<AuthProvider><Probe /></AuthProvider>); });
    window.localStorage.setItem('mengine_access_token', 'access-b');
    window.localStorage.setItem('mengine_refresh_token', JSON.stringify({ accessToken: 'access-b', refreshToken: 'refresh-b' }));
    await act(async () => { fail(); });
    expect(getStoredTokens()).toEqual({ accessToken: 'access-b', refreshToken: 'refresh-b' });
    expect(host.textContent).toBe('none');
  });

  it('新身份读取失败：提交已轮换的 B 令牌并清空 profile，不留下 A 身份配失效令牌', async () => {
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

    // 服务端已受理 switch-company 并轮换了令牌：不能继续显示 A 再留着失效的 A 令牌；
    // 也不能清掉已经提交的 B 令牌。改为提交 B 令牌、清空 profile 与缓存。
    expect(host.querySelector('[data-testid="profile"]')?.textContent).toBe('none');
    expect(getStoredTokens()).toEqual({
      accessToken: 'access-b',
      refreshToken: 'refresh-b',
    });
    expect(getAuthSessionEpoch()).toBe(epochBeforeSwitch + 1);
  });

  it('其他标签页换令牌：旧 profile 立即清空，晚到的旧 /auth/me 成功响应不写回', async () => {
    let resolveOldMe!: (value: Response) => void;
    const oldMe = new Promise<Response>((resolve) => {
      resolveOldMe = resolve;
    });
    let resolveNewMe!: (value: Response) => void;
    const newMe = new Promise<Response>((resolve) => {
      resolveNewMe = resolve;
    });
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      const authorization = (init?.headers as Record<string, string> | undefined)?.Authorization;
      if (url.endsWith('/auth/me') && authorization === 'Bearer access-b') {
        return newMe;
      }
      if (url.endsWith('/auth/me')) {
        return oldMe;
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
    });
    const epochBefore = getAuthSessionEpoch();

    await act(async () => {
      // 另一标签页切企：本页 localStorage 被改写并收到 storage 事件。
      window.localStorage.setItem('mengine_access_token', 'access-b');
      window.localStorage.setItem('mengine_refresh_token', JSON.stringify({ accessToken: 'access-b', refreshToken: 'refresh-b' }));
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'mengine_access_token',
          newValue: 'access-b',
          storageArea: window.localStorage,
        }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    // 旧身份立即作废，B 身份返回前不再显示 A。
    expect(getAuthSessionEpoch()).toBe(epochBefore + 1);
    expect(host.querySelector('[data-testid="profile"]')?.textContent).toBe('none');

    await act(async () => {
      resolveNewMe(response(200, success(profile('company-b', 'member-b'))));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(host.querySelector('[data-testid="profile"]')?.textContent).toBe('company-b');

    // A 标签页的旧 /auth/me 晚到成功：不得覆盖 B 的 profile。
    await act(async () => {
      resolveOldMe(response(200, success(profile('company-a', 'member-a'))));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(host.querySelector('[data-testid="profile"]')?.textContent).toBe('company-b');
    expect(getStoredTokens()).toEqual({ accessToken: 'access-b', refreshToken: 'refresh-b' });
  });

  it('旧 /auth/me 晚到失败：不得清掉其他标签页已经提交的新会话', async () => {
    let rejectOldMe!: (error: unknown) => void;
    const oldMe = new Promise<Response>((_resolve, reject) => {
      rejectOldMe = reject;
    });
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      const authorization = (init?.headers as Record<string, string> | undefined)?.Authorization;
      if (url.endsWith('/auth/me') && authorization === 'Bearer access-b') {
        return response(200, success(profile('company-b', 'member-b')));
      }
      if (url.endsWith('/auth/me')) {
        return oldMe;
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
    });

    await act(async () => {
      window.localStorage.setItem('mengine_access_token', 'access-b');
      window.localStorage.setItem('mengine_refresh_token', JSON.stringify({ accessToken: 'access-b', refreshToken: 'refresh-b' }));
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'mengine_refresh_token',
          newValue: 'refresh-b',
          storageArea: window.localStorage,
        }),
      );
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(host.querySelector('[data-testid="profile"]')?.textContent).toBe('company-b');

    await act(async () => {
      rejectOldMe(new Error('old request failed'));
      await Promise.resolve();
      await Promise.resolve();
    });
    // 旧请求失败不能走 clearAuthSession 把 B 的令牌删掉。
    expect(host.querySelector('[data-testid="profile"]')?.textContent).toBe('company-b');
    expect(getStoredTokens()).toEqual({ accessToken: 'access-b', refreshToken: 'refresh-b' });
  });

  it('连续切企串行提交，第二次必须使用第一次提交的凭据，晚到的第一笔不能覆盖最终会话', async () => {
    let resolveFirstSwitch!: (value: Response) => void;
    const firstSwitchMe = new Promise<Response>((resolve) => {
      resolveFirstSwitch = resolve;
    });
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      const authorization = (init?.headers as Record<string, string> | undefined)?.Authorization;
      if (url.endsWith('/auth/switch-company')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { companyId?: string };
        if (body.companyId === 'company-c') {
          return response(200, success({ accessToken: 'access-c', refreshToken: 'refresh-c' }));
        }
        return response(200, success({ accessToken: 'access-b', refreshToken: 'refresh-b' }));
      }
      if (url.endsWith('/auth/me') && authorization === 'Bearer access-c') {
        return response(200, success(profile('company-c', 'member-c')));
      }
      if (url.endsWith('/auth/me') && authorization === 'Bearer access-b') {
        return firstSwitchMe;
      }
      if (url.endsWith('/auth/me')) {
        return response(200, success(profile('company-a', 'member-a')));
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

    let firstSwitch!: Promise<void>;
    let secondSwitch!: Promise<void>;
    await act(async () => {
      nextSwitchCompany = 'company-b';
      firstSwitch = runSwitchCompany!();
      await Promise.resolve();
      nextSwitchCompany = 'company-c';
      secondSwitch = runSwitchCompany!();
      expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/auth/switch-company'))).toHaveLength(1);
      resolveFirstSwitch(response(200, success(profile('company-b', 'member-b'))));
      await secondSwitch;
      await Promise.resolve();
    });
    const switches = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/auth/switch-company'));
    expect(switches).toHaveLength(2);
    expect(switches[1]?.[1]?.headers).toMatchObject({ Authorization: 'Bearer access-b' });
    expect(host.querySelector('[data-testid="profile"]')?.textContent).toBe('company-c');
    expect(getStoredTokens()).toEqual({ accessToken: 'access-c', refreshToken: 'refresh-c' });

    await act(async () => {
      await firstSwitch;
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(host.querySelector('[data-testid="profile"]')?.textContent).toBe('company-c');
    expect(getStoredTokens()).toEqual({ accessToken: 'access-c', refreshToken: 'refresh-c' });
    await expect(firstSwitch).resolves.toBeUndefined();
  });
});