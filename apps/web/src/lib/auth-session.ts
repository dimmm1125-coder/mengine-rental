export const AUTH_SESSION_STORAGE_KEY = 'mengine_auth_session_v2';
const ACCESS_TOKEN_KEY = 'mengine_access_token';
const REFRESH_TOKEN_KEY = 'mengine_refresh_token';
/** 旧版键值只保留非凭据占位符，供冻结 E2E 登录态检测使用，绝不向旧标签页暴露真实 JWT 或刷新令牌。 */
const LEGACY_SESSION_MARKER = 'session-v2-isolated';

export interface AuthSessionTokens {
  accessToken: string | null;
  refreshToken: string | null;
}

interface StoredAuthSessionState extends AuthSessionTokens {
  sessionId: string | null;
}

export type AuthSessionChangeSource = 'local' | 'external' | 'logout';

export interface AuthSessionChange {
  source: AuthSessionChangeSource;
  epoch: number;
  tokens: AuthSessionTokens;
}

function generateSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sid-${Date.now()}-${Math.random().toString(16).slice(2, 14)}`;
}

function toPublicTokens(state: StoredAuthSessionState): AuthSessionTokens {
  return { accessToken: state.accessToken, refreshToken: state.refreshToken };
}

function readStoredSessionState(): StoredAuthSessionState {
  if (typeof window === 'undefined') {
    return { accessToken: null, refreshToken: null, sessionId: null };
  }
  const isolated = window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
  if (isolated !== null) {
    if (isolated.startsWith('{')) {
      try {
        const parsed = JSON.parse(isolated) as {
          accessToken?: unknown;
          refreshToken?: unknown;
          sessionId?: unknown;
        };
        if (typeof parsed.accessToken === 'string' && typeof parsed.refreshToken === 'string') {
          return {
            accessToken: parsed.accessToken,
            refreshToken: parsed.refreshToken,
            sessionId: typeof parsed.sessionId === 'string' && parsed.sessionId ? parsed.sessionId : null,
          };
        }
      } catch {
        // 损坏的新版记录不提供凭据，也不回退读取旧键。
      }
    }
    return { accessToken: null, refreshToken: null, sessionId: null };
  }

  const legacyAccess = window.localStorage.getItem(ACCESS_TOKEN_KEY);
  const legacyRefresh = window.localStorage.getItem(REFRESH_TOKEN_KEY);
  if (legacyRefresh === LEGACY_SESSION_MARKER || legacyAccess === LEGACY_SESSION_MARKER) {
    return { accessToken: null, refreshToken: null, sessionId: null };
  }
  if (legacyAccess) {
    // 旧客户端曾分开写两项，无法证明旧版 refresh 与 access 属于同一次提交。
    // 仅保留已有 access 的使用期，绝不读取或信任旧键中的 refresh。
    return {
      accessToken: legacyAccess,
      refreshToken: null,
      sessionId: null,
    };
  }
  return { accessToken: null, refreshToken: null, sessionId: null };
}

export function getStoredTokens(): AuthSessionTokens {
  return toPublicTokens(readStoredSessionState());
}

/** 本页当前绑定的令牌快照；跨标签页比较变化时以它为基准，保持引用稳定以便识别同会话刷新。 */
let boundSession: StoredAuthSessionState = readStoredSessionState();
let boundTokens: AuthSessionTokens = toPublicTokens(boundSession);

function setBoundState(nextState: StoredAuthSessionState): void {
  boundSession = nextState;
  boundTokens = toPublicTokens(nextState);
}

function sessionStateEqual(a: StoredAuthSessionState, b: StoredAuthSessionState): boolean {
  return a.accessToken === b.accessToken && a.refreshToken === b.refreshToken && a.sessionId === b.sessionId;
}

export function getBoundSessionId(): string | null {
  return boundSession.sessionId;
}

function writeSessionState(accessToken: string, refreshToken: string, sessionId: string | null): void {
  if (typeof window === 'undefined') return;
  const nextState: StoredAuthSessionState = { accessToken, refreshToken, sessionId };
  window.localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(nextState));
  // 旧版键仅写入非凭据占位符，使旧版标签页无法读取真实 bearer / refresh，也无法通过删除旧键破坏新会话。
  window.localStorage.setItem(ACCESS_TOKEN_KEY, LEGACY_SESSION_MARKER);
  window.localStorage.setItem(REFRESH_TOKEN_KEY, LEGACY_SESSION_MARKER);
  setBoundState(nextState);
}

export function setStoredTokens(accessToken: string, refreshToken: string): void {
  // 刷新令牌是同一登录会话内的令牌轮换，保留同一 sessionId，不递增会话代号，也不触发身份重置。
  writeSessionState(accessToken, refreshToken, boundSession.sessionId);
}

export function clearStoredTokens(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
  window.localStorage.removeItem(ACCESS_TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_TOKEN_KEY);
  setBoundState({ accessToken: null, refreshToken: null, sessionId: null });
}

/**
 * 登录会话代号：登录 / 切企 / 登出 / 其他标签页换会话时同步递增，仅本页发起的普通令牌刷新不递增。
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

/** storage 事件到达前也要挡住旧请求，不能用其他标签页的新凭据继续操作。 */
export function isStoredAuthSessionCurrent(): boolean {
  return sessionStateEqual(readStoredSessionState(), boundSession);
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
  const change: AuthSessionChange = {
    source,
    epoch: authSessionEpoch,
    tokens: getStoredTokens(),
  };
  for (const listener of authSessionListeners) listener(change);
}

/** 另一标签页的任意令牌变化均作废本页身份，并触发重新读取 /auth/me。 */
export function adoptExternalTokenChange(): void {
  const next = readStoredSessionState();
  if (sessionStateEqual(next, boundSession)) return;
  setBoundState(next);
  authSessionEpoch += 1;
  notifyAuthSessionChange('external');
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (
      event.key !== null &&
      event.key !== AUTH_SESSION_STORAGE_KEY &&
      event.key !== ACCESS_TOKEN_KEY &&
      event.key !== REFRESH_TOKEN_KEY
    ) {
      return;
    }
    adoptExternalTokenChange();
  });
}

/** 登录或切企成功后原子提交新令牌：先递增会话代号，再生成新 sessionId 并写入隔离存储键。 */
export function startAuthSession(accessToken: string, refreshToken: string): void {
  authSessionEpoch += 1;
  writeSessionState(accessToken, refreshToken, generateSessionId());
  notifyAuthSessionChange('local');
}

/** 登出 / 登录失效：递增会话代号并清空令牌，旧请求全部失效。 */
export function clearAuthSession(): void {
  authSessionEpoch += 1;
  clearStoredTokens();
  notifyAuthSessionChange('logout');
}

export function getBoundTokens(): AuthSessionTokens {
  return boundTokens;
}
