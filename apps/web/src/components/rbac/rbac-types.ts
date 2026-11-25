import type {
  CoreField3BizMatrix,
  QftPermissionGroupKey,
  VisibleRangePolicyDto,
} from '@mengine/contracts';

export interface RbacDeptTreeNode {
  id: string;
  parentId: string | null;
  deptName: string;
  managerMemberId: string | null;
  managerName: string | null;
  sortOrder: number;
  activeCount: number;
  disabledCount: number;
  totalActiveRecursive: number;
  children: RbacDeptTreeNode[];
}

export interface RbacDeptTreeResponse {
  companyName: string;
  totalActiveCount: number;
  totalDisabledCount: number;
  departments: RbacDeptTreeNode[];
  flatDepartments: Array<Omit<RbacDeptTreeNode, 'children'>>;
}

export interface RbacEmployeeItem {
  id: string;
  userId: string;
  displayName: string;
  userNumber: string;
  infoCardNo: string | null;
  phoneMasked: string;
  idCardMasked: string | null;
  departmentId: string | null;
  departmentName: string | null;
  positionId: string;
  positionName: string;
  isSuperManager: boolean;
  cityId: string;
  cityName: string;
  storeId: string;
  storeName: string;
  groupId: string | null;
  groupName: string | null;
  employmentStatus: string;
  isDisabled: boolean;
  pendingAssign: boolean;
  appLoginEnabled: boolean;
  autoLockDays: number;
  lastLoginIp: string | null;
  failedLoginAttempts: number;
  lastPcLoginAt: string | null;
  lastAppLoginAt: string | null;
  visibleScopeSummary: string;
  viewHousingDataMode: number;
  updatedAt: string;
}

export interface RbacEmployeeListResponse {
  items: RbacEmployeeItem[];
  total: number;
  unassignedCount: number;
  recentAuthorized: Array<{ id: string; displayName: string; positionName: string }>;
}

export interface RbacEmployeeDetail extends RbacEmployeeItem {
  username: string;
  phone: string;
  visibleRangePolicy: VisibleRangePolicyDto | null;
  loginInfo: {
    lastLoginIp: string;
    failedLoginAttempts: number;
    lastPcLoginAt: string | null;
    lastAppLoginAt: string | null;
  };
}

export interface RbacPositionSummary {
  id: string;
  roleCode: string;
  roleName: string;
  description: string | null;
  isSuperManager: boolean;
  dataRange: 'SELF' | 'GROUP' | 'STORE' | 'CITY' | 'COMPANY';
  viewHousingDataMode: number;
  memberCount: number;
  activeMemberCount: number;
  disabledMemberCount: number;
  authCodeCount: number;
  visibleScopeSummary: string;
  updatedByName: string | null;
  updatedAt: string | null;
}

export interface RbacPositionDetail {
  id: string;
  roleCode: string;
  roleName: string;
  description: string | null;
  isSuperManager: boolean;
  dataRange: 'SELF' | 'GROUP' | 'STORE' | 'CITY' | 'COMPANY';
  viewHousingDataMode: number;
  memberCount: number;
  activeMemberCount: number;
  disabledMemberCount: number;
  authCodes: string[];
  fieldMaskingConfig: Record<string, boolean>;
  corePermissions: CoreField3BizMatrix;
  visibleScopeSummary: string;
  updatedByName: string | null;
  updatedAt: string;
  visibleRangePolicy: VisibleRangePolicyDto | null;
}

export interface RbacCatalogModule {
  authCode: string;
  name: string;
  moduleCode: string;
  operType: string;
  routePath: string;
  subModules: Array<{
    subModuleCode: string;
    subModuleName: string;
    actions: Array<{
      id: string | null;
      authCode: string;
      name: string;
      group: QftPermissionGroupKey;
      operType: 'MODULE' | 'MENU' | 'ACTION';
      isActive: boolean;
    }>;
  }>;
  children: Array<{ authCode: string; name: string }>;
}

export interface RbacPositionTemplate {
  templateCode: 'SALES' | 'FINANCE' | 'MANAGER';
  templateName: string;
  description: string;
  dataRange: 'SELF' | 'GROUP' | 'STORE' | 'CITY' | 'COMPANY';
  viewHousingDataMode: 1 | 2 | 3;
  authCodes: string[];
  corePermissions: CoreField3BizMatrix;
}

export interface RbacOrgRefs {
  cities: Array<{ id: string; cityCode: string; cityName: string }>;
  stores: Array<{ id: string; cityId: string; storeName: string; cityName: string }>;
  groups: Array<{ id: string; storeId: string; groupName: string }>;
}

export const EMPTY_VISIBLE_RANGE: VisibleRangePolicyDto = {
  viewRefineDataMode: 1,
  primaryScopeMode: 'ALL',
  canSeeCityIds: [],
  canSeeStoreIds: [],
  canSeeStoreGroupIds: [],
  canSeeOtherDepositStatus: false,
  canSeeOtherTreatCheckOut: false,
  canSeeOtherTreatBarter: false,
  canSeeOtherTreatSublease: false,
  canSeeRoomIsFreeze: false,
  otherStoreCityIds: [],
  otherStoreIds: [],
  otherStoreGroupIds: [],
  otherStoreNotRented: false,
  otherStoreOneselfDepositStatus: false,
  otherStoreOneselfAlreadyRented: false,
  otherStoreOneselfAlreadyRecv: false,
  otherStoreOtherTreatCheckOut: false,
  otherStoreOtherTreatBarter: false,
  otherStoreOtherTreatSublease: false,
  otherStoreRoomIsFreeze: false,
};

export function formatCnDate(iso?: string | null): string {
  if (!iso) return '-';
  return iso.slice(0, 10);
}

export function formatCnDateTime(iso?: string | null): string {
  if (!iso) return '-';
  return iso.replace('T', ' ').slice(0, 19);
}
