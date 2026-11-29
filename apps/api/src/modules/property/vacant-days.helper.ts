import type { Prisma, Room } from '@mengine/database';
import {
  computeVacantDays,
  evaluateFieldPermissions,
  resolveFieldVisible,
  resolveVacantDaysFilterRange,
  shanghaiDayIndexToDateStr,
  toShanghaiDayIndex,
  VACANT_DAYS_DISPLAY_POLICY,
  VACANT_DAYS_FILTER_STATE,
  vacantDaysRangeToDateBounds,
} from '@mengine/domain-rules';
import type { TenantContext } from '../../common/tenant.context';
import { loadCoreFieldAccessContext } from './property-registration.service';

/** 空置损失沿用租客租金的字段权限、核心权限及本人匹配。 */
export async function loadVacancyLossVisibility(tx: Prisma.TransactionClient, tenant: TenantContext) {
  const core = await loadCoreFieldAccessContext(tx, tenant.companyId, tenant.positionId);
  const actor = {
    ...core,
    isSuperManager: tenant.isSuperManager,
    fieldFlags: evaluateFieldPermissions(tenant),
  };
  return (room: Pick<Room, 'businessType' | 'creatorMemberId' | 'salesmanMemberId' | 'butlerMemberId'>) =>
    resolveFieldVisible(actor, {
      party: 'TENANT',
      field: 'rent',
      businessType: room.businessType,
      selfMatch: {
        isCreator: room.creatorMemberId === tenant.memberId,
        isSalesman: room.salesmanMemberId === tenant.memberId,
        isButler: room.butlerMemberId === tenant.memberId,
      },
    });
}

type VacantDaysTxClient = Pick<Prisma.TransactionClient, 'contractTreaty' | 'room'>;

/**
 * 推导「空置起点」时计入的历史已结束租客合同条件（单点定义，读取推导与 SQL 筛选共用）。
 *
 * - 只认真正签成退房的租客合同：`SETTLED_CLOSED` / `TERMINATED`。
 *   `CHECKING_OUT`（退房审批中）、已撤销退房回到 `ACTIVE` 的合同都不在此列，
 *   对应 G-R09「前租客不包含没有签成退房的租客」，不得把其退房审批日期当空置起点。
 * - 排除 `isRenewed = true` 的旧续约合同：续约本身未产生空置，
 *   真正的退房 / 换房 / 转租 / 解约记在后续结束的那份合同上。
 */
export const ENDED_TENANT_CONTRACT_WHERE: Prisma.ContractTreatyWhereInput = {
  rentType: 'TENANT_RECEIVABLE',
  deletedAt: null,
  isRenewed: false,
  contractStatus: { in: ['SETTLED_CLOSED', 'TERMINATED'] },
};

/**
 * 新房起算用的房东托管合同条件（G-R09「新房没有前租客，默认空置天数=当前日期-房东开始日」）。
 *
 * 房东合同是房源级（`roomId = null`），同一房源可能有多份；读取推导取最早的
 * `contractStart` 作为「房东开始日」。合同续签 / 换签时是否改取当前合同开始日待采集。
 */
export const LANDLORD_HOSTING_CONTRACT_WHERE: Prisma.ContractTreatyWhereInput = {
  rentType: 'LANDLORD_PAYABLE',
  deletedAt: null,
};

export interface VacantDaysFilterParams {
  vacantDaysRange?: string | null;
  minVacantDays?: string | number | null;
  maxVacantDays?: string | number | null;
}

export interface RoomForVacantDaysDerivation {
  id: string;
  leaseState: string;
  createdAt?: Date | string | null;
}

function effectiveEndedContractDayIndex(c: {
  contractStatus: string;
  checkoutAt: Date | null;
  leaseEnd: Date | null;
  contractEnd: Date;
}): number | null {
  if (c.checkoutAt != null) return toShanghaiDayIndex(c.checkoutAt);
  if (c.contractStatus === 'TERMINATED') return null;
  if (c.leaseEnd != null) return toShanghaiDayIndex(c.leaseEnd);
  return toShanghaiDayIndex(c.contractEnd);
}

/**
 * 批量查询一批房间各自的「空置起点」（`Asia/Shanghai` 日历日 `YYYY-MM-DD`）。
 *
 * 只查当前 `leaseState === 'VACANT'` 的房间；若入参没有空置房，0 次 SQL 查询。
 * 起点优先级：
 * 1. 有已完成退房的租客合同时，取 `checkoutAt`（退房 / 换房 / 转租实际日期）→ `leaseEnd`
 *    → `contractEnd`，同一房间取最大日期；若有未记录退房时间的终止合同，则回空先后无法证实，
 *    结果为 `null`（整间房显示「-」）。
 * 2. 从未有已完成退房（含只有退房审批中的合同）时，取该房源最早的房东托管合同开始日
 *    （G-R09「新房没有前租客，默认空置天数=当前日期-房东开始日」）。
 * 3. 连房东合同也没有时，不放入映射，由 `deriveRoomVacantDays` 回退 `room.createdAt`
 *    （待采集，见 Issue #42）。
 */
export async function loadRoomVacantSinceMap(
  tx: VacantDaysTxClient,
  rooms: ReadonlyArray<{ id: string; leaseState: string }>,
): Promise<Map<string, string | null>> {
  const vacantRooms = rooms.filter((r) => r.leaseState === VACANT_DAYS_DISPLAY_POLICY.counting);
  const vacantRoomIds = [...new Set(vacantRooms.map((r) => r.id))];
  const result = new Map<string, string | null>();
  if (vacantRoomIds.length === 0) return result;

  const endedContracts = await tx.contractTreaty.findMany({
    where: {
      ...ENDED_TENANT_CONTRACT_WHERE,
      roomId: { in: vacantRoomIds },
    },
    select: {
      roomId: true,
      contractStatus: true,
      checkoutAt: true,
      leaseEnd: true,
      contractEnd: true,
    },
  });

  const maxDayIdxMap = new Map<string, number>();
  for (const c of endedContracts) {
    if (!c.roomId) continue;
    const dayIdx = effectiveEndedContractDayIndex(c);
    if (dayIdx === null) {
      result.set(c.roomId, null);
      continue;
    }
    const prev = maxDayIdxMap.get(c.roomId);
    if (prev === undefined || dayIdx > prev) {
      maxDayIdxMap.set(c.roomId, dayIdx);
    }
  }

  for (const [roomId, dayIdx] of maxDayIdxMap.entries()) {
    if (!result.has(roomId)) result.set(roomId, shanghaiDayIndexToDateStr(dayIdx));
  }

  // 新房起点：仅对没有任何已完成退房租客合同（也没有未知终止记录）的房间，
  // 回退该房源最早的房东托管合同开始日。
  const missingRoomIds = vacantRoomIds.filter((id) => !result.has(id));
  if (missingRoomIds.length === 0) return result;
  const roomsWithHousing = await tx.room.findMany({
    where: { id: { in: missingRoomIds } },
    select: { id: true, housingId: true },
  });
  const housingIds = [...new Set(roomsWithHousing.map((r) => r.housingId))];
  const landlordStartByHousing = new Map<string, number>();
  if (housingIds.length > 0) {
    const landlordContracts = await tx.contractTreaty.findMany({
      where: { ...LANDLORD_HOSTING_CONTRACT_WHERE, housingId: { in: housingIds } },
      select: { housingId: true, contractStart: true },
    });
    for (const c of landlordContracts) {
      if (!c.housingId) continue;
      const dayIdx = toShanghaiDayIndex(c.contractStart);
      if (dayIdx === null) continue;
      const prev = landlordStartByHousing.get(c.housingId);
      if (prev === undefined || dayIdx < prev) {
        landlordStartByHousing.set(c.housingId, dayIdx);
      }
    }
  }

  for (const room of roomsWithHousing) {
    if (result.has(room.id)) continue;
    const dayIdx = landlordStartByHousing.get(room.housingId);
    if (dayIdx !== undefined) result.set(room.id, shanghaiDayIndexToDateStr(dayIdx));
  }

  return result;
}

/**
 * 推导单个房间的实时空置天数。
 *
 * 空置起点推导顺序（不加数据库迁移）：
 * 1. 有已完成退房的租客合同时采用批量查询结果，包括未记录回空时间的 null。
 * 2. 从未有已完成退房时，`loadRoomVacantSinceMap` 已填入该房源最早的房东托管合同开始日
 *    （G-R09「新房没有前租客，默认空置天数=当前日期-房东开始日」）。
 * 3. 连房东合同也没有时回退房间登记时间 `room.createdAt`（待采集，Issue #42）。
 * 4. 仍缺失时传 `null`，由 `computeVacantDays` 返回 `null`（前端显示 `-`）。
 */
export function deriveRoomVacantDays(
  room: RoomForVacantDaysDerivation,
  latestEndedDateMap: ReadonlyMap<string, string | null>,
  now: Date = new Date(),
): number | null {
  const vacantSince = latestEndedDateMap.has(room.id) ? latestEndedDateMap.get(room.id) : room.createdAt;
  return computeVacantDays({
    leaseState: room.leaseState,
    vacantSince,
    frozenRanges: [],
    now,
  });
}

/**
 * 将「空置时间」筛选条件编译为 Prisma `RoomWhereInput`，完全下推到 PostgreSQL 执行
 * （不把全部房间拉进内存），并与 `deriveRoomVacantDays` / `computeVacantDays` 保持严格同口径。
 *
 * 数学等价性（对每间 `VACANT` 房）：
 * - 有历史已完成退房租客合同时：`MAX(S) <= U` ⇔ `NOT EXISTS x∈S (x > U)`；
 *   `MAX(S) >= L` ⇔ `EXISTS x∈S (x >= L)`。
 * - 无历史已完成退房租客合同时：优先取房源最早的房东合同 `contractStart`；
 *   连房东合同也没有时回退 `rooms.created_at` 在对应上海日历日 UTC 区间内。
 */
export function buildVacantDaysPrismaWhere(
  filters: VacantDaysFilterParams,
  now: Date = new Date(),
): Prisma.RoomWhereInput | null {
  const range = resolveVacantDaysFilterRange(filters);
  if (!range) return null;

  const bounds = vacantDaysRangeToDateBounds(range, now);
  if (bounds.impossible) {
    return { id: { in: [] } };
  }

  // 待与全房通核对：终止合同未写退房时间时，未知起点在所有区间均不命中。
  const excludedContractDates: Prisma.ContractTreatyWhereInput[] = [
    { contractStatus: 'TERMINATED', checkoutAt: null },
  ];
  if (bounds.maxVacantSinceExclusiveUtc !== null && bounds.maxVacantSinceUtcDate !== null) {
    excludedContractDates.push(
      { checkoutAt: { gte: bounds.maxVacantSinceExclusiveUtc } },
      { checkoutAt: null, leaseEnd: { gt: bounds.maxVacantSinceUtcDate } },
      { checkoutAt: null, leaseEnd: null, contractEnd: { gt: bounds.maxVacantSinceUtcDate } },
    );
  }
  const withContractAnd: Prisma.RoomWhereInput[] = [
    { contractTreaties: { none: { ...ENDED_TENANT_CONTRACT_WHERE, OR: excludedContractDates } } },
  ];

  if (bounds.minVacantSinceInclusiveUtc !== null && bounds.minVacantSinceUtcDate !== null) {
    withContractAnd.push({
      contractTreaties: {
        some: {
          ...ENDED_TENANT_CONTRACT_WHERE,
          OR: [
            { checkoutAt: { gte: bounds.minVacantSinceInclusiveUtc } },
            { checkoutAt: null, leaseEnd: { gte: bounds.minVacantSinceUtcDate } },
            { checkoutAt: null, leaseEnd: null, contractEnd: { gte: bounds.minVacantSinceUtcDate } },
          ],
        },
      },
    });
  } else {
    withContractAnd.push({ contractTreaties: { some: ENDED_TENANT_CONTRACT_WHERE } });
  }

  const createdAtFilter: Prisma.DateTimeFilter = {
    ...(bounds.maxVacantSinceExclusiveUtc !== null ? { lt: bounds.maxVacantSinceExclusiveUtc } : {}),
    ...(bounds.minVacantSinceInclusiveUtc !== null ? { gte: bounds.minVacantSinceInclusiveUtc } : {}),
  };

  // 新房起点 = 房源最早的房东托管合同开始日（G-R09）。与读取推导同口径：
  // - 起点 <= U ⇔ 存在一份合同开始日 <= U（最早那份必然也 <= U）
  // - 起点 >= L ⇔ 存在房东合同，且没有任何一份合同开始日 < L
  const landlordBranch: Prisma.RoomWhereInput[] = [
    { housing: { contractTreaties: { some: LANDLORD_HOSTING_CONTRACT_WHERE } } },
  ];
  if (bounds.maxVacantSinceUtcDate !== null) {
    landlordBranch.push({
      housing: {
        contractTreaties: {
          some: { ...LANDLORD_HOSTING_CONTRACT_WHERE, contractStart: { lte: bounds.maxVacantSinceUtcDate } },
        },
      },
    });
  }
  if (bounds.minVacantSinceUtcDate !== null) {
    landlordBranch.push({
      housing: {
        contractTreaties: {
          none: { ...LANDLORD_HOSTING_CONTRACT_WHERE, contractStart: { lt: bounds.minVacantSinceUtcDate } },
        },
      },
    });
  }

  // 无已完成退房租客合同时的起点：先取房源最早的房东托管合同开始日（G-R09），
  // 连房东合同也没有时，才回退房间登记时间（待采集，Issue #42）。
  const withoutContractBranch: Prisma.RoomWhereInput = {
    AND: [
      { contractTreaties: { none: ENDED_TENANT_CONTRACT_WHERE } },
      {
        OR: [
          { AND: landlordBranch },
          {
            AND: [
              { housing: { contractTreaties: { none: LANDLORD_HOSTING_CONTRACT_WHERE } } },
              { createdAt: createdAtFilter },
            ],
          },
        ],
      },
    ],
  };

  return {
    AND: [
      { leaseState: VACANT_DAYS_FILTER_STATE },
      {
        OR: [{ AND: withContractAnd }, withoutContractBranch],
      },
    ],
  };
}

/**
 * 数据库层统计空置天数分桶（0–7 / 8–15 / 16–30 / 30 天以上），
 * 直接复用 `buildVacantDaysPrismaWhere`，不拉房间行进内存。
 */
export async function countVacancyBucketsInSql(
  tx: VacantDaysTxClient,
  baseWhere: Prisma.RoomWhereInput,
  now: Date = new Date(),
): Promise<{ d0_7: number; d8_15: number; d16_30: number; d30plus: number }> {
  const w0_7 = buildVacantDaysPrismaWhere({ minVacantDays: 0, maxVacantDays: 7 }, now)!;
  const w8_15 = buildVacantDaysPrismaWhere({ minVacantDays: 8, maxVacantDays: 15 }, now)!;
  const w16_30 = buildVacantDaysPrismaWhere({ minVacantDays: 16, maxVacantDays: 30 }, now)!;
  const w30plus = buildVacantDaysPrismaWhere({ minVacantDays: 31 }, now)!;

  const [d0_7, d8_15, d16_30, d30plus] = await Promise.all([
    tx.room.count({ where: { AND: [baseWhere, w0_7] } }),
    tx.room.count({ where: { AND: [baseWhere, w8_15] } }),
    tx.room.count({ where: { AND: [baseWhere, w16_30] } }),
    tx.room.count({ where: { AND: [baseWhere, w30plus] } }),
  ]);

  return { d0_7, d8_15, d16_30, d30plus };
}
