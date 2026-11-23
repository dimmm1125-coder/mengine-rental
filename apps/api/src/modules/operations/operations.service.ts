import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '@mengine/contracts';
import { Prisma } from '@mengine/database';
import {
  addMoney,
  buildRoomDataScopeWhere,
  encryptPii,
  maskBankAccount,
  maskPhone,
  subMoney,
  toDecimal,
  toMoneyStr,
} from '@mengine/domain-rules';
import { DomainHttpException } from '../../common/http-envelope';
import { appendAuditLog, appendOutboxEvent } from '../../common/outbox.service';
import type { TenantContext } from '../../common/tenant.context';
import { TenantPrismaService } from '../../common/tenant-prisma.service';

@Injectable()
export class OperationsService {
  constructor(private readonly prisma: TenantPrismaService) {}

  // ============================================================================
  // Work Orders (Omni-channel Repair / Cleaning / Patrol)
  // ============================================================================
  async getWorkOrderSummary(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const orders = await tx.repairWorkOrder.findMany({
        where: { deletedAt: null },
        select: { source: true, kind: true, orderStatus: true, creditPostStatus: true, collectCost: true, partsCost: true },
      });
      let collectTotal = '0.00';
      let partsTotal = '0.00';
      const bySource = { PC: 0, APP: 0, WECHAT_TENANT: 0, SYSTEM_AUTO: 0 };
      const byStatus: Record<string, number> = {};

      for (const o of orders) {
        bySource[o.source] = (bySource[o.source] ?? 0) + 1;
        byStatus[o.orderStatus] = (byStatus[o.orderStatus] ?? 0) + 1;
        collectTotal = addMoney(collectTotal, o.collectCost);
        partsTotal = addMoney(partsTotal, o.partsCost);
      }

      return {
        total: orders.length,
        bySource,
        byStatus,
        collectTotal,
        partsTotal,
        unpostedCount: orders.filter((o) => o.creditPostStatus === 'UNPOSTED').length,
      };
    });
  }

  async listWorkOrders(
    companyId: string,
    filters: { source?: string; kind?: string; orderStatus?: string; creditPostStatus?: string; storeId?: string },
    page = 1,
    pageSize = 20,
  ) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const where: Prisma.RepairWorkOrderWhereInput = {
        deletedAt: null,
        ...(filters.source ? { source: filters.source as Prisma.EnumWorkOrderSourceFilter } : {}),
        ...(filters.kind ? { kind: filters.kind as Prisma.EnumWorkOrderKindFilter } : {}),
        ...(filters.orderStatus ? { orderStatus: filters.orderStatus as Prisma.EnumWorkOrderStatusFilter } : {}),
        ...(filters.creditPostStatus
          ? { creditPostStatus: filters.creditPostStatus as Prisma.EnumCreditPostStatusFilter }
          : {}),
        ...(filters.storeId ? { storeId: filters.storeId } : {}),
      };

      const [items, total] = await Promise.all([
        tx.repairWorkOrder.findMany({
          where,
          include: {
            store: { select: { storeName: true } },
            room: {
              select: {
                roomNumber: true,
                houseCode: true,
                housing: { select: { doorNumber: true, community: { select: { communityName: true } } } },
              },
            },
            dispatcher: { select: { displayName: true } },
            assignee: { select: { displayName: true } },
            confirmer: { select: { displayName: true } },
          },
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.repairWorkOrder.count({ where }),
      ]);

      return {
        items: items.map((o) => ({
          id: o.id,
          orderNo: o.orderNo,
          storeId: o.storeId,
          storeName: o.store.storeName,
          roomId: o.roomId,
          roomLabel: `${o.room.housing.community.communityName} ${o.room.housing.doorNumber} · ${o.room.roomNumber}`,
          kind: o.kind,
          source: o.source,
          categoryCode: o.categoryCode,
          description: o.description,
          expectedVisitAt: o.expectedVisitAt?.toISOString() ?? null,
          directEnterRepair: o.directEnterRepair,
          preAuditStatus: o.preAuditStatus,
          orderStatus: o.orderStatus,
          dispatcherName: o.dispatcher?.displayName ?? null,
          assigneeName: o.assignee?.displayName ?? null,
          confirmerName: o.confirmer?.displayName ?? null,
          responsibility: o.responsibility,
          collectCost: toMoneyStr(o.collectCost),
          partsCost: toMoneyStr(o.partsCost),
          intersectionDone: o.intersectionDone,
          creditPostStatus: o.creditPostStatus,
          financeBillId: o.financeBillId,
          aiReturnVisitFlag: o.aiReturnVisitFlag,
          tenantCommentRating: o.tenantCommentRating,
          tenantCommentText: o.tenantCommentText,
          version: o.version,
          createdAt: o.createdAt.toISOString(),
        })),
        total,
      };
    });
  }

  async createWorkOrder(
    tenant: TenantContext,
    input: {
      storeId: string;
      roomId: string;
      kind: 'REPAIR' | 'CLEANING' | 'PATROL';
      source: 'PC' | 'APP' | 'WECHAT_TENANT' | 'SYSTEM_AUTO';
      categoryCode?: string | null;
      description: string;
      expectedVisitAt?: string | null;
      directEnterRepair: boolean;
      responsibility: 'COMPANY' | 'TENANT' | 'LANDLORD' | 'THIRD_PARTY';
      collectCost: string;
      partsCost: string;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const room = await tx.room.findFirst({ where: { id: input.roomId, deletedAt: null } });
      if (!room) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Room not found');
      }

      const gateConfig = await tx.businessRuleConfig.findUnique({
        where: {
          companyId_scopeType_scopeId_ruleDomain_ruleKey: {
            companyId: tenant.companyId,
            scopeType: 'COMPANY',
            scopeId: tenant.companyId,
            ruleDomain: 'AUDIT_GATE',
            ruleKey: 'contract_gates',
          },
        },
      });
      const gatePayload = (gateConfig?.rulePayload || {}) as { repairPreAudit?: boolean };
      const prefix = input.kind === 'CLEANING' ? 'GD-BJ' : input.kind === 'PATROL' ? 'GD-XF' : 'GD-WX';
      const orderNo = `${prefix}-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 3).toUpperCase()}`;
      const needPreAudit = input.source === 'WECHAT_TENANT' || Boolean(gatePayload.repairPreAudit);

      const created = await tx.repairWorkOrder.create({
        data: {
          companyId: tenant.companyId,
          orderNo,
          storeId: input.storeId || room.storeId,
          roomId: room.id,
          kind: input.kind,
          source: input.source,
          categoryCode: input.categoryCode ?? null,
          description: input.description,
          expectedVisitAt: input.expectedVisitAt ? new Date(input.expectedVisitAt) : null,
          directEnterRepair: input.directEnterRepair,
          preAuditStatus: needPreAudit ? 'PENDING' : 'NOT_REQUIRED',
          orderStatus: needPreAudit ? 'PRE_AUDIT_PENDING' : 'SUBMITTED',
          responsibility: input.responsibility,
          collectCost: input.collectCost,
          partsCost: input.partsCost,
        },
      });

      if (needPreAudit) {
        await tx.approvalInstance.create({
          data: {
            companyId: tenant.companyId,
            approvalNo: `SP-WXQ-${Date.now().toString().slice(-5)}-${randomUUID().slice(0, 3).toUpperCase()}`,
            bizScene: 'REPAIR_PRE_AUDIT',
            bizEntityType: 'RepairWorkOrder',
            bizEntityId: created.id,
            requiredAuthCode: 'approval:business:decide',
            storeId: created.storeId,
            applicantMemberId: tenant.memberId,
            auditStatus: 'PENDING',
            payloadSnapshot: {
              orderNo: created.orderNo,
              kind: created.kind,
              description: created.description.slice(0, 120),
            },
          },
        });
      }

      await appendOutboxEvent(tx, tenant.companyId, 'RepairWorkOrder', created.id, 'workorder.created', {
        orderNo: created.orderNo,
        source: created.source,
      });

      return { id: created.id, orderNo: created.orderNo, orderStatus: created.orderStatus };
    });
  }

  async updateWorkOrder(
    tenant: TenantContext,
    orderId: string,
    input: {
      roomId?: string;
      kind?: 'REPAIR' | 'CLEANING' | 'PATROL';
      source?: 'PC' | 'APP' | 'WECHAT_TENANT' | 'SYSTEM_AUTO';
      categoryCode?: string | null;
      description?: string;
      expectedVisitAt?: string | null;
      directEnterRepair?: boolean;
      responsibility?: 'COMPANY' | 'TENANT' | 'LANDLORD' | 'THIRD_PARTY';
      collectCost?: string;
      partsCost?: string;
      version: number;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.repairWorkOrder.findFirst({ where: { id: orderId, deletedAt: null } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Work order not found');
      }
      if (existing.version !== input.version) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.VERSION_CONFLICT, 'Work order version mismatch');
      }
      if (existing.creditPostStatus === 'POSTED') {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.CONFLICT, '已入账的工单不可修改内容与费用');
      }
      if (existing.orderStatus === 'CLOSED_ARCHIVED' || existing.orderStatus === 'CANCELLED') {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.STATE_TRANSITION_INVALID, '已归档或已取消工单不可修改');
      }

      let nextStoreId: string | undefined;
      if (input.roomId && input.roomId !== existing.roomId) {
        const room = await tx.room.findFirst({ where: { id: input.roomId, deletedAt: null } });
        if (!room) {
          throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Target room not found');
        }
        nextStoreId = room.storeId;
      }

      const updated = await tx.repairWorkOrder.update({
        where: { id: orderId },
        data: {
          ...(input.roomId !== undefined ? { roomId: input.roomId, storeId: nextStoreId } : {}),
          ...(input.kind !== undefined ? { kind: input.kind } : {}),
          ...(input.source !== undefined ? { source: input.source } : {}),
          ...(input.categoryCode !== undefined ? { categoryCode: input.categoryCode } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.expectedVisitAt !== undefined
            ? { expectedVisitAt: input.expectedVisitAt ? new Date(input.expectedVisitAt) : null }
            : {}),
          ...(input.directEnterRepair !== undefined ? { directEnterRepair: input.directEnterRepair } : {}),
          ...(input.responsibility !== undefined ? { responsibility: input.responsibility } : {}),
          ...(input.collectCost !== undefined ? { collectCost: input.collectCost } : {}),
          ...(input.partsCost !== undefined ? { partsCost: input.partsCost } : {}),
          version: { increment: 1 },
        },
      });

      return {
        id: updated.id,
        orderNo: updated.orderNo,
        kind: updated.kind,
        responsibility: updated.responsibility,
        collectCost: toMoneyStr(updated.collectCost),
        partsCost: toMoneyStr(updated.partsCost),
        version: updated.version,
      };
    });
  }

  async deleteWorkOrder(tenant: TenantContext, orderId: string): Promise<void> {
    await this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.repairWorkOrder.findFirst({ where: { id: orderId, deletedAt: null } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Work order not found');
      }
      if (existing.creditPostStatus === 'POSTED') {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.CONFLICT,
          '已财务入账的工单不可删除，请先在财务端红冲或核销对应账单',
        );
      }

      await tx.repairWorkOrder.update({
        where: { id: orderId },
        data: {
          deletedAt: new Date(),
          orderStatus: 'CANCELLED',
          version: { increment: 1 },
        },
      });

      await tx.approvalInstance.updateMany({
        where: { bizEntityType: 'RepairWorkOrder', bizEntityId: orderId, auditStatus: { in: ['PENDING', 'IN_REVIEW'] } },
        data: { auditStatus: 'CANCELLED', decidedAt: new Date(), version: { increment: 1 } },
      });

      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'RepairWorkOrder',
        entityId: orderId,
        actionCode: 'WORK_ORDER_DELETED',
        actorMemberId: tenant.memberId,
        requestId: tenant.requestId,
      });
    });
  }

  async transitionWorkOrder(
    tenant: TenantContext,
    orderId: string,
    input: {
      nextStatus:
        | 'SUBMITTED'
        | 'PRE_AUDIT_PENDING'
        | 'DISPATCHED'
        | 'IN_PROGRESS'
        | 'COMPLETED_WAIT_CONFIRM'
        | 'POSTED_TO_FINANCE'
        | 'CLOSED_ARCHIVED'
        | 'CANCELLED';
      assigneeMemberId?: string | null;
      responsibility?: 'COMPANY' | 'TENANT' | 'LANDLORD' | 'THIRD_PARTY';
      collectCost?: string;
      partsCost?: string;
      intersectionDone?: boolean;
      aiReturnVisitFlag?: boolean;
      tenantCommentRating?: number | null;
      tenantCommentText?: string | null;
      version: number;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.repairWorkOrder.findUnique({ where: { id: orderId } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Work order not found');
      }
      if (existing.version !== input.version) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.VERSION_CONFLICT, 'Work order version mismatch');
      }

      const data: Prisma.RepairWorkOrderUpdateInput = {
        orderStatus: input.nextStatus,
        version: { increment: 1 },
        ...(input.assigneeMemberId !== undefined
          ? { assignee: input.assigneeMemberId ? { connect: { id: input.assigneeMemberId } } : { disconnect: true } }
          : {}),
        ...(input.responsibility !== undefined ? { responsibility: input.responsibility } : {}),
        ...(input.collectCost !== undefined ? { collectCost: input.collectCost } : {}),
        ...(input.partsCost !== undefined ? { partsCost: input.partsCost } : {}),
        ...(input.intersectionDone !== undefined ? { intersectionDone: input.intersectionDone } : {}),
        ...(input.aiReturnVisitFlag !== undefined ? { aiReturnVisitFlag: input.aiReturnVisitFlag } : {}),
        ...(input.tenantCommentRating !== undefined ? { tenantCommentRating: input.tenantCommentRating } : {}),
        ...(input.tenantCommentText !== undefined ? { tenantCommentText: input.tenantCommentText } : {}),
      };

      if (input.nextStatus === 'SUBMITTED' && existing.preAuditStatus === 'PENDING') {
        data.preAuditStatus = 'APPROVED';
      }
      if (input.nextStatus === 'DISPATCHED') {
        data.dispatcher = { connect: { id: tenant.memberId } };
        if (!existing.assigneeMemberId && !input.assigneeMemberId) {
          data.assignee = { connect: { id: tenant.memberId } };
        }
      }
      if (input.nextStatus === 'COMPLETED_WAIT_CONFIRM') {
        data.intersectionDone = input.intersectionDone ?? true;
      }
      if (input.nextStatus === 'CLOSED_ARCHIVED') {
        data.confirmer = { connect: { id: tenant.memberId } };
      }

      const updated = await tx.repairWorkOrder.update({ where: { id: orderId }, data });

      if (
        existing.kind === 'CLEANING' &&
        (input.nextStatus === 'COMPLETED_WAIT_CONFIRM' || input.nextStatus === 'CLOSED_ARCHIVED')
      ) {
        const cleaned = await tx.room.updateMany({
          where: { id: existing.roomId, isDirty: true },
          data: { isDirty: false, version: { increment: 1 } },
        });
        if (cleaned.count > 0) {
          await appendOutboxEvent(tx, tenant.companyId, 'Room', existing.roomId, 'room.cleaned_by_workorder', {
            orderNo: updated.orderNo,
            roomId: existing.roomId,
          });
        }
      }

      return {
        id: updated.id,
        orderNo: updated.orderNo,
        orderStatus: updated.orderStatus,
        intersectionDone: updated.intersectionDone,
        creditPostStatus: updated.creditPostStatus,
        version: updated.version,
      };
    });
  }

  async postWorkOrderToFinance(
    tenant: TenantContext,
    orderId: string,
    input: { feeSubjectId?: string; tradeDate?: string; version: number },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const order = await tx.repairWorkOrder.findUnique({
        where: { id: orderId },
        include: {
          room: { include: { housing: { include: { community: true } } } },
        },
      });
      if (!order) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Work order not found');
      }
      if (order.version !== input.version) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.VERSION_CONFLICT, 'Work order version mismatch');
      }
      if (order.creditPostStatus === 'POSTED') {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.CONFLICT, '工单费用已完成入账，禁止重复入账');
      }

      const isTenantCharge = order.responsibility === 'TENANT';
      const direction = isTenantCharge ? 'RECEIVABLE' : 'PAYABLE';
      const billAmount = isTenantCharge
        ? toDecimal(order.collectCost).greaterThan(0)
          ? toMoneyStr(order.collectCost)
          : toMoneyStr(order.partsCost)
        : toDecimal(order.partsCost).greaterThan(0)
          ? toMoneyStr(order.partsCost)
          : toMoneyStr(order.collectCost);

      if (!toDecimal(billAmount).greaterThan(0)) {
        throw new DomainHttpException(
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
          '入账金额必须大于 0（请填写向租客收取费用或配件成本金额）',
        );
      }

      const subj =
        (input.feeSubjectId ? await tx.feeSubject.findUnique({ where: { id: input.feeSubjectId } }) : null) ??
        (await tx.feeSubject.findFirst({ where: { groupCode: isTenantCharge ? '121' : '102', subjectCode: { contains: 'repair' } } })) ??
        (await tx.feeSubject.findFirst({ where: { groupCode: '121' } }));

      if (!subj) {
        throw new DomainHttpException(HttpStatus.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, 'Fee subject not configured');
      }

      const addrSnapshot = `${order.room.housing.community.communityName} ${order.room.housing.doorNumber} ${order.room.roomNumber}`;
      const gateConfig = await tx.businessRuleConfig.findUnique({
        where: {
          companyId_scopeType_scopeId_ruleDomain_ruleKey: {
            companyId: tenant.companyId,
            scopeType: 'COMPANY',
            scopeId: tenant.companyId,
            ruleDomain: 'AUDIT_GATE',
            ruleKey: 'contract_gates',
          },
        },
      });
      const gatePayload = (gateConfig?.rulePayload || {}) as { repairCreditPost?: boolean };
      if (gatePayload.repairCreditPost) {
        await tx.repairWorkOrder.update({
          where: { id: order.id },
          data: { creditPostStatus: 'PENDING_POST', version: { increment: 1 } },
        });
        const approvalNo = `SP-GDZ-${Date.now().toString().slice(-5)}-${randomUUID().slice(0, 3).toUpperCase()}`;
        const approval = await tx.approvalInstance.create({
          data: {
            companyId: tenant.companyId,
            approvalNo,
            bizScene: 'REPAIR_CREDIT_POST',
            bizEntityType: 'RepairWorkOrder',
            bizEntityId: order.id,
            requiredAuthCode: 'approval:business:decide',
            storeId: order.storeId,
            applicantMemberId: tenant.memberId,
            auditStatus: 'PENDING',
            payloadSnapshot: {
              orderNo: order.orderNo,
              address: addrSnapshot,
              billAmount,
              direction,
              responsibility: order.responsibility,
            },
          },
        });
        return { pendingApproval: true, approvalId: approval.id, approvalNo: approval.approvalNo, billAmount };
      }

      const tDateStr = input.tradeDate || new Date().toISOString().slice(0, 10);
      const tDate = new Date(`${tDateStr}T00:00:00Z`);
      const billCode = `ZD-GD-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 3).toUpperCase()}`;

      const bill = await tx.financeBill.create({
        data: {
          companyId: tenant.companyId,
          billCode,
          storeId: order.storeId,
          housingId: order.room.housingId,
          roomId: order.roomId,
          sourceType: 'WORK_ORDER',
          tradeDirection: direction,
          counterpartyType: isTenantCharge ? 'TENANT' : order.responsibility,
          counterpartyName: isTenantCharge ? '租客维修承担方' : order.responsibility === 'LANDLORD' ? '业主维修承担方' : '维修配件商',
          propertyAddressSnapshot: addrSnapshot,
          houseCodeSnapshot: order.room.houseCode,
          billTerm: `工单入账 ${order.orderNo}`,
          tradeDate: tDate,
          receivableAmount: billAmount,
          realAmount: '0.00',
          debtAmount: billAmount,
          billStatus: 'PENDING',
          salesmanMemberId: tenant.memberId,
        },
      });

      await tx.financeBillItem.create({
        data: {
          companyId: tenant.companyId,
          billId: bill.id,
          billItemCode: `ZDMX-GD-${randomUUID().slice(0, 6).toUpperCase()}`,
          feeSubjectId: subj.id,
          level1Code: subj.groupCode,
          level2Code: subj.subjectCode,
          tradeDirection: direction,
          itemTradeDate: tDate,
          amount: billAmount,
          costBearingParty: order.responsibility === 'THIRD_PARTY' ? 'SHARED' : order.responsibility,
          remark: `${order.orderNo}：${order.description.slice(0, 120)}`,
        },
      });

      const updatedOrder = await tx.repairWorkOrder.update({
        where: { id: order.id },
        data: {
          creditPostStatus: 'POSTED',
          orderStatus: 'POSTED_TO_FINANCE',
          financeBillId: bill.id,
          confirmMemberId: tenant.memberId,
          version: { increment: 1 },
        },
      });

      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'RepairWorkOrder',
        entityId: order.id,
        actionCode: 'WORKORDER_POSTED_TO_FINANCE',
        actorMemberId: tenant.memberId,
        requestId: tenant.requestId,
        deltaAmount: billAmount,
        afterState: { billId: bill.id, billCode: bill.billCode, direction },
      });

      await appendOutboxEvent(tx, tenant.companyId, 'RepairWorkOrder', order.id, 'workorder.posted_to_finance', {
        billId: bill.id,
        billCode: bill.billCode,
        amount: billAmount,
      });

      return {
        orderId: updatedOrder.id,
        orderNo: updatedOrder.orderNo,
        orderStatus: updatedOrder.orderStatus,
        creditPostStatus: updatedOrder.creditPostStatus,
        financeBillId: bill.id,
        billCode: bill.billCode,
        billAmount,
        version: updatedOrder.version,
      };
    });
  }

  // ============================================================================
  // WeChat Service Matrix (Complains / Viewings / Checkout & Sublease Requests)
  // ============================================================================
  async listComplains(companyId: string, complainKind?: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const rows = await tx.weChatComplain.findMany({
        where: complainKind ? { complainKind } : {},
        include: {
          room: {
            select: {
              roomNumber: true,
              housing: { select: { doorNumber: true, community: { select: { communityName: true } } } },
            },
          },
        },
        orderBy: [{ isClosed: 'asc' }, { createdAt: 'desc' }],
      });
      return rows.map((c) => ({
        id: c.id,
        complainKind: c.complainKind,
        submitterName: c.submitterName,
        content: c.content,
        roomLabel: c.room
          ? `${c.room.housing.community.communityName} ${c.room.housing.doorNumber} · ${c.room.roomNumber}`
          : '企业服务反馈',
        isHandled: c.isHandled,
        handledAt: c.handledAt?.toISOString() ?? null,
        isClosed: c.isClosed,
        visitResultText: c.visitResultText,
        closedAt: c.closedAt?.toISOString() ?? null,
        createdAt: c.createdAt.toISOString(),
      }));
    });
  }

  async createComplain(
    companyId: string,
    input: { roomId?: string | null; complainKind: 'COMPLAIN' | 'SUGGESTION'; submitterName: string; content: string },
  ) {
    return this.prisma.withTenant(companyId, async (tx) => {
      return tx.weChatComplain.create({
        data: {
          companyId,
          roomId: input.roomId ?? null,
          complainKind: input.complainKind,
          submitterName: input.submitterName,
          content: input.content,
        },
      });
    });
  }

  async handleComplain(tenant: TenantContext, id: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.weChatComplain.findUnique({ where: { id } });
      if (!existing) throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Complain not found');
      return tx.weChatComplain.update({
        where: { id },
        data: { isHandled: true, handlerMemberId: tenant.memberId, handledAt: new Date() },
      });
    });
  }

  async closeComplain(tenant: TenantContext, id: string, visitResultText: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.weChatComplain.findUnique({ where: { id } });
      if (!existing) throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Complain not found');
      return tx.weChatComplain.update({
        where: { id },
        data: {
          isHandled: true,
          isClosed: true,
          visitResultText,
          resultVerifierId: tenant.memberId,
          closedAt: new Date(),
        },
      });
    });
  }

  async listViewings(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const rows = await tx.viewingAppointment.findMany({
        include: {
          room: {
            select: {
              roomNumber: true,
              houseCode: true,
              housing: { select: { doorNumber: true, community: { select: { communityName: true } } } },
            },
          },
        },
        orderBy: { lookingTime: 'desc' },
      });
      return rows.map((v) => ({
        id: v.id,
        roomId: v.roomId,
        roomLabel: `${v.room.housing.community.communityName} ${v.room.housing.doorNumber} · ${v.room.roomNumber}`,
        visitorName: v.visitorName,
        visitorPhoneMasked: v.visitorPhoneMasked,
        lookingTime: v.lookingTime.toISOString(),
        timeSlot: v.timeSlot,
        allowDirectEnter: v.allowDirectEnter,
        channelSource: v.channelSource,
        resultCode: v.resultCode,
        resultRemark: v.resultRemark,
      }));
    });
  }

  async createViewing(
    companyId: string,
    input: {
      roomId: string;
      agentMemberId?: string | null;
      visitorName: string;
      visitorPhone: string;
      lookingTime: string;
      timeSlot?: string | null;
      allowDirectEnter: boolean;
      channelSource?: string | null;
    },
  ) {
    return this.prisma.withTenant(companyId, async (tx) => {
      return tx.viewingAppointment.create({
        data: {
          companyId,
          roomId: input.roomId,
          agentMemberId: input.agentMemberId ?? null,
          visitorName: input.visitorName,
          visitorPhoneMasked: maskPhone(input.visitorPhone),
          lookingTime: new Date(input.lookingTime),
          timeSlot: input.timeSlot ?? null,
          allowDirectEnter: input.allowDirectEnter,
          channelSource: input.channelSource ?? '小程序预约',
        },
      });
    });
  }

  async updateViewingResult(companyId: string, id: string, resultCode: string, resultRemark?: string | null) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.viewingAppointment.findUnique({ where: { id } });
      if (!existing) throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Viewing not found');
      return tx.viewingAppointment.update({
        where: { id },
        data: { resultCode, resultRemark: resultRemark ?? null },
      });
    });
  }

  async issueViewingTempPassword(tenant: TenantContext, viewingId: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const viewing = await tx.viewingAppointment.findUnique({ where: { id: viewingId } });
      if (!viewing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Viewing not found');
      }
      if (!viewing.allowDirectEnter) {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.STATE_TRANSITION_INVALID,
          '当前约看单未勾选「允许直接进门看房」，严禁下发无人值守临时密码',
        );
      }
      const lock = await tx.smartDevice.findFirst({ where: { roomId: viewing.roomId, deviceType: 'SMART_LOCK' } });
      if (!lock) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '该房间暂未绑定智能门锁设备');
      }
      const now = new Date();
      const validEnd = new Date(now.getTime() + 2 * 3600_000);
      const passcodePlain = String(Math.floor(100000 + Math.random() * 899999));
      const pwd = await tx.lockPasswordAuth.create({
        data: {
          companyId: tenant.companyId,
          deviceId: lock.id,
          outPasswordId: `SEE-${randomUUID().slice(0, 6).toUpperCase()}`,
          holderName: `预约看房-${viewing.visitorName}`,
          authMode: 1,
          passwordType: 3,
          credentialEncrypted: encryptPii(passcodePlain),
          status: 'ACTIVE',
          autoFrozen: false,
          validStartAt: now,
          validEndAt: validEnd,
        },
      });
      await appendOutboxEvent(tx, tenant.companyId, 'LockPasswordAuth', pwd.id, 'iot.viewing_temp_password_issued', {
        viewingId: viewing.id,
        roomId: viewing.roomId,
        deviceId: lock.id,
      });
      return {
        passwordId: pwd.id,
        outPasswordId: pwd.outPasswordId,
        passcodePlain,
        deviceSerialNo: lock.deviceSerialNo,
        validEndAt: validEnd.toISOString(),
      };
    });
  }

  async listCheckoutSubleaseRequests(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const rows = await tx.checkoutSubleaseRequest.findMany({
        include: {
          contract: { select: { contractNo: true, counterpartyNameSnapshot: true } },
          room: {
            select: {
              roomNumber: true,
              housing: { select: { doorNumber: true, community: { select: { communityName: true } } } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });
      return rows.map((r) => ({
        id: r.id,
        contractId: r.contractId,
        contractNo: r.contract.contractNo,
        tenantName: r.contract.counterpartyNameSnapshot,
        roomId: r.roomId,
        roomLabel: `${r.room.housing.community.communityName} ${r.room.housing.doorNumber} · ${r.room.roomNumber}`,
        requestType: r.requestType,
        expectedDate: r.expectedDate.toISOString().slice(0, 10),
        reason: r.reason,
        refundAccountName: r.refundAccountName,
        refundBankName: r.refundBankName,
        refundAccountMasked: r.refundAccountMasked,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
      }));
    });
  }

  async createCheckoutSubleaseRequest(
    tenant: TenantContext,
    input: {
      contractId: string;
      requestType: 'CHECKOUT' | 'SUBLEASE';
      expectedDate: string;
      reason?: string | null;
      refundAccountName?: string | null;
      refundBankName?: string | null;
      refundBranchName?: string | null;
      refundAccountNo?: string | null;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const contract = await tx.contractTreaty.findFirst({ where: { id: input.contractId, deletedAt: null } });
      if (!contract || !contract.roomId) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Linked contract/room not found');
      }
      return tx.checkoutSubleaseRequest.create({
        data: {
          companyId: tenant.companyId,
          contractId: contract.id,
          roomId: contract.roomId,
          requestType: input.requestType,
          expectedDate: new Date(`${input.expectedDate}T00:00:00Z`),
          reason: input.reason ?? null,
          refundAccountName: input.refundAccountName ?? contract.counterpartyNameSnapshot,
          refundBankName: input.refundBankName ?? null,
          refundBranchName: input.refundBranchName ?? null,
          refundAccountEncrypted: input.refundAccountNo ? encryptPii(input.refundAccountNo) : null,
          refundAccountMasked: input.refundAccountNo ? maskBankAccount(input.refundAccountNo) : null,
          butlerMemberId: tenant.memberId,
          status: 'PENDING',
        },
      });
    });
  }

  async processCheckoutSubleaseRequest(
    tenant: TenantContext,
    id: string,
    input: { status: 'IN_PROGRESS' | 'APPROVED' | 'REJECTED'; butlerMemberId?: string | null },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.checkoutSubleaseRequest.findUnique({ where: { id } });
      if (!existing) throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Request not found');
      const updated = await tx.checkoutSubleaseRequest.update({
        where: { id },
        data: {
          status: input.status,
          ...(input.butlerMemberId ? { butlerMemberId: input.butlerMemberId } : {}),
        },
      });
      if (input.status === 'APPROVED') {
        await tx.room.update({
          where: { id: existing.roomId },
          data:
            existing.requestType === 'CHECKOUT'
              ? { treatCheckOut: true, version: { increment: 1 } }
              : { treatSublease: true, version: { increment: 1 } },
        });
      }
      return updated;
    });
  }

  // ============================================================================
  // HR Overview & 3-Split Payroll Engine
  // ============================================================================
  async getHrOverview(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const members = await tx.companyMember.findMany({
        include: {
          store: { select: { storeName: true } },
          position: { select: { roleName: true, dataRange: true } },
        },
        orderBy: [{ employmentStatus: 'asc' }, { createdAt: 'asc' }],
      });

      const statusCounts = { ACTIVE: 0, PROBATION: 0, RESIGNED: 0, TRANSFERRED: 0 };
      const byStore = new Map<string, number>();
      for (const m of members) {
        statusCounts[m.employmentStatus] = (statusCounts[m.employmentStatus] ?? 0) + 1;
        if (m.employmentStatus === 'ACTIVE' || m.employmentStatus === 'PROBATION') {
          byStore.set(m.store.storeName, (byStore.get(m.store.storeName) ?? 0) + 1);
        }
      }

      return {
        totalMembers: members.length,
        statusCounts,
        byStore: Array.from(byStore.entries()).map(([storeName, activeCount]) => ({ storeName, activeCount })),
        members: members.map((m) => ({
          id: m.id,
          userNumber: m.userNumber,
          displayName: m.displayName,
          storeId: m.storeId,
          storeName: m.store.storeName,
          positionName: m.position.roleName,
          dataRange: m.position.dataRange,
          employmentStatus: m.employmentStatus,
          joinedAt: (m.hireDate ?? m.createdAt).toISOString().slice(0, 10),
        })),
      };
    });
  }

  async listPayrolls(companyId: string, salaryMonth?: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const rows = await tx.hrPayrollBatch.findMany({
        where: salaryMonth ? { salaryMonth } : {},
        include: {
          member: {
            select: {
              displayName: true,
              userNumber: true,
              store: { select: { storeName: true } },
              position: { select: { roleName: true } },
            },
          },
        },
        orderBy: [{ salaryMonth: 'desc' }, { createdAt: 'desc' }],
      });

      return rows.map((p) => ({
        id: p.id,
        memberId: p.memberId,
        displayName: p.member.displayName,
        userNumber: p.member.userNumber,
        storeName: p.member.store.storeName,
        positionName: p.member.position.roleName,
        salaryMonth: p.salaryMonth,
        baseSalary: toMoneyStr(p.baseSalary),
        commissionPay: toMoneyStr(p.commissionPay),
        deductAmount: toMoneyStr(p.deductAmount),
        insuranceAmount: toMoneyStr(p.insuranceAmount),
        taxAmount: toMoneyStr(p.taxAmount),
        netPayAmount: toMoneyStr(p.netPayAmount),
        payoutSplits: p.payoutSplits,
        auditStatus: p.auditStatus,
        reviewStatus: p.reviewStatus,
      }));
    });
  }

  async createPayrollBatch(
    companyId: string,
    input: {
      memberId: string;
      salaryMonth: string;
      baseSalary: string;
      commissionPay: string;
      deductAmount: string;
      insuranceAmount: string;
      taxAmount: string;
      payoutSplits: Array<{ batchNo: number; ratioPct: number; amount: string; debtDeduct: string; payDate: string }>;
    },
  ) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const gross = addMoney(input.baseSalary, input.commissionPay);
      const deductions = addMoney(addMoney(input.deductAmount, input.insuranceAmount), input.taxAmount);
      const netPayAmount = subMoney(gross, deductions);

      const splits =
        input.payoutSplits.length > 0
          ? input.payoutSplits
          : [{ batchNo: 1, ratioPct: 100, amount: netPayAmount, debtDeduct: '0.00', payDate: `${input.salaryMonth}-15` }];

      const saved = await tx.hrPayrollBatch.upsert({
        where: { companyId_memberId_salaryMonth: { companyId, memberId: input.memberId, salaryMonth: input.salaryMonth } },
        create: {
          companyId,
          memberId: input.memberId,
          salaryMonth: input.salaryMonth,
          baseSalary: input.baseSalary,
          commissionPay: input.commissionPay,
          deductAmount: input.deductAmount,
          insuranceAmount: input.insuranceAmount,
          taxAmount: input.taxAmount,
          netPayAmount,
          payoutSplits: splits as Prisma.InputJsonValue,
        },
        update: {
          baseSalary: input.baseSalary,
          commissionPay: input.commissionPay,
          deductAmount: input.deductAmount,
          insuranceAmount: input.insuranceAmount,
          taxAmount: input.taxAmount,
          netPayAmount,
          payoutSplits: splits as Prisma.InputJsonValue,
        },
      });
      return { id: saved.id, salaryMonth: saved.salaryMonth, netPayAmount: toMoneyStr(saved.netPayAmount) };
    });
  }

  async auditPayrollBatch(companyId: string, id: string, stage: 'AUDIT' | 'REVIEW', decision: 'APPROVED' | 'REJECTED') {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.hrPayrollBatch.findUnique({ where: { id } });
      if (!existing) throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Payroll batch not found');
      if (stage === 'REVIEW' && existing.auditStatus !== 'APPROVED') {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.STATE_TRANSITION_INVALID,
          '薪资批次需先完成初审 (AUDIT) 后方可进入复核 (REVIEW)',
        );
      }
      return tx.hrPayrollBatch.update({
        where: { id },
        data: stage === 'AUDIT' ? { auditStatus: decision } : { reviewStatus: decision },
      });
    });
  }

  // ============================================================================
  // QFT Boss Dashboard & 4 Analytics Reports
  // ============================================================================
  async getDashboardData(tenant: TenantContext) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const roomWhere = buildRoomDataScopeWhere(tenant) as Prisma.RoomWhereInput;
      const rooms = await tx.room.findMany({
        where: roomWhere,
        select: { businessType: true, leaseState: true, isFrozen: true, isDirty: true, isConfiguring: true, vacantDays: true, pricingAmount: true },
      });

      const byBusinessType = {
        JOINT: { total: 0, leased: 0, vacant: 0, reserved: 0 },
        WHOLE: { total: 0, leased: 0, vacant: 0, reserved: 0 },
        CENTRALIZED: { total: 0, leased: 0, vacant: 0, reserved: 0 },
      };
      const vacancyBuckets = { d0_7: 0, d8_15: 0, d16_30: 0, d30plus: 0 };
      let leasedRooms = 0;
      let vacantRooms = 0;
      let reservedRooms = 0;
      let expiredRooms = 0;
      let expectedMonthlyRentTotal = '0.00';

      for (const r of rooms) {
        expectedMonthlyRentTotal = addMoney(expectedMonthlyRentTotal, r.pricingAmount);
        if (r.leaseState === 'LEASED') leasedRooms += 1;
        if (r.leaseState === 'RESERVED') reservedRooms += 1;
        if (r.leaseState === 'EXPIRED') expiredRooms += 1;
        if (r.leaseState === 'VACANT') {
          vacantRooms += 1;
          if (r.vacantDays <= 7) vacancyBuckets.d0_7 += 1;
          else if (r.vacantDays <= 15) vacancyBuckets.d8_15 += 1;
          else if (r.vacantDays <= 30) vacancyBuckets.d16_30 += 1;
          else vacancyBuckets.d30plus += 1;
        }
        const b = byBusinessType[r.businessType];
        if (b) {
          b.total += 1;
          if (r.leaseState === 'LEASED') b.leased += 1;
          if (r.leaseState === 'VACANT') b.vacant += 1;
          if (r.leaseState === 'RESERVED') b.reserved += 1;
        }
      }

      const [contracts, bills, devices, workOrders, approvals, alerts, reserveHousings, reserveCustomers] = await Promise.all([
        tx.contractTreaty.findMany({ where: { deletedAt: null, rentType: 'TENANT_RECEIVABLE' }, select: { contractStatus: true, contractEnd: true } }),
        tx.financeBill.findMany({ where: { deletedAt: null, billStatus: { not: 'CANCELLED' } }, select: { tradeDirection: true, billStatus: true, debtAmount: true, realAmount: true, isOverdue: true, overdueDays: true } }),
        tx.smartDevice.findMany({ select: { onlineState: true, relayState: true, lowBatteryFlag: true, abnormalCode: true } }),
        tx.repairWorkOrder.findMany({ select: { orderStatus: true, creditPostStatus: true } }),
        tx.approvalInstance.count({ where: { auditStatus: { in: ['PENDING', 'IN_REVIEW'] } } }),
        tx.auditTodoAlert.count({ where: { isAcknowledged: false } }),
        tx.reserveHousing.count({ where: { deletedAt: null, auditStatus: 'PENDING' } }),
        tx.reserveCustomer.count({ where: { deletedAt: null, clientState: 'FOLLOWING' } }),
      ]);

      const now = Date.now();
      const in30Days = now + 30 * 86400000;
      const contractSummary = {
        total: contracts.length,
        active: contracts.filter((c) => c.contractStatus === 'ACTIVE').length,
        toBeSigned: contracts.filter((c) => c.contractStatus === 'TO_BE_SIGNED').length,
        willExpireIn30Days: contracts.filter((c) => c.contractStatus === 'ACTIVE' && c.contractEnd.getTime() <= in30Days && c.contractEnd.getTime() >= now).length,
      };

      let openReceivableDebt = '0.00';
      let openPayableDebt = '0.00';
      let settledReceivable = '0.00';
      const overdueBuckets = { d1_3: 0, d4_7: 0, d8_15: 0, d15plus: 0, totalOverdue: 0 };

      for (const b of bills) {
        if (b.tradeDirection === 'RECEIVABLE') {
          openReceivableDebt = addMoney(openReceivableDebt, b.debtAmount);
          settledReceivable = addMoney(settledReceivable, b.realAmount);
          if ((b.isOverdue || b.overdueDays > 0) && b.billStatus !== 'SETTLED') {
            overdueBuckets.totalOverdue += 1;
            if (b.overdueDays <= 3) overdueBuckets.d1_3 += 1;
            else if (b.overdueDays <= 7) overdueBuckets.d4_7 += 1;
            else if (b.overdueDays <= 15) overdueBuckets.d8_15 += 1;
            else overdueBuckets.d15plus += 1;
          }
        } else {
          openPayableDebt = addMoney(openPayableDebt, b.debtAmount);
        }
      }

      return {
        roomOverview: {
          totalRooms: rooms.length,
          leasedRooms,
          vacantRooms,
          reservedRooms,
          expiredRooms,
          occupancyRate: rooms.length > 0 ? Number(((leasedRooms / rooms.length) * 100).toFixed(1)) : 0,
          expectedMonthlyRentTotal,
          byBusinessType,
          vacancyBuckets,
        },
        contractSummary,
        financeSummary: { openReceivableDebt, openPayableDebt, settledReceivable, overdueBuckets },
        iotSummary: {
          total: devices.length,
          onlineTotal: devices.filter((d) => d.onlineState === 1).length,
          offlineTotal: devices.filter((d) => d.onlineState === 0).length,
          offTotal: devices.filter((d) => d.relayState === 0).length,
          lowBatteryTotal: devices.filter((d) => d.lowBatteryFlag).length,
        },
        operationsSummary: {
          openWorkOrders: workOrders.filter((w) => w.orderStatus !== 'CLOSED_ARCHIVED' && w.orderStatus !== 'CANCELLED').length,
          unpostedWorkOrders: workOrders.filter((w) => w.creditPostStatus === 'UNPOSTED').length,
          pendingApprovals: approvals,
          unackedAlerts: alerts,
          reserveHousingsPending: reserveHousings,
          reserveCustomersFollowing: reserveCustomers,
        },
      };
    });
  }

  async getReportsSummary(tenant: TenantContext) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const [stores, rooms, contracts, members, bills, flows, payouts] = await Promise.all([
        tx.storeFront.findMany({ where: { deletedAt: null }, select: { id: true, storeName: true } }),
        tx.room.findMany({ where: { deletedAt: null }, select: { storeId: true, businessType: true, leaseState: true, pricingAmount: true } }),
        tx.contractTreaty.findMany({
          where: { deletedAt: null },
          select: { id: true, contractNo: true, rentType: true, businessType: true, contractStatus: true, counterpartyNameSnapshot: true, propertyAddressSnapshot: true, salesmanMemberId: true, rentPrice: true, checkoutAt: true, checkoutTypeCode: true },
        }),
        tx.companyMember.findMany({ select: { id: true, displayName: true, store: { select: { storeName: true } } } }),
        tx.financeBill.findMany({ where: { deletedAt: null, billStatus: { not: 'CANCELLED' } }, select: { tradeDirection: true, receivableAmount: true, realAmount: true, debtAmount: true } }),
        tx.financeFlowRecord.count({ where: { isReversed: false } }),
        tx.entrustPayoutOrder.findMany({ where: { orderStatus: 'SUCCESS' }, select: { finalNetAmount: true, platformFee: true, channelFee: true } }),
      ]);

      const storeMap = new Map(stores.map((s) => [s.id, s.storeName]));
      const opGroup = new Map<string, { storeName: string; businessType: string; totalRooms: number; leasedRooms: number; vacantRooms: number; monthlyRentTotal: string }>();

      for (const r of rooms) {
        const sName = storeMap.get(r.storeId) ?? '未知门店';
        const key = `${r.storeId}:${r.businessType}`;
        const cur = opGroup.get(key) ?? { storeName: sName, businessType: r.businessType, totalRooms: 0, leasedRooms: 0, vacantRooms: 0, monthlyRentTotal: '0.00' };
        cur.totalRooms += 1;
        if (r.leaseState === 'LEASED') cur.leasedRooms += 1;
        if (r.leaseState === 'VACANT') cur.vacantRooms += 1;
        cur.monthlyRentTotal = addMoney(cur.monthlyRentTotal, r.pricingAmount);
        opGroup.set(key, cur);
      }

      const memberMap = new Map(members.map((m) => [m.id, { displayName: m.displayName, storeName: m.store.storeName }]));
      const perfMap = new Map<string, { salesmanName: string; storeName: string; tenantDeals: number; landlordDeals: number; activeMonthlyVolume: string }>();

      for (const c of contracts) {
        if (!c.salesmanMemberId) continue;
        const mInfo = memberMap.get(c.salesmanMemberId);
        const cur = perfMap.get(c.salesmanMemberId) ?? {
          salesmanName: mInfo?.displayName ?? '未分配',
          storeName: mInfo?.storeName ?? '未知门店',
          tenantDeals: 0,
          landlordDeals: 0,
          activeMonthlyVolume: '0.00',
        };
        if (c.rentType === 'TENANT_RECEIVABLE') cur.tenantDeals += 1;
        else cur.landlordDeals += 1;
        if (c.contractStatus === 'ACTIVE') cur.activeMonthlyVolume = addMoney(cur.activeMonthlyVolume, c.rentPrice);
        perfMap.set(c.salesmanMemberId, cur);
      }

      let recTotal = '0.00';
      let recSettled = '0.00';
      let recDebt = '0.00';
      let payTotal = '0.00';
      let paySettled = '0.00';
      let payDebt = '0.00';
      for (const b of bills) {
        if (b.tradeDirection === 'RECEIVABLE') {
          recTotal = addMoney(recTotal, b.receivableAmount);
          recSettled = addMoney(recSettled, b.realAmount);
          recDebt = addMoney(recDebt, b.debtAmount);
        } else {
          payTotal = addMoney(payTotal, b.receivableAmount);
          paySettled = addMoney(paySettled, b.realAmount);
          payDebt = addMoney(payDebt, b.debtAmount);
        }
      }

      let payoutNetTotal = '0.00';
      let payoutFeeTotal = '0.00';
      for (const p of payouts) {
        payoutNetTotal = addMoney(payoutNetTotal, p.finalNetAmount);
        payoutFeeTotal = addMoney(payoutFeeTotal, addMoney(p.platformFee, p.channelFee));
      }

      const checkouts = contracts
        .filter((c) => c.contractStatus === 'SETTLED_CLOSED' || c.checkoutAt !== null)
        .map((c) => ({
          id: c.id,
          contractNo: c.contractNo,
          rentType: c.rentType,
          counterpartyName: c.counterpartyNameSnapshot,
          propertyAddress: c.propertyAddressSnapshot,
          rentPrice: toMoneyStr(c.rentPrice),
          checkoutAt: c.checkoutAt?.toISOString().slice(0, 10) ?? null,
          checkoutTypeCode: c.checkoutTypeCode,
        }));

      return {
        operationByStore: Array.from(opGroup.values()).map((o) => ({
          ...o,
          occupancyRate: o.totalRooms > 0 ? Number(((o.leasedRooms / o.totalRooms) * 100).toFixed(1)) : 0,
        })),
        performanceBySalesman: Array.from(perfMap.values()),
        financeSummary: {
          receivableTotal: recTotal,
          receivableSettled: recSettled,
          receivableDebt: recDebt,
          payableTotal: payTotal,
          payableSettled: paySettled,
          payableDebt: payDebt,
          validFlowCount: flows,
          payoutSuccessNetTotal: payoutNetTotal,
          payoutFeeTotal,
        },
        checkoutStats: {
          totalCheckouts: checkouts.length,
          recentCheckouts: checkouts,
        },
      };
    });
  }
}
