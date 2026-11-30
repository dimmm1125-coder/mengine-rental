import { HttpStatus } from '@nestjs/common';
import { ERROR_CODES } from '@mengine/contracts';
import type { Prisma, Room, TenantTxClient } from '@mengine/database';
import { DomainHttpException } from '../../common/http-envelope';

export async function lockRoomEarnest(tx: TenantTxClient, roomId: string) {
  await tx.$executeRaw`
    SELECT id FROM rooms
    WHERE id = ${roomId}::uuid AND company_id = app_current_company_id() AND deleted_at IS NULL
    FOR NO KEY UPDATE
  `;
}

export async function getRoomEarnest(tx: TenantTxClient, room: Pick<Room, 'id' | 'currentEarnestBillId'>) {
  // 未携带关联的旧数据只接受唯一的定金应收，多笔业务不能凭房间推断归属。
  const [bill, other] = await tx.financeBill.findMany({
    where: {
      roomId: room.id, sourceType: 'DEPOSIT_EARNEST',
      ...(room.currentEarnestBillId ? { id: room.currentEarnestBillId } : {}),
    },
    take: 2,
    select: { id: true, deletedAt: true, billStatus: true, tradeDirection: true, receivableAmount: true },
  });
  if (!bill && !room.currentEarnestBillId) return { kind: 'unbilled' } as const;
  if (!bill || other || bill.deletedAt || bill.tradeDirection !== 'RECEIVABLE' || bill.billStatus === 'CANCELLED') {
    return { kind: 'inactive' } as const;
  }
  return { kind: 'billed', bill } as const;
}

type RoomEarnest = Awaited<ReturnType<typeof getRoomEarnest>>;

export function matchesEarnest(
  earnest: RoomEarnest, roomVersion: number, snapshot: Prisma.JsonValue,
) {
  const snap = (snapshot ?? {}) as Prisma.JsonObject;
  if (earnest.kind === 'billed') return snap.earnestBillId === earnest.bill.id;
  // 无应收的旧预订以房间版本绑定；没有版本的原始快照仅可作用于从未变更的房间。
  return earnest.kind === 'unbilled' && snap.earnestBillId == null && (snap.earnestRoomVersion ?? 1) === roomVersion;
}

export async function releaseRoomEarnest(tx: TenantTxClient, roomId: string, earnest: RoomEarnest) {
  if (earnest.kind === 'billed') {
    const cancelled = await tx.financeBill.updateMany({
      where: { id: earnest.bill.id, roomId, deletedAt: null, billStatus: { not: 'CANCELLED' } },
      data: { billStatus: 'CANCELLED', debtAmount: '0.00', version: { increment: 1 } },
    });
    if (!cancelled.count) {
      throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.CONFLICT, '定金应收已变更');
    }
  }
  await tx.room.update({
    where: { id: roomId },
    data: { leaseState: 'VACANT', currentEarnestBillId: null, version: { increment: 1 } },
  });
}
