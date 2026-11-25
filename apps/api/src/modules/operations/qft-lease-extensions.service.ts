import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '@mengine/contracts';
import { encryptPii, maskPhone, toDecimal, toMoneyStr } from '@mengine/domain-rules';
import type { Prisma } from '@prisma/client';
import { buildQftExcelBuffer } from '../../common/excel.util';
import { DomainHttpException } from '../../common/http-envelope';
import { appendAuditLog } from '../../common/outbox.service';
import type { TenantContext } from '../../common/tenant.context';
import { TenantPrismaService } from '../../common/tenant-prisma.service';

@Injectable()
export class QftLeaseExtensionsService {
  constructor(private readonly prisma: TenantPrismaService) {}

  // ============================================================================
  // 1. 巡房管理 (规则计划 + 巡检任务 + 隐患一键转报修工单 + Excel 导出)
  // ============================================================================

  async listPatrolOverview(companyId: string, query: { status?: string; keyword?: string }) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const [rules, tasks, rooms, stores] = await Promise.all([
        tx.patrolRule.findMany({ orderBy: [{ createdAt: 'desc' }] }),
        tx.patrolTask.findMany({ orderBy: [{ scheduledDate: 'desc' }, { createdAt: 'desc' }] }),
        tx.room.findMany({
          where: { deletedAt: null },
          include: { housing: { select: { doorNumber: true, community: { select: { communityName: true } } } } },
          orderBy: [{ houseCode: 'asc' }, { roomNumber: 'asc' }],
          take: 100,
        }),
        tx.storeFront.findMany({ orderBy: [{ createdAt: 'asc' }] }),
      ]);

      const kw = query.keyword?.trim().toLowerCase() ?? '';
      const filteredTasks = tasks.filter((t) => {
        if (query.status && t.status !== query.status) return false;
        if (kw && !`${t.taskNo} ${t.roomAddress} ${t.inspectorName} ${t.issueSummary ?? ''}`.toLowerCase().includes(kw)) {
          return false;
        }
        return true;
      });

      return {
        summary: {
          activeRulesCount: rules.filter((r) => r.isActive).length,
          totalTasks: tasks.length,
          pendingCount: tasks.filter((t) => t.status === 'PENDING').length,
          issueFoundCount: tasks.filter((t) => t.status === 'ISSUE_FOUND').length,
          completedCount: tasks.filter((t) => t.status === 'COMPLETED').length,
          convertedRepairCount: tasks.filter((t) => Boolean(t.convertedWorkOrderId)).length,
        },
        rules: rules.map((r) => ({
          id: r.id,
          ruleName: r.ruleName,
          businessType: r.businessType,
          storeId: r.storeId,
          storeName: r.storeName,
          cycleType: r.cycleType,
          checklistItems: Array.isArray(r.checklistItems) ? r.checklistItems : [],
          assigneeName: r.assigneeName,
          isActive: r.isActive,
          createdAt: r.createdAt.toISOString(),
        })),
        tasks: filteredTasks.map((t) => ({
          id: t.id,
          taskNo: t.taskNo,
          ruleId: t.ruleId,
          roomId: t.roomId,
          roomAddress: t.roomAddress,
          storeId: t.storeId,
          storeName: t.storeName,
          inspectorName: t.inspectorName,
          scheduledDate: t.scheduledDate.toISOString().slice(0, 10),
          completedAt: t.completedAt ? t.completedAt.toISOString() : null,
          status: t.status,
          score: t.score,
          checkResults: Array.isArray(t.checkResults) ? t.checkResults : [],
          issueSummary: t.issueSummary,
          convertedWorkOrderId: t.convertedWorkOrderId,
          remark: t.remark,
        })),
        candidateRooms: rooms.map((r) => ({
          id: r.id,
          storeId: r.storeId,
          label: `${r.housing.community.communityName} ${r.housing.doorNumber} · ${r.roomNumber}`,
          businessType: r.businessType,
        })),
        stores: stores.map((s) => ({ id: s.id, storeName: s.storeName })),
      };
    });
  }

  async upsertPatrolRule(
    tenant: TenantContext,
    id: string | null,
    input: {
      ruleName: string;
      businessType: 'ALL' | 'JOINT' | 'WHOLE' | 'CENTRALIZED';
      storeId?: string | null;
      cycleType: 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | 'QUARTERLY';
      checklistItems: Array<{ itemName: string; required: boolean }>;
      assigneeName: string;
      isActive: boolean;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const store = input.storeId ? await tx.storeFront.findFirst({ where: { id: input.storeId } }) : null;
      if (id) {
        const existing = await tx.patrolRule.findFirst({ where: { id } });
        if (!existing) throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '巡房规则不存在');
        const updated = await tx.patrolRule.update({
          where: { id },
          data: {
            ruleName: input.ruleName.trim(),
            businessType: input.businessType,
            storeId: store?.id ?? null,
            storeName: store?.storeName ?? '全部门店',
            cycleType: input.cycleType,
            checklistItems: input.checklistItems as Prisma.InputJsonValue,
            assigneeName: input.assigneeName.trim(),
            isActive: input.isActive,
          },
        });
        return { id: updated.id, ruleName: updated.ruleName };
      }

      const created = await tx.patrolRule.create({
        data: {
          companyId: tenant.companyId,
          ruleName: input.ruleName.trim(),
          businessType: input.businessType,
          storeId: store?.id ?? null,
          storeName: store?.storeName ?? '全部门店',
          cycleType: input.cycleType,
          checklistItems: input.checklistItems as Prisma.InputJsonValue,
          assigneeName: input.assigneeName.trim(),
          isActive: input.isActive,
        },
      });
      return { id: created.id, ruleName: created.ruleName };
    });
  }

  async deletePatrolRule(companyId: string, id: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.patrolRule.findFirst({ where: { id } });
      if (!existing) throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '巡房规则不存在');
      await tx.patrolRule.delete({ where: { id } });
      return { deleted: true, id };
    });
  }

  async generatePatrolTasksFromRule(
    tenant: TenantContext,
    ruleId: string,
    input: { scheduledDate: string; limit: number },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const rule = await tx.patrolRule.findFirst({ where: { id: ruleId } });
      if (!rule) throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '巡房规则不存在');

      const rooms = await tx.room.findMany({
        where: {
          deletedAt: null,
          ...(rule.businessType !== 'ALL' ? { businessType: rule.businessType as Prisma.EnumBusinessTypeFilter } : {}),
          ...(rule.storeId ? { storeId: rule.storeId } : {}),
        },
        include: {
          store: { select: { storeName: true } },
          housing: { select: { doorNumber: true, community: { select: { communityName: true } } } },
        },
        take: input.limit,
      });

      const createdIds: string[] = [];
      for (let i = 0; i < rooms.length; i += 1) {
        const r = rooms[i];
        const taskNo = `XF-${new Date().toISOString().slice(2, 7).replace('-', '')}-${Date.now().toString().slice(-4)}${i}`;
        const t = await tx.patrolTask.create({
          data: {
            companyId: tenant.companyId,
            taskNo,
            ruleId: rule.id,
            roomId: r.id,
            roomAddress: `${r.housing.community.communityName} ${r.housing.doorNumber} · ${r.roomNumber}`,
            storeId: r.storeId,
            storeName: r.store.storeName,
            inspectorName: rule.assigneeName,
            scheduledDate: new Date(input.scheduledDate),
            status: 'PENDING',
            score: 100,
            remark: `由巡房计划【${rule.ruleName}】自动派发`,
          },
        });
        createdIds.push(t.id);
      }

      return { createdCount: createdIds.length, taskIds: createdIds };
    });
  }

  async createPatrolTask(
    tenant: TenantContext,
    input: {
      ruleId?: string | null;
      roomId?: string | null;
      roomAddress: string;
      storeId?: string | null;
      inspectorName: string;
      scheduledDate: string;
      remark?: string | null;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const store = input.storeId ? await tx.storeFront.findFirst({ where: { id: input.storeId } }) : null;
      const taskNo = `XF-${new Date().toISOString().slice(2, 7).replace('-', '')}-${Date.now().toString().slice(-5)}`;
      const created = await tx.patrolTask.create({
        data: {
          companyId: tenant.companyId,
          taskNo,
          ruleId: input.ruleId ?? null,
          roomId: input.roomId ?? null,
          roomAddress: input.roomAddress.trim(),
          storeId: store?.id ?? null,
          storeName: store?.storeName ?? null,
          inspectorName: input.inspectorName.trim(),
          scheduledDate: new Date(input.scheduledDate),
          status: 'PENDING',
          score: 100,
          remark: input.remark ?? null,
        },
      });
      return { id: created.id, taskNo: created.taskNo, status: created.status };
    });
  }

  async completePatrolTask(
    tenant: TenantContext,
    id: string,
    input: {
      status: 'COMPLETED' | 'ISSUE_FOUND';
      score: number;
      checkResults: Array<{ itemName: string; passed: boolean; note?: string }>;
      issueSummary?: string | null;
      remark?: string | null;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.patrolTask.findFirst({ where: { id } });
      if (!existing) throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '巡房任务不存在');
      const updated = await tx.patrolTask.update({
        where: { id },
        data: {
          status: input.status,
          score: input.score,
          completedAt: new Date(),
          checkResults: input.checkResults as Prisma.InputJsonValue,
          issueSummary: input.issueSummary ?? null,
          ...(input.remark !== undefined ? { remark: input.remark } : {}),
        },
      });
      return { id: updated.id, status: updated.status, score: updated.score };
    });
  }

  async convertPatrolTaskToRepair(tenant: TenantContext, id: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const task = await tx.patrolTask.findFirst({ where: { id } });
      if (!task) throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '巡房任务不存在');
      if (task.convertedWorkOrderId) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.CONFLICT, '该巡房隐患已转为维修工单，请勿重复转单');
      }
      const targetRoom =
        (task.roomId ? await tx.room.findFirst({ where: { id: task.roomId, deletedAt: null } }) : null) ??
        (await tx.room.findFirst({ where: { deletedAt: null } }));
      if (!targetRoom) {
        throw new DomainHttpException(HttpStatus.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, '未找到可关联的有效房间');
      }

      const orderNo = `GD-XF-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 3).toUpperCase()}`;
      const workOrder = await tx.repairWorkOrder.create({
        data: {
          companyId: tenant.companyId,
          orderNo,
          storeId: targetRoom.storeId,
          roomId: targetRoom.id,
          kind: 'REPAIR',
          source: 'SYSTEM_AUTO',
          categoryCode: 'PATROL_ISSUE',
          description: `[巡房转报修 ${task.taskNo}] ${task.issueSummary || task.remark || task.roomAddress}`,
          orderStatus: 'SUBMITTED',
          preAuditStatus: 'APPROVED',
          responsibility: 'COMPANY',
          collectCost: '0.00',
          partsCost: '0.00',
          dispatcherMemberId: tenant.memberId,
        },
      });

      await tx.patrolTask.update({
        where: { id: task.id },
        data: { convertedWorkOrderId: workOrder.id },
      });

      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'PatrolTask',
        entityId: task.id,
        actionCode: 'PATROL_CONVERTED_REPAIR',
        actorMemberId: tenant.memberId,
        requestId: tenant.requestId,
        afterState: { taskNo: task.taskNo, workOrderId: workOrder.id, orderNo: workOrder.orderNo },
      });

      return { taskId: task.id, workOrderId: workOrder.id, orderNo: workOrder.orderNo };
    });
  }

  async deletePatrolTask(companyId: string, id: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.patrolTask.findFirst({ where: { id } });
      if (!existing) throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '巡房任务不存在');
      await tx.patrolTask.delete({ where: { id } });
      return { deleted: true, id };
    });
  }

  async exportPatrolTasksXlsx(companyId: string, query: { status?: string; keyword?: string }) {
    const data = await this.listPatrolOverview(companyId, query);
    const statusMap: Record<string, string> = { PENDING: '待巡检', ISSUE_FOUND: '发现隐患', COMPLETED: '巡检合格' };
    const headers = ['任务单号', '房源地址', '门店', '巡房人', '计划日期', '评分', '状态', '隐患汇总', '已转维修单号'];
    const rows = data.tasks.map((t) => [
      t.taskNo,
      t.roomAddress,
      t.storeName ?? '',
      t.inspectorName,
      t.scheduledDate,
      t.score,
      statusMap[t.status] ?? t.status,
      t.issueSummary ?? '',
      t.convertedWorkOrderId ?? '',
    ]);
    return buildQftExcelBuffer(headers, rows, '巡房任务台账');
  }

  // ============================================================================
  // 2. 批量核验 & 网签备案 (Clean-Room Gov Platform Adapter)
  // ============================================================================

  async listPropertyVerifyOverview(companyId: string, query: { verifyStatus?: string; keyword?: string }) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const [records, rooms] = await Promise.all([
        tx.propertyVerifyRecord.findMany({ orderBy: [{ createdAt: 'desc' }] }),
        tx.room.findMany({
          where: { deletedAt: null },
          include: {
            housing: {
              select: {
                doorNumber: true,
                community: { select: { communityName: true, city: { select: { cityName: true } } } },
              },
            },
          },
          orderBy: [{ houseCode: 'asc' }, { roomNumber: 'asc' }],
          take: 100,
        }),
      ]);

      const kw = query.keyword?.trim().toLowerCase() ?? '';
      const filtered = records.filter((r) => {
        if (query.verifyStatus && r.verifyStatus !== query.verifyStatus) return false;
        if (kw && !`${r.verifyNo} ${r.houseCode} ${r.roomAddress} ${r.verifyCode ?? ''} ${r.filingNo ?? ''}`.toLowerCase().includes(kw)) {
          return false;
        }
        return true;
      });

      return {
        summary: {
          total: records.length,
          unverifiedCount: records.filter((r) => r.verifyStatus === 'UNVERIFIED').length,
          verifiedCount: records.filter((r) => r.verifyStatus === 'VERIFIED').length,
          filedCount: records.filter((r) => r.verifyStatus === 'FILED').length,
        },
        items: filtered.map((r) => ({
          id: r.id,
          verifyNo: r.verifyNo,
          roomId: r.roomId,
          houseCode: r.houseCode,
          roomAddress: r.roomAddress,
          cityName: r.cityName,
          verifyChannel: r.verifyChannel,
          certNo: r.certNo,
          verifyStatus: r.verifyStatus,
          verifyCode: r.verifyCode,
          filingNo: r.filingNo,
          verifiedAt: r.verifiedAt ? r.verifiedAt.toISOString() : null,
          expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
          operatorName: r.operatorName,
        })),
        candidateRooms: rooms.map((r) => ({
          id: r.id,
          houseCode: r.houseCode,
          cityName: r.housing.community.city.cityName,
          label: `${r.housing.community.communityName} ${r.housing.doorNumber} · ${r.roomNumber}`,
        })),
      };
    });
  }

  async batchVerifyProperties(
    tenant: TenantContext,
    input: { roomIds: string[]; cityName: string; verifyChannel: string; certNoPrefix?: string },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const rooms = await tx.room.findMany({
        where: { id: { in: input.roomIds }, deletedAt: null },
        include: { housing: { select: { doorNumber: true, community: { select: { communityName: true } } } } },
      });
      if (rooms.length === 0) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '未找到有效的待核验房间');
      }

      const now = new Date();
      const expiresAt = new Date(now.getTime() + 180 * 86400_000);
      const createdList = [];
      for (let i = 0; i < rooms.length; i += 1) {
        const r = rooms[i];
        const ts = `${Date.now().toString().slice(-5)}${i}`;
        const rec = await tx.propertyVerifyRecord.create({
          data: {
            companyId: tenant.companyId,
            verifyNo: `HY-${now.toISOString().slice(2, 7).replace('-', '')}-${ts}`,
            roomId: r.id,
            houseCode: r.houseCode,
            roomAddress: `${r.housing.community.communityName} ${r.housing.doorNumber} · ${r.roomNumber}`,
            cityName: input.cityName.trim(),
            verifyChannel: input.verifyChannel.trim(),
            certNo: input.certNoPrefix ? `${input.certNoPrefix}-${ts}` : `产权核验号-${ts}`,
            verifyStatus: 'VERIFIED',
            verifyCode: `HY-CODE-${ts}`,
            verifiedAt: now,
            expiresAt,
            operatorName: tenant.displayName,
          },
        });
        createdList.push(rec.id);
      }

      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'PropertyVerifyRecord',
        entityId: createdList[0],
        actionCode: 'PROPERTY_BATCH_VERIFY',
        actorMemberId: tenant.memberId,
        requestId: tenant.requestId,
        afterState: { verifiedCount: createdList.length, cityName: input.cityName },
      });

      return { verifiedCount: createdList.length, ids: createdList };
    });
  }

  async filePropertyVerify(tenant: TenantContext, id: string, input: { filingNo?: string }) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.propertyVerifyRecord.findFirst({ where: { id } });
      if (!existing) throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '核验记录不存在');
      const now = new Date();
      const verifyCode = existing.verifyCode || `HY-CODE-${Date.now().toString().slice(-6)}`;
      const filingNo = input.filingNo?.trim() || `WQ-${now.toISOString().slice(2, 7).replace('-', '')}-${Date.now().toString().slice(-5)}`;
      const updated = await tx.propertyVerifyRecord.update({
        where: { id },
        data: {
          verifyStatus: 'FILED',
          verifyCode,
          filingNo,
          verifiedAt: existing.verifiedAt ?? now,
          expiresAt: existing.expiresAt ?? new Date(now.getTime() + 180 * 86400_000),
          operatorName: tenant.displayName,
        },
      });
      return { id: updated.id, verifyStatus: updated.verifyStatus, filingNo: updated.filingNo, verifyCode: updated.verifyCode };
    });
  }

  async deletePropertyVerify(companyId: string, id: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.propertyVerifyRecord.findFirst({ where: { id } });
      if (!existing) throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '核验记录不存在');
      await tx.propertyVerifyRecord.delete({ where: { id } });
      return { deleted: true, id };
    });
  }

  async exportPropertyVerifyXlsx(companyId: string, query: { verifyStatus?: string; keyword?: string }) {
    const data = await this.listPropertyVerifyOverview(companyId, query);
    const statusMap: Record<string, string> = { UNVERIFIED: '待核验', VERIFIED: '核验通过', FILED: '已网签备案' };
    const headers = ['核验流水号', '房源编号', '房间地址', '城市', '核验监管平台', '产权证号', '核验状态', '官方核验码', '网签备案号', '操作人'];
    const rows = data.items.map((r) => [
      r.verifyNo,
      r.houseCode,
      r.roomAddress,
      r.cityName,
      r.verifyChannel,
      r.certNo ?? '',
      statusMap[r.verifyStatus] ?? r.verifyStatus,
      r.verifyCode ?? '',
      r.filingNo ?? '',
      r.operatorName,
    ]);
    return buildQftExcelBuffer(headers, rows, '房源批量核验与备案');
  }

  // ============================================================================
  // 3. 酒店订单 / 日租短租 (预订 -> 入住发密码 -> 退房自动生成财务账单)
  // ============================================================================

  async listHotelOrders(companyId: string, query: { orderStatus?: string; channelSource?: string; keyword?: string }) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const [all, rooms] = await Promise.all([
        tx.hotelShortOrder.findMany({ orderBy: [{ checkInDate: 'desc' }, { createdAt: 'desc' }] }),
        tx.room.findMany({
          where: { deletedAt: null },
          include: { housing: { select: { doorNumber: true, community: { select: { communityName: true } } } } },
          orderBy: [{ houseCode: 'asc' }, { roomNumber: 'asc' }],
          take: 100,
        }),
      ]);

      const kw = query.keyword?.trim().toLowerCase() ?? '';
      const filtered = all.filter((o) => {
        if (query.orderStatus && o.orderStatus !== query.orderStatus) return false;
        if (query.channelSource && o.channelSource !== query.channelSource) return false;
        if (kw && !`${o.orderNo} ${o.guestName} ${o.roomAddress} ${o.doorPasswordCode ?? ''}`.toLowerCase().includes(kw)) {
          return false;
        }
        return true;
      });

      const revenueTotal = all
        .filter((o) => o.orderStatus !== 'CANCELLED')
        .reduce((acc, o) => acc.plus(toDecimal(o.paidAmount)), toDecimal('0'))
        .toDecimalPlaces(2)
        .toFixed(2);

      return {
        summary: {
          total: all.length,
          reservedCount: all.filter((o) => o.orderStatus === 'RESERVED').length,
          checkedInCount: all.filter((o) => o.orderStatus === 'CHECKED_IN').length,
          checkedOutCount: all.filter((o) => o.orderStatus === 'CHECKED_OUT').length,
          revenueTotal,
        },
        items: filtered.map((o) => ({
          id: o.id,
          orderNo: o.orderNo,
          roomId: o.roomId,
          roomAddress: o.roomAddress,
          storeName: o.storeName,
          channelSource: o.channelSource,
          guestName: o.guestName,
          guestPhoneMasked: o.guestPhoneMasked,
          guestIdCardMasked: o.guestIdCardMasked,
          checkInDate: o.checkInDate.toISOString().slice(0, 10),
          checkOutDate: o.checkOutDate.toISOString().slice(0, 10),
          nights: o.nights,
          nightlyRate: toMoneyStr(o.nightlyRate),
          totalAmount: toMoneyStr(o.totalAmount),
          depositAmount: toMoneyStr(o.depositAmount),
          paidAmount: toMoneyStr(o.paidAmount),
          orderStatus: o.orderStatus,
          doorPasswordCode: o.doorPasswordCode,
          financeBillId: o.financeBillId,
          remark: o.remark,
        })),
        candidateRooms: rooms.map((r) => ({
          id: r.id,
          storeId: r.storeId,
          label: `${r.housing.community.communityName} ${r.housing.doorNumber} · ${r.roomNumber}`,
        })),
      };
    });
  }

  async createHotelOrder(
    tenant: TenantContext,
    input: {
      roomId?: string | null;
      roomAddress: string;
      storeId?: string | null;
      channelSource: string;
      guestName: string;
      guestPhone: string;
      guestIdCardMasked?: string | null;
      checkInDate: string;
      checkOutDate: string;
      nightlyRate: string;
      depositAmount: string;
      paidAmount: string;
      remark?: string | null;
    },
  ) {
    const start = new Date(`${input.checkInDate}T00:00:00Z`);
    const end = new Date(`${input.checkOutDate}T00:00:00Z`);
    if (end <= start) {
      throw new DomainHttpException(HttpStatus.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, '离店日期必须晚于入住日期（至少 1 晚）');
    }
    const nights = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400_000));
    const totalAmount = toMoneyStr(toDecimal(input.nightlyRate).mul(nights));

    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const store = input.storeId ? await tx.storeFront.findFirst({ where: { id: input.storeId } }) : null;
      const orderNo = `RZ-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${Date.now().toString().slice(-4)}`;
      const created = await tx.hotelShortOrder.create({
        data: {
          companyId: tenant.companyId,
          orderNo,
          roomId: input.roomId ?? null,
          roomAddress: input.roomAddress.trim(),
          storeId: store?.id ?? tenant.storeId,
          storeName: store?.storeName ?? '浦东张江示范店',
          channelSource: input.channelSource,
          guestName: input.guestName.trim(),
          guestPhoneEncrypted: encryptPii(input.guestPhone.trim()),
          guestPhoneMasked: maskPhone(input.guestPhone.trim()),
          guestIdCardMasked: input.guestIdCardMasked ?? null,
          checkInDate: start,
          checkOutDate: end,
          nights,
          nightlyRate: toMoneyStr(input.nightlyRate),
          totalAmount,
          depositAmount: toMoneyStr(input.depositAmount),
          paidAmount: toMoneyStr(input.paidAmount),
          orderStatus: 'RESERVED',
          remark: input.remark ?? null,
        },
      });
      return { id: created.id, orderNo: created.orderNo, nights, totalAmount, orderStatus: created.orderStatus };
    });
  }

  async transitionHotelOrder(
    tenant: TenantContext,
    id: string,
    input: { action: 'CHECK_IN' | 'CHECK_OUT' | 'CANCEL'; doorPasswordCode?: string; postToFinance: boolean; remark?: string | null },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.hotelShortOrder.findFirst({ where: { id } });
      if (!existing) throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '酒店日租订单不存在');

      if (input.action === 'CHECK_IN') {
        if (existing.orderStatus !== 'RESERVED') {
          throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.STATE_TRANSITION_INVALID, '仅已预订订单允许办理入住');
        }
        const pwd = input.doorPasswordCode?.trim() || `${Math.floor(100000 + Math.random() * 899999)}#`;
        const updated = await tx.hotelShortOrder.update({
          where: { id },
          data: {
            orderStatus: 'CHECKED_IN',
            doorPasswordCode: pwd,
            ...(input.remark ? { remark: input.remark } : {}),
          },
        });
        return { id: updated.id, orderStatus: updated.orderStatus, doorPasswordCode: updated.doorPasswordCode };
      }

      if (input.action === 'CANCEL') {
        if (existing.orderStatus !== 'RESERVED') {
          throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.STATE_TRANSITION_INVALID, '仅待入住订单支持取消');
        }
        const updated = await tx.hotelShortOrder.update({
          where: { id },
          data: { orderStatus: 'CANCELLED', ...(input.remark ? { remark: input.remark } : {}) },
        });
        return { id: updated.id, orderStatus: updated.orderStatus };
      }

      // CHECK_OUT
      if (!['RESERVED', 'CHECKED_IN'].includes(existing.orderStatus)) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.STATE_TRANSITION_INVALID, '该订单已退房或已取消');
      }

      let financeBillId = existing.financeBillId;
      if (input.postToFinance && !financeBillId && toDecimal(existing.totalAmount).gt(0)) {
        const subj = await tx.feeSubject.findFirst({ where: { groupCode: '121' } });
        if (subj) {
          const billCode = `ZD-RZ-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 3).toUpperCase()}`;
          const amtStr = toMoneyStr(existing.totalAmount);
          const bill = await tx.financeBill.create({
            data: {
              companyId: tenant.companyId,
              billCode,
              storeId: existing.storeId || tenant.storeId,
              roomId: existing.roomId,
              sourceType: 'MANUAL_ENTRY',
              tradeDirection: 'RECEIVABLE',
              counterpartyType: 'TENANT',
              counterpartyName: existing.guestName,
              propertyAddressSnapshot: existing.roomAddress,
              billTerm: `日租订单 ${existing.orderNo} (${existing.nights}晚)`,
              tradeDate: new Date(),
              receivableAmount: amtStr,
              realAmount: amtStr,
              debtAmount: '0.00',
              billStatus: 'SETTLED',
              salesmanMemberId: tenant.memberId,
            },
          });
          await tx.financeBillItem.create({
            data: {
              companyId: tenant.companyId,
              billId: bill.id,
              billItemCode: `ZDMX-RZ-${randomUUID().slice(0, 6).toUpperCase()}`,
              feeSubjectId: subj.id,
              level1Code: subj.groupCode,
              level2Code: subj.subjectCode,
              tradeDirection: 'RECEIVABLE',
              itemTradeDate: new Date(),
              amount: amtStr,
              realAmount: amtStr,
              costBearingParty: 'TENANT',
              remark: `酒店日租退房结算：${existing.orderNo}`,
            },
          });
          financeBillId = bill.id;
        }
      }

      const updated = await tx.hotelShortOrder.update({
        where: { id },
        data: {
          orderStatus: 'CHECKED_OUT',
          paidAmount: existing.totalAmount,
          financeBillId,
          ...(input.remark ? { remark: input.remark } : {}),
        },
      });
      return { id: updated.id, orderStatus: updated.orderStatus, financeBillId: updated.financeBillId };
    });
  }

  async deleteHotelOrder(companyId: string, id: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.hotelShortOrder.findFirst({ where: { id } });
      if (!existing) throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '酒店日租订单不存在');
      await tx.hotelShortOrder.delete({ where: { id } });
      return { deleted: true, id };
    });
  }

  async exportHotelOrdersXlsx(companyId: string, query: { orderStatus?: string; channelSource?: string; keyword?: string }) {
    const data = await this.listHotelOrders(companyId, query);
    const statusMap: Record<string, string> = {
      RESERVED: '待入住',
      CHECKED_IN: '在住中',
      CHECKED_OUT: '已退房',
      CANCELLED: '已取消',
    };
    const headers = ['订单编号', '渠道', '房间地址', '住客姓名', '联系电话', '入住日期', '离店日期', '晚数', '房费总额(元)', '状态', '门锁临时密码'];
    const rows = data.items.map((o) => [
      o.orderNo,
      o.channelSource,
      o.roomAddress,
      o.guestName,
      o.guestPhoneMasked,
      o.checkInDate,
      o.checkOutDate,
      o.nights,
      o.totalAmount,
      statusMap[o.orderStatus] ?? o.orderStatus,
      o.doorPasswordCode ?? '',
    ]);
    return buildQftExcelBuffer(headers, rows, '日租酒店订单');
  }
}
