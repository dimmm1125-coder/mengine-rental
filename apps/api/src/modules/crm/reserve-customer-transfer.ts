import { HttpStatus } from '@nestjs/common';
import { AUTH_CODES, ERROR_CODES } from '@mengine/contracts';
import { Prisma } from '@mengine/database';
import { DEFAULT_VISIBLE_RANGE } from '../../common/auth.guards';
import { DomainHttpException } from '../../common/http-envelope';
import { buildReserveCustomerScopeWhere } from '../../common/reserve-customer-scope';
import type { TenantContext } from '../../common/tenant.context';
import { buildWorkContextOptions } from '../../common/work-context';

export const eligibleReserveCustomerAssignee = {
  employmentStatus: { in: ['ACTIVE', 'PROBATION'] },
  isDisabled: false,
  user: { status: 'ACTIVE' },
  position: {
    OR: [
      { isSuperManager: true },
      { permissions: { some: { authCode: AUTH_CODES.LEASE_HOUSING_VIEW } } },
    ],
  },
} satisfies Prisma.CompanyMemberWhereInput;

function policyIds(value: Prisma.JsonValue | undefined): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
}

async function lockAssigneeEntities(
  tx: Prisma.TransactionClient,
  companyId: string,
  memberIds: string[],
  targetRows: ReadonlyArray<{ storeId: string; groupId: string | null }> = [],
  lockGroups = false,
) {
  const uniqueMembers = Array.from(new Set(memberIds));
  if (uniqueMembers.length === 0) return;
  const keys = Prisma.join(uniqueMembers.map((id) => Prisma.sql`${id}::uuid`));
  const recipients = await tx.$queryRaw<{ storeId: string }[]>`
    SELECT store_id AS "storeId" FROM company_members
    WHERE company_id = ${companyId}::uuid AND id IN (${keys})
    ORDER BY id FOR SHARE
  `;
  // 目标归属及成员所属门店已锁定。按固定顺序锁住对应实体，直至事务提交。
  const storeIds = [...new Set([...targetRows, ...recipients].map((row) => row.storeId))];
  const groupIds = targetRows.flatMap((row) => (row.groupId ? [row.groupId] : []));
  await tx.$queryRaw`
    SELECT id FROM store_fronts WHERE company_id = ${companyId}::uuid AND id = ANY(${storeIds}::uuid[])
    ORDER BY id FOR SHARE
  `;
  if (lockGroups) {
    await tx.$queryRaw`
      SELECT id FROM store_groups WHERE company_id = ${companyId}::uuid AND id = ANY(${groupIds}::uuid[])
      ORDER BY id FOR SHARE
    `;
  }
  // 成员的岗位和账号已固定，锁住本次资格判断依赖的账号、岗位、读权限及可见范围。
  await tx.$queryRaw`
    SELECT p.id, u.id AS user_id, grants.id AS grant_id, policy.id AS policy_id
    FROM company_members m
    JOIN position_roles p ON p.id = m.position_id
    JOIN user_accounts u ON u.id = m.user_id
    LEFT JOIN LATERAL (
      SELECT id FROM position_permissions
      WHERE position_id = p.id AND auth_code = ${AUTH_CODES.LEASE_HOUSING_VIEW} FOR SHARE
    ) grants ON true
    LEFT JOIN LATERAL (
      SELECT id FROM visible_range_policies WHERE position_id = p.id FOR SHARE
    ) policy ON true
    WHERE m.company_id = ${companyId}::uuid AND m.id IN (${keys})
    ORDER BY p.id, u.id FOR SHARE OF p, u
  `;
}

/** 创建客源显式指定接手人时锁定成员、门店、账号、岗位、读权限及可见范围。 */
export async function lockReserveCustomerAssignees(
  tx: Prisma.TransactionClient,
  companyId: string,
  memberIds: string[],
) {
  await lockAssigneeEntities(tx, companyId, memberIds);
}

/** 先固定线索的门店、分组和归属，再固定接手资格；原业务员无需在职。 */
export async function lockReserveCustomerTransfer(
  tx: Prisma.TransactionClient,
  companyId: string,
  targetIds: string[],
  recipientIds: string[],
) {
  const targets = await tx.$queryRaw<{ storeId: string; groupId: string | null }[]>`
    SELECT store_id AS "storeId", group_id AS "groupId" FROM reserve_customers
    WHERE company_id = ${companyId}::uuid AND deleted_at IS NULL
      AND id IN (${Prisma.join(targetIds.map((id) => Prisma.sql`${id}::uuid`))})
    ORDER BY id FOR UPDATE
  `;
  await lockAssigneeEntities(tx, companyId, recipientIds, targets, true);
}

/** 弹窗与提交共用；按接手后本人是业务员或跟进人计算，不受其当前登录时选择的门店限制。 */
export async function reserveCustomerTransferOptions(
  tx: Prisma.TransactionClient,
  tenant: TenantContext,
  ids: string[],
  oldSalesmanMemberId?: string,
  recipientIds?: string[],
) {
  const targets = await tx.reserveCustomer.findMany({
    where: { AND: [buildReserveCustomerScopeWhere(tenant), { id: { in: ids } }] },
    select: { id: true, storeId: true, groupId: true, salesmanMemberId: true },
  });
  if (targets.length !== new Set(ids).size) {
    throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '部分或全部目标线索不存在或超出数据权限范围');
  }
  // PostgreSQL 返回小写 UUID，筛选时按相同格式比较。
  const originalSalesmanId = oldSalesmanMemberId?.toLowerCase();
  const selected = originalSalesmanId
    ? targets.filter((row) => row.salesmanMemberId === originalSalesmanId)
    : targets;
  if (selected.length === 0) {
    return { eligibleIds: [], targetIds: [] };
  }
  const groupIds = selected.flatMap((row) => row.groupId ? [row.groupId] : []);
  const stores = await tx.storeFront.findMany({
    where: { id: { in: [...new Set(selected.map((row) => row.storeId))] }, deletedAt: null },
    select: {
      id: true, storeName: true, cityId: true,
      city: { select: { cityName: true } },
      groups: { where: { id: { in: groupIds }, deletedAt: null }, select: { id: true } },
    },
  });
  const workStores = stores.map(({ city, ...store }) => ({ ...store, cityName: city.cityName }));
  const storeByActiveGroup = new Map(stores.flatMap((store) => store.groups.map((group) => [group.id, store.id] as const)));
  const members = await tx.companyMember.findMany({
    where: {
      companyId: tenant.companyId,
      ...(recipientIds && { id: { in: recipientIds } }),
      ...eligibleReserveCustomerAssignee,
    },
    select: {
      id: true,
      storeId: true,
      store: { select: { cityId: true } },
      position: {
        select: {
          dataRange: true,
          isSuperManager: true,
          visibleRangePolicy: { select: { canSeeCityIds: true, canSeeStoreIds: true, canSeeStoreGroupIds: true } },
        },
      },
    },
  });

  const eligibleIds = members.filter((member) => {
    const policy = member.position.visibleRangePolicy;
    const visibleRangePolicy = {
      ...DEFAULT_VISIBLE_RANGE,
      canSeeCityIds: policyIds(policy?.canSeeCityIds),
      canSeeStoreIds: policyIds(policy?.canSeeStoreIds),
      canSeeStoreGroupIds: policyIds(policy?.canSeeStoreGroupIds),
    };
    const { primaryVisibleStoreIds } = buildWorkContextOptions(
      { ...member.position, visibleRangePolicy, storeId: member.storeId, cityId: member.store.cityId },
      workStores,
      { workScopeMode: null, currentWorkCityId: null, currentWorkStoreId: null },
    );
    return selected.every((row) => primaryVisibleStoreIds.includes(row.storeId) || (
      row.groupId != null && storeByActiveGroup.get(row.groupId) === row.storeId &&
      visibleRangePolicy.canSeeStoreGroupIds.includes(row.groupId)
    ));
  }).map((member) => member.id);
  return { eligibleIds, targetIds: selected.map((row) => row.id) };
}
