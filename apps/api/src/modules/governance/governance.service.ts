import { HttpStatus, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '@mengine/contracts';
import { Prisma } from '@mengine/database';
import { toMoneyStr } from '@mengine/domain-rules';
import { DomainHttpException } from '../../common/http-envelope';
import { appendOutboxEvent } from '../../common/outbox.service';
import type { TenantContext } from '../../common/tenant.context';
import { TenantPrismaService } from '../../common/tenant-prisma.service';

@Injectable()
export class GovernanceService {
  constructor(private readonly prisma: TenantPrismaService) {}

  async listApprovals(
    companyId: string,
    filters: { bizScene?: string; auditStatus?: string },
    page = 1,
    pageSize = 20,
  ) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const where: Prisma.ApprovalInstanceWhereInput = {
        ...(filters.bizScene ? { bizScene: filters.bizScene as Prisma.EnumApprovalBizSceneFilter } : {}),
        ...(filters.auditStatus ? { auditStatus: filters.auditStatus as Prisma.EnumApprovalStatusFilter } : {}),
      };
      const [items, total] = await Promise.all([
        tx.approvalInstance.findMany({
          where,
          orderBy: { submittedAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.approvalInstance.count({ where }),
      ]);

      return {
        items: items.map((a) => ({
          id: a.id,
          approvalNo: a.approvalNo,
          bizScene: a.bizScene,
          bizEntityType: a.bizEntityType,
          bizEntityId: a.bizEntityId,
          requiredAuthCode: a.requiredAuthCode,
          auditStatus: a.auditStatus,
          currentStepNo: a.currentStepNo,
          payloadSnapshot: a.payloadSnapshot,
          submittedAt: a.submittedAt.toISOString(),
          version: a.version,
        })),
        total,
      };
    });
  }

  async getApprovalSceneCounts(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const grouped = await tx.approvalInstance.groupBy({
        by: ['bizScene'],
        where: { auditStatus: { in: ['PENDING', 'IN_REVIEW'] } },
        _count: { _all: true },
      });
      const counts: Record<string, number> = {};
      for (const row of grouped) {
        counts[row.bizScene] = row._count._all;
      }
      return counts;
    });
  }

  async getApprovalDetail(companyId: string, approvalId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const a = await tx.approvalInstance.findUnique({
        where: { id: approvalId },
        include: { steps: { orderBy: { stepNo: 'asc' }, include: { actor: { select: { displayName: true } } } } },
      });
      if (!a) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Approval instance not found');
      }
      return {
        id: a.id,
        approvalNo: a.approvalNo,
        bizScene: a.bizScene,
        bizEntityType: a.bizEntityType,
        bizEntityId: a.bizEntityId,
        requiredAuthCode: a.requiredAuthCode,
        auditStatus: a.auditStatus,
        currentStepNo: a.currentStepNo,
        payloadSnapshot: a.payloadSnapshot,
        submittedAt: a.submittedAt.toISOString(),
        decidedAt: a.decidedAt?.toISOString() ?? null,
        version: a.version,
        steps: a.steps.map((s) => ({
          id: s.id,
          stepNo: s.stepNo,
          actorName: s.actor.displayName,
          decision: s.decision,
          comment: s.comment,
          decidedAt: s.decidedAt.toISOString(),
        })),
      };
    });
  }

  async decideApproval(
    tenant: TenantContext,
    approvalId: string,
    input: { decision: 'APPROVE' | 'REJECT' | 'RETURN_FOR_REVISION' | 'TRANSFER'; comment?: string | null; version: number },
  ) {
    await this.prisma.withTenant(tenant.companyId, async (tx) => {
      const a = await tx.approvalInstance.findUnique({ where: { id: approvalId } });
      if (!a) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Approval instance not found');
      }
      if (a.version !== input.version) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.VERSION_CONFLICT, 'Approval version mismatch');
      }
      if (a.auditStatus !== 'PENDING' && a.auditStatus !== 'IN_REVIEW') {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.STATE_TRANSITION_INVALID,
          `Approval already in finalized status ${a.auditStatus}`,
        );
      }

      const nextStatus =
        input.decision === 'APPROVE' ? 'APPROVED' : input.decision === 'REJECT' || input.decision === 'RETURN_FOR_REVISION' ? 'REJECTED' : 'IN_REVIEW';

      await tx.approvalStepRecord.create({
        data: {
          companyId: tenant.companyId,
          approvalId: a.id,
          stepNo: a.currentStepNo,
          actorMemberId: tenant.memberId,
          decision: input.decision,
          comment: input.comment ?? null,
        },
      });

      await tx.approvalInstance.update({
        where: { id: a.id },
        data: {
          auditStatus: nextStatus,
          currentStepNo: { increment: 1 },
          ...(nextStatus === 'APPROVED' || nextStatus === 'REJECTED' ? { decidedAt: new Date() } : {}),
          version: { increment: 1 },
        },
      });

      // Propagate outcome cleanly to linked domain entity
      if (a.bizEntityType === 'ContractTreaty') {
        if (a.bizScene === 'TENANT_BEFORE_SIGN' || a.bizScene === 'LANDLORD_BEFORE_SIGN') {
          await tx.contractTreaty.updateMany({
            where: { id: a.bizEntityId },
            data:
              nextStatus === 'APPROVED'
                ? { beforeAuditStatus: 'APPROVED', contractStatus: 'TO_BE_SIGNED', version: { increment: 1 } }
                : { beforeAuditStatus: 'REJECTED', contractStatus: 'DRAFT', version: { increment: 1 } },
          });
        } else if (a.bizScene === 'TENANT_AFTER_SIGN' || a.bizScene === 'LANDLORD_AFTER_SIGN') {
          await tx.contractTreaty.updateMany({
            where: { id: a.bizEntityId },
            data:
              nextStatus === 'APPROVED'
                ? { afterAuditStatus: 'APPROVED', contractStatus: 'ACTIVE', isFrozen: false, version: { increment: 1 } }
                : { afterAuditStatus: 'REJECTED', contractStatus: 'RECTIFYING', isFrozen: true, version: { increment: 1 } },
          });
        }
      } else if (a.bizEntityType === 'ReserveHousing' && a.bizScene === 'RESERVE_HOUSING') {
        if (nextStatus === 'APPROVED' || nextStatus === 'REJECTED') {
          await tx.reserveHousing.updateMany({
            where: { id: a.bizEntityId },
            data: { auditStatus: nextStatus === 'APPROVED' ? 'APPROVED' : 'REJECTED' },
          });
        }
      } else if (a.bizEntityType === 'Room' && a.bizScene === 'EARNEST_REGISTER' && nextStatus === 'REJECTED') {
        await tx.room.updateMany({
          where: { id: a.bizEntityId, leaseState: 'RESERVED', activeContractId: null },
          data: { leaseState: 'VACANT', version: { increment: 1 } },
        });
      }

      await appendOutboxEvent(tx, tenant.companyId, 'ApprovalInstance', a.id, 'approval.decided', {
        bizScene: a.bizScene,
        bizEntityId: a.bizEntityId,
        decision: input.decision,
      });
    });

    return this.getApprovalDetail(tenant.companyId, approvalId);
  }

  async getDictionaryTree(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const categories = await tx.sysDictionaryCategory.findMany({
        orderBy: { sortOrder: 'asc' },
        include: {
          items: { orderBy: [{ dictCode: 'asc' }, { sortOrder: 'asc' }] },
        },
      });
      return categories.map((cat) => ({
        categoryCode: cat.categoryCode,
        categoryName: cat.categoryName,
        items: cat.items.map((it) => ({
          id: it.id,
          dictCode: it.dictCode,
          itemKey: it.itemKey,
          itemLabel: it.itemLabel,
          sortOrder: it.sortOrder,
          isActive: it.isActive,
          isSystem: it.isSystem,
        })),
      }));
    });
  }

  async createDictionaryItem(
    companyId: string,
    dictCode: string,
    input: { itemKey: string; itemLabel: string; sortOrder: number },
  ) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const sibling = await tx.sysDictionaryItem.findFirst({ where: { dictCode } });
      const fallbackCat = sibling
        ? null
        : await tx.sysDictionaryCategory.findFirst({ where: { categoryCode: 'other' } });
      const categoryId = sibling?.categoryId ?? fallbackCat?.id;
      if (!categoryId) {
        throw new DomainHttpException(HttpStatus.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, `No dictionary category found for ${dictCode}`);
      }

      const created = await tx.sysDictionaryItem.create({
        data: {
          companyId,
          categoryId,
          dictCode,
          itemKey: input.itemKey,
          itemLabel: input.itemLabel,
          sortOrder: input.sortOrder,
          isSystem: false,
          isActive: true,
        },
      });
      return {
        id: created.id,
        dictCode: created.dictCode,
        itemKey: created.itemKey,
        itemLabel: created.itemLabel,
        sortOrder: created.sortOrder,
        isActive: created.isActive,
      };
    });
  }

  async updateDictionaryItem(
    companyId: string,
    dictCode: string,
    itemId: string,
    input: { itemLabel?: string; sortOrder?: number; isActive?: boolean },
  ) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.sysDictionaryItem.findFirst({ where: { id: itemId, dictCode } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Dictionary item not found');
      }
      const updated = await tx.sysDictionaryItem.update({
        where: { id: itemId },
        data: {
          ...(input.itemLabel !== undefined ? { itemLabel: input.itemLabel } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });
      return {
        id: updated.id,
        dictCode: updated.dictCode,
        itemKey: updated.itemKey,
        itemLabel: updated.itemLabel,
        sortOrder: updated.sortOrder,
        isActive: updated.isActive,
      };
    });
  }

  async listAuditAlerts(tenant: TenantContext, isAcknowledged?: boolean) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const where: Prisma.AuditTodoAlertWhereInput = {
        ...(tenant.isSuperManager ? {} : { targetMemberId: tenant.memberId }),
        ...(isAcknowledged !== undefined ? { isAcknowledged } : {}),
      };
      const items = await tx.auditTodoAlert.findMany({
        where,
        orderBy: [{ isAcknowledged: 'asc' }, { createdAt: 'desc' }],
      });
      return items.map((al) => ({
        id: al.id,
        alertType: al.alertType,
        severity: al.severity,
        entityType: al.entityType,
        entityId: al.entityId,
        summaryText: al.summaryText,
        amountInvolved: al.amountInvolved ? toMoneyStr(al.amountInvolved) : null,
        isAcknowledged: al.isAcknowledged,
        createdAt: al.createdAt.toISOString(),
      }));
    });
  }

  async acknowledgeAuditAlert(tenant: TenantContext, alertId: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.auditTodoAlert.findUnique({ where: { id: alertId } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Audit alert not found');
      }
      const updated = await tx.auditTodoAlert.update({
        where: { id: alertId },
        data: {
          isAcknowledged: true,
          acknowledgedById: tenant.memberId,
          acknowledgedAt: new Date(),
        },
      });
      return {
        id: updated.id,
        alertType: updated.alertType,
        severity: updated.severity,
        entityType: updated.entityType,
        entityId: updated.entityId,
        summaryText: updated.summaryText,
        amountInvolved: updated.amountInvolved ? toMoneyStr(updated.amountInvolved) : null,
        isAcknowledged: updated.isAcknowledged,
        createdAt: updated.createdAt.toISOString(),
      };
    });
  }
}
