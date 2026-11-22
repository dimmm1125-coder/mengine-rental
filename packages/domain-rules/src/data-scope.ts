import type { VisibleRangePolicyDto } from '@mengine/contracts';
import { AUTH_CODES } from '@mengine/contracts';
import { toMoneyStr } from './money';
import { maskPersonName, maskPhone } from './crypto';

export interface MemberScopeContext {
  memberId: string;
  storeId: string;
  groupId: string | null;
  cityStoreIds?: string[];
  isSuperManager: boolean;
  dataRange: 'SELF' | 'GROUP' | 'STORE' | 'CITY' | 'COMPANY';
  visibleRangePolicy: VisibleRangePolicyDto;
  fieldMaskingConfig: Record<string, boolean>;
  authCodes: string[];
}

export function buildRoomDataScopeWhere(ctx: MemberScopeContext): Record<string, unknown> {
  const baseFilter = { deletedAt: null };
  if (ctx.isSuperManager || ctx.dataRange === 'COMPANY') {
    return baseFilter;
  }

  const p = ctx.visibleRangePolicy;
  const orBranches: Record<string, unknown>[] = [
    // Always see rooms directly assigned as salesman or butler
    { salesmanMemberId: ctx.memberId },
    { butlerMemberId: ctx.memberId },
  ];

  // Branch 2: Same group / same store / same city
  if (ctx.dataRange === 'GROUP' || ctx.dataRange === 'STORE' || ctx.dataRange === 'CITY') {
    const scopeAndConditions: Record<string, unknown>[] = [];
    if (ctx.dataRange === 'GROUP') {
      const allowedGroups = Array.from(
        new Set([...(ctx.groupId ? [ctx.groupId] : []), ...p.canSeeStoreGroupIds]),
      );
      if (allowedGroups.length > 0) {
        scopeAndConditions.push({ storeId: ctx.storeId, groupId: { in: allowedGroups } });
      } else {
        scopeAndConditions.push({ storeId: ctx.storeId, salesmanMemberId: ctx.memberId });
      }
    } else if (ctx.dataRange === 'STORE') {
      scopeAndConditions.push({ storeId: ctx.storeId });
    } else if (ctx.dataRange === 'CITY') {
      if (ctx.cityStoreIds && ctx.cityStoreIds.length > 0) {
        scopeAndConditions.push({ storeId: { in: ctx.cityStoreIds } });
      } else {
        scopeAndConditions.push({ storeId: ctx.storeId });
      }
    }

    if (!p.canSeeOtherDepositStatus) {
      scopeAndConditions.push({ leaseState: { not: 'RESERVED' } });
    }
    if (!p.canSeeOtherTreatCheckOut) {
      scopeAndConditions.push({ treatCheckOut: false });
    }
    if (!p.canSeeOtherTreatBarter) {
      scopeAndConditions.push({ treatBarter: false });
    }
    if (!p.canSeeOtherTreatSublease) {
      scopeAndConditions.push({ treatSublease: false });
    }
    if (!p.canSeeRoomIsFreeze) {
      scopeAndConditions.push({ isFrozen: false });
    }

    orBranches.push({ AND: scopeAndConditions });
  }

  // Branch 3: Cross-store room visibility matrix (8 booleans + group whitelist)
  const crossSubConditions: Record<string, unknown>[] = [];
  if (p.otherStoreNotRented) {
    crossSubConditions.push({ leaseState: 'VACANT', isFrozen: false });
  }
  if (p.otherStoreOneselfDepositStatus) {
    crossSubConditions.push({ leaseState: 'RESERVED', salesmanMemberId: ctx.memberId });
  }
  if (p.otherStoreOneselfAlreadyRented) {
    crossSubConditions.push({ leaseState: 'LEASED', salesmanMemberId: ctx.memberId });
  }
  if (p.otherStoreOneselfAlreadyRecv) {
    crossSubConditions.push({ housing: { salesmanMemberId: ctx.memberId } });
  }
  if (p.otherStoreOtherTreatCheckOut) {
    crossSubConditions.push({ treatCheckOut: true });
  }
  if (p.otherStoreOtherTreatBarter) {
    crossSubConditions.push({ treatBarter: true });
  }
  if (p.otherStoreOtherTreatSublease) {
    crossSubConditions.push({ treatSublease: true });
  }
  if (p.otherStoreRoomIsFreeze) {
    crossSubConditions.push({ isFrozen: true });
  }

  if (crossSubConditions.length > 0) {
    const crossBranch: Record<string, unknown> = {
      storeId: { not: ctx.storeId },
      OR: crossSubConditions,
    };
    if (p.otherStoreGroupIds.length > 0) {
      crossBranch.groupId = { in: p.otherStoreGroupIds };
    }
    orBranches.push(crossBranch);
  }

  return {
    AND: [baseFilter, { OR: orBranches }],
  };
}

export interface RoomActionInput {
  leaseState: 'VACANT' | 'RESERVED' | 'LEASED' | 'EXPIRED';
  isFrozen: boolean;
}

export function evaluateRoomAvailableActions(room: RoomActionInput, authCodes: string[], isSuper: boolean): string[] {
  const has = (code: string) => isSuper || authCodes.includes(code);
  const actions: string[] = [];

  if (room.leaseState === 'VACANT' && !room.isFrozen) {
    if (has(AUTH_CODES.CONTRACT_TREATY_CREATE)) actions.push('register_tenant');
    if (has(AUTH_CODES.LEASE_ROOM_REGISTER_DEPOSIT)) actions.push('register_deposit');
  } else if (room.leaseState === 'RESERVED' && !room.isFrozen) {
    if (has(AUTH_CODES.CONTRACT_TREATY_CREATE)) actions.push('register_tenant');
    if (has(AUTH_CODES.LEASE_ROOM_REGISTER_DEPOSIT)) actions.push('refund_deposit');
  } else if (room.leaseState === 'LEASED' || room.leaseState === 'EXPIRED') {
    if (has(AUTH_CODES.FINANCE_BILL_VIEW)) actions.push('tenant_bill');
    if (has(AUTH_CODES.CONTRACT_TREATY_SIGN)) actions.push('e_contract');
    if (has(AUTH_CODES.CONTRACT_TREATY_CHECKOUT)) actions.push('checkout', 'transfer', 'exchange');
    if (has(AUTH_CODES.CONTRACT_TREATY_CREATE)) actions.push('renew', 'extend');
    if (has(AUTH_CODES.FINANCE_BILL_CREATE)) actions.push('cash_coupon', 'add_arrears');
  }

  if (has(AUTH_CODES.LEASE_HOUSING_VIEW)) {
    actions.push('delivery_assets');
  }
  if (has(AUTH_CODES.LEASE_HOUSING_WRITE)) {
    actions.push('edit_room');
  }
  if (has(AUTH_CODES.WORKORDER_REPAIR_MANAGE)) {
    actions.push('repair', 'clean');
  }
  if (has(AUTH_CODES.LEASE_ROOM_STATE_CHANGE)) {
    actions.push('dirty_room', 'config_room', 'freeze_room');
  }
  if (has(AUTH_CODES.FINANCE_BILL_CREATE)) {
    actions.push('quick_bill');
  }

  return Array.from(new Set(actions));
}

export interface RawRoomProjectionInput {
  id: string;
  housingId: string;
  storeId: string;
  groupId?: string | null;
  businessType: 'CENTRALIZED' | 'WHOLE' | 'JOINT';
  houseCode: string;
  roomNumber: string;
  leaseState: 'VACANT' | 'RESERVED' | 'LEASED' | 'EXPIRED';
  isDirty: boolean;
  isConfiguring: boolean;
  isFrozen: boolean;
  treatCheckOut: boolean;
  treatSublease: boolean;
  treatBarter: boolean;
  pricingAmount: { toString(): string };
  lowPriceAmount: { toString(): string } | null;
  ownerFloorPrice: { toString(): string } | null;
  vacantDays: number;
  version: number;
  activeTenantName?: string | null;
  activeTenantPhoneMasked?: string | null;
}

export function evaluateFieldPermissions(ctx: MemberScopeContext): Record<string, boolean> {
  const cfg = ctx.fieldMaskingConfig || {};
  const allow = (key: string, defaultIfSuper = true) =>
    ctx.isSuperManager ? defaultIfSuper : cfg[key] === true;

  return {
    viewHouseJoePrice: allow('viewHouseJoePrice'),
    viewTenantsPhone: allow('viewTenantsPhone'),
    viewTenantsName: allow('viewTenantsName'),
    viewIdCard: allow('viewIdCard'),
    viewLeasePrice: allow('viewLeasePrice'),
    viewTenantsDepositMoney: allow('viewTenantsDepositMoney'),
    viewHouseDepositMoney: allow('viewHouseDepositMoney'),
  };
}

export function projectRoomWithFieldMasking(room: RawRoomProjectionInput, ctx: MemberScopeContext) {
  const fp = evaluateFieldPermissions(ctx);
  return {
    id: room.id,
    housingId: room.housingId,
    storeId: room.storeId,
    groupId: room.groupId ?? null,
    businessType: room.businessType,
    houseCode: room.houseCode,
    roomNumber: room.roomNumber,
    leaseState: room.leaseState,
    isDirty: room.isDirty,
    isConfiguring: room.isConfiguring,
    isFrozen: room.isFrozen,
    treatCheckOut: room.treatCheckOut,
    treatSublease: room.treatSublease,
    treatBarter: room.treatBarter,
    pricingAmount: toMoneyStr(room.pricingAmount),
    lowPriceAmount: room.lowPriceAmount ? toMoneyStr(room.lowPriceAmount) : null,
    // Physically stripped on server when unauthorized
    ownerFloorPrice: fp.viewHouseJoePrice && room.ownerFloorPrice ? toMoneyStr(room.ownerFloorPrice) : null,
    activeTenantNameMasked: room.activeTenantName
      ? fp.viewTenantsName
        ? room.activeTenantName
        : maskPersonName(room.activeTenantName)
      : null,
    activeTenantPhoneMasked: room.activeTenantPhoneMasked
      ? fp.viewTenantsPhone
        ? room.activeTenantPhoneMasked
        : maskPhone(room.activeTenantPhoneMasked)
      : null,
    vacantDays: room.vacantDays,
    availableActions: evaluateRoomAvailableActions(room, ctx.authCodes, ctx.isSuperManager),
    _fieldPermissions: fp,
    version: room.version,
  };
}
