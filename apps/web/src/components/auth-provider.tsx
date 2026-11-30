'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import type { VisibleRangePolicyDto, WorkContextDto } from '@mengine/contracts';
import { apiRequest, clearAuthSession, getStoredTokens, startAuthSession } from '@/lib/api';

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
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  const loadMe = useCallback(async () => {
    const { accessToken } = getStoredTokens();
    if (!accessToken) {
      setProfile(null);
      setLoading(false);
      return;
    }
    try {
      const res = await apiRequest<SessionProfile>('/api/v1/auth/me');
      setProfile(res.data);
    } catch {
      clearAuthSession();
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * 登录 / 切企时先用新令牌读回身份，确认成功后再一次性提交令牌与 profile。
   *
   * 绝不能先写 B 企业的令牌、再等 `/auth/me` 返回：这段窗口里 localStorage
   * 已是 B 的凭据，页面 profile 仍是 A，保存请求的身份核对会误判为 A 而
   * 放行，实际却用 B 的凭据写入。原子提交让「身份」与「凭据」始终同一会话。
   */
  const applyTokensWithProfile = useCallback(
    async (tokens: { accessToken: string; refreshToken: string }) => {
      const res = await apiRequest<SessionProfile>('/api/v1/auth/me', {
        accessToken: tokens.accessToken,
      });
      startAuthSession(tokens.accessToken, tokens.refreshToken);
      setProfile(res.data);
      setLoading(false);
      queryClient.clear();
    },
    [queryClient],
  );

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  const login = async (account: string, password: string, companyId?: string | null) => {
    const res = await apiRequest<{
      tokens: { accessToken: string; refreshToken: string };
    }>('/api/v1/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: { account, password, companyId: companyId ?? null, terminalMode: 'PC' },
    });
    // 先用新令牌读回身份，再原子提交令牌与 profile（见 applyTokensWithProfile）。
    await applyTokensWithProfile(res.data.tokens);
  };

  const switchCompany = async (companyId: string) => {
    const res = await apiRequest<{ accessToken: string; refreshToken: string }>('/api/v1/auth/switch-company', {
      method: 'POST',
      body: { companyId },
    });
    // 新令牌只用于读身份；身份返回成功前 localStorage 仍是旧会话，
    // 在途保存看到的身份与凭据仍一致，不会被误放行。
    await applyTokensWithProfile(res.data);
  };

  const logout = async () => {
    try {
      await apiRequest('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // ignore session already expired
    }
    clearAuthSession();
    setProfile(null);
    queryClient.clear();
  };

  const hasPermission = (authCode: string) => {
    if (!profile) return false;
    return profile.isSuperManager || profile.authCodes.includes(authCode);
  };

  return (
    <AuthContext.Provider value={{ profile, loading, login, switchCompany, logout, refreshProfile: loadMe, hasPermission }}>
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
