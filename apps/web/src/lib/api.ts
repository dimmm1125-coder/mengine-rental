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

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(16).slice(2, 14)}`;
}

async function tryRefreshToken(): Promise<string | null> {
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
  } = {},
): Promise<ApiSuccessEnvelope<T>> {
  const method = options.method || 'GET';
  const base = process.env.NEXT_PUBLIC_API_BASE_URL || '';
  const { accessToken } = getStoredTokens();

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

  let res = await fetch(`${base}${path}`, {
    method,
    headers: buildHeaders(accessToken),
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 401 && !options.skipAuth) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      res = await fetch(`${base}${path}`, {
        method,
        headers: buildHeaders(refreshed),
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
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
