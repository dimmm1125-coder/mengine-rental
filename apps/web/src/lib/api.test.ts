// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiClientError,
  apiDownloadFile,
  apiRequest,
  clearAuthSession,
  getAuthSessionEpoch,
  getStoredTokens,
  startAuthSession,
} from './api';

function response(
  status: number,
  body: unknown,
): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    json: async () => body,
    headers: new Headers(),
    blob: async () => new Blob(),
  } as unknown as Response;
}

function success<T>(data: T) {
  return { success: true, data, meta: { requestId: 'test', timestamp: '', pagination: null } };
}

function failure(code: string, message = '未授权') {
  return { success: false, error: { code, message, details: null } };
}

describe('apiRequest 401 自动重发必须复核登录会话（9.6 复审 #1）', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearAuthSession();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('同一会话内 401 仍正常刷新令牌并重发一次', async () => {
    startAuthSession('access-a', 'refresh-a');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(401, failure('UNAUTHORIZED')))
      .mockResolvedValueOnce(
        response(200, success({ accessToken: 'access-a2', refreshToken: 'refresh-a2' })),
      )
      .mockResolvedValueOnce(response(200, success({ ok: true })));
    vi.stubGlobal('fetch', fetchMock);

    const result = await apiRequest<{ ok: boolean }>('/api/v1/thing');
    expect(result.data.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/auth/refresh');
    expect(fetchMock.mock.calls[2]?.[1]?.headers).toEqual({
      Authorization: 'Bearer access-a2',
    });
    expect(getStoredTokens()).toEqual({
      accessToken: 'access-a2',
      refreshToken: 'refresh-a2',
    });
  });

  it('请求在途期间切企：拿到 401 后不得用 B 的 refresh token 重发 A 的请求', async () => {
    startAuthSession('access-a', 'refresh-a');
    let resolveFirst!: (value: Response) => void;
    const first = new Promise<Response>((resolve) => {
      resolveFirst = resolve;
    });
    const fetchMock = vi.fn<typeof fetch>().mockReturnValueOnce(first);
    vi.stubGlobal('fetch', fetchMock);

    const pending = apiRequest('/api/v1/views/ROOM_JOINT');
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual({
      Authorization: 'Bearer access-a',
    });

    // 切企成功：令牌与登录会话代号同步换新。
    startAuthSession('access-b', 'refresh-b');
    resolveFirst(response(401, failure('UNAUTHORIZED')));

    const error = await pending.catch((err) => err as unknown);
    expect(error).toBeInstanceOf(ApiClientError);
    expect((error as ApiClientError).code).toBe('SESSION_CHANGED');
    // 没有 refresh，也没有用 B 的令牌重发原请求。
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getStoredTokens()).toEqual({
      accessToken: 'access-b',
      refreshToken: 'refresh-b',
    });
  });

  it('刷新令牌期间切企：丢弃刷新结果，不覆盖新会话令牌', async () => {
    startAuthSession('access-a', 'refresh-a');
    let resolveRefresh!: (value: Response) => void;
    const refresh = new Promise<Response>((resolve) => {
      resolveRefresh = resolve;
    });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(401, failure('UNAUTHORIZED')))
      .mockReturnValueOnce(refresh);
    vi.stubGlobal('fetch', fetchMock);

    const pending = apiRequest('/api/v1/views/ROOM_JOINT');
    await Promise.resolve();
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/auth/refresh');

    startAuthSession('access-b', 'refresh-b');
    resolveRefresh(
      response(200, success({ accessToken: 'access-a2', refreshToken: 'refresh-a2' })),
    );

    await expect(pending).rejects.toBeInstanceOf(ApiClientError);
    // 刷新结果没有覆盖切企后的令牌，也没有第三次重发。
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getStoredTokens()).toEqual({
      accessToken: 'access-b',
      refreshToken: 'refresh-b',
    });
  });

  it('登录 / 切企读身份使用显式令牌时不参与 localStorage 自动刷新', async () => {
    startAuthSession('access-a', 'refresh-a');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(401, failure('UNAUTHORIZED')));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      apiRequest('/api/v1/auth/me', { accessToken: 'access-b' }),
    ).rejects.toBeInstanceOf(ApiClientError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual({
      Authorization: 'Bearer access-b',
    });
    // 未提交的新会话不触碰 localStorage。
    expect(getStoredTokens()).toEqual({
      accessToken: 'access-a',
      refreshToken: 'refresh-a',
    });
  });

  it('下载文件在途切企后同样不自动重发', async () => {
    startAuthSession('access-a', 'refresh-a');
    const epochBefore = getAuthSessionEpoch();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(async () => {
        startAuthSession('access-b', 'refresh-b');
        return response(401, failure('UNAUTHORIZED'));
      });
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiDownloadFile('/api/v1/files/a.xlsx', 'a.xlsx')).rejects.toMatchObject({
      code: 'SESSION_CHANGED',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getAuthSessionEpoch()).toBe(epochBefore + 1);
  });
});