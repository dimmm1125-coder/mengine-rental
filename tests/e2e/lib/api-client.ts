import { API_BASE_URL } from './env.js';

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiMetaPayload {
  requestId?: string;
  timestamp?: string;
  pagination?: {
    page: number;
    pageSize: number;
    total: number;
  } | null;
}

export interface ApiResponse<T = any> {
  status: number;
  ok: boolean;
  headers: Headers;
  body: unknown;
  data: T;
  error: ApiErrorPayload | null;
  meta: ApiMetaPayload | null;
  rawText: string;
  method: string;
  url: string;
}

export interface ApiRequestOptions {
  query?: Record<string, string | number | boolean | undefined | null>;
  headers?: Record<string, string>;
  body?: unknown;
  token?: string | null;
}

export class ApiClient {
  private readonly baseUrl: string;
  private token: string | null;

  constructor(options?: { baseUrl?: string; token?: string | null }) {
    this.baseUrl = (options?.baseUrl ?? API_BASE_URL).replace(/\/+$/, '');
    this.token = options?.token ?? null;
  }

  setToken(token: string | null): void {
    this.token = token;
  }

  getToken(): string | null {
    return this.token;
  }

  withToken(token: string | null): ApiClient {
    return new ApiClient({ baseUrl: this.baseUrl, token });
  }

  buildUrl(path: string, query?: ApiRequestOptions['query']): string {
    const normalizedPath = path.startsWith('http://') || path.startsWith('https://')
      ? path
      : `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const url = new URL(normalizedPath);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value === undefined || value === null || value === '') continue;
        url.searchParams.set(key, String(value));
      }
    }
    return url.toString();
  }

  async raw(method: string, path: string, options?: ApiRequestOptions): Promise<Response> {
    const url = this.buildUrl(path, options?.query);
    const headers: Record<string, string> = {
      ...(options?.headers ?? {}),
    };
    const token = options?.token !== undefined ? options.token : this.token;
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    let bodyInit: BodyInit | undefined;
    if (options?.body !== undefined) {
      if (typeof options.body === 'string' || options.body instanceof Uint8Array || options.body instanceof FormData) {
        bodyInit = options.body as BodyInit;
      } else {
        if (!headers['Content-Type'] && !headers['content-type']) {
          headers['Content-Type'] = 'application/json';
        }
        bodyInit = JSON.stringify(options.body);
      }
    }

    return fetch(url, {
      method: method.toUpperCase(),
      headers,
      body: bodyInit,
    });
  }

  async request<T = any>(method: string, path: string, options?: ApiRequestOptions): Promise<ApiResponse<T>> {
    const url = this.buildUrl(path, options?.query);
    const response = await this.raw(method, path, options);
    const rawText = await response.text();
    let body: unknown = null;
    if (rawText.length > 0) {
      try {
        body = JSON.parse(rawText);
      } catch {
        body = rawText;
      }
    }

    const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
    const isEnvelope = Boolean(record && typeof record['success'] === 'boolean');
    const data = isEnvelope
      ? (record!['data'] as T)
      : (body as T);
    const error = isEnvelope && record!['success'] === false && record!['error'] && typeof record!['error'] === 'object'
      ? (record!['error'] as ApiErrorPayload)
      : null;
    const meta = isEnvelope && record!['meta'] && typeof record!['meta'] === 'object'
      ? (record!['meta'] as ApiMetaPayload)
      : null;

    return {
      status: response.status,
      ok: response.ok,
      headers: response.headers,
      body,
      data,
      error,
      meta,
      rawText,
      method: method.toUpperCase(),
      url,
    };
  }

  get<T = any>(path: string, options?: Omit<ApiRequestOptions, 'body'>): Promise<ApiResponse<T>> {
    return this.request<T>('GET', path, options);
  }

  post<T = any>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, 'body'>): Promise<ApiResponse<T>> {
    return this.request<T>('POST', path, { ...options, body });
  }

  patch<T = any>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, 'body'>): Promise<ApiResponse<T>> {
    return this.request<T>('PATCH', path, { ...options, body });
  }

  put<T = any>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, 'body'>): Promise<ApiResponse<T>> {
    return this.request<T>('PUT', path, { ...options, body });
  }

  delete<T = any>(path: string, options?: ApiRequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>('DELETE', path, options);
  }
}

export function assertApiSuccess<T>(
  res: ApiResponse<T>,
  expectedStatus?: number | number[],
): T {
  const statusList = expectedStatus === undefined
    ? null
    : Array.isArray(expectedStatus)
      ? expectedStatus
      : [expectedStatus];

  if (statusList && !statusList.includes(res.status)) {
    throw new Error(
      `Expected HTTP status [${statusList.join(', ')}] for ${res.method} ${res.url}, got ${res.status}. Body: ${res.rawText}`,
    );
  }
  if (!res.ok) {
    throw new Error(
      `Expected successful HTTP status for ${res.method} ${res.url}, got ${res.status}. Error: ${res.error ? `${res.error.code}: ${res.error.message}` : res.rawText}`,
    );
  }
  if (res.status !== 204 && res.body && typeof res.body === 'object' && 'success' in (res.body as Record<string, unknown>)) {
    const envelopeSuccess = (res.body as Record<string, unknown>)['success'];
    if (envelopeSuccess !== true) {
      throw new Error(
        `Expected envelope success=true for ${res.method} ${res.url}, got success=${String(envelopeSuccess)}. Body: ${res.rawText}`,
      );
    }
  }
  return res.data;
}

export function assertApiError(
  res: ApiResponse<any>,
  expectedStatusOrStatuses: number | number[],
  expectedCode?: string | string[],
): ApiErrorPayload {
  const bodyMsg =
    res.body && typeof res.body === 'object' && 'message' in (res.body as Record<string, unknown>)
      ? String((res.body as Record<string, unknown>)['message'] ?? '')
      : '';
  const errorMsg = res.error?.message ?? bodyMsg;
  if (/^Cannot (GET|POST|PATCH|PUT|DELETE|HEAD|OPTIONS) \//i.test(errorMsg)) {
    throw new Error(
      `Router 404 (unimplemented endpoint) for ${res.method} ${res.url}: "${errorMsg}". Refusing to pass negative assertion on missing route.`,
    );
  }
  const expectedStatuses = Array.isArray(expectedStatusOrStatuses)
    ? expectedStatusOrStatuses
    : [expectedStatusOrStatuses];
  if (!expectedStatuses.includes(res.status)) {
    throw new Error(
      `Expected error HTTP status [${expectedStatuses.join(', ')}] for ${res.method} ${res.url}, got ${res.status}. Body: ${res.rawText}`,
    );
  }
  if (res.body && typeof res.body === 'object' && 'success' in (res.body as Record<string, unknown>)) {
    const envelopeSuccess = (res.body as Record<string, unknown>)['success'];
    if (envelopeSuccess !== false) {
      throw new Error(
        `Expected envelope success=false for ${res.method} ${res.url}, got success=${String(envelopeSuccess)}. Body: ${res.rawText}`,
      );
    }
  }
  if (!res.error || !res.error.code) {
    throw new Error(
      `Expected structured error payload for ${res.method} ${res.url} (status ${res.status}), got: ${res.rawText}`,
    );
  }
  if (expectedCode !== undefined) {
    const expectedCodes = Array.isArray(expectedCode) ? expectedCode : [expectedCode];
    if (!expectedCodes.includes(res.error.code)) {
      throw new Error(
        `Expected error code [${expectedCodes.join(', ')}] for ${res.method} ${res.url}, got "${res.error.code}" (${res.error.message}). Body: ${res.rawText}`,
      );
    }
  }
  return res.error;
}
