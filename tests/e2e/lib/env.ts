export const API_BASE_URL = (process.env.E2E_API_BASE_URL ?? 'http://127.0.0.1:4000').replace(/\/+$/, '');
export const WEB_BASE_URL = (process.env.E2E_WEB_BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
function requireE2ESeedPassword(): string {
  const value = process.env.E2E_SEED_PASSWORD;
  if (!value) {
    throw new Error('E2E_SEED_PASSWORD must be set for E2E tests');
  }
  return value;
}

export const SEED_PASSWORD = requireE2ESeedPassword();
export const CHROME_EXECUTABLE_PATH =
  process.env.E2E_CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export const DEMO_IDS = {
  companyAlpha: '11111111-1111-4111-8111-111111111111',
  companyBeta: '22222222-2222-4222-8222-222222222222',

  userAdmin: 'aaaaaaaa-0000-4000-8000-000000000001',
  userAgent: 'bbbbbbbb-0000-4000-8000-000000000002',
  userMgr: 'cccccccc-0000-4000-8000-000000000003',
  userPending: 'dddddddd-0000-4000-8000-000000000004',

  deptAlphaRoot: '11111111-000d-4000-8000-000000000101',
  deptAlphaOps: '11111111-000d-4000-8000-000000000102',
  deptAlphaFinance: '11111111-000d-4000-8000-000000000103',
  deptAlphaPudong: '11111111-000d-4000-8000-000000000104',
  deptAlphaXuhui: '11111111-000d-4000-8000-000000000105',
  deptBetaRoot: '22222222-000d-4000-8000-000000000101',

  posAlphaFinance: '11111111-0010-4000-8000-000000000003',
  posAlphaStoreMgr: '11111111-0010-4000-8000-000000000004',

  cityShanghai: '11111111-0001-4000-8000-000000000001',
  cityHangzhou: '11111111-0001-4000-8000-000000000002',
  cityShenzhen: '22222222-0001-4000-8000-000000000001',

  storePudong: '11111111-0002-4000-8000-000000000001',
  storeXuhui: '11111111-0002-4000-8000-000000000002',
  storeNanshan: '22222222-0002-4000-8000-000000000001',

  groupPudongA: '11111111-0003-4000-8000-000000000001',
  groupPudongB: '11111111-0003-4000-8000-000000000002',
  groupXuhuiA: '11111111-0003-4000-8000-000000000003',
  groupNanshanA: '22222222-0003-4000-8000-000000000001',

  memberAlphaAdmin: '11111111-0004-4000-8000-000000000001',
  memberAlphaAgent: '11111111-0004-4000-8000-000000000002',
  memberAlphaMgr: '11111111-0004-4000-8000-000000000003',
  memberAlphaPending: '11111111-0004-4000-8000-000000000004',
  memberBetaAdmin: '22222222-0004-4000-8000-000000000001',

  communityAlpha1: '11111111-0005-4000-8000-000000000001',
  communityAlpha2: '11111111-0005-4000-8000-000000000002',
  communityBeta1: '22222222-0005-4000-8000-000000000001',

  housingAlphaJoint: '11111111-0006-4000-8000-000000000001',
  housingAlphaWhole: '11111111-0006-4000-8000-000000000002',
  housingAlphaFocus: '11111111-0006-4000-8000-000000000003',
  housingAlphaXuhui: '11111111-0006-4000-8000-000000000004',
  housingBetaWhole: '22222222-0006-4000-8000-000000000001',

  roomAlphaJointA: '11111111-0007-4000-8000-000000000001',
  roomAlphaJointB: '11111111-0007-4000-8000-000000000002',
  roomAlphaJointC: '11111111-0007-4000-8000-000000000003',
  roomAlphaWhole1: '11111111-0007-4000-8000-000000000004',
  roomAlphaFocus1: '11111111-0007-4000-8000-000000000005',
  roomAlphaFocus2: '11111111-0007-4000-8000-000000000006',
  roomAlphaFrozen: '11111111-0007-4000-8000-000000000007',
  roomAlphaXuhuiVacant: '11111111-0007-4000-8000-000000000008',
  roomAlphaXuhuiLeased: '11111111-0007-4000-8000-000000000009',
  roomBetaWhole1: '22222222-0007-4000-8000-000000000001',
  roomBetaWhole2: '22222222-0007-4000-8000-000000000002',

  contractAlphaTenant1: '11111111-0008-4000-8000-000000000001',
  contractAlphaLandlord1: '11111111-0008-4000-8000-000000000002',
  contractAlphaPendingBefore: '11111111-0008-4000-8000-000000000003',
  contractBetaTenant1: '22222222-0008-4000-8000-000000000001',

  billAlphaPending: '11111111-0009-4000-8000-000000000001',
  billAlphaOverdue: '11111111-0009-4000-8000-000000000002',
  billAlphaSettled: '11111111-0009-4000-8000-000000000003',
  billAlphaPayable: '11111111-0009-4000-8000-000000000004',
  billBetaPending: '22222222-0009-4000-8000-000000000001',

  flowAlphaSettled: '11111111-000a-4000-8000-000000000001',
  flowAlphaPayable: '11111111-000a-4000-8000-000000000002',

  walletAlpha: '11111111-000b-4000-8000-000000000001',
  legalSubjectAlpha: '11111111-000c-4000-8000-000000000001',
  payoutAlpha1: '11111111-000d-4000-8000-000000000001',

  approvalAlpha1: '11111111-000e-4000-8000-000000000001',
  alertAlpha1: '11111111-000f-4000-8000-000000000001',
} as const;

export const EXT_IDS = {
  vendorScienerAlpha: '11111111-0010-4000-8000-000000000001',
  vendorZhifangAlpha: '11111111-0010-4000-8000-000000000002',
  vendorScienerBeta: '22222222-0010-4000-8000-000000000001',
  deviceLockA: '11111111-0011-4000-8000-000000000001',
  deviceLockB: '11111111-0011-4000-8000-000000000002',
  deviceElecA: '11111111-0011-4000-8000-000000000003',
  deviceElecWhole: '11111111-0011-4000-8000-000000000004',
  deviceColdWaterA: '11111111-0011-4000-8000-000000000005',
  deviceHotWaterA: '11111111-0011-4000-8000-000000000006',
  deviceLockBeta: '22222222-0011-4000-8000-000000000001',
  reserveH1: '11111111-0013-4000-8000-000000000001',
  reserveHBeta: '22222222-0013-4000-8000-000000000001',
  reserveC1: '11111111-0014-4000-8000-000000000001',
  patrolRule1: '11111111-0041-4000-8000-000000000001',
  patrolTask1: '11111111-0042-4000-8000-000000000001',
  verifyRec1: '11111111-0043-4000-8000-000000000001',
  hotelOrder1: '11111111-0044-4000-8000-000000000001',
} as const;

export type SeedRole = 'adminAlpha' | 'adminBeta' | 'agentAlpha' | 'managerAlpha' | 'pendingAlpha';

export interface SeedAccountConfig {
  role: SeedRole;
  account: string;
  phone: string;
  password: string;
  companyId: string;
  memberId: string;
  userId: string;
  storeId: string;
}

export const SEED_ACCOUNTS: Record<SeedRole, SeedAccountConfig> = {
  adminAlpha: {
    role: 'adminAlpha',
    account: 'admin@demo.local',
    phone: '13800000001',
    password: SEED_PASSWORD,
    companyId: DEMO_IDS.companyAlpha,
    memberId: DEMO_IDS.memberAlphaAdmin,
    userId: DEMO_IDS.userAdmin,
    storeId: DEMO_IDS.storePudong,
  },
  adminBeta: {
    role: 'adminBeta',
    account: 'admin@demo.local',
    phone: '13800000001',
    password: SEED_PASSWORD,
    companyId: DEMO_IDS.companyBeta,
    memberId: DEMO_IDS.memberBetaAdmin,
    userId: DEMO_IDS.userAdmin,
    storeId: DEMO_IDS.storeNanshan,
  },
  agentAlpha: {
    role: 'agentAlpha',
    account: 'agent@demo.local',
    phone: '13800000002',
    password: SEED_PASSWORD,
    companyId: DEMO_IDS.companyAlpha,
    memberId: DEMO_IDS.memberAlphaAgent,
    userId: DEMO_IDS.userAgent,
    storeId: DEMO_IDS.storePudong,
  },
  managerAlpha: {
    role: 'managerAlpha',
    account: 'manager@demo.local',
    phone: '13800000003',
    password: SEED_PASSWORD,
    companyId: DEMO_IDS.companyAlpha,
    memberId: DEMO_IDS.memberAlphaMgr,
    userId: DEMO_IDS.userMgr,
    storeId: DEMO_IDS.storeXuhui,
  },
  pendingAlpha: {
    role: 'pendingAlpha',
    account: 'pending@demo.local',
    phone: '13800000004',
    password: SEED_PASSWORD,
    companyId: DEMO_IDS.companyAlpha,
    memberId: DEMO_IDS.memberAlphaPending,
    userId: DEMO_IDS.userPending,
    storeId: DEMO_IDS.storePudong,
  },
};
