import { HttpStatus, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '@mengine/contracts';
import { Prisma } from '@mengine/database';
import {
  buildRoomDataScopeWhere,
  projectRoomWithFieldMasking,
  resolveEffectiveRules,
  toMoneyStr,
  type ScopeTier,
} from '@mengine/domain-rules';
import { DomainHttpException } from '../../common/http-envelope';
import { appendOutboxEvent } from '../../common/outbox.service';
import type { TenantContext } from '../../common/tenant.context';
import { TenantPrismaService } from '../../common/tenant-prisma.service';

@Injectable()
export class PropertyService {
  constructor(private readonly prisma: TenantPrismaService) {}

  async listCommunities(companyId: string, filters: { cityId?: string; keyword?: string }) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const rows = await tx.propertyCommunity.findMany({
        where: {
          deletedAt: null,
          ...(filters.cityId ? { cityId: filters.cityId } : {}),
          ...(filters.keyword
            ? {
                OR: [
                  { communityName: { contains: filters.keyword, mode: 'insensitive' } },
                  { address: { contains: filters.keyword, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        include: { city: { select: { cityName: true } } },
        orderBy: { createdAt: 'desc' },
      });
      return rows.map((c) => ({
        id: c.id,
        cityId: c.cityId,
        cityName: c.city.cityName,
        areaName: c.areaName,
        communityName: c.communityName,
        address: c.address,
      }));
    });
  }

  async createCommunity(
    companyId: string,
    input: { cityId: string; areaName?: string | null; communityName: string; address: string },
  ) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const created = await tx.propertyCommunity.create({
        data: {
          companyId,
          cityId: input.cityId,
          areaName: input.areaName ?? null,
          communityName: input.communityName,
          address: input.address,
        },
      });
      return {
        id: created.id,
        cityId: created.cityId,
        areaName: created.areaName,
        communityName: created.communityName,
        address: created.address,
      };
    });
  }

  async listHousings(
    tenant: TenantContext,
    filters: { businessType?: string; storeId?: string },
    page = 1,
    pageSize = 20,
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const where: Prisma.HousingWhereInput = {
        deletedAt: null,
        ...(filters.businessType ? { businessType: filters.businessType as Prisma.EnumBusinessTypeFilter } : {}),
        ...(filters.storeId ? { storeId: filters.storeId } : {}),
      };
      const [items, total] = await Promise.all([
        tx.housing.findMany({
          where,
          include: {
            community: { select: { communityName: true, address: true } },
            store: { select: { storeName: true } },
            _count: { select: { rooms: true } },
          },
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.housing.count({ where }),
      ]);

      const canSeeFloor = tenant.isSuperManager || tenant.fieldMaskingConfig.viewHouseJoePrice === true;
      return {
        items: items.map((h) => ({
          id: h.id,
          storeId: h.storeId,
          storeName: h.store.storeName,
          communityId: h.communityId,
          communityName: h.community.communityName,
          businessType: h.businessType,
          houseCode: h.houseCode,
          doorNumber: h.doorNumber,
          huxing: h.huxing,
          roomCount: h._count.rooms,
          ownerFloorPrice: canSeeFloor && h.ownerFloorPrice ? toMoneyStr(h.ownerFloorPrice) : null,
          version: h.version,
        })),
        total,
      };
    });
  }

  async createHousingWithRooms(
    tenant: TenantContext,
    input: {
      storeId: string;
      communityId: string;
      businessType: 'CENTRALIZED' | 'WHOLE' | 'JOINT';
      houseCode: string;
      doorNumber: string;
      huxing?: string;
      ownerFloorPrice?: string | null;
      roomCount: number;
      defaultPricingAmount: string;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const ledger = await tx.tenantQuotaLedger.findUnique({
        where: { companyId_quotaType: { companyId: tenant.companyId, quotaType: 'ROOM_COUNT' } },
      });
      if (ledger && ledger.usedAmount + ledger.reservedAmount + input.roomCount > ledger.totalPurchased) {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.QUOTA_EXCEEDED,
          'ROOM_COUNT quota exceeded',
        );
      }

      const housing = await tx.housing.create({
        data: {
          companyId: tenant.companyId,
          storeId: input.storeId,
          groupId: tenant.groupId,
          communityId: input.communityId,
          businessType: input.businessType,
          houseCode: input.houseCode,
          doorNumber: input.doorNumber,
          huxing: input.huxing ?? null,
          ownerFloorPrice: input.ownerFloorPrice ?? null,
          salesmanMemberId: tenant.memberId,
          butlerMemberId: tenant.memberId,
          takeoverAuditStatus: 'APPROVED',
        },
      });

      const roomLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      for (let i = 0; i < input.roomCount; i++) {
        const roomNumber =
          input.roomCount === 1
            ? '整套'
            : input.businessType === 'CENTRALIZED'
              ? `${input.doorNumber}-${i + 1}`
              : `${roomLetters[i] || `R${i + 1}`}卧`;
        await tx.room.create({
          data: {
            companyId: tenant.companyId,
            housingId: housing.id,
            storeId: input.storeId,
            groupId: tenant.groupId,
            businessType: input.businessType,
            houseCode: input.houseCode,
            roomNumber,
            pricingAmount: input.defaultPricingAmount,
            ownerFloorPrice: input.ownerFloorPrice ?? null,
            salesmanMemberId: tenant.memberId,
            butlerMemberId: tenant.memberId,
          },
        });
      }

      if (ledger) {
        const updatedLedger = await tx.tenantQuotaLedger.update({
          where: { id: ledger.id },
          data: { usedAmount: { increment: input.roomCount }, version: { increment: 1 } },
        });
        await tx.tenantQuotaTransaction.create({
          data: {
            companyId: tenant.companyId,
            ledgerId: ledger.id,
            quotaType: 'ROOM_COUNT',
            delta: -input.roomCount,
            balanceAfter: updatedLedger.totalPurchased - updatedLedger.usedAmount - updatedLedger.reservedAmount,
            bizRefType: 'Housing',
            bizRefId: housing.id,
            operatorMemberId: tenant.memberId,
            remark: `录房消耗 ${input.roomCount} 间房源配额`,
          },
        });
      }

      await appendOutboxEvent(tx, tenant.companyId, 'Housing', housing.id, 'housing.created', {
        housingId: housing.id,
        roomCount: input.roomCount,
      });

      return {
        id: housing.id,
        storeId: housing.storeId,
        communityId: housing.communityId,
        businessType: housing.businessType,
        houseCode: housing.houseCode,
        doorNumber: housing.doorNumber,
        huxing: housing.huxing,
        ownerFloorPrice:
          (tenant.isSuperManager || tenant.fieldMaskingConfig.viewHouseJoePrice === true) && housing.ownerFloorPrice
            ? toMoneyStr(housing.ownerFloorPrice)
            : null,
        version: housing.version,
      };
    });
  }

  async getHousingDetail(tenant: TenantContext, housingId: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const h = await tx.housing.findFirst({
        where: { id: housingId, deletedAt: null },
        include: { rooms: { where: { deletedAt: null } }, community: true },
      });
      if (!h) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Housing not found');
      }
      const canSeeFloor = tenant.isSuperManager || tenant.fieldMaskingConfig.viewHouseJoePrice === true;
      return {
        id: h.id,
        storeId: h.storeId,
        communityId: h.communityId,
        communityName: h.community.communityName,
        address: h.community.address,
        businessType: h.businessType,
        houseCode: h.houseCode,
        doorNumber: h.doorNumber,
        huxing: h.huxing,
        ownerFloorPrice: canSeeFloor && h.ownerFloorPrice ? toMoneyStr(h.ownerFloorPrice) : null,
        rooms: h.rooms.map((r) => projectRoomWithFieldMasking(r, tenant)),
        version: h.version,
      };
    });
  }

  async updateHousing(
    tenant: TenantContext,
    housingId: string,
    input: { doorNumber?: string; ownerFloorPrice?: string | null; version: number },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const res = await tx.housing.updateMany({
        where: { id: housingId, deletedAt: null, version: input.version },
        data: {
          ...(input.doorNumber !== undefined ? { doorNumber: input.doorNumber } : {}),
          ...(input.ownerFloorPrice !== undefined ? { ownerFloorPrice: input.ownerFloorPrice } : {}),
          version: { increment: 1 },
        },
      });
      if (res.count === 0) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.VERSION_CONFLICT, 'Housing version mismatch or missing');
      }
      return this.getHousingDetail(tenant, housingId);
    });
  }

  private buildRoomQueryWhere(
    tenant: TenantContext,
    filters: { businessType?: string; leaseState?: string; storeId?: string; keyword?: string },
  ): Prisma.RoomWhereInput {
    const scopeWhere = buildRoomDataScopeWhere(tenant) as Prisma.RoomWhereInput;
    const andFilters: Prisma.RoomWhereInput[] = [scopeWhere];
    if (filters.businessType) {
      andFilters.push({ businessType: filters.businessType as Prisma.EnumBusinessTypeFilter });
    }
    if (filters.leaseState) {
      andFilters.push({ leaseState: filters.leaseState as Prisma.EnumRoomLeaseStateFilter });
    }
    if (filters.storeId) {
      andFilters.push({ storeId: filters.storeId });
    }
    if (filters.keyword) {
      andFilters.push({
        OR: [
          { houseCode: { contains: filters.keyword, mode: 'insensitive' } },
          { roomNumber: { contains: filters.keyword, mode: 'insensitive' } },
          { housing: { doorNumber: { contains: filters.keyword, mode: 'insensitive' } } },
          { housing: { community: { communityName: { contains: filters.keyword, mode: 'insensitive' } } } },
        ],
      });
    }
    return { AND: andFilters };
  }

  async listRooms(
    tenant: TenantContext,
    filters: { businessType?: string; leaseState?: string; storeId?: string; keyword?: string },
    page = 1,
    pageSize = 20,
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const where = this.buildRoomQueryWhere(tenant, filters);
      const [rooms, total] = await Promise.all([
        tx.room.findMany({
          where,
          include: {
            housing: {
              select: {
                doorNumber: true,
                building: true,
                community: { select: { communityName: true, address: true } },
              },
            },
            store: { select: { storeName: true } },
          },
          orderBy: [{ houseCode: 'asc' }, { roomNumber: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.room.count({ where }),
      ]);

      const activeContractIds = rooms.map((r) => r.activeContractId).filter((id): id is string => Boolean(id));
      const contracts =
        activeContractIds.length > 0
          ? await tx.contractTreaty.findMany({
              where: { id: { in: activeContractIds } },
              select: { id: true, counterpartyNameSnapshot: true, counterpartyPhoneMasked: true },
            })
          : [];
      const contractMap = new Map(contracts.map((c) => [c.id, c]));

      return {
        items: rooms.map((r) => {
          const ac = r.activeContractId ? contractMap.get(r.activeContractId) : undefined;
          return {
            ...projectRoomWithFieldMasking(
              {
                ...r,
                activeTenantName: ac?.counterpartyNameSnapshot ?? null,
                activeTenantPhoneMasked: ac?.counterpartyPhoneMasked ?? null,
              },
              tenant,
            ),
            storeName: r.store.storeName,
            communityName: r.housing.community.communityName,
            doorNumber: r.housing.doorNumber,
          };
        }),
        total,
      };
    });
  }

  async getRoomStatistics(tenant: TenantContext, filters: { businessType?: string; storeId?: string }) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const where = this.buildRoomQueryWhere(tenant, filters);
      const rooms = await tx.room.findMany({
        where,
        select: { leaseState: true, isFrozen: true, isDirty: true, pricingAmount: true },
      });

      let vacantRooms = 0;
      let reservedRooms = 0;
      let leasedRooms = 0;
      let expiredRooms = 0;
      let frozenRooms = 0;
      let dirtyRooms = 0;
      let rentSum = 0;

      for (const r of rooms) {
        if (r.leaseState === 'VACANT') vacantRooms += 1;
        if (r.leaseState === 'RESERVED') reservedRooms += 1;
        if (r.leaseState === 'LEASED') leasedRooms += 1;
        if (r.leaseState === 'EXPIRED') expiredRooms += 1;
        if (r.isFrozen) frozenRooms += 1;
        if (r.isDirty) dirtyRooms += 1;
        rentSum += Number(r.pricingAmount.toString());
      }

      return {
        totalRooms: rooms.length,
        vacantRooms,
        reservedRooms,
        leasedRooms,
        expiredRooms,
        frozenRooms,
        dirtyRooms,
        expectedMonthlyRentTotal: toMoneyStr(rentSum.toFixed(2)),
      };
    });
  }

  async createRoom(
    tenant: TenantContext,
    input: { housingId: string; roomNumber: string; pricingAmount: string; floorNumber?: number | null },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const housing = await tx.housing.findFirst({ where: { id: input.housingId, deletedAt: null } });
      if (!housing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Parent housing not found');
      }

      const ledger = await tx.tenantQuotaLedger.findUnique({
        where: { companyId_quotaType: { companyId: tenant.companyId, quotaType: 'ROOM_COUNT' } },
      });
      if (ledger && ledger.usedAmount + ledger.reservedAmount + 1 > ledger.totalPurchased) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.QUOTA_EXCEEDED, 'ROOM_COUNT quota exceeded');
      }

      const room = await tx.room.create({
        data: {
          companyId: tenant.companyId,
          housingId: housing.id,
          storeId: housing.storeId,
          groupId: housing.groupId,
          businessType: housing.businessType,
          houseCode: housing.houseCode,
          roomNumber: input.roomNumber,
          floorNumber: input.floorNumber ?? null,
          pricingAmount: input.pricingAmount,
          ownerFloorPrice: housing.ownerFloorPrice,
          salesmanMemberId: housing.salesmanMemberId ?? tenant.memberId,
          butlerMemberId: housing.butlerMemberId ?? tenant.memberId,
        },
      });

      if (ledger) {
        await tx.tenantQuotaLedger.update({
          where: { id: ledger.id },
          data: { usedAmount: { increment: 1 }, version: { increment: 1 } },
        });
      }

      return projectRoomWithFieldMasking(room, tenant);
    });
  }

  async getRoomDetail(tenant: TenantContext, roomId: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const scopeWhere = buildRoomDataScopeWhere(tenant) as Prisma.RoomWhereInput;
      const room = await tx.room.findFirst({
        where: { AND: [scopeWhere, { id: roomId }] },
        include: {
          housing: { include: { community: true } },
          store: { select: { storeName: true } },
        },
      });
      if (!room) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Room not found or outside data scope');
      }
      return {
        ...projectRoomWithFieldMasking(room, tenant),
        storeName: room.store.storeName,
        communityId: room.housing.communityId,
        communityName: room.housing.community.communityName,
        address: room.housing.community.address,
      };
    });
  }

  async updateRoom(
    tenant: TenantContext,
    roomId: string,
    input: { pricingAmount?: string; lowPriceAmount?: string | null; version: number },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const res = await tx.room.updateMany({
        where: { id: roomId, deletedAt: null, version: input.version },
        data: {
          ...(input.pricingAmount !== undefined ? { pricingAmount: input.pricingAmount } : {}),
          ...(input.lowPriceAmount !== undefined ? { lowPriceAmount: input.lowPriceAmount } : {}),
          version: { increment: 1 },
        },
      });
      if (res.count === 0) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.VERSION_CONFLICT, 'Room version mismatch or missing');
      }
      const updated = await tx.room.findUniqueOrThrow({ where: { id: roomId } });
      return projectRoomWithFieldMasking(updated, tenant);
    });
  }

  async updateOperationalFlags(
    tenant: TenantContext,
    roomId: string,
    input: { isDirty?: boolean; isConfiguring?: boolean; isFrozen?: boolean; version: number },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const res = await tx.room.updateMany({
        where: { id: roomId, deletedAt: null, version: input.version },
        data: {
          ...(input.isDirty !== undefined ? { isDirty: input.isDirty } : {}),
          ...(input.isConfiguring !== undefined ? { isConfiguring: input.isConfiguring } : {}),
          ...(input.isFrozen !== undefined ? { isFrozen: input.isFrozen } : {}),
          version: { increment: 1 },
        },
      });
      if (res.count === 0) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.VERSION_CONFLICT, 'Room version mismatch or missing');
      }
      const updated = await tx.room.findUniqueOrThrow({ where: { id: roomId } });
      await appendOutboxEvent(tx, tenant.companyId, 'Room', roomId, 'room.flags_changed', {
        isDirty: updated.isDirty,
        isConfiguring: updated.isConfiguring,
        isFrozen: updated.isFrozen,
      });
      return projectRoomWithFieldMasking(updated, tenant);
    });
  }

  async resolveEffectiveRulesForScope(
    companyId: string,
    query: { ruleDomain: string; businessType?: string; storeId?: string; communityId?: string; roomId?: string },
  ) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const entries = await tx.businessRuleConfig.findMany({
        where: { ruleDomain: query.ruleDomain as Prisma.EnumRuleDomainFilter },
      });

      return resolveEffectiveRules(
        entries.map((e) => ({
          scopeType: e.scopeType as ScopeTier,
          scopeId: e.scopeId,
          ruleKey: e.ruleKey,
          businessType: e.businessType,
          rulePayload: (e.rulePayload || {}) as Record<string, unknown>,
        })),
        {
          companyId,
          storeId: query.storeId ?? null,
          communityId: query.communityId ?? null,
          roomId: query.roomId ?? null,
          businessType: query.businessType ?? null,
        },
      );
    });
  }

  async upsertScopedRule(
    tenant: TenantContext,
    scopeType: 'COMPANY' | 'STORE' | 'COMMUNITY' | 'ROOM',
    scopeId: string,
    input: {
      ruleDomain: 'RENTAL_DEFAULT' | 'REALNAME_VERIFY' | 'CRM_PROTECT' | 'FINANCE_POLICY' | 'AUDIT_GATE' | 'APPROVAL_WORKFLOW' | 'LIST_VIEW';
      businessType?: 'CENTRALIZED' | 'WHOLE' | 'JOINT' | null;
      ruleKey: string;
      rulePayload: Record<string, unknown>;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const saved = await tx.businessRuleConfig.upsert({
        where: {
          companyId_scopeType_scopeId_ruleDomain_ruleKey: {
            companyId: tenant.companyId,
            scopeType,
            scopeId,
            ruleDomain: input.ruleDomain,
            ruleKey: input.ruleKey,
          },
        },
        create: {
          companyId: tenant.companyId,
          scopeType,
          scopeId,
          ruleDomain: input.ruleDomain,
          businessType: input.businessType ?? null,
          ruleKey: input.ruleKey,
          rulePayload: input.rulePayload as Prisma.InputJsonValue,
          updatedById: tenant.memberId,
        },
        update: {
          businessType: input.businessType ?? null,
          rulePayload: input.rulePayload as Prisma.InputJsonValue,
          updatedById: tenant.memberId,
        },
      });
      return {
        id: saved.id,
        scopeType: saved.scopeType,
        scopeId: saved.scopeId,
        ruleDomain: saved.ruleDomain,
        ruleKey: saved.ruleKey,
        rulePayload: saved.rulePayload,
      };
    });
  }

  async listViews(tenant: TenantContext, viewCode: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      return tx.userViewPreference.findMany({
        where: {
          viewCode,
          OR: [{ scope: 'COMPANY' }, { scope: 'PERSONAL', memberId: tenant.memberId }],
        },
        orderBy: [{ isDefault: 'desc' }, { sortOrder: 'asc' }],
      });
    });
  }

  async createView(
    tenant: TenantContext,
    viewCode: string,
    input: {
      scope: 'PERSONAL' | 'COMPANY';
      viewName: string;
      isDefault: boolean;
      rowHeight: string;
      filterConfig: Record<string, unknown>;
      columnConfig: Record<string, unknown>[];
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const targetMemberId = input.scope === 'PERSONAL' ? tenant.memberId : null;
      if (input.isDefault) {
        await tx.userViewPreference.updateMany({
          where: { viewCode, scope: input.scope, memberId: targetMemberId, isDefault: true },
          data: { isDefault: false },
        });
      }
      return tx.userViewPreference.create({
        data: {
          companyId: tenant.companyId,
          viewCode,
          scope: input.scope,
          memberId: targetMemberId,
          viewName: input.viewName,
          isDefault: input.isDefault,
          rowHeight: input.rowHeight,
          filterConfig: input.filterConfig as Prisma.InputJsonValue,
          columnConfig: input.columnConfig as Prisma.InputJsonValue,
        },
      });
    });
  }

  async updateView(
    tenant: TenantContext,
    viewCode: string,
    viewId: string,
    input: {
      scope: 'PERSONAL' | 'COMPANY';
      viewName: string;
      isDefault: boolean;
      rowHeight: string;
      filterConfig: Record<string, unknown>;
      columnConfig: Record<string, unknown>[];
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const targetMemberId = input.scope === 'PERSONAL' ? tenant.memberId : null;
      if (input.isDefault) {
        await tx.userViewPreference.updateMany({
          where: { viewCode, scope: input.scope, memberId: targetMemberId, isDefault: true, id: { not: viewId } },
          data: { isDefault: false },
        });
      }
      return tx.userViewPreference.update({
        where: { id: viewId },
        data: {
          viewName: input.viewName,
          isDefault: input.isDefault,
          rowHeight: input.rowHeight,
          filterConfig: input.filterConfig as Prisma.InputJsonValue,
          columnConfig: input.columnConfig as Prisma.InputJsonValue,
        },
      });
    });
  }

  async deleteView(tenant: TenantContext, viewId: string): Promise<void> {
    await this.prisma.withTenant(tenant.companyId, async (tx) => {
      await tx.userViewPreference.delete({ where: { id: viewId } });
    });
  }
}
