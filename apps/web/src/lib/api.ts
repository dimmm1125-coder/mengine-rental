import type { ApiErrorEnvelope, ApiSuccessEnvelope } from '@mengine/contracts';

const ACCESS_TOKEN_KEY = 'mengine_access_token';
const REFRESH_TOKEN_KEY = 'mengine_refresh_token';

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getStoredTokens(): { accessToken: string | null; refreshToken: string | null } {
  if (typeof window === 'undefined') return { accessToken: null, refreshToken: null };
  return {
    accessToken: window.localStorage.getItem(ACCESS_TOKEN_KEY),
    refreshToken: window.localStorage.getItem(REFRESH_TOKEN_KEY),
  };
}

export function setStoredTokens(accessToken: string, refreshToken: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  window.localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
}

export function clearStoredTokens(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(ACCESS_TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_TOKEN_KEY);
}

/**
 * 登录会话代号：登录 / 切企 / 登出时同步递增，令牌刷新不递增。
 *
 * 切企时页面 profile 要等下一次渲染才更新，但令牌已经换新；只凭 profile
 * 组成的身份键会留下「旧身份 + 新凭据」的窗口。保存请求在发送前和写回前
 * 比对会话代号，切企后立即失效，不需要等 React 重渲染。
 */
let authSessionEpoch = 0;

export function getAuthSessionEpoch(): number {
  return authSessionEpoch;
}

/** 登录或切企成功后原子提交新令牌：先递增会话代号，再写 localStorage。 */
export function startAuthSession(accessToken: string, refreshToken: string): void {
  authSessionEpoch += 1;
  setStoredTokens(accessToken, refreshToken);
}

/** 登出 / 登录失效：递增会话代号并清空令牌，旧请求全部失效。 */
export function clearAuthSession(): void {
  authSessionEpoch += 1;
  clearStoredTokens();
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(16).slice(2, 14)}`;
}

async function tryRefreshToken(expectedEpoch?: number): Promise<string | null> {
  // 刷新前先确认真实凭据仍属于发起请求时的同一个登录会话；
  // 切企后绝不能用 B 的 refresh token 给 A 的旧请求换新令牌再重发。
  if (expectedEpoch !== undefined && getAuthSessionEpoch() !== expectedEpoch) {
    return null;
  }
  const { refreshToken } = getStoredTokens();
  if (!refreshToken) return null;
  const base = process.env.NEXT_PUBLIC_API_BASE_URL || '';
  const res = await fetch(`${base}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  if (!res.ok) {
    clearStoredTokens();
    return null;
  }
  const payload = (await res.json()) as ApiSuccessEnvelope<{ accessToken: string; refreshToken: string }>;
  // 刷新期间切企：丢弃刷新结果，不能把新会话的令牌覆盖到 localStorage。
  if (expectedEpoch !== undefined && getAuthSessionEpoch() !== expectedEpoch) {
    return null;
  }
  setStoredTokens(payload.data.accessToken, payload.data.refreshToken);
  return payload.data.accessToken;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    withIdempotency?: boolean;
    skipAuth?: boolean;
    /**
     * 使用指定令牌发送（登录 / 切企时尚未提交的新会话）。
     * 显式令牌请求不参与 localStorage 的 401 自动刷新：刷新会用当前已提交
     * 会话的 refresh token，可能把旧身份的结果混进新会话。
     */
    accessToken?: string;
  } = {},
): Promise<ApiSuccessEnvelope<T>> {
  const method = options.method || 'GET';
  const base = process.env.NEXT_PUBLIC_API_BASE_URL || '';
  const pinnedToken = options.accessToken;
  const { accessToken } = getStoredTokens();
  const sessionEpoch = getAuthSessionEpoch();

  const buildHeaders = (token: string | null) => {
    const h: Record<string, string> = {};
    if (!options.skipAuth && token) {
      h['Authorization'] = `Bearer ${token}`;
    }
    if (options.body !== undefined) {
      h['Content-Type'] = 'application/json';
    }
    if (options.withIdempotency && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
      h['Idempotency-Key'] = generateIdempotencyKey();
    }
    return h;
  };

  const sendFetch = (token: string | null) =>
    fetch(`${base}${path}`, {
      method,
      headers: buildHeaders(token),
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

  let res = await sendFetch(pinnedToken ?? accessToken);

  if (res.status === 401 && !options.skipAuth && !pinnedToken) {
    // 请求在途期间切换了企业 / 登出：旧请求不得用新凭据自动重发。
    if (getAuthSessionEpoch() === sessionEpoch) {
      const refreshed = await tryRefreshToken(sessionEpoch);
      if (refreshed) {
        if (getAuthSessionEpoch() !== sessionEpoch) {
          throw new ApiClientError(401, 'SESSION_CHANGED', '登录身份已切换，已取消原请求');
        }
        res = await sendFetch(refreshed);
      }
    } else {
      throw new ApiClientError(401, 'SESSION_CHANGED', '登录身份已切换，已取消原请求');
    }
  }

  if (res.status === 204) {
    return {
      success: true,
      data: undefined as T,
      meta: { requestId: 'web', timestamp: new Date().toISOString(), pagination: null },
    };
  }

  const json = (await res.json()) as ApiSuccessEnvelope<T> | ApiErrorEnvelope;
  if (!res.ok || !json.success) {
    const err = json as ApiErrorEnvelope;
    throw new ApiClientError(res.status, err?.error?.code || 'REQUEST_FAILED', err?.error?.message || res.statusText);
  }
  return json as ApiSuccessEnvelope<T>;
}

/**
 * Download an authenticated binary file (such as server-generated Excel workbooks) via Blob URL.
 */
export async function apiDownloadFile(path: string, fallbackFilename: string): Promise<string> {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL || '';
  const { accessToken } = getStoredTokens();
  const sessionEpoch = getAuthSessionEpoch();

  const doFetch = (token: string | null) =>
    fetch(`${base}${path}`, {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

  let res = await doFetch(accessToken);
  if (res.status === 401) {
    // 下载请求在途期间切企：不得用 B 的凭据重发 A 的文件请求。
    if (getAuthSessionEpoch() !== sessionEpoch) {
      throw new ApiClientError(401, 'SESSION_CHANGED', '登录身份已切换，已取消原请求');
    }
    const refreshed = await tryRefreshToken(sessionEpoch);
    if (refreshed) {
      if (getAuthSessionEpoch() !== sessionEpoch) {
        throw new ApiClientError(401, 'SESSION_CHANGED', '登录身份已切换，已取消原请求');
      }
      res = await doFetch(refreshed);
    }
  }

  if (!res.ok) {
    let msg = res.statusText || '下载失败';
    let code = 'DOWNLOAD_FAILED';
    try {
      const errJson = (await res.json()) as ApiErrorEnvelope;
      if (errJson?.error?.message) msg = errJson.error.message;
      if (errJson?.error?.code) code = errJson.error.code;
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiClientError(res.status, code, msg);
  }

  const disposition = res.headers.get('Content-Disposition') || '';
  let filename = fallbackFilename;
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  const plainMatch = disposition.match(/filename="([^"]+)"/i);
  if (utf8Match?.[1]) {
    try {
      filename = decodeURIComponent(utf8Match[1]);
    } catch {
      filename = utf8Match[1];
    }
  } else if (plainMatch?.[1]) {
    filename = plainMatch[1];
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return filename;
}
