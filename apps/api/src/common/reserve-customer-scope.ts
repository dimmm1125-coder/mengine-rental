import type { Prisma } from '@mengine/database';
import { resolveAllowedGroupIds } from './data-scope.helper';
import { isUnrestrictedScope, resolveAllowedStoreIds, workStoreWhere } from './work-context';
import type { TenantContext } from './tenant.context';

/** 储备客源门店 / 分组 / 私客可见范围条件；列表、编辑、签约预检共用同一口径。 */
export function buildReserveCustomerScopeConditions(tenant: TenantContext): Prisma.ReserveCustomerWhereInput {
  if (isUnrestrictedScope(tenant)) return { deletedAt: null };
  const allowedStores = tenant.primaryVisibleStoreIds ?? resolveAllowedStoreIds(tenant)!;
  const storeFilter: Prisma.StringFilter<'ReserveCustomer'> =
    allowedStores.length === 1 ? { equals: allowedStores[0] } : { in: allowedStores };
  const visibleGroups = tenant.primaryVisibleStoreIds ? tenant.visibleRangePolicy.canSeeStoreGroupIds : [];
  const storeScope =
    visibleGroups.length > 0
      ? { OR: [{ storeId: storeFilter }, { groupId: { in: visibleGroups } }] }
      : { storeId: storeFilter };
  const selfOr: Prisma.ReserveCustomerWhereInput[] = [
    { publicOrPrivate: 2 },
    { salesmanMemberId: tenant.memberId },
    { followerMemberId: tenant.memberId },
  ];
  if (tenant.dataRange === 'SELF') {
    return { deletedAt: null, AND: [storeScope, { OR: selfOr }] };
  }
  if (tenant.dataRange === 'GROUP') {
    const allowedGroups = resolveAllowedGroupIds(tenant);
    return {
      deletedAt: null,
      AND: [storeScope, { OR: [...(allowedGroups.length > 0 ? [{ groupId: { in: allowedGroups } }] : []), ...selfOr] }],
    };
  }
  if (tenant.visibleRangePolicy?.primaryScopeMode === 'SELF_RELATED') {
    return { deletedAt: null, AND: [storeScope, { OR: selfOr }] };
  }
  return { deletedAt: null, ...storeScope };
}

export function buildReserveCustomerScopeWhere(tenant: TenantContext): Prisma.ReserveCustomerWhereInput {
  return { AND: [workStoreWhere(tenant), buildReserveCustomerScopeConditions(tenant)] };
}