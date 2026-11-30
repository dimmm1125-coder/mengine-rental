import type { Prisma } from '@mengine/database';

/**
 * 防撞单规则（CRM_PROTECT / reserve_protect_policy）的共用咨询锁键。
 * CRM 专用入口、通用 rules 入口与创建 / 改号必须取同一把锁，不能各写一套键。
 */
function reserveProtectPolicyLockKey(companyId: string): string {
  return `${companyId}:crm:reserve_protect_policy`;
}

/** 创建 / 改号读规则前取共享锁；规则写入取排他锁，读写因此有确定先后顺序。 */
export async function lockReserveProtectPolicyShared(
  tx: Prisma.TransactionClient,
  companyId: string,
): Promise<void> {
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock_shared(hashtextextended(${reserveProtectPolicyLockKey(companyId)}, 0))
  `;
}

/** 关闭 / 开启防撞单等规则写入前取排他锁，与同号写入的共享锁互斥。 */
export async function lockReserveProtectPolicyExclusive(
  tx: Prisma.TransactionClient,
  companyId: string,
): Promise<void> {
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${reserveProtectPolicyLockKey(companyId)}, 0))
  `;
}