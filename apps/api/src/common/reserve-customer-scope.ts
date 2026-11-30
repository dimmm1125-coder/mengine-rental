import type { Prisma } from '@mengine/database';
import { resolveAllowedGroupIds } from './data-scope.helper';
import { isUnrestrictedScope, resolveAllowedStoreIds, workStoresInContext, workStoreWhere } from './work-context';
import type { TenantContext } from './tenant.context';

function buildActiveGroupScopeConditions(
  pairs: ReadonlyArray<{ storeId: string; groupId: string }>,
): Prisma.ReserveCustomerWhereInput[] {
  if (pairs.length === 0) return [];
  const byStore = new Map<string, Set<string>>();
  for (const { storeId, groupId } of pairs) {
    let set = byStore.get(storeId);
    if (!set) {
      set = new Set<string>();
      byStore.set(storeId, set);
    }
    set.add(groupId);
  }
  const conditions: Prisma.ReserveCustomerWhereInput[] = [];
  for (const [storeId, groupSet] of byStore) {
    const groupIds = Array.from(groupSet);
    conditions.push({
      storeId,
      groupId: groupIds.length === 1 ? groupIds[0] : { in: groupIds },
      group: { is: { storeId, deletedAt: null, store: { is: { deletedAt: null } } } },
    });
  }
  return conditions;
}

function buildFallbackGroupScopeConditions(
  tenant: TenantContext,
  groupIds: readonly string[],
): Prisma.ReserveCustomerWhereInput[] {
  if (groupIds.length === 0) return [];
  const uniqueGroupIds = Array.from(new Set(groupIds));
  const groupFilter = uniqueGroupIds.length === 1 ? uniqueGroupIds[0] : { in: uniqueGroupIds };
  if (tenant.workContextOptions) {
    return workStoresInContext(tenant.workContextOptions).map((store) => ({
      storeId: store.id,
      groupId: groupFilter,
      group: { is: { storeId: store.id, deletedAt: null, store: { is: { deletedAt: null } } } },
    }));
  }
  return [{ groupId: groupFilter, group: { is: { deletedAt: null, store: { is: { deletedAt: null } } } } }];
}

/** 储备客源门店 / 分组 / 私客可见范围条件；列表、编辑、签约预检共用同一口径。 */
export function buildReserveCustomerScopeConditions(tenant: TenantContext): Prisma.ReserveCustomerWhereInput {
  if (isUnrestrictedScope(tenant)) return { deletedAt: null };
  const allowedStores = tenant.primaryVisibleStoreIds ?? resolveAllowedStoreIds(tenant)!;
  const storeFilter: Prisma.StringFilter<'ReserveCustomer'> =
    allowedStores.length === 1 ? { equals: allowedStores[0] } : { in: allowedStores };
  const visibleGroupConditions = !tenant.primaryVisibleStoreIds
    ? []
    : tenant.visibleStoreGroups !== undefined
      ? buildActiveGroupScopeConditions(tenant.visibleStoreGroups)
      : buildFallbackGroupScopeConditions(tenant, tenant.visibleRangePolicy.canSeeStoreGroupIds);
  const storeScope =
    visibleGroupConditions.length > 0
      ? { OR: [{ storeId: storeFilter }, ...visibleGroupConditions] }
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
    const allowedGroupConditions =
      tenant.visibleStoreGroups !== undefined
        ? buildActiveGroupScopeConditions([
            ...tenant.visibleStoreGroups,
            ...(tenant.groupId && tenant.ownStoreGroupActive !== false
              ? [{ storeId: tenant.storeId, groupId: tenant.groupId }]
              : []),
          ])
        : buildFallbackGroupScopeConditions(tenant, resolveAllowedGroupIds(tenant));
    return {
      deletedAt: null,
      AND: [storeScope, { OR: [...allowedGroupConditions, ...selfOr] }],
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