import { ApiClient, assertApiSuccess } from './api-client.js';
import { SEED_ACCOUNTS, SEED_PASSWORD, type SeedRole } from './env.js';

export interface LoginTokensPayload {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  activeCompanyId: string;
}

export interface AvailableCompanyInfo {
  companyId: string;
  companyCode: string;
  companyName: string;
  memberId: string;
}

export interface AuthMePayload {
  userId: string;
  memberId: string;
  companyId: string;
  displayName: string;
  phoneMasked: string;
  storeId: string | null;
  groupId: string | null;
  positionId: string | null;
  isSuperManager: boolean;
  dataRange: string;
  authCodes: string[];
  fieldMaskingConfig: Record<string, boolean>;
  visibleRangePolicy: Record<string, unknown>;
  availableCompanies: AvailableCompanyInfo[];
  [key: string]: unknown;
}

export interface AuthSession {
  role?: SeedRole;
  account: string;
  companyId: string;
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  availableCompanies: AvailableCompanyInfo[];
  me: AuthMePayload;
}

/**
 * Performs a real `POST /api/v1/auth/login` creating an independent RefreshSession
 * so concurrent multi-tenant or multi-role clients never invalidate each other.
 */
export async function loginAs(
  account: string,
  companyId?: string | null,
  password: string = SEED_PASSWORD,
): Promise<AuthSession> {
  const anon = new ApiClient();
  const loginRes = await anon.post<{
    tokens: LoginTokensPayload;
    availableCompanies: AvailableCompanyInfo[];
  }>('/api/v1/auth/login', {
    account,
    password,
    companyId: companyId ?? null,
    terminalMode: 'PC',
  });
  const loginData = assertApiSuccess(loginRes, [200, 201]);
  const { tokens, availableCompanies } = loginData;

  const authed = new ApiClient({ token: tokens.accessToken });
  const meRes = await authed.get<AuthMePayload>('/api/v1/auth/me');
  const me = assertApiSuccess(meRes, 200);

  return {
    account,
    companyId: tokens.activeCompanyId,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresInSeconds: tokens.expiresInSeconds,
    availableCompanies,
    me,
  };
}

export async function loginRole(role: SeedRole): Promise<AuthSession> {
  const cfg = SEED_ACCOUNTS[role];
  const session = await loginAs(cfg.account, cfg.companyId, cfg.password);
  return {
    ...session,
    role,
  };
}

export const getSession = loginRole;

export async function clientFor(role: SeedRole): Promise<{ client: ApiClient; session: AuthSession }> {
  const session = await loginRole(role);
  return {
    client: new ApiClient({ token: session.accessToken }),
    session,
  };
}

export const createClientFor = clientFor;
