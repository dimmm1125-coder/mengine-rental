'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import type { VisibleRangePolicyDto, WorkContextDto } from '@mengine/contracts';
import {
  apiRequest,
  clearAuthSession,
  getAuthSessionEpoch,
  getStoredTokens,
  startAuthSession,
  subscribeAuthSessionChange,
} from '@/lib/api';

export interface CompanyChoice {
  companyId: string;
  companyCode: string;
  companyName: string;
  memberId: string;
}

export interface SessionProfile {
  userId: string;
  memberId: string;
  companyId: string;
  displayName: string;
  phoneMasked: string;
  storeId: string;
  workContext: WorkContextDto;
  groupId: string | null;
  positionId: string;
  isSuperManager: boolean;
  dataRange: 'SELF' | 'GROUP' | 'STORE' | 'CITY' | 'COMPANY';
  authCodes: string[];
  fieldMaskingConfig: Record<string, boolean>;
  visibleRangePolicy: VisibleRangePolicyDto;
  availableCompanies: CompanyChoice[];
}

interface AuthContextValue {
  profile: SessionProfile | null;
  /** 当前 profile 对应的登录会话代号；与全局代号不一致时身份已过期。 */
  sessionEpoch: number;
  loading: boolean;
  login: (account: string, password: string, companyId?: string | null) => Promise<void>;
  switchCompany: (companyId: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  hasPermission: (authCode: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function AuthStateProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<SessionProfile | null>(null);
  const [sessionEpoch, setSessionEpoch] = useState(() => getAuthSessionEpoch());
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();
  /**
   * 鉴权请求代号：登录 / 切企 / 刷新身份 / 其他标签页换令牌都会递增。
   * 晚到的 /auth/me 响应只能写回自己那一代请求，不能覆盖新会话。
   */
  const authRequestRef = useRef(0);
  const beginAuthRequest = useCallback(() => {
    authRequestRef.current += 1;
    return authRequestRef.current;
  }, []);
  const isOwnAuthRequest = useCallback(
    (requestId: number, epoch: number) =>
      authRequestRef.current === requestId && getAuthSessionEpoch() === epoch,
    [],
  );

  const loadMe = useCallback(async () => {
    const requestId = beginAuthRequest();
    const epoch = getAuthSessionEpoch();
    const { accessToken } = getStoredTokens();
    if (!accessToken) {
      if (isOwnAuthRequest(requestId, epoch)) {
        setProfile(null);
        setSessionEpoch(epoch);
        setLoading(false);
      }
      return;
    }
    try {
      const res = await apiRequest<SessionProfile>('/api/v1/auth/me');
      if (!isOwnAuthRequest(requestId, epoch)) return;
      setProfile(res.data);
      setSessionEpoch(epoch);
    } catch {
      // 晚到的失败不能清掉已经提交的新会话；只有仍属于本代请求才清空。
      if (!isOwnAuthRequest(requestId, epoch)) return;
      clearAuthSession();
      setProfile(null);
      setSessionEpoch(getAuthSessionEpoch());
    } finally {
      if (authRequestRef.current === requestId) setLoading(false);
    }
  }, [beginAuthRequest, isOwnAuthRequest]);

  /**
   * 登录 / 切企时先用新令牌读回身份，确认成功后再一次性提交令牌与 profile。
   *
   * 绝不能先写 B 企业的令牌、再等 `/auth/me` 返回：这段窗口里 localStorage
   * 已是 B 的凭据，页面 profile 仍是 A，保存请求的身份核对会误判为 A 而
   * 放行，实际却用 B 的凭据写入。原子提交让「身份」与「凭据」始终同一会话。
   *
   * 返回值 `false` 表示读身份期间已经被更新的登录 / 切企 / 跨标签页令牌变化
   * 取代，本次响应必须丢弃。
   */
  const applyTokensWithProfile = useCallback(
    async (
      tokens: { accessToken: string; refreshToken: string },
      requestId: number,
    ): Promise<boolean> => {
      const epoch = getAuthSessionEpoch();
      const res = await apiRequest<SessionProfile>('/api/v1/auth/me', {
        accessToken: tokens.accessToken,
      });
      if (!isOwnAuthRequest(requestId, epoch)) return false;
      startAuthSession(tokens.accessToken, tokens.refreshToken);
      setProfile(res.data);
      setSessionEpoch(getAuthSessionEpoch());
      setLoading(false);
      queryClient.clear();
      return true;
    },
    [isOwnAuthRequest, queryClient],
  );

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  // 其他标签页登录 / 切企 / 登出后，localStorage 令牌变化：立即作废旧身份，
  // 清空查询缓存与页面草稿，再按新令牌读取身份。旧页不能继续用 B 的凭据。
  useEffect(() => {
    return subscribeAuthSessionChange((change) => {
      if (change.source === 'logout') {
        beginAuthRequest();
        queryClient.clear();
        setProfile(null);
        setSessionEpoch(change.epoch);
        setLoading(false);
        return;
      }
      if (change.source !== 'external') return;
      beginAuthRequest();
      queryClient.clear();
      setProfile(null);
      setSessionEpoch(change.epoch);
      if (!change.tokens.accessToken) {
        setLoading(false);
        return;
      }
      setLoading(true);
      void loadMe();
    });
  }, [beginAuthRequest, loadMe, queryClient]);

  const login = async (account: string, password: string, companyId?: string | null) => {
    const requestId = beginAuthRequest();
    const res = await apiRequest<{
      tokens: { accessToken: string; refreshToken: string };
    }>('/api/v1/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: { account, password, companyId: companyId ?? null, terminalMode: 'PC' },
    });
    // 先用新令牌读回身份，再原子提交令牌与 profile（见 applyTokensWithProfile）。
    await applyTokensWithProfile(res.data.tokens, requestId);
  };

  const switchCompany = async (companyId: string) => {
    const requestId = beginAuthRequest();
    const epochBefore = getAuthSessionEpoch();
    let tokens: { accessToken: string; refreshToken: string };
    try {
      const res = await apiRequest<{ accessToken: string; refreshToken: string }>(
        '/api/v1/auth/switch-company',
        {
          method: 'POST',
          body: { companyId },
        },
      );
      tokens = res.data;
    } catch (error) {
      // 切企请求本身失败：没有新令牌可提交，仍保持旧会话（若期间没有被新会话取代）。
      throw error;
    }
    try {
      await applyTokensWithProfile(tokens, requestId);
    } catch (error) {
      if (!isOwnAuthRequest(requestId, epochBefore)) throw error;
      // 服务端已经受理 switch-company 并轮换了令牌；随后 B 的 /auth/me 失败时，
      // 绝不能继续显示 A 却留着已失效的 A 令牌，也不能清掉已提交的 B 令牌。
      // 提交 B 令牌、清空 profile 与缓存，由用户重新登录或下一轮 refreshProfile 恢复。
      startAuthSession(tokens.accessToken, tokens.refreshToken);
      setProfile(null);
      setSessionEpoch(getAuthSessionEpoch());
      setLoading(false);
      queryClient.clear();
      throw error;
    }
  };

  const logout = async () => {
    const requestId = beginAuthRequest();
    const epoch = getAuthSessionEpoch();
    try {
      await apiRequest('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // ignore session already expired
    }
    if (!isOwnAuthRequest(requestId, epoch)) return;
    clearAuthSession();
    setProfile(null);
    setSessionEpoch(getAuthSessionEpoch());
    queryClient.clear();
  };

  const hasPermission = (authCode: string) => {
    if (!profile) return false;
    return profile.isSuperManager || profile.authCodes.includes(authCode);
  };

  return (
    <AuthContext.Provider
      value={{
        profile,
        sessionEpoch,
        loading,
        login,
        switchCompany,
        logout,
        refreshProfile: loadMe,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 10_000,
            retry: 1,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthStateProvider>{children}</AuthStateProvider>
    </QueryClientProvider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
