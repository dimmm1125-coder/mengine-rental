import type { ApiErrorEnvelope, ApiSuccessEnvelope } from '@mengine/contracts';

const ACCESS_TOKEN_KEY = 'mengine_access_token';
const REFRESH_TOKEN_KEY = 'mengine_refresh_token';

export interface AuthSessionTokens {
  accessToken: string | null;
  refreshToken: string | null;
}

export type AuthSessionChangeSource = 'local' | 'external' | 'logout';

export interface AuthSessionChange {
  source: AuthSessionChangeSource;
  epoch: number;
  tokens: AuthSessionTokens;
}

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getStoredTokens(): AuthSessionTokens {
  if (typeof window === 'undefined') return { accessToken: null, refreshToken: null };
  return {
    accessToken: window.localStorage.getItem(ACCESS_TOKEN_KEY),
    refreshToken: window.localStorage.getItem(REFRESH_TOKEN_KEY),
  };
}

/** 本页当前绑定的令牌快照；跨标签页比较变化时以它为基准。 */
let boundTokens = getStoredTokens();

function tokensEqual(a: AuthSessionTokens, b: AuthSessionTokens): boolean {
  return a.accessToken === b.accessToken && a.refreshToken === b.refreshToken;
}

export function setStoredTokens(accessToken: string, refreshToken: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  window.localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  // 刷新令牌是同一登录会话内的令牌轮换，不递增会话代号，也不触发身份重置。
  boundTokens = { accessToken, refreshToken };
}

export function clearStoredTokens(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(ACCESS_TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_TOKEN_KEY);
  boundTokens = { accessToken: null, refreshToken: null };
}

/**
 * 登录会话代号：登录 / 切企 / 登出 / 其他标签页换令牌时同步递增，令牌刷新不递增。
 *
 * 切企时页面 profile 要等下一次渲染才更新，但令牌已经换新；只凭 profile
 * 组成的身份键会留下「旧身份 + 新凭据」的窗口。保存请求在发送前和写回前
 * 比对会话代号，切企后立即失效，不需要等 React 重渲染。
 */
let authSessionEpoch = 0;
const authSessionListeners = new Set<(change: AuthSessionChange) => void>();

export function getAuthSessionEpoch(): number {
  return authSessionEpoch;
}

/** localStorage 当前令牌是否仍是本页绑定的会话；用于 storage 事件到达前的防御。 */
export function isStoredAuthSessionCurrent(): boolean {
  return tokensEqual(getStoredTokens(), boundTokens);
}

/** 订阅令牌会话变化；返回取消订阅函数。 */
export function subscribeAuthSessionChange(
  listener: (change: AuthSessionChange) => void,
): () => void {
  authSessionListeners.add(listener);
  return () => {
    authSessionListeners.delete(listener);
  };
}

function notifyAuthSessionChange(source: AuthSessionChangeSource): void {
  pendingCompanySwitch = undefined;
  const change: AuthSessionChange = {
    source,
    epoch: authSessionEpoch,
    tokens: getStoredTokens(),
  };
  for (const listener of authSessionListeners) listener(change);
}

/**
 * 其他标签页改写 localStorage 令牌时，本页内存里的会话代号不会自动变化。
 * 对比本页绑定的令牌快照：任一 access / refresh 变化都视为身份已变，
 * 立即递增会话代号并通知页面丢弃草稿、保存队列与查询缓存。
 */
function adoptExternalTokenChange(): boolean {
  const next = getStoredTokens();
  if (tokensEqual(next, boundTokens)) return false;
  boundTokens = next;
  authSessionEpoch += 1;
  notifyAuthSessionChange('external');
  return true;
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== null && event.key !== ACCESS_TOKEN_KEY && event.key !== REFRESH_TOKEN_KEY) return;
    adoptExternalTokenChange();
  });
}

/** 登录或切企成功后原子提交新令牌：先递增会话代号，再写 localStorage。 */
export function startAuthSession(accessToken: string, refreshToken: string): void {
  authSessionEpoch += 1;
  setStoredTokens(accessToken, refreshToken);
  notifyAuthSessionChange('local');
}

/** 登出 / 登录失效：递增会话代号并清空令牌，旧请求全部失效。 */
export function clearAuthSession(): void {
  authSessionEpoch += 1;
  clearStoredTokens();
  notifyAuthSessionChange('logout');
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(16).slice(2, 14)}`;
}

// 从切企请求发出直到提交新 profile，只有该请求自己可以刷新旧凭据。
let pendingCompanySwitch: symbol | undefined;

export function isCompanySwitchPending(): boolean {
  return pendingCompanySwitch !== undefined;
}

export async function withCompanySwitch(action: (owner: symbol) => Promise<void>): Promise<void> {
  const owner = Symbol();
  pendingCompanySwitch = owner;
  try {
    await action(owner);
  } finally {
    if (pendingCompanySwitch === owner) pendingCompanySwitch = undefined;
  }
}

function requireCurrentSession(epoch: number): void {
  if (epoch !== authSessionEpoch || !isStoredAuthSessionCurrent()) {
    throw new ApiClientError(401, 'SESSION_CHANGED', '登录身份已切换，已取消原请求');
  }
}

async function fetchWithSession(
  send: (token: string | null) => Promise<Response>,
  epoch: number,
  switchOwner?: symbol,
): Promise<Response> {
  requireCurrentSession(epoch);
  const tokens = boundTokens;
  const response = await send(tokens.accessToken);
  if (response.status !== 401) return response;

  const requireRefreshOwner = () => {
    requireCurrentSession(epoch);
    if (pendingCompanySwitch !== switchOwner) {
      throw new ApiClientError(401, 'SESSION_CHANGED', '正在切换登录身份，已取消原请求');
    }
  };
  requireRefreshOwner();
  if (tokens === boundTokens && tokens.refreshToken) {
    const base = process.env.NEXT_PUBLIC_API_BASE_URL || '';
    const refreshed = await fetch(`${base}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: tokens.refreshToken }),
    });
    requireRefreshOwner();
    if (tokens === boundTokens) {
      if (!refreshed.ok) {
        if (refreshed.status === 401) clearAuthSession();
        throw new ApiClientError(refreshed.status, 'REFRESH_FAILED', '登录凭据刷新失败');
      }
      const payload = (await refreshed.json()) as ApiSuccessEnvelope<{ accessToken: string; refreshToken: string }>;
      requireRefreshOwner();
      if (tokens === boundTokens) setStoredTokens(payload.data.accessToken, payload.data.refreshToken);
    }
  }
  // 同一会话中也可能有另一请求先完成刷新。只使用已验证、已提交的轮换结果。
  return tokens !== boundTokens ? send(boundTokens.accessToken) : response;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    withIdempotency?: boolean;
    skipAuth?: boolean;
    switchOwner?: symbol;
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

  const res = options.skipAuth || pinnedToken
    ? await sendFetch(pinnedToken ?? null)
    : await fetchWithSession(sendFetch, sessionEpoch, options.switchOwner);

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
  const sessionEpoch = getAuthSessionEpoch();

  const doFetch = (token: string | null) =>
    fetch(`${base}${path}`, {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

  const res = await fetchWithSession(doFetch, sessionEpoch);
  requireCurrentSession(sessionEpoch);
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
  requireCurrentSession(sessionEpoch);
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
