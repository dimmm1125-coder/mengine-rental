import { HttpStatus, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '@mengine/contracts';
import { encryptPii, maskPhone, toMoneyStr } from '@mengine/domain-rules';
import { appendAuditLog } from '../../common/outbox.service';
import type { Prisma } from '@mengine/database';
import {
  assertRoomOperationalInScope,
  assertStoreIdInTenantScope,
  buildPrimaryRoomOperationalScopeWhere,
  isStoreIdInTenantScope,
  isUnrestrictedScope,
  resolveAllowedStoreIds,
} from '../../common/data-scope.helper';
import { buildQftExcelBuffer } from '../../common/excel.util';
import { DomainHttpException } from '../../common/http-envelope';
import type { TenantContext } from '../../common/tenant.context';
import { TenantPrismaService } from '../../common/tenant-prisma.service';

export interface AdminAppListResult {
  summary: {
    total: number;
    pendingCount: number;
    approvedCount: number;
    rejectedCount: number;
    monthLeaveHours: number;
    monthReimburseAmount: string;
    monthPurchaseAmount: string;
  };
  items: Array<{
    id: string;
    applicationNo: string;
    category: string;
    subType: string;
    title: string;
    reason: string;
    applicantMemberId: string;
    applicantName: string;
    storeId: string | null;
    storeName: string | null;
    leaveCategory: string | null;
    startAt: string | null;
    endAt: string | null;
    durationHours: string;
    deductAmount: string;
    amount: string;
    detailItems: unknown;
    status: string;
    approverName: string | null;
    ccMemberIds: unknown;
    decisionComment: string | null;
    decidedAt: string | null;
    stepLogs: unknown;
    createdAt: string;
  }>;
}

export interface HrDutiesListResult {
  summary: {
    total: number;
    activeCount: number;
    totalRewardCount: number;
    totalPenaltyCount: number;
  };
  items: Array<{
    id: string;
    positionId: string | null;
    positionName: string;
    dutyCategory: string;
    dutyTitle: string;
    assessmentStandard: string;
    frequency: string;
    rewardAmount: string;
    penaltyAmount: string;
    rewardCount: number;
    penaltyCount: number;
    isActive: boolean;
    sortOrder: number;
    execLogs: unknown;
    updatedAt: string;
  }>;
}

export interface HrOutingsListResult {
  summary: {
    total: number;
    outCount: number;
    returnedCount: number;
    avgDurationMinutes: number;
  };
  items: Array<{
    id: string;
    memberId: string;
    memberName: string;
    storeId: string | null;
    storeName: string | null;
    outingType: string;
    destination: string;
    purpose: string;
    relatedRoomLabel: string | null;
    departAt: string;
    expectedReturnAt: string | null;
    actualReturnAt: string | null;
    durationMinutes: number;
    status: string;
    returnRemark: string | null;
    approverName: string | null;
  }>;
}

export interface HrWarehouseItemsResult {
  summary: {
    warehouseCount: number;
    itemSkuCount: number;
    totalQty: number;
    totalValuation: string;
    lowStockCount: number;
  };
  warehouses: Array<{
    id: string;
    warehouseCode: string;
    warehouseName: string;
    storeId: string | null;
    storeName: string | null;
    managerName: string | null;
    address: string | null;
    isActive: boolean;
    itemCount: number;
    totalQty: number;
  }>;
  items: Array<{
    id: string;
    warehouseId: string;
    warehouseName: string;
    itemCode: string;
    itemName: string;
    goodsType: string;
    goodsSource: string;
    specModel: string | null;
    unit: string;
    unitPrice: string;
    currentQty: number;
    minAlertQty: number;
    isLowStock: boolean;
    remark: string | null;
    updatedAt: string;
  }>;
}

export interface WechatAnnouncementsListResult {
  summary: {
    total: number;
    publishedCount: number;
    pinnedCount: number;
    totalReads: number;
  };
  items: Array<{
    id: string;
    title: string;
    category: string;
    audience: string;
    content: string;
    isPinned: boolean;
    status: string;
    readCount: number;
    publisherName: string;
    publishedAt: string | null;
    createdAt: string;
  }>;
}

export interface WechatLandlordJoinsResult {
  summary: {
    total: number;
    newCount: number;
    followingCount: number;
    convertedCount: number;
  };
  items: Array<{
    id: string;
    landlordName: string;
    phoneMasked: string;
    cityName: string | null;
    areaName: string | null;
    communityName: string;
    doorAddress: string | null;
    layoutText: string | null;
    areaSqm: string | null;
    expectedRent: string | null;
    joinMethod: string;
    status: string;
    progressResult: string | null;
    storeId: string | null;
    storeName: string | null;
    assigneeName: string | null;
    convertedReserveHousingId: string | null;
    remark: string | null;
    followLogs: unknown;
    createdAt: string;
  }>;
}

export interface WechatReviewsListResult {
  summary: {
    total: number;
    avgOverallScore: string;
    goodRatePct: string;
    lowScoreCount: number;
    pendingVisitCount: number;
    visitCompletionPct: string;
  };
  items: Array<{
    id: string;
    roomId: string | null;
    roomAddress: string;
    storeId: string | null;
    storeName: string | null;
    tenantName: string;
    tenantPhoneMasked: string;
    sceneType: string;
    overallScore: number;
    responseScore: number;
    attitudeScore: number;
    professionalScore: number;
    tags: unknown;
    comment: string;
    isLowScore: boolean;
    butlerName: string | null;
    followStatus: string;
    followNote: string | null;
    followByName: string | null;
    followedAt: string | null;
    createdAt: string;
  }>;
}

@Injectable()
export class QftAdminWechatService {
  constructor(private readonly prisma: TenantPrismaService) {}

  // ==========================================================================
  // 1. 审批中心 · 申请管理 (考勤/报销/采购/其他)
  // ==========================================================================

  private computeDefaultLeaveDeduction(leaveCategory: string | null | undefined, hours: number): string {
    if (!leaveCategory || hours <= 0) return '0.00';
    if (leaveCategory === 'PERSONAL') return (hours * 37.5).toFixed(2);
    if (leaveCategory === 'SICK') return (hours * 15).toFixed(2);
    return '0.00';
  }

  async listAdminApplications(
    tenant: TenantContext,
    query: { category?: string; status?: string; scope?: string; keyword?: string },
  ): Promise<AdminAppListResult> {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const allRaw = await tx.adminApprovalApplication.findMany({
        orderBy: [{ createdAt: 'desc' }],
        take: 300,
      });
      const unrestricted = isUnrestrictedScope(tenant);
      const allowedStores = new Set(resolveAllowedStoreIds(tenant) ?? []);
      const all = unrestricted
        ? allRaw
        : allRaw.filter((row) => {
            const cc = Array.isArray(row.ccMemberIds) ? (row.ccMemberIds as string[]) : [];
            if (row.applicantMemberId === tenant.memberId || cc.includes(tenant.memberId)) return true;
            if (tenant.dataRange === 'SELF') return false;
            return Boolean(row.storeId && allowedStores.has(row.storeId));
          });

      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);

      const filtered = all.filter((row) => {
        if (query.category && row.category !== query.category) return false;
        if (query.status && row.status !== query.status) return false;
        if (query.scope === 'MINE' && row.applicantMemberId !== tenant.memberId) return false;
        if (query.scope === 'TODO' && row.status !== 'PENDING') return false;
        if (query.scope === 'CC') {
          const cc = Array.isArray(row.ccMemberIds) ? (row.ccMemberIds as string[]) : [];
          if (!cc.includes(tenant.memberId)) return false;
        }
        if (query.keyword) {
          const kw = query.keyword.toLowerCase();
          const hit =
            row.applicationNo.toLowerCase().includes(kw) ||
            row.title.toLowerCase().includes(kw) ||
            row.applicantName.toLowerCase().includes(kw) ||
            row.reason.toLowerCase().includes(kw);
          if (!hit) return false;
        }
        return true;
      });

      const monthApps = all.filter((r) => r.createdAt >= monthStart && r.status !== 'WITHDRAWN' && r.status !== 'REJECTED');
      const monthLeaveHours = monthApps
        .filter((r) => r.category === 'ATTENDANCE' && r.subType === 'LEAVE')
        .reduce((acc, r) => acc + Number(r.durationHours), 0);
      const monthReimburseAmount = monthApps
        .filter((r) => r.category === 'REIMBURSE')
        .reduce((acc, r) => acc + Number(r.amount), 0);
      const monthPurchaseAmount = monthApps
        .filter((r) => r.category === 'PURCHASE')
        .reduce((acc, r) => acc + Number(r.amount), 0);

      return {
        summary: {
          total: all.length,
          pendingCount: all.filter((r) => r.status === 'PENDING').length,
          approvedCount: all.filter((r) => r.status === 'APPROVED').length,
          rejectedCount: all.filter((r) => r.status === 'REJECTED').length,
          monthLeaveHours: Number(monthLeaveHours.toFixed(1)),
          monthReimburseAmount: monthReimburseAmount.toFixed(2),
          monthPurchaseAmount: monthPurchaseAmount.toFixed(2),
        },
        items: filtered.map((r) => ({
          id: r.id,
          applicationNo: r.applicationNo,
          category: r.category,
          subType: r.subType,
          title: r.title,
          reason: r.reason,
          applicantMemberId: r.applicantMemberId,
          applicantName: r.applicantName,
          storeId: r.storeId,
          storeName: r.storeName,
          leaveCategory: r.leaveCategory,
          startAt: r.startAt ? r.startAt.toISOString() : null,
          endAt: r.endAt ? r.endAt.toISOString() : null,
          durationHours: Number(r.durationHours).toFixed(2),
          deductAmount: toMoneyStr(r.deductAmount),
          amount: toMoneyStr(r.amount),
          detailItems: r.detailItems,
          status: r.status,
          approverName: r.approverName,
          ccMemberIds: r.ccMemberIds,
          decisionComment: r.decisionComment,
          decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
          stepLogs: r.stepLogs,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    });
  }

  async createAdminApplication(
    tenant: TenantContext,
    input: {
      category: 'ATTENDANCE' | 'REIMBURSE' | 'PURCHASE' | 'OTHER';
      subType: string;
      title: string;
      reason: string;
      storeId?: string | null;
      leaveCategory?: string | null;
      startAt?: string | null;
      endAt?: string | null;
      durationHours?: number;
      deductAmount?: string;
      amount?: string;
      detailItems?: Array<{ itemName: string; qty: number; unitPrice: string; subtotal: string; remark?: string }>;
      ccMemberIds?: string[];
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const targetStoreId = input.storeId || tenant.storeId;
      const store = targetStoreId ? await tx.storeFront.findFirst({ where: { id: targetStoreId } }) : null;
      const prefixMap: Record<string, string> = {
        ATTENDANCE: 'SQ-KQ',
        REIMBURSE: 'SQ-BX',
        PURCHASE: 'SQ-CG',
        OTHER: 'SQ-QT',
      };
      const applicationNo = `${prefixMap[input.category] || 'SQ'}-${Date.now().toString().slice(-8)}-${Math.floor(10 + Math.random() * 89)}`;
      const computedAmount =
        input.amount !== undefined
          ? input.amount
          : (input.detailItems || []).reduce((acc, it) => acc + Number(it.subtotal || 0), 0).toFixed(2);
      const durationHours = input.durationHours ?? 0;
      const deductAmount =
        input.deductAmount !== undefined
          ? input.deductAmount
          : input.category === 'ATTENDANCE' && input.subType === 'LEAVE'
            ? this.computeDefaultLeaveDeduction(input.leaveCategory, durationHours)
            : '0.00';

      const created = await tx.adminApprovalApplication.create({
        data: {
          companyId: tenant.companyId,
          applicationNo,
          category: input.category,
          subType: input.subType,
          title: input.title,
          reason: input.reason,
          applicantMemberId: tenant.memberId,
          applicantName: tenant.displayName,
          storeId: store?.id || null,
          storeName: store?.storeName || null,
          leaveCategory: input.leaveCategory ?? null,
          startAt: input.startAt ? new Date(input.startAt) : null,
          endAt: input.endAt ? new Date(input.endAt) : null,
          durationHours: durationHours.toFixed(2),
          deductAmount,
          amount: computedAmount,
          detailItems: (input.detailItems || []) as Prisma.InputJsonValue,
          status: 'PENDING',
          ccMemberIds: (input.ccMemberIds || []) as Prisma.InputJsonValue,
          stepLogs: [
            {
              action: 'SUBMIT',
              actorName: tenant.displayName,
              comment: '提交申请单',
              at: new Date().toISOString(),
            },
          ] as Prisma.InputJsonValue,
        },
      });

      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'AdminApprovalApplication',
        entityId: created.id,
        actionCode: 'ADMIN_APPLICATION_CREATE',
        actorMemberId: tenant.memberId,
        requestId: tenant.requestId,
        afterState: {
          applicationNo: created.applicationNo,
          category: created.category,
          title: created.title,
        },
      });

      return { id: created.id, applicationNo: created.applicationNo, status: created.status };
    });
  }

  async decideAdminApplication(
    tenant: TenantContext,
    id: string,
    input: { decision: 'APPROVE' | 'REJECT' | 'WITHDRAW'; comment?: string; deductAmount?: string },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.adminApprovalApplication.findFirst({ where: { id } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '申请单不存在');
      }
      if (!isUnrestrictedScope(tenant)) {
        const isSelfApplicant = existing.applicantMemberId === tenant.memberId;
        const inStoreScope = existing.storeId ? isStoreIdInTenantScope(tenant, existing.storeId) : false;
        if (!isSelfApplicant && (tenant.dataRange === 'SELF' || !inStoreScope)) {
          throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '申请单不存在');
        }
      }
      if (existing.status !== 'PENDING') {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.STATE_TRANSITION_INVALID, '当前申请单已办结，不能重复审批或撤回');
      }

      const nextStatus =
        input.decision === 'APPROVE' ? 'APPROVED' : input.decision === 'REJECT' ? 'REJECTED' : 'WITHDRAWN';
      const prevLogs = Array.isArray(existing.stepLogs) ? (existing.stepLogs as Array<Record<string, unknown>>) : [];
      const nextLogs = [
        ...prevLogs,
        {
          action: input.decision,
          actorName: tenant.displayName,
          comment: input.comment || (input.decision === 'APPROVE' ? '同意通过' : input.decision === 'REJECT' ? '审批驳回' : '申请人撤回'),
          at: new Date().toISOString(),
        },
      ];

      const updated = await tx.adminApprovalApplication.update({
        where: { id },
        data: {
          status: nextStatus,
          approverMemberId: tenant.memberId,
          approverName: tenant.displayName,
          decisionComment: input.comment ?? null,
          decidedAt: new Date(),
          ...(input.deductAmount !== undefined ? { deductAmount: input.deductAmount } : {}),
          stepLogs: nextLogs as Prisma.InputJsonValue,
        },
      });

      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'AdminApprovalApplication',
        entityId: updated.id,
        actionCode: `ADMIN_APPLICATION_${input.decision}`,
        actorMemberId: tenant.memberId,
        requestId: tenant.requestId,
        afterState: {
          applicationNo: updated.applicationNo,
          status: updated.status,
          deductAmount: toMoneyStr(updated.deductAmount),
        },
      });

      return { id: updated.id, status: updated.status, deductAmount: toMoneyStr(updated.deductAmount) };
    });
  }

  async deleteAdminApplication(tenant: TenantContext, id: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.adminApprovalApplication.findFirst({ where: { id } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '申请单不存在');
      }
      if (!isUnrestrictedScope(tenant)) {
        const isSelfApplicant = existing.applicantMemberId === tenant.memberId;
        const inStoreScope = existing.storeId ? isStoreIdInTenantScope(tenant, existing.storeId) : false;
        if (!isSelfApplicant && (tenant.dataRange === 'SELF' || !inStoreScope)) {
          throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '申请单不存在');
        }
      }
      await tx.adminApprovalApplication.delete({ where: { id } });
      return { deleted: true, id };
    });
  }

  // ==========================================================================
  // 2. 人事行政 · 工作职责
  // ==========================================================================

  async listHrDuties(
    companyId: string,
    query: { positionId?: string; dutyCategory?: string; keyword?: string },
  ): Promise<HrDutiesListResult> {
    return this.prisma.withTenant(companyId, async (tx) => {
      const all = await tx.hrJobDuty.findMany({
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      });

      const filtered = all.filter((d) => {
        if (query.positionId && d.positionId !== query.positionId) return false;
        if (query.dutyCategory && d.dutyCategory !== query.dutyCategory) return false;
        if (query.keyword) {
          const kw = query.keyword.toLowerCase();
          if (
            !d.dutyTitle.toLowerCase().includes(kw) &&
            !d.positionName.toLowerCase().includes(kw) &&
            !d.assessmentStandard.toLowerCase().includes(kw)
          ) {
            return false;
          }
        }
        return true;
      });

      return {
        summary: {
          total: all.length,
          activeCount: all.filter((d) => d.isActive).length,
          totalRewardCount: all.reduce((acc, d) => acc + d.rewardCount, 0),
          totalPenaltyCount: all.reduce((acc, d) => acc + d.penaltyCount, 0),
        },
        items: filtered.map((d) => ({
          id: d.id,
          positionId: d.positionId,
          positionName: d.positionName,
          dutyCategory: d.dutyCategory,
          dutyTitle: d.dutyTitle,
          assessmentStandard: d.assessmentStandard,
          frequency: d.frequency,
          rewardAmount: toMoneyStr(d.rewardAmount),
          penaltyAmount: toMoneyStr(d.penaltyAmount),
          rewardCount: d.rewardCount,
          penaltyCount: d.penaltyCount,
          isActive: d.isActive,
          sortOrder: d.sortOrder,
          execLogs: d.execLogs,
          updatedAt: d.updatedAt.toISOString(),
        })),
      };
    });
  }

  async upsertHrDuty(
    tenant: TenantContext,
    id: string | null,
    input: {
      positionId?: string | null;
      positionName: string;
      dutyCategory: string;
      dutyTitle: string;
      assessmentStandard: string;
      frequency: string;
      rewardAmount: string;
      penaltyAmount: string;
      isActive: boolean;
      sortOrder: number;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      if (id) {
        const existing = await tx.hrJobDuty.findFirst({ where: { id } });
        if (!existing) {
          throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '工作职责条目不存在');
        }
        const updated = await tx.hrJobDuty.update({
          where: { id },
          data: {
            positionId: input.positionId ?? null,
            positionName: input.positionName,
            dutyCategory: input.dutyCategory,
            dutyTitle: input.dutyTitle,
            assessmentStandard: input.assessmentStandard,
            frequency: input.frequency,
            rewardAmount: input.rewardAmount,
            penaltyAmount: input.penaltyAmount,
            isActive: input.isActive,
            sortOrder: input.sortOrder,
          },
        });
        return { id: updated.id, dutyTitle: updated.dutyTitle };
      }

      const created = await tx.hrJobDuty.create({
        data: {
          companyId: tenant.companyId,
          positionId: input.positionId ?? null,
          positionName: input.positionName,
          dutyCategory: input.dutyCategory,
          dutyTitle: input.dutyTitle,
          assessmentStandard: input.assessmentStandard,
          frequency: input.frequency,
          rewardAmount: input.rewardAmount,
          penaltyAmount: input.penaltyAmount,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
        },
      });
      return { id: created.id, dutyTitle: created.dutyTitle };
    });
  }

  async executeHrDuty(
    tenant: TenantContext,
    id: string,
    input: { type: 'REWARD' | 'PENALTY'; memberName: string; amount?: string; remark?: string },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const duty = await tx.hrJobDuty.findFirst({ where: { id } });
      if (!duty) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '工作职责条目不存在');
      }
      const amt = input.amount ?? (input.type === 'REWARD' ? toMoneyStr(duty.rewardAmount) : toMoneyStr(duty.penaltyAmount));
      const prevLogs = Array.isArray(duty.execLogs) ? (duty.execLogs as Array<Record<string, unknown>>) : [];
      const nextLogs = [
        {
          id: `${Date.now()}`,
          type: input.type,
          memberName: input.memberName,
          amount: amt,
          remark: input.remark || (input.type === 'REWARD' ? '达成岗位考核标准给予激励' : '未按标准执行予以扣罚'),
          operatorName: tenant.displayName,
          createdAt: new Date().toISOString(),
        },
        ...prevLogs,
      ].slice(0, 50);

      const updated = await tx.hrJobDuty.update({
        where: { id },
        data: {
          ...(input.type === 'REWARD'
            ? { rewardCount: duty.rewardCount + 1 }
            : { penaltyCount: duty.penaltyCount + 1 }),
          execLogs: nextLogs as Prisma.InputJsonValue,
        },
      });

      return {
        id: updated.id,
        rewardCount: updated.rewardCount,
        penaltyCount: updated.penaltyCount,
      };
    });
  }

  async deleteHrDuty(companyId: string, id: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.hrJobDuty.findFirst({ where: { id } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '工作职责条目不存在');
      }
      await tx.hrJobDuty.delete({ where: { id } });
      return { deleted: true, id };
    });
  }

  // ==========================================================================
  // 3. 人事行政 · 出门管理
  // ==========================================================================

  async listHrOutings(
    companyId: string,
    query: { status?: string; outingType?: string; storeId?: string; keyword?: string },
  ): Promise<HrOutingsListResult> {
    return this.prisma.withTenant(companyId, async (tx) => {
      const all = await tx.hrOutingRecord.findMany({
        orderBy: [{ departAt: 'desc' }],
        take: 300,
      });

      const filtered = all.filter((o) => {
        if (query.status && o.status !== query.status) return false;
        if (query.outingType && o.outingType !== query.outingType) return false;
        if (query.storeId && o.storeId !== query.storeId) return false;
        if (query.keyword) {
          const kw = query.keyword.toLowerCase();
          if (
            !o.memberName.toLowerCase().includes(kw) &&
            !o.destination.toLowerCase().includes(kw) &&
            !o.purpose.toLowerCase().includes(kw)
          ) {
            return false;
          }
        }
        return true;
      });

      const returned = all.filter((o) => o.status === 'RETURNED');
      const avgDur =
        returned.length > 0
          ? Math.round(returned.reduce((acc, o) => acc + o.durationMinutes, 0) / returned.length)
          : 0;

      return {
        summary: {
          total: all.length,
          outCount: all.filter((o) => o.status === 'OUT').length,
          returnedCount: returned.length,
          avgDurationMinutes: avgDur,
        },
        items: filtered.map((o) => ({
          id: o.id,
          memberId: o.memberId,
          memberName: o.memberName,
          storeId: o.storeId,
          storeName: o.storeName,
          outingType: o.outingType,
          destination: o.destination,
          purpose: o.purpose,
          relatedRoomLabel: o.relatedRoomLabel,
          departAt: o.departAt.toISOString(),
          expectedReturnAt: o.expectedReturnAt ? o.expectedReturnAt.toISOString() : null,
          actualReturnAt: o.actualReturnAt ? o.actualReturnAt.toISOString() : null,
          durationMinutes: o.durationMinutes,
          status: o.status,
          returnRemark: o.returnRemark,
          approverName: o.approverName,
        })),
      };
    });
  }

  async createHrOuting(
    tenant: TenantContext,
    input: {
      memberId?: string;
      storeId?: string | null;
      outingType: string;
      destination: string;
      purpose: string;
      relatedRoomLabel?: string | null;
      departAt?: string;
      expectedReturnAt?: string | null;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const targetMemberId = input.memberId || tenant.memberId;
      const member = await tx.companyMember.findFirst({
        where: { id: targetMemberId },
        include: { store: { select: { id: true, storeName: true } } },
      });
      if (!member) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '员工不存在');
      }
      const store = input.storeId
        ? await tx.storeFront.findFirst({ where: { id: input.storeId } })
        : member.store;

      const created = await tx.hrOutingRecord.create({
        data: {
          companyId: tenant.companyId,
          memberId: member.id,
          memberName: member.displayName,
          storeId: store?.id || null,
          storeName: store?.storeName || null,
          outingType: input.outingType,
          destination: input.destination,
          purpose: input.purpose,
          relatedRoomLabel: input.relatedRoomLabel ?? null,
          departAt: input.departAt ? new Date(input.departAt) : new Date(),
          expectedReturnAt: input.expectedReturnAt ? new Date(input.expectedReturnAt) : null,
          status: 'OUT',
          approverName: tenant.displayName,
        },
      });
      return { id: created.id, status: created.status };
    });
  }

  async returnHrOuting(
    companyId: string,
    id: string,
    input: { actualReturnAt?: string; returnRemark?: string },
  ) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.hrOutingRecord.findFirst({ where: { id } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '出门记录不存在');
      }
      const actualReturn = input.actualReturnAt ? new Date(input.actualReturnAt) : new Date();
      const durationMinutes = Math.max(
        1,
        Math.round((actualReturn.getTime() - existing.departAt.getTime()) / 60_000),
      );

      const updated = await tx.hrOutingRecord.update({
        where: { id },
        data: {
          status: 'RETURNED',
          actualReturnAt: actualReturn,
          durationMinutes,
          returnRemark: input.returnRemark ?? null,
        },
      });
      return { id: updated.id, status: updated.status, durationMinutes: updated.durationMinutes };
    });
  }

  async deleteHrOuting(companyId: string, id: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.hrOutingRecord.findFirst({ where: { id } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '出门记录不存在');
      }
      await tx.hrOutingRecord.delete({ where: { id } });
      return { deleted: true, id };
    });
  }

  async exportHrOutingsXlsx(
    companyId: string,
    query: { status?: string; outingType?: string; storeId?: string; keyword?: string },
  ): Promise<Buffer> {
    const res = await this.listHrOutings(companyId, query);
    const statusMap: Record<string, string> = { OUT: '外出中', RETURNED: '已返回', CANCELLED: '已取消' };
    const headers = [
      '员工姓名',
      '所属门店',
      '出门种类',
      '目的地',
      '关联房源',
      '外出事由',
      '出发时间',
      '预计返回',
      '实际返回',
      '外出耗时(分钟)',
      '状态',
      '返程备注',
    ];
    const rows = res.items.map((o) => [
      o.memberName,
      o.storeName || '-',
      o.outingType,
      o.destination,
      o.relatedRoomLabel || '-',
      o.purpose,
      o.departAt.slice(0, 16).replace('T', ' '),
      o.expectedReturnAt ? o.expectedReturnAt.slice(0, 16).replace('T', ' ') : '-',
      o.actualReturnAt ? o.actualReturnAt.slice(0, 16).replace('T', ' ') : '-',
      o.durationMinutes,
      statusMap[o.status] || o.status,
      o.returnRemark || '-',
    ]);
    return buildQftExcelBuffer(headers, rows, '出门外勤台账');
  }

  // ==========================================================================
  // 4. 人事行政 · 库房管理
  // ==========================================================================

  async listWarehouses(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const list = await tx.hrWarehouse.findMany({
        include: { items: { select: { currentQty: true } } },
        orderBy: [{ createdAt: 'asc' }],
      });
      return list.map((w) => ({
        id: w.id,
        warehouseCode: w.warehouseCode,
        warehouseName: w.warehouseName,
        storeId: w.storeId,
        storeName: w.storeName,
        managerName: w.managerName,
        address: w.address,
        isActive: w.isActive,
        itemCount: w.items.length,
        totalQty: w.items.reduce((acc, it) => acc + it.currentQty, 0),
      }));
    });
  }

  async upsertWarehouse(
    tenant: TenantContext,
    id: string | null,
    input: {
      warehouseCode?: string;
      warehouseName: string;
      storeId?: string | null;
      managerName?: string | null;
      address?: string | null;
      isActive?: boolean;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const store = input.storeId ? await tx.storeFront.findFirst({ where: { id: input.storeId } }) : null;
      if (id) {
        const existing = await tx.hrWarehouse.findFirst({ where: { id } });
        if (!existing) {
          throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '库房不存在');
        }
        const updated = await tx.hrWarehouse.update({
          where: { id },
          data: {
            warehouseName: input.warehouseName,
            storeId: store?.id ?? null,
            storeName: store?.storeName ?? null,
            managerName: input.managerName ?? null,
            address: input.address ?? null,
            isActive: input.isActive ?? existing.isActive,
          },
        });
        return { id: updated.id, warehouseName: updated.warehouseName };
      }

      const code = input.warehouseCode?.trim() || `KF-${Date.now().toString().slice(-6)}`;
      const created = await tx.hrWarehouse.create({
        data: {
          companyId: tenant.companyId,
          warehouseCode: code,
          warehouseName: input.warehouseName,
          storeId: store?.id ?? null,
          storeName: store?.storeName ?? null,
          managerName: input.managerName ?? tenant.displayName,
          address: input.address ?? null,
          isActive: input.isActive ?? true,
        },
      });
      return { id: created.id, warehouseCode: created.warehouseCode, warehouseName: created.warehouseName };
    });
  }

  async deleteWarehouse(companyId: string, id: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.hrWarehouse.findFirst({
        where: { id },
        include: { items: { select: { currentQty: true } } },
      });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '库房不存在');
      }
      if (existing.items.some((i) => i.currentQty > 0)) {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.CONFLICT,
          '该库房仍有剩余在库物资，请先调拨或核销清空库存后再删除',
        );
      }
      await tx.hrWarehouse.delete({ where: { id } });
      return { deleted: true, id };
    });
  }

  async listWarehouseItems(
    companyId: string,
    query: { warehouseId?: string; goodsType?: string; lowStockOnly?: boolean; keyword?: string },
  ): Promise<HrWarehouseItemsResult> {
    return this.prisma.withTenant(companyId, async (tx) => {
      const [warehouses, allItems] = await Promise.all([
        tx.hrWarehouse.findMany({
          include: { items: { select: { currentQty: true } } },
          orderBy: [{ createdAt: 'asc' }],
        }),
        tx.hrWarehouseItem.findMany({
          include: { warehouse: { select: { warehouseName: true } } },
          orderBy: [{ updatedAt: 'desc' }],
        }),
      ]);

      const filtered = allItems.filter((it) => {
        if (query.warehouseId && it.warehouseId !== query.warehouseId) return false;
        if (query.goodsType && it.goodsType !== query.goodsType) return false;
        if (query.lowStockOnly && it.currentQty > it.minAlertQty) return false;
        if (query.keyword) {
          const kw = query.keyword.toLowerCase();
          if (
            !it.itemCode.toLowerCase().includes(kw) &&
            !it.itemName.toLowerCase().includes(kw) &&
            !(it.specModel || '').toLowerCase().includes(kw)
          ) {
            return false;
          }
        }
        return true;
      });

      const totalValuation = allItems.reduce((acc, i) => acc + Number(i.unitPrice) * i.currentQty, 0);

      return {
        summary: {
          warehouseCount: warehouses.length,
          itemSkuCount: allItems.length,
          totalQty: allItems.reduce((acc, i) => acc + i.currentQty, 0),
          totalValuation: totalValuation.toFixed(2),
          lowStockCount: allItems.filter((i) => i.currentQty <= i.minAlertQty).length,
        },
        warehouses: warehouses.map((w) => ({
          id: w.id,
          warehouseCode: w.warehouseCode,
          warehouseName: w.warehouseName,
          storeId: w.storeId,
          storeName: w.storeName,
          managerName: w.managerName,
          address: w.address,
          isActive: w.isActive,
          itemCount: w.items.length,
          totalQty: w.items.reduce((acc, it) => acc + it.currentQty, 0),
        })),
        items: filtered.map((it) => ({
          id: it.id,
          warehouseId: it.warehouseId,
          warehouseName: it.warehouse.warehouseName,
          itemCode: it.itemCode,
          itemName: it.itemName,
          goodsType: it.goodsType,
          goodsSource: it.goodsSource,
          specModel: it.specModel,
          unit: it.unit,
          unitPrice: toMoneyStr(it.unitPrice),
          currentQty: it.currentQty,
          minAlertQty: it.minAlertQty,
          isLowStock: it.currentQty <= it.minAlertQty,
          remark: it.remark,
          updatedAt: it.updatedAt.toISOString(),
        })),
      };
    });
  }

  async upsertWarehouseItem(
    tenant: TenantContext,
    id: string | null,
    input: {
      warehouseId: string;
      itemCode?: string;
      itemName: string;
      goodsType: string;
      goodsSource: string;
      specModel?: string | null;
      unit: string;
      unitPrice: string;
      currentQty: number;
      minAlertQty: number;
      remark?: string | null;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const wh = await tx.hrWarehouse.findFirst({ where: { id: input.warehouseId } });
      if (!wh) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '所属库房不存在');
      }

      if (id) {
        const existing = await tx.hrWarehouseItem.findFirst({ where: { id } });
        if (!existing) {
          throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '物资条目不存在');
        }
        const updated = await tx.hrWarehouseItem.update({
          where: { id },
          data: {
            warehouseId: input.warehouseId,
            itemName: input.itemName,
            goodsType: input.goodsType,
            goodsSource: input.goodsSource,
            specModel: input.specModel ?? null,
            unit: input.unit,
            unitPrice: input.unitPrice,
            minAlertQty: input.minAlertQty,
            remark: input.remark ?? null,
          },
        });
        return { id: updated.id, itemCode: updated.itemCode };
      }

      const itemCode = input.itemCode?.trim() || `WZ-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
      const created = await tx.hrWarehouseItem.create({
        data: {
          companyId: tenant.companyId,
          warehouseId: input.warehouseId,
          itemCode,
          itemName: input.itemName,
          goodsType: input.goodsType,
          goodsSource: input.goodsSource,
          specModel: input.specModel ?? null,
          unit: input.unit,
          unitPrice: input.unitPrice,
          currentQty: input.currentQty,
          minAlertQty: input.minAlertQty,
          remark: input.remark ?? null,
        },
      });

      if (input.currentQty > 0) {
        const totalAmount = (Number(input.unitPrice) * input.currentQty).toFixed(2);
        await tx.hrWarehouseTx.create({
          data: {
            companyId: tenant.companyId,
            warehouseId: input.warehouseId,
            itemId: created.id,
            txType: 'IN',
            quantity: input.currentQty,
            beforeQty: 0,
            afterQty: input.currentQty,
            unitPrice: input.unitPrice,
            totalAmount,
            handlerName: tenant.displayName,
            operatorMemberId: tenant.memberId,
            operatorName: tenant.displayName,
            remark: '建档期初入库',
          },
        });
      }

      return { id: created.id, itemCode: created.itemCode };
    });
  }

  async deleteWarehouseItem(companyId: string, id: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.hrWarehouseItem.findFirst({ where: { id } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '物资条目不存在');
      }
      if (existing.currentQty > 0) {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.CONFLICT,
          '当前物资仍有库存数量，请先办理出库或核销至 0 后再删除档案',
        );
      }
      await tx.hrWarehouseItem.delete({ where: { id } });
      return { deleted: true, id };
    });
  }

  async listWarehouseTxs(companyId: string, warehouseId?: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const list = await tx.hrWarehouseTx.findMany({
        where: warehouseId ? { warehouseId } : {},
        include: {
          warehouse: { select: { warehouseName: true } },
          targetWarehouse: { select: { warehouseName: true } },
          item: { select: { itemCode: true, itemName: true, unit: true } },
        },
        orderBy: [{ createdAt: 'desc' }],
        take: 200,
      });

      return list.map((t) => ({
        id: t.id,
        warehouseId: t.warehouseId,
        warehouseName: t.warehouse.warehouseName,
        targetWarehouseName: t.targetWarehouse?.warehouseName || null,
        itemId: t.itemId,
        itemCode: t.item.itemCode,
        itemName: t.item.itemName,
        unit: t.item.unit,
        txType: t.txType,
        quantity: t.quantity,
        beforeQty: t.beforeQty,
        afterQty: t.afterQty,
        unitPrice: toMoneyStr(t.unitPrice),
        totalAmount: toMoneyStr(t.totalAmount),
        relatedRoomLabel: t.relatedRoomLabel,
        handlerName: t.handlerName,
        operatorName: t.operatorName,
        remark: t.remark,
        createdAt: t.createdAt.toISOString(),
      }));
    });
  }

  async createWarehouseTx(
    tenant: TenantContext,
    input: {
      itemId: string;
      txType: 'IN' | 'OUT' | 'TRANSFER' | 'RETURN' | 'DAMAGED' | 'LOST';
      quantity: number;
      targetWarehouseId?: string | null;
      relatedRoomLabel?: string | null;
      handlerName: string;
      remark?: string | null;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const item = await tx.hrWarehouseItem.findFirst({ where: { id: input.itemId } });
      if (!item) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '库房物资不存在');
      }

      const isInbound = input.txType === 'IN' || input.txType === 'RETURN';
      const beforeQty = item.currentQty;
      const afterQty = isInbound ? beforeQty + input.quantity : beforeQty - input.quantity;
      if (afterQty < 0) {
        throw new DomainHttpException(
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
          `物资「${item.itemName}」当前可用库存仅 ${beforeQty}${item.unit}，无法扣减 ${input.quantity}${item.unit}`,
        );
      }

      let targetWarehouseName: string | null = null;
      if (input.txType === 'TRANSFER') {
        if (!input.targetWarehouseId || input.targetWarehouseId === item.warehouseId) {
          throw new DomainHttpException(HttpStatus.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, '调拨操作必须选择不同的目标库房');
        }
        const targetWh = await tx.hrWarehouse.findFirst({ where: { id: input.targetWarehouseId } });
        if (!targetWh) {
          throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '目标库房不存在');
        }
        targetWarehouseName = targetWh.warehouseName;

        const targetItem = await tx.hrWarehouseItem.findFirst({
          where: { warehouseId: targetWh.id, itemName: item.itemName },
        });
        if (targetItem) {
          await tx.hrWarehouseItem.update({
            where: { id: targetItem.id },
            data: { currentQty: targetItem.currentQty + input.quantity },
          });
        } else {
          await tx.hrWarehouseItem.create({
            data: {
              companyId: tenant.companyId,
              warehouseId: targetWh.id,
              itemCode: `${item.itemCode}-TR-${Date.now().toString().slice(-4)}`,
              itemName: item.itemName,
              goodsType: item.goodsType,
              goodsSource: '库间调拨',
              specModel: item.specModel,
              unit: item.unit,
              unitPrice: item.unitPrice,
              currentQty: input.quantity,
              minAlertQty: item.minAlertQty,
              remark: `从原库房调入`,
            },
          });
        }
      }

      await tx.hrWarehouseItem.update({
        where: { id: item.id },
        data: { currentQty: afterQty },
      });

      const unitPrice = toMoneyStr(item.unitPrice);
      const totalAmount = (Number(unitPrice) * input.quantity).toFixed(2);

      const createdTx = await tx.hrWarehouseTx.create({
        data: {
          companyId: tenant.companyId,
          warehouseId: item.warehouseId,
          itemId: item.id,
          targetWarehouseId: input.txType === 'TRANSFER' ? input.targetWarehouseId! : null,
          txType: input.txType,
          quantity: input.quantity,
          beforeQty,
          afterQty,
          unitPrice,
          totalAmount,
          relatedRoomLabel: input.relatedRoomLabel ?? null,
          handlerName: input.handlerName,
          operatorMemberId: tenant.memberId,
          operatorName: tenant.displayName,
          remark: targetWarehouseName
            ? `${input.remark || '库间调拨'} → ${targetWarehouseName}`
            : (input.remark ?? null),
        },
      });

      return { id: createdTx.id, beforeQty, afterQty };
    });
  }

  async exportWarehouseItemsXlsx(
    companyId: string,
    query: { warehouseId?: string; goodsType?: string; lowStockOnly?: boolean; keyword?: string },
  ): Promise<Buffer> {
    const res = await this.listWarehouseItems(companyId, query);
    const headers = [
      '所属库房',
      '物资编号',
      '物品名称',
      '物品种类',
      '物品来源',
      '规格型号',
      '计量单位',
      '参考单价(元)',
      '当前库存',
      '预警阈值',
      '库存总估值(元)',
      '状态',
    ];
    const rows = res.items.map((it) => [
      it.warehouseName,
      it.itemCode,
      it.itemName,
      it.goodsType,
      it.goodsSource,
      it.specModel || '-',
      it.unit,
      it.unitPrice,
      it.currentQty,
      it.minAlertQty,
      (Number(it.unitPrice) * it.currentQty).toFixed(2),
      it.isLowStock ? '低库存预警' : '库存充足',
    ]);
    return buildQftExcelBuffer(headers, rows, '库房物资库存台账');
  }

  // ==========================================================================
  // 5. 微信管理 · 微信公告 / 房东加盟 / 评价管理
  // ==========================================================================

  async listWechatAnnouncements(
    companyId: string,
    query: { audience?: string; status?: string; keyword?: string },
  ): Promise<WechatAnnouncementsListResult> {
    return this.prisma.withTenant(companyId, async (tx) => {
      const all = await tx.wechatAnnouncement.findMany({
        orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
      });

      const filtered = all.filter((a) => {
        if (query.audience && a.audience !== query.audience) return false;
        if (query.status && a.status !== query.status) return false;
        if (query.keyword) {
          const kw = query.keyword.toLowerCase();
          if (!a.title.toLowerCase().includes(kw) && !a.content.toLowerCase().includes(kw)) return false;
        }
        return true;
      });

      return {
        summary: {
          total: all.length,
          publishedCount: all.filter((a) => a.status === 'PUBLISHED').length,
          pinnedCount: all.filter((a) => a.isPinned).length,
          totalReads: all.reduce((acc, a) => acc + a.readCount, 0),
        },
        items: filtered.map((a) => ({
          id: a.id,
          title: a.title,
          category: a.category,
          audience: a.audience,
          content: a.content,
          isPinned: a.isPinned,
          status: a.status,
          readCount: a.readCount,
          publisherName: a.publisherName,
          publishedAt: a.publishedAt ? a.publishedAt.toISOString() : null,
          createdAt: a.createdAt.toISOString(),
        })),
      };
    });
  }

  async upsertWechatAnnouncement(
    tenant: TenantContext,
    id: string | null,
    input: {
      title: string;
      category: string;
      audience: 'TENANT' | 'LANDLORD' | 'ALL';
      content: string;
      isPinned: boolean;
      status: 'DRAFT' | 'PUBLISHED' | 'OFFLINE';
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const publishedAt = input.status === 'PUBLISHED' ? new Date() : null;
      if (id) {
        const existing = await tx.wechatAnnouncement.findFirst({ where: { id } });
        if (!existing) {
          throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '微信公告不存在');
        }
        const updated = await tx.wechatAnnouncement.update({
          where: { id },
          data: {
            title: input.title,
            category: input.category,
            audience: input.audience,
            content: input.content,
            isPinned: input.isPinned,
            status: input.status,
            ...(input.status === 'PUBLISHED' && !existing.publishedAt ? { publishedAt: new Date() } : {}),
          },
        });
        return { id: updated.id, status: updated.status };
      }

      const created = await tx.wechatAnnouncement.create({
        data: {
          companyId: tenant.companyId,
          title: input.title,
          category: input.category,
          audience: input.audience,
          content: input.content,
          isPinned: input.isPinned,
          status: input.status,
          publisherMemberId: tenant.memberId,
          publisherName: tenant.displayName,
          publishedAt,
        },
      });
      return { id: created.id, status: created.status };
    });
  }

  async deleteWechatAnnouncement(companyId: string, id: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.wechatAnnouncement.findFirst({ where: { id } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '微信公告不存在');
      }
      await tx.wechatAnnouncement.delete({ where: { id } });
      return { deleted: true, id };
    });
  }

  private isLandlordJoinInScope(
    tenant: TenantContext,
    join: { storeId: string | null; assigneeMemberId: string | null },
  ): boolean {
    if (isUnrestrictedScope(tenant)) return true;
    if (tenant.dataRange === 'SELF' || tenant.visibleRangePolicy?.primaryScopeMode === 'SELF_RELATED') {
      return (
        join.assigneeMemberId === tenant.memberId &&
        (tenant.dataRange !== 'SELF' || !join.storeId || join.storeId === tenant.storeId)
      );
    }
    if (tenant.dataRange === 'GROUP') {
      return (
        Boolean(join.storeId && isStoreIdInTenantScope(tenant, join.storeId)) &&
        join.assigneeMemberId === tenant.memberId
      );
    }
    return Boolean(join.storeId && isStoreIdInTenantScope(tenant, join.storeId));
  }

  private async assertReviewInScope(
    tx: Prisma.TransactionClient,
    tenant: TenantContext,
    review: { roomId: string | null; storeId: string | null; butlerName: string | null },
  ): Promise<void> {
    if (isUnrestrictedScope(tenant)) return;
    if (review.roomId) {
      await assertRoomOperationalInScope(tx, tenant, review.roomId, '评价记录不存在');
      return;
    }
    if (
      tenant.dataRange === 'SELF' ||
      tenant.dataRange === 'GROUP' ||
      tenant.visibleRangePolicy?.primaryScopeMode === 'SELF_RELATED'
    ) {
      if (
        review.butlerName !== tenant.displayName ||
        (review.storeId && !isStoreIdInTenantScope(tenant, review.storeId))
      ) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '评价记录不存在');
      }
      return;
    }
    assertStoreIdInTenantScope(tenant, review.storeId, '评价记录不存在');
  }

  async listWechatLandlordJoins(
    tenant: TenantContext,
    query: { status?: string; joinMethod?: string; keyword?: string },
  ): Promise<WechatLandlordJoinsResult> {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const allRaw = await tx.wechatLandlordJoin.findMany({
        include: { store: { select: { storeName: true } } },
        orderBy: [{ createdAt: 'desc' }],
      });
      const all = allRaw.filter((j) => this.isLandlordJoinInScope(tenant, j));

      const filtered = all.filter((j) => {
        if (query.status && j.status !== query.status) return false;
        if (query.joinMethod && j.joinMethod !== query.joinMethod) return false;
        if (query.keyword) {
          const kw = query.keyword.toLowerCase();
          if (
            !j.landlordName.toLowerCase().includes(kw) &&
            !j.communityName.toLowerCase().includes(kw) &&
            !j.phoneMasked.toLowerCase().includes(kw)
          ) {
            return false;
          }
        }
        return true;
      });

      return {
        summary: {
          total: all.length,
          newCount: all.filter((j) => j.status === 'NEW').length,
          followingCount: all.filter((j) => j.status === 'FOLLOWING').length,
          convertedCount: all.filter((j) => j.status === 'CONVERTED').length,
        },
        items: filtered.map((j) => ({
          id: j.id,
          landlordName: j.landlordName,
          phoneMasked: j.phoneMasked,
          cityName: j.cityName,
          areaName: j.areaName,
          communityName: j.communityName,
          doorAddress: j.doorAddress,
          layoutText: j.layoutText,
          areaSqm: j.areaSqm ? Number(j.areaSqm).toFixed(2) : null,
          expectedRent: j.expectedRent ? toMoneyStr(j.expectedRent) : null,
          joinMethod: j.joinMethod,
          status: j.status,
          progressResult: j.progressResult,
          storeId: j.storeId,
          storeName: j.store?.storeName || null,
          assigneeName: j.assigneeName,
          convertedReserveHousingId: j.convertedReserveHousingId,
          remark: j.remark,
          followLogs: j.followLogs,
          createdAt: j.createdAt.toISOString(),
        })),
      };
    });
  }

  async createWechatLandlordJoin(
    tenant: TenantContext,
    input: {
      landlordName: string;
      phone: string;
      cityName?: string | null;
      areaName?: string | null;
      communityName: string;
      doorAddress?: string | null;
      layoutText?: string | null;
      areaSqm?: number | null;
      expectedRent?: string | null;
      joinMethod: string;
      storeId?: string | null;
      remark?: string | null;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const storeId = input.storeId || tenant.storeId;
      if (!isUnrestrictedScope(tenant)) {
        assertStoreIdInTenantScope(tenant, storeId, '目标门店不存在或超出数据权限范围');
      }
      const created = await tx.wechatLandlordJoin.create({
        data: {
          companyId: tenant.companyId,
          landlordName: input.landlordName,
          phoneEncrypted: encryptPii(input.phone),
          phoneMasked: maskPhone(input.phone),
          cityName: input.cityName ?? null,
          areaName: input.areaName ?? null,
          communityName: input.communityName,
          doorAddress: input.doorAddress ?? null,
          layoutText: input.layoutText ?? null,
          areaSqm: input.areaSqm ? input.areaSqm.toFixed(2) : null,
          expectedRent: input.expectedRent ?? null,
          joinMethod: input.joinMethod,
          status: 'NEW',
          progressResult: '待联系勘房',
          storeId,
          assigneeMemberId: tenant.memberId,
          assigneeName: tenant.displayName,
          remark: input.remark ?? null,
          followLogs: [
            {
              actorName: tenant.displayName,
              result: '新建房东加盟线索',
              at: new Date().toISOString(),
            },
          ] as Prisma.InputJsonValue,
        },
      });
      return { id: created.id, status: created.status };
    });
  }

  async followWechatLandlordJoin(
    tenant: TenantContext,
    id: string,
    input: { status?: 'NEW' | 'FOLLOWING' | 'CONVERTED' | 'INVALID'; progressResult: string; note: string },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.wechatLandlordJoin.findFirst({ where: { id } });
      if (!existing || !this.isLandlordJoinInScope(tenant, existing)) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '房东加盟线索不存在');
      }
      const prevLogs = Array.isArray(existing.followLogs) ? (existing.followLogs as Array<Record<string, unknown>>) : [];
      const nextLogs = [
        {
          actorName: tenant.displayName,
          result: `${input.progressResult}：${input.note}`,
          at: new Date().toISOString(),
        },
        ...prevLogs,
      ].slice(0, 50);

      const updated = await tx.wechatLandlordJoin.update({
        where: { id },
        data: {
          status: input.status || (existing.status === 'NEW' ? 'FOLLOWING' : existing.status),
          progressResult: input.progressResult,
          assigneeMemberId: tenant.memberId,
          assigneeName: tenant.displayName,
          followLogs: nextLogs as Prisma.InputJsonValue,
        },
      });
      return { id: updated.id, status: updated.status, progressResult: updated.progressResult };
    });
  }

  async convertLandlordJoinToReserve(tenant: TenantContext, id: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const join = await tx.wechatLandlordJoin.findFirst({ where: { id } });
      if (!join || !this.isLandlordJoinInScope(tenant, join)) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '房东加盟线索不存在');
      }
      if (join.convertedReserveHousingId) {
        return { id: join.id, reserveHousingId: join.convertedReserveHousingId, alreadyConverted: true };
      }

      const fallbackStore = await tx.storeFront.findFirst({ where: { deletedAt: null } });
      const targetStoreId = join.storeId || tenant.storeId || fallbackStore?.id;
      if (!targetStoreId) {
        throw new DomainHttpException(HttpStatus.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, '缺少可用归属门店，无法转入储备房源');
      }
      if (!isUnrestrictedScope(tenant)) {
        assertStoreIdInTenantScope(tenant, targetStoreId, '目标门店不存在或超出数据权限范围');
      }

      const businessType = join.joinMethod.includes('合租') ? 'JOINT' : 'WHOLE';
      const address = [join.cityName, join.areaName, join.communityName, join.doorAddress].filter(Boolean).join(' ');

      const reserve = await tx.reserveHousing.create({
        data: {
          companyId: tenant.companyId,
          storeId: targetStoreId,
          groupId: tenant.groupId,
          businessType,
          plateType: 'PRIVATE',
          auditStatus: 'PENDING',
          propertyAddress: address || join.communityName,
          ownerSurname: join.landlordName,
          ownerPhoneEncrypted: join.phoneEncrypted,
          ownerPhoneMasked: join.phoneMasked,
          sourceChannelCode: 'miniapp',
          renovationState: join.joinMethod,
          expectedPrice: join.expectedRent,
          salesmanMemberId: tenant.memberId,
          followerMemberId: tenant.memberId,
          followUpAt: new Date(),
          followUpLogs: [
            {
              actorName: tenant.displayName,
              note: `由微信房东加盟线索(${join.joinMethod})一键转入储备房源池`,
              at: new Date().toISOString(),
            },
          ] as Prisma.InputJsonValue,
        },
      });

      const prevLogs = Array.isArray(join.followLogs) ? (join.followLogs as Array<Record<string, unknown>>) : [];
      await tx.wechatLandlordJoin.update({
        where: { id: join.id },
        data: {
          status: 'CONVERTED',
          progressResult: '已转储备房源',
          convertedReserveHousingId: reserve.id,
          followLogs: [
            {
              actorName: tenant.displayName,
              result: `一键转入储备房源 (${reserve.id.slice(0, 8)})`,
              at: new Date().toISOString(),
            },
            ...prevLogs,
          ] as Prisma.InputJsonValue,
        },
      });

      return { id: join.id, reserveHousingId: reserve.id, alreadyConverted: false };
    });
  }

  async deleteWechatLandlordJoin(tenant: TenantContext, id: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.wechatLandlordJoin.findFirst({ where: { id } });
      if (!existing || !this.isLandlordJoinInScope(tenant, existing)) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '房东加盟线索不存在');
      }
      await tx.wechatLandlordJoin.delete({ where: { id } });
      return { deleted: true, id };
    });
  }

  async listWechatReviews(
    tenant: TenantContext,
    query: { sceneType?: string; lowScoreOnly?: boolean; followStatus?: string; keyword?: string },
  ): Promise<WechatReviewsListResult> {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const allRaw = await tx.wechatSatisfactionReview.findMany({
        orderBy: [{ createdAt: 'desc' }],
      });
      let all = allRaw;
      if (!isUnrestrictedScope(tenant)) {
        const roomIds = Array.from(
          new Set(allRaw.map((r) => r.roomId).filter((rid): rid is string => Boolean(rid))),
        );
        const accessibleRooms =
          roomIds.length > 0
            ? await tx.room.findMany({
                where: { AND: [buildPrimaryRoomOperationalScopeWhere(tenant), { id: { in: roomIds } }] },
                select: { id: true },
              })
            : [];
        const accessibleRoomIds = new Set(accessibleRooms.map((r) => r.id));
        all = allRaw.filter((r) => {
          if (r.roomId) {
            return accessibleRoomIds.has(r.roomId);
          }
          if (
            tenant.dataRange === 'SELF' ||
            tenant.dataRange === 'GROUP' ||
            tenant.visibleRangePolicy?.primaryScopeMode === 'SELF_RELATED'
          ) {
            return (
              r.butlerName === tenant.displayName &&
              (!r.storeId || isStoreIdInTenantScope(tenant, r.storeId))
            );
          }
          return Boolean(r.storeId && isStoreIdInTenantScope(tenant, r.storeId));
        });
      }

      const filtered = all.filter((r) => {
        if (query.sceneType && r.sceneType !== query.sceneType) return false;
        if (query.lowScoreOnly && !r.isLowScore) return false;
        if (query.followStatus && r.followStatus !== query.followStatus) return false;
        if (query.keyword) {
          const kw = query.keyword.toLowerCase();
          if (
            !r.roomAddress.toLowerCase().includes(kw) &&
            !r.tenantName.toLowerCase().includes(kw) &&
            !r.comment.toLowerCase().includes(kw) &&
            !(r.butlerName || '').toLowerCase().includes(kw)
          ) {
            return false;
          }
        }
        return true;
      });

      const total = all.length;
      const avg = total > 0 ? (all.reduce((acc, r) => acc + r.overallScore, 0) / total).toFixed(2) : '0.00';
      const goodCount = all.filter((r) => r.overallScore >= 4).length;
      const lowList = all.filter((r) => r.isLowScore);
      const lowVisitedCount = lowList.filter((r) => r.followStatus === 'VISITED').length;

      return {
        summary: {
          total,
          avgOverallScore: avg,
          goodRatePct: total > 0 ? ((goodCount / total) * 100).toFixed(1) : '0.0',
          lowScoreCount: lowList.length,
          pendingVisitCount: lowList.filter((r) => r.followStatus === 'PENDING_VISIT').length,
          visitCompletionPct: lowList.length > 0 ? ((lowVisitedCount / lowList.length) * 100).toFixed(1) : '100.0',
        },
        items: filtered.map((r) => ({
          id: r.id,
          roomId: r.roomId,
          roomAddress: r.roomAddress,
          storeId: r.storeId,
          storeName: r.storeName,
          tenantName: r.tenantName,
          tenantPhoneMasked: r.tenantPhoneMasked,
          sceneType: r.sceneType,
          overallScore: r.overallScore,
          responseScore: r.responseScore,
          attitudeScore: r.attitudeScore,
          professionalScore: r.professionalScore,
          tags: r.tags,
          comment: r.comment,
          isLowScore: r.isLowScore,
          butlerName: r.butlerName,
          followStatus: r.followStatus,
          followNote: r.followNote,
          followByName: r.followByName,
          followedAt: r.followedAt ? r.followedAt.toISOString() : null,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    });
  }

  async createWechatReview(
    tenant: TenantContext,
    input: {
      roomId?: string | null;
      roomAddress: string;
      storeId?: string | null;
      tenantName: string;
      tenantPhoneMasked: string;
      sceneType: string;
      overallScore: number;
      responseScore: number;
      attitudeScore: number;
      professionalScore: number;
      tags: string[];
      comment: string;
      butlerName?: string | null;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      let roomStoreId: string | null = null;
      if (input.roomId) {
        await assertRoomOperationalInScope(
          tx as unknown as Prisma.TransactionClient,
          tenant,
          input.roomId,
          '关联房间不存在或超出数据权限范围',
        );
        const room = await tx.room.findFirst({
          where: { id: input.roomId, deletedAt: null },
          select: { storeId: true },
        });
        roomStoreId = room?.storeId ?? null;
      }
      const storeId = input.storeId || roomStoreId || tenant.storeId;
      if (!isUnrestrictedScope(tenant)) {
        assertStoreIdInTenantScope(tenant, storeId, '关联门店不存在或超出数据权限范围');
      }
      const store = storeId ? await tx.storeFront.findFirst({ where: { id: storeId } }) : null;
      const isLowScore = input.overallScore <= 2;

      const created = await tx.wechatSatisfactionReview.create({
        data: {
          companyId: tenant.companyId,
          roomId: input.roomId ?? null,
          roomAddress: input.roomAddress,
          storeId: store?.id || null,
          storeName: store?.storeName || null,
          tenantName: input.tenantName,
          tenantPhoneMasked: input.tenantPhoneMasked,
          sceneType: input.sceneType,
          overallScore: input.overallScore,
          responseScore: input.responseScore,
          attitudeScore: input.attitudeScore,
          professionalScore: input.professionalScore,
          tags: input.tags as Prisma.InputJsonValue,
          comment: input.comment,
          isLowScore,
          butlerName: input.butlerName ?? tenant.displayName,
          followStatus: isLowScore ? 'PENDING_VISIT' : 'NONE',
        },
      });
      return { id: created.id, isLowScore: created.isLowScore, followStatus: created.followStatus };
    });
  }

  async followUpWechatReview(tenant: TenantContext, id: string, followNote: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.wechatSatisfactionReview.findFirst({ where: { id } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '评价记录不存在');
      }
      await this.assertReviewInScope(tx as unknown as Prisma.TransactionClient, tenant, existing);
      const updated = await tx.wechatSatisfactionReview.update({
        where: { id },
        data: {
          followStatus: 'VISITED',
          followNote,
          followByName: tenant.displayName,
          followedAt: new Date(),
        },
      });
      return { id: updated.id, followStatus: updated.followStatus };
    });
  }

  async deleteWechatReview(tenant: TenantContext, id: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.wechatSatisfactionReview.findFirst({ where: { id } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '评价记录不存在');
      }
      await this.assertReviewInScope(tx as unknown as Prisma.TransactionClient, tenant, existing);
      await tx.wechatSatisfactionReview.delete({ where: { id } });
      return { deleted: true, id };
    });
  }
}
