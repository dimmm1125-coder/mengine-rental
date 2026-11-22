import { Prisma, TenantTxClient } from '@mengine/database';

export async function appendOutboxEvent(
  tx: TenantTxClient,
  companyId: string,
  aggregateType: string,
  aggregateId: string,
  eventType: string,
  payload: Record<string, unknown>,
): Promise<void> {
  await tx.domainOutboxEvent.create({
    data: {
      companyId,
      aggregateType,
      aggregateId,
      eventType,
      payload: payload as Prisma.InputJsonValue,
      status: 'PENDING',
    },
  });
}

export async function appendAuditLog(
  tx: TenantTxClient,
  params: {
    companyId: string;
    entityType: string;
    entityId: string;
    actionCode: string;
    actorMemberId?: string;
    requestId?: string;
    beforeState?: unknown;
    afterState?: unknown;
    deltaAmount?: string;
  },
): Promise<void> {
  await tx.financialAuditLog.create({
    data: {
      companyId: params.companyId,
      entityType: params.entityType,
      entityId: params.entityId,
      actionCode: params.actionCode,
      actorMemberId: params.actorMemberId ?? null,
      requestId: params.requestId ?? null,
      beforeState: params.beforeState ? (params.beforeState as Prisma.InputJsonValue) : undefined,
      afterState: params.afterState ? (params.afterState as Prisma.InputJsonValue) : undefined,
      deltaAmount: params.deltaAmount ?? null,
    },
  });
}
