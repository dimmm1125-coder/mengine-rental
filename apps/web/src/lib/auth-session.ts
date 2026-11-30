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

export function getStoredTokens(): AuthSessionTokens {
  if (typeof window === 'undefined') return { accessToken: null, refreshToken: null };
  const record = window.localStorage.getItem(REFRESH_TOKEN_KEY);
  if (record?.startsWith('{')) {
    try {
      const tokens = JSON.parse(record) as AuthSessionTokens;
      if (typeof tokens.accessToken === 'string' && typeof tokens.refreshToken === 'string') {
        return tokens;
      }
    } catch {
      // 损坏的记录不提供凭据。
    }
  } else if (record) {
    // 旧客户端曾分开写两项，无法证明原始 refresh 和 access 属于同一次提交。
    // 保留已有 access 的使用期，绝不用未验证的 refresh 重发业务请求。
    return { accessToken: window.localStorage.getItem(ACCESS_TOKEN_KEY), refreshToken: null };
  }
  return { accessToken: null, refreshToken: null };
}

/** 本页当前绑定的令牌快照；跨标签页比较变化时以它为基准。 */
let boundTokens = getStoredTokens();

function tokensEqual(a: AuthSessionTokens, b: AuthSessionTokens): boolean {
  return a.accessToken === b.accessToken && a.refreshToken === b.refreshToken;
}

export function setStoredTokens(accessToken: string, refreshToken: string): void {
  if (typeof window === 'undefined') return;
  const pair = { accessToken, refreshToken };
  window.localStorage.setItem(REFRESH_TOKEN_KEY, JSON.stringify(pair));
  // 兼容直接读取 bearer 的入口。应用仅从上方一次写入的完整记录读取令牌对。
  window.localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  // 刷新令牌是同一登录会话内的令牌轮换，不递增会话代号，也不触发身份重置。
  boundTokens = pair;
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

export function getBoundTokens(): AuthSessionTokens {
  return boundTokens;
}
