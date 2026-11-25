import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '@mengine/contracts';
import { Prisma } from '@mengine/database';
import {
  addMoney,
  buildRoomDataScopeWhere,
  encryptPii,
  hmacBlindIndex,
  maskBankAccount,
  maskPhone,
  projectRoomWithFieldMasking,
  resolveEffectiveRules,
  subMoney,
  toDecimal,
  toMoneyStr,
  toRateStr,
  type ScopeTier,
} from '@mengine/domain-rules';
import { DomainHttpException } from '../../common/http-envelope';
import { buildQftExcelBuffer, parseUploadedExcelRows } from '../../common/excel.util';
import { appendAuditLog, appendOutboxEvent } from '../../common/outbox.service';
import type { TenantContext } from '../../common/tenant.context';
import { TenantPrismaService } from '../../common/tenant-prisma.service';
import { RoomMediaService } from './room-media.service';

@Injectable()
export class PropertyService {
  constructor(
    private readonly prisma: TenantPrismaService,
    private readonly roomMediaService: RoomMediaService,
  ) {}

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
    filters: {
      businessType?: string;
      leaseState?: string;
      subState?: string;
      storeId?: string;
      keyword?: string;
      minPrice?: string;
      maxPrice?: string;
      minVacantDays?: string;
      onlyDirty?: string;
      onlyFrozen?: string;
      onlyWegArrears?: string;
      orientation?: string;
      minFloor?: string;
      maxFloor?: string;
      minArea?: string;
      maxArea?: string;
      minFloorPrice?: string;
      maxFloorPrice?: string;
      hasPrivateBath?: string;
      hasBalcony?: string;
      hasAirConditioner?: string;
      hasSmartLock?: string;
      hasSmartMeter?: string;
      salesmanMemberId?: string;
      butlerMemberId?: string;
      houseTag?: string;
      burnHouseOnly?: string;
      onlyConfiguring?: string;
      onlyExpired?: string;
      searchField?: string;
      searchValue?: string;
      staffRole?: string;
      staffMemberId?: string;
      decorationState?: string;
    },
  ): Prisma.RoomWhereInput {
    const scopeWhere = buildRoomDataScopeWhere(tenant) as Prisma.RoomWhereInput;
    const andFilters: Prisma.RoomWhereInput[] = [scopeWhere];
    if (filters.businessType) {
      andFilters.push({ businessType: filters.businessType as Prisma.EnumBusinessTypeFilter });
    }
    if (filters.leaseState) {
      andFilters.push({ leaseState: filters.leaseState as Prisma.EnumRoomLeaseStateFilter });
    }
    if (filters.subState === 'TREAT_CHECKOUT') andFilters.push({ treatCheckOut: true });
    else if (filters.subState === 'TREAT_BARTER') andFilters.push({ treatBarter: true });
    else if (filters.subState === 'TREAT_SUBLEASE') andFilters.push({ treatSublease: true });
    else if (filters.subState === 'DIRTY') andFilters.push({ isDirty: true });
    else if (filters.subState === 'CONFIGURING') andFilters.push({ isConfiguring: true });
    else if (filters.subState === 'FROZEN') andFilters.push({ isFrozen: true });

    if (filters.storeId) {
      andFilters.push({ storeId: filters.storeId });
    }
    const minPriceNum = filters.minPrice?.trim() ? Number(filters.minPrice.trim()) : NaN;
    const maxPriceNum = filters.maxPrice?.trim() ? Number(filters.maxPrice.trim()) : NaN;
    if (Number.isFinite(minPriceNum) || Number.isFinite(maxPriceNum)) {
      andFilters.push({
        pricingAmount: {
          ...(Number.isFinite(minPriceNum) ? { gte: String(minPriceNum) } : {}),
          ...(Number.isFinite(maxPriceNum) ? { lte: String(maxPriceNum) } : {}),
        },
      });
    }
    const minFloorPriceNum = filters.minFloorPrice?.trim() ? Number(filters.minFloorPrice.trim()) : NaN;
    const maxFloorPriceNum = filters.maxFloorPrice?.trim() ? Number(filters.maxFloorPrice.trim()) : NaN;
    if (Number.isFinite(minFloorPriceNum) || Number.isFinite(maxFloorPriceNum)) {
      andFilters.push({
        ownerFloorPrice: {
          ...(Number.isFinite(minFloorPriceNum) ? { gte: String(minFloorPriceNum) } : {}),
          ...(Number.isFinite(maxFloorPriceNum) ? { lte: String(maxFloorPriceNum) } : {}),
        },
      });
    }
    const minFloorNum = filters.minFloor?.trim() ? Number(filters.minFloor.trim()) : NaN;
    const maxFloorNum = filters.maxFloor?.trim() ? Number(filters.maxFloor.trim()) : NaN;
    if (Number.isFinite(minFloorNum) || Number.isFinite(maxFloorNum)) {
      andFilters.push({
        floorNumber: {
          ...(Number.isFinite(minFloorNum) ? { gte: Math.floor(minFloorNum) } : {}),
          ...(Number.isFinite(maxFloorNum) ? { lte: Math.floor(maxFloorNum) } : {}),
        },
      });
    }
    const minAreaNum = filters.minArea?.trim() ? Number(filters.minArea.trim()) : NaN;
    const maxAreaNum = filters.maxArea?.trim() ? Number(filters.maxArea.trim()) : NaN;
    if (Number.isFinite(minAreaNum) || Number.isFinite(maxAreaNum)) {
      andFilters.push({
        insideAreaSqm: {
          ...(Number.isFinite(minAreaNum) ? { gte: String(minAreaNum) } : {}),
          ...(Number.isFinite(maxAreaNum) ? { lte: String(maxAreaNum) } : {}),
        },
      });
    }
    const minVacantNum = filters.minVacantDays?.trim() ? Number(filters.minVacantDays.trim()) : NaN;
    if (Number.isFinite(minVacantNum) && minVacantNum > 0) {
      andFilters.push({ vacantDays: { gte: Math.floor(minVacantNum) } });
    }
    if (filters.orientation?.trim()) andFilters.push({ orientation: filters.orientation.trim() });
    if (filters.hasPrivateBath === 'true') andFilters.push({ hasPrivateBath: true });
    if (filters.hasBalcony === 'true') andFilters.push({ hasBalcony: true });
    if (filters.hasAirConditioner === 'true') andFilters.push({ hasAirConditioner: true });
    if (filters.hasSmartLock === 'true') {
      andFilters.push({ smartDevices: { some: { deviceType: 'SMART_LOCK' } } });
    }
    if (filters.hasSmartMeter === 'true') {
      andFilters.push({
        smartDevices: { some: { deviceType: { in: ['ELECTRICITY_METER', 'COLD_WATER_METER', 'HOT_WATER_METER'] } } },
      });
    }
    if (filters.salesmanMemberId) andFilters.push({ salesmanMemberId: filters.salesmanMemberId });
    if (filters.butlerMemberId) andFilters.push({ butlerMemberId: filters.butlerMemberId });
    if (filters.staffMemberId?.trim()) {
      if (filters.staffRole === 'butler') {
        andFilters.push({ butlerMemberId: filters.staffMemberId.trim() });
      } else {
        andFilters.push({ salesmanMemberId: filters.staffMemberId.trim() });
      }
    }
    if (filters.decorationState?.trim()) {
      andFilters.push({ housing: { decorationStateCode: filters.decorationState.trim() } });
    }
    if (filters.searchValue?.trim()) {
      const sv = filters.searchValue.trim();
      switch (filters.searchField) {
        case 'roomNumber':
          andFilters.push({ roomNumber: { contains: sv, mode: 'insensitive' } });
          break;
        case 'houseCode':
          andFilters.push({ houseCode: { contains: sv, mode: 'insensitive' } });
          break;
        case 'propertyAddress':
          andFilters.push({ housing: { community: { communityName: { contains: sv, mode: 'insensitive' } } } });
          break;
        case 'doorNumber':
        default:
          andFilters.push({
            OR: [
              { housing: { doorNumber: { contains: sv, mode: 'insensitive' } } },
              { housing: { community: { communityName: { contains: sv, mode: 'insensitive' } } } },
              { roomNumber: { contains: sv, mode: 'insensitive' } },
              { houseCode: { contains: sv, mode: 'insensitive' } },
            ],
          });
          break;
      }
    }
    if (filters.houseTag?.trim()) {
      andFilters.push({ houseTags: { array_contains: [filters.houseTag.trim()] } });
    }
    if (filters.onlyDirty === 'true') andFilters.push({ isDirty: true });
    if (filters.onlyFrozen === 'true') andFilters.push({ isFrozen: true });
    if (filters.onlyConfiguring === 'true') andFilters.push({ isConfiguring: true });
    if (filters.onlyExpired === 'true') andFilters.push({ leaseState: 'EXPIRED' });
    if (filters.burnHouseOnly === 'true') andFilters.push({ burnHouseFlag: true });
    if (filters.onlyWegArrears === 'true') andFilters.push({ wegArrearsDays: { gt: 0 } });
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
    filters: {
      businessType?: string;
      leaseState?: string;
      subState?: string;
      storeId?: string;
      keyword?: string;
      minPrice?: string;
      maxPrice?: string;
      minVacantDays?: string;
      onlyDirty?: string;
      onlyFrozen?: string;
      onlyWegArrears?: string;
      orientation?: string;
      minFloor?: string;
      maxFloor?: string;
      minArea?: string;
      maxArea?: string;
      minFloorPrice?: string;
      maxFloorPrice?: string;
      hasPrivateBath?: string;
      hasBalcony?: string;
      hasAirConditioner?: string;
      hasSmartLock?: string;
      hasSmartMeter?: string;
      salesmanMemberId?: string;
      butlerMemberId?: string;
      houseTag?: string;
      burnHouseOnly?: string;
      onlyConfiguring?: string;
      onlyExpired?: string;
      searchField?: string;
      searchValue?: string;
      staffRole?: string;
      staffMemberId?: string;
      decorationState?: string;
    },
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
                huxing: true,
                totalAreaSqm: true,
                decorationStateCode: true,
                takeoverAuditStatus: true,
                filingStatusCode: true,
                community: { select: { communityName: true, address: true, areaName: true } },
              },
            },
            store: { select: { storeName: true } },
            salesman: { select: { displayName: true } },
            butler: { select: { displayName: true } },
            smartDevices: { select: { deviceType: true } },
          },
          orderBy: [{ houseCode: 'asc' }, { roomNumber: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.room.count({ where }),
      ]);

      const activeContractIds = rooms.map((r) => r.activeContractId).filter((id): id is string => Boolean(id));
      const housingIds = Array.from(new Set(rooms.map((r) => r.housingId)));
      const roomIds = rooms.map((r) => r.id);

      const [contracts, landlordContracts, depositBills, verifyRecords] = await Promise.all([
        activeContractIds.length > 0
          ? tx.contractTreaty.findMany({
              where: { id: { in: activeContractIds } },
              select: {
                id: true,
                counterpartyNameSnapshot: true,
                counterpartyPhoneMasked: true,
                contractStart: true,
                contractEnd: true,
                rentPrice: true,
                depositMoney: true,
                paymentMethodCode: true,
                freeRentDays: true,
                contractNature: true,
                afterAuditStatus: true,
              },
            })
          : Promise.resolve([]),
        housingIds.length > 0
          ? tx.contractTreaty.findMany({
              where: { housingId: { in: housingIds }, rentType: 'LANDLORD_PAYABLE', deletedAt: null },
              select: {
                housingId: true,
                contractType: true,
                counterpartyNameSnapshot: true,
                contractStart: true,
                contractEnd: true,
              },
              orderBy: [{ createdAt: 'desc' }],
            })
          : Promise.resolve([]),
        roomIds.length > 0
          ? tx.financeBill.findMany({
              where: {
                roomId: { in: roomIds },
                sourceType: 'DEPOSIT_EARNEST',
                billStatus: { not: 'CANCELLED' },
                deletedAt: null,
              },
              select: { roomId: true, receivableAmount: true },
              orderBy: [{ createdAt: 'desc' }],
            })
          : Promise.resolve([]),
        roomIds.length > 0
          ? tx.propertyVerifyRecord.findMany({
              where: { roomId: { in: roomIds } },
              select: { roomId: true, verifyStatus: true },
              orderBy: [{ createdAt: 'desc' }],
            })
          : Promise.resolve([]),
      ]);

      const contractMap = new Map(contracts.map((c) => [c.id, c]));
      const landlordMap = new Map<string, (typeof landlordContracts)[number]>();
      for (const lc of landlordContracts) {
        if (lc.housingId && !landlordMap.has(lc.housingId)) landlordMap.set(lc.housingId, lc);
      }
      const depositMap = new Map<string, string>();
      for (const db of depositBills) {
        if (db.roomId && !depositMap.has(db.roomId)) depositMap.set(db.roomId, toMoneyStr(db.receivableAmount));
      }
      const verifyMap = new Map<string, string>();
      for (const vr of verifyRecords) {
        if (vr.roomId && !verifyMap.has(vr.roomId)) verifyMap.set(vr.roomId, vr.verifyStatus);
      }

      return {
        items: rooms.map((r) => {
          const ac = r.activeContractId ? contractMap.get(r.activeContractId) : undefined;
          const lc = landlordMap.get(r.housingId);
          const proj = projectRoomWithFieldMasking(
            {
              ...r,
              activeTenantName: ac?.counterpartyNameSnapshot ?? null,
              activeTenantPhoneMasked: ac?.counterpartyPhoneMasked ?? null,
            },
            tenant,
          );
          return {
            ...proj,
            storeName: r.store.storeName,
            areaName: r.housing.community.areaName ?? null,
            communityName: r.housing.community.communityName,
            propertyAddress: r.housing.community.communityName,
            doorNumber: r.housing.doorNumber,
            huxing: r.housing.huxing ?? null,
            totalAreaSqm: r.housing.totalAreaSqm ? toMoneyStr(r.housing.totalAreaSqm) : null,
            decorationStateCode: r.housing.decorationStateCode ?? null,
            entrustMode: lc?.contractType === 'ENTRUST_MANAGED' ? '轻托管' : '包租',
            landlordName: lc?.counterpartyNameSnapshot ?? null,
            landlordContractStart: lc ? lc.contractStart.toISOString().slice(0, 10) : null,
            landlordContractEnd: lc ? lc.contractEnd.toISOString().slice(0, 10) : null,
            insideAreaSqm: r.insideAreaSqm ? toMoneyStr(r.insideAreaSqm) : null,
            orientation: r.orientation,
            floorNumber: r.floorNumber,
            roomTypeName: r.roomTypeName,
            hasPrivateBath: r.hasPrivateBath,
            hasBalcony: r.hasBalcony,
            hasAirConditioner: r.hasAirConditioner,
            houseTags: Array.isArray(r.houseTags) ? r.houseTags : [],
            burnHouseFlag: r.burnHouseFlag,
            wegArrearsDays: r.wegArrearsDays,
            salesmanName: r.salesman?.displayName ?? null,
            butlerName: r.butler?.displayName ?? null,
            hasSmartLock: r.smartDevices.some((d) => d.deviceType === 'SMART_LOCK'),
            hasSmartElec: r.smartDevices.some((d) => d.deviceType === 'ELECTRICITY_METER'),
            hasSmartWater: r.smartDevices.some((d) => d.deviceType === 'COLD_WATER_METER' || d.deviceType === 'HOT_WATER_METER'),
            activeContractStart: ac?.contractStart ? ac.contractStart.toISOString().slice(0, 10) : null,
            activeContractEnd: ac?.contractEnd ? ac.contractEnd.toISOString().slice(0, 10) : null,
            activeLeasePrice:
              proj._fieldPermissions.viewLeasePrice && ac?.rentPrice ? toMoneyStr(ac.rentPrice) : null,
            activeContractDeposit:
              proj._fieldPermissions.viewTenantsDepositMoney && ac?.depositMoney ? toMoneyStr(ac.depositMoney) : null,
            activePaymentMethod: ac?.paymentMethodCode ?? null,
            activeContractNature: ac ? (ac.contractNature === 'RENEWAL' ? '续签' : '新签') : null,
            activeGiveDays: ac?.freeRentDays ?? 0,
            totalRentDays:
              ac?.contractStart && ac?.contractEnd
                ? Math.max(0, Math.round((ac.contractEnd.getTime() - ac.contractStart.getTime()) / 86_400_000))
                : 0,
            earnestAmount: depositMap.get(r.id) ?? null,
            auditStatus: ac?.afterAuditStatus ?? r.housing.takeoverAuditStatus,
            verifyStatus: verifyMap.get(r.id) ?? r.housing.filingStatusCode ?? 'UNVERIFIED',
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
        select: {
          businessType: true,
          leaseState: true,
          isFrozen: true,
          isDirty: true,
          isConfiguring: true,
          treatCheckOut: true,
          treatBarter: true,
          treatSublease: true,
          vacantDays: true,
          pricingAmount: true,
        },
      });

      let vacantRooms = 0;
      let reservedRooms = 0;
      let leasedRooms = 0;
      let expiredRooms = 0;
      let frozenRooms = 0;
      let dirtyRooms = 0;
      let configuringRooms = 0;
      let treatCheckoutRooms = 0;
      let treatBarterRooms = 0;
      let treatSubleaseRooms = 0;
      let rentSum = 0;

      const byBusinessType: Record<
        'JOINT' | 'WHOLE' | 'CENTRALIZED',
        { total: number; leased: number; vacant: number; reserved: number; expired: number; frozen: number; configuring: number }
      > = {
        JOINT: { total: 0, leased: 0, vacant: 0, reserved: 0, expired: 0, frozen: 0, configuring: 0 },
        WHOLE: { total: 0, leased: 0, vacant: 0, reserved: 0, expired: 0, frozen: 0, configuring: 0 },
        CENTRALIZED: { total: 0, leased: 0, vacant: 0, reserved: 0, expired: 0, frozen: 0, configuring: 0 },
      };

      const vacancyBuckets = { d0_7: 0, d8_15: 0, d16_30: 0, d30plus: 0 };

      for (const r of rooms) {
        if (r.leaseState === 'VACANT') {
          vacantRooms += 1;
          if (r.vacantDays <= 7) vacancyBuckets.d0_7 += 1;
          else if (r.vacantDays <= 15) vacancyBuckets.d8_15 += 1;
          else if (r.vacantDays <= 30) vacancyBuckets.d16_30 += 1;
          else vacancyBuckets.d30plus += 1;
        }
        if (r.leaseState === 'RESERVED') reservedRooms += 1;
        if (r.leaseState === 'LEASED') leasedRooms += 1;
        if (r.leaseState === 'EXPIRED') expiredRooms += 1;
        if (r.isFrozen) frozenRooms += 1;
        if (r.isDirty) dirtyRooms += 1;
        if (r.isConfiguring) configuringRooms += 1;
        if (r.treatCheckOut) treatCheckoutRooms += 1;
        if (r.treatBarter) treatBarterRooms += 1;
        if (r.treatSublease) treatSubleaseRooms += 1;
        rentSum += Number(r.pricingAmount.toString());

        const b = byBusinessType[r.businessType];
        if (b) {
          b.total += 1;
          if (r.leaseState === 'LEASED') b.leased += 1;
          if (r.leaseState === 'VACANT') b.vacant += 1;
          if (r.leaseState === 'RESERVED') b.reserved += 1;
          if (r.leaseState === 'EXPIRED') b.expired += 1;
          if (r.isFrozen) b.frozen += 1;
          if (r.isConfiguring) b.configuring += 1;
        }
      }

      return {
        totalRooms: rooms.length,
        vacantRooms,
        reservedRooms,
        leasedRooms,
        expiredRooms,
        frozenRooms,
        dirtyRooms,
        configuringRooms,
        treatCheckoutRooms,
        treatBarterRooms,
        treatSubleaseRooms,
        expectedMonthlyRentTotal: toMoneyStr(rentSum.toFixed(2)),
        byBusinessType,
        vacancyBuckets,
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

      const [devices, earnestBills, meterRecords, auditLogs] = await Promise.all([
        tx.smartDevice.findMany({
          where: { roomId: room.id },
          include: { brand: { select: { brandName: true } } },
          orderBy: { deviceType: 'asc' },
        }),
        tx.financeBill.findMany({
          where: {
            roomId: room.id,
            deletedAt: null,
            sourceType: 'DEPOSIT_EARNEST',
            tradeDirection: 'RECEIVABLE',
            billStatus: { in: ['PENDING', 'PARTIAL', 'SETTLED'] },
          },
          select: { id: true, billCode: true, receivableAmount: true, realAmount: true, counterpartyName: true },
        }),
        tx.iotMeterRecord.findMany({
          where: { roomId: room.id },
          include: { device: { select: { deviceSerialNo: true, deviceName: true, deviceType: true } } },
          orderBy: { createdAt: 'desc' },
          take: 20,
        }),
        tx.financialAuditLog.findMany({
          where: { entityType: 'Room', entityId: room.id },
          orderBy: { createdAt: 'desc' },
          take: 20,
        }),
      ]);

      let earnestTotal = '0.00';
      let earnestSettled = '0.00';
      for (const b of earnestBills) {
        earnestTotal = addMoney(earnestTotal, b.receivableAmount);
        earnestSettled = addMoney(earnestSettled, b.realAmount);
      }

      return {
        ...projectRoomWithFieldMasking(room, tenant),
        storeName: room.store.storeName,
        communityId: room.housing.communityId,
        communityName: room.housing.community.communityName,
        address: room.housing.community.address,
        smartDevices: devices.map((d) => ({
          id: d.id,
          deviceType: d.deviceType,
          deviceSerialNo: d.deviceSerialNo,
          brandName: d.brand.brandName,
          onlineState: d.onlineState,
          relayState: d.relayState,
          batteryPct: d.batteryPct,
          surplusQuantity: d.surplusQuantity ? toRateStr(d.surplusQuantity) : null,
          abnormalCode: d.abnormalCode,
        })),
        earnestSummary: {
          billCount: earnestBills.length,
          totalAmount: earnestTotal,
          settledAmount: earnestSettled,
          latestCounterpartyName: earnestBills[0]?.counterpartyName ?? null,
        },
        recentMeterRecords: meterRecords.map((m) => ({
          id: m.id,
          deviceId: m.deviceId,
          deviceSerialNo: m.device.deviceSerialNo,
          deviceName: m.device.deviceName,
          deviceType: m.device.deviceType,
          eventType: m.eventType,
          quantityDelta: m.quantityDelta ? toRateStr(m.quantityDelta) : null,
          readingAfter: m.readingAfter ? toRateStr(m.readingAfter) : null,
          amountYuan: m.amountYuan ? toMoneyStr(m.amountYuan) : null,
          operatorName: m.operatorName,
          remark: m.remark,
          createdAt: m.createdAt.toISOString(),
        })),
        recentAuditLogs: auditLogs.map((a) => ({
          id: a.id,
          actionCode: a.actionCode,
          beforeState: a.beforeState,
          afterState: a.afterState,
          deltaAmount: a.deltaAmount ? toMoneyStr(a.deltaAmount) : null,
          createdAt: a.createdAt.toISOString(),
        })),
      };
    });
  }

  async batchUpdateRoomPricing(
    tenant: TenantContext,
    input: { roomIds: string[]; mode: 'FIXED' | 'DELTA_AMOUNT' | 'DELTA_PCT'; value: string },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const scopeWhere = buildRoomDataScopeWhere(tenant) as Prisma.RoomWhereInput;
      const rooms = await tx.room.findMany({
        where: { AND: [scopeWhere, { id: { in: input.roomIds }, deletedAt: null }] },
        select: { id: true, houseCode: true, roomNumber: true, pricingAmount: true, version: true },
      });
      if (rooms.length === 0) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '未找到可调价的房源记录');
      }

      const results: Array<{
        roomId: string;
        houseCode: string;
        roomNumber: string;
        beforePrice: string;
        afterPrice: string;
      }> = [];

      for (const room of rooms) {
        const beforePrice = toMoneyStr(room.pricingAmount);
        let nextPrice: string;
        if (input.mode === 'FIXED') {
          nextPrice = toMoneyStr(input.value);
        } else if (input.mode === 'DELTA_AMOUNT') {
          nextPrice = addMoney(beforePrice, input.value);
        } else {
          const factor = toDecimal(1).plus(toDecimal(input.value).div(100));
          nextPrice = toMoneyStr(toDecimal(beforePrice).mul(factor));
        }
        if (toDecimal(nextPrice).lte(0)) {
          throw new DomainHttpException(
            HttpStatus.BAD_REQUEST,
            ERROR_CODES.VALIDATION_ERROR,
            `房间 ${room.houseCode}-${room.roomNumber} 调价后租金必须大于 0`,
          );
        }
        await tx.room.update({
          where: { id: room.id },
          data: { pricingAmount: nextPrice, version: { increment: 1 } },
        });
        await appendAuditLog(tx, {
          companyId: tenant.companyId,
          entityType: 'Room',
          entityId: room.id,
          actionCode: 'ROOM_BATCH_PRICING',
          actorMemberId: tenant.memberId,
          beforeState: { pricingAmount: beforePrice, mode: input.mode, value: input.value },
          afterState: { pricingAmount: nextPrice },
          deltaAmount: subMoney(nextPrice, beforePrice),
        });
        results.push({
          roomId: room.id,
          houseCode: room.houseCode,
          roomNumber: room.roomNumber,
          beforePrice,
          afterPrice: nextPrice,
        });
      }

      return { updatedCount: results.length, items: results };
    });
  }

  async updateRoom(
    tenant: TenantContext,
    roomId: string,
    input: {
      pricingAmount?: string;
      lowPriceAmount?: string | null;
      insideAreaSqm?: string | null;
      orientation?: string | null;
      floorNumber?: number | null;
      roomTypeName?: string | null;
      hasPrivateBath?: boolean;
      hasBalcony?: boolean;
      hasAirConditioner?: boolean;
      houseTags?: string[];
      version: number;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const prev = await tx.room.findFirst({
        where: { id: roomId, deletedAt: null },
        select: {
          pricingAmount: true,
          lowPriceAmount: true,
          insideAreaSqm: true,
          orientation: true,
          floorNumber: true,
          roomTypeName: true,
          hasPrivateBath: true,
          hasBalcony: true,
          hasAirConditioner: true,
        },
      });
      const res = await tx.room.updateMany({
        where: { id: roomId, deletedAt: null, version: input.version },
        data: {
          ...(input.pricingAmount !== undefined ? { pricingAmount: input.pricingAmount } : {}),
          ...(input.lowPriceAmount !== undefined ? { lowPriceAmount: input.lowPriceAmount } : {}),
          ...(input.insideAreaSqm !== undefined ? { insideAreaSqm: input.insideAreaSqm } : {}),
          ...(input.orientation !== undefined ? { orientation: input.orientation } : {}),
          ...(input.floorNumber !== undefined ? { floorNumber: input.floorNumber } : {}),
          ...(input.roomTypeName !== undefined ? { roomTypeName: input.roomTypeName } : {}),
          ...(input.hasPrivateBath !== undefined ? { hasPrivateBath: input.hasPrivateBath } : {}),
          ...(input.hasBalcony !== undefined ? { hasBalcony: input.hasBalcony } : {}),
          ...(input.hasAirConditioner !== undefined ? { hasAirConditioner: input.hasAirConditioner } : {}),
          ...(input.houseTags !== undefined ? { houseTags: input.houseTags as Prisma.InputJsonValue } : {}),
          version: { increment: 1 },
        },
      });
      if (res.count === 0) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.VERSION_CONFLICT, 'Room version mismatch or missing');
      }
      const updated = await tx.room.findUniqueOrThrow({ where: { id: roomId } });
      const priceChanged =
        input.pricingAmount !== undefined || input.lowPriceAmount !== undefined;
      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'Room',
        entityId: roomId,
        actionCode: priceChanged ? 'ROOM_PRICE_UPDATED' : 'ROOM_INFO_UPDATED',
        actorMemberId: tenant.memberId,
        beforeState: prev
          ? {
              pricingAmount: toMoneyStr(prev.pricingAmount),
              lowPriceAmount: prev.lowPriceAmount ? toMoneyStr(prev.lowPriceAmount) : null,
              orientation: prev.orientation,
              floorNumber: prev.floorNumber,
              roomTypeName: prev.roomTypeName,
              insideAreaSqm: prev.insideAreaSqm ? toMoneyStr(prev.insideAreaSqm) : null,
            }
          : undefined,
        afterState: {
          pricingAmount: toMoneyStr(updated.pricingAmount),
          lowPriceAmount: updated.lowPriceAmount ? toMoneyStr(updated.lowPriceAmount) : null,
          orientation: updated.orientation,
          floorNumber: updated.floorNumber,
          roomTypeName: updated.roomTypeName,
          insideAreaSqm: updated.insideAreaSqm ? toMoneyStr(updated.insideAreaSqm) : null,
        },
        deltaAmount: prev && input.pricingAmount !== undefined ? subMoney(updated.pricingAmount, prev.pricingAmount) : undefined,
      });
      return projectRoomWithFieldMasking(updated, tenant);
    });
  }

  async updateOperationalFlags(
    tenant: TenantContext,
    roomId: string,
    input: { isDirty?: boolean; isConfiguring?: boolean; isFrozen?: boolean; version: number },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const prev = await tx.room.findFirst({
        where: { id: roomId, deletedAt: null },
        select: { isDirty: true, isConfiguring: true, isFrozen: true },
      });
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
      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'Room',
        entityId: roomId,
        actionCode: 'ROOM_FLAGS_UPDATED',
        actorMemberId: tenant.memberId,
        beforeState: prev ?? undefined,
        afterState: {
          isDirty: updated.isDirty,
          isConfiguring: updated.isConfiguring,
          isFrozen: updated.isFrozen,
        },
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
      ruleDomain: 'RENTAL_DEFAULT' | 'REALNAME_VERIFY' | 'CRM_PROTECT' | 'FINANCE_POLICY' | 'AUDIT_GATE' | 'APPROVAL_WORKFLOW' | 'LIST_VIEW' | 'WECHAT_CONFIG' | 'HR_ATTENDANCE';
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

  async registerDeposit(
    tenant: TenantContext,
    roomId: string,
    input: {
      counterpartyName: string;
      counterpartyPhone: string;
      depositAmount: string;
      expectedMoveInDate: string;
      remark?: string | null;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const pHash = hmacBlindIndex(input.counterpartyPhone);
      const blacklisted = await tx.tenantBlacklist.findFirst({
        where: { isActive: true, phoneHash: pHash },
      });
      if (blacklisted) {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.CONFLICT,
          `人员已被列入企业黑名单 (${blacklisted.personName})：${blacklisted.reason}`,
        );
      }

      const room = await tx.room.findFirst({
        where: { id: roomId, deletedAt: null },
        include: { housing: { include: { community: true } } },
      });
      if (!room) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Room not found');
      }
      if (room.leaseState !== 'VACANT' || room.isFrozen) {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.STATE_TRANSITION_INVALID,
          'Only non-frozen VACANT room can register earnest deposit',
        );
      }

      const updatedRoom = await tx.room.update({
        where: { id: room.id },
        data: { leaseState: 'RESERVED', version: { increment: 1 } },
      });

      const subj =
        (await tx.feeSubject.findFirst({ where: { groupCode: '121', subjectCode: 'earnest' } })) ??
        (await tx.feeSubject.findFirst({ where: { groupCode: '121' } }));

      const addressSnapshot = `${room.housing.community.communityName} ${room.housing.doorNumber} ${room.roomNumber}`;
      const billCode = `ZD-DJ-${Date.now().toString().slice(-7)}-${randomUUID().slice(0, 3).toUpperCase()}`;

      let createdBillId: string | null = null;
      if (subj) {
        const bill = await tx.financeBill.create({
          data: {
            companyId: tenant.companyId,
            billCode,
            storeId: room.storeId,
            housingId: room.housingId,
            roomId: room.id,
            sourceType: 'DEPOSIT_EARNEST',
            tradeDirection: 'RECEIVABLE',
            counterpartyType: 'TENANT',
            counterpartyName: input.counterpartyName,
            propertyAddressSnapshot: addressSnapshot,
            houseCodeSnapshot: room.houseCode,
            billTerm: `定金锁定 (${maskPhone(input.counterpartyPhone)})`,
            tradeDate: new Date(`${input.expectedMoveInDate}T00:00:00Z`),
            receivableAmount: input.depositAmount,
            realAmount: '0.00',
            debtAmount: input.depositAmount,
            billStatus: 'PENDING',
            salesmanMemberId: tenant.memberId,
          },
        });
        createdBillId = bill.id;
        await tx.financeBillItem.create({
          data: {
            companyId: tenant.companyId,
            billId: bill.id,
            billItemCode: `ZDMX-DJ-${randomUUID().slice(0, 6).toUpperCase()}`,
            feeSubjectId: subj.id,
            level1Code: subj.groupCode,
            level2Code: subj.subjectCode,
            tradeDirection: 'RECEIVABLE',
            itemTradeDate: new Date(`${input.expectedMoveInDate}T00:00:00Z`),
            amount: input.depositAmount,
            costBearingParty: 'TENANT',
            remark: input.remark ?? `房间定金登记（预计入住 ${input.expectedMoveInDate}）`,
          },
        });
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
      const gatePayload = (gateConfig?.rulePayload || {}) as { earnestRegister?: boolean };
      let approvalId: string | null = null;
      if (gatePayload.earnestRegister !== false) {
        const approvalNo = `SP-DJ-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 3).toUpperCase()}`;
        const approval = await tx.approvalInstance.create({
          data: {
            companyId: tenant.companyId,
            approvalNo,
            bizScene: 'EARNEST_REGISTER',
            bizEntityType: 'Room',
            bizEntityId: room.id,
            requiredAuthCode: 'lease:room:register_deposit',
            storeId: room.storeId,
            applicantMemberId: tenant.memberId,
            auditStatus: 'PENDING',
            payloadSnapshot: {
              address: addressSnapshot,
              counterpartyName: input.counterpartyName,
              phoneEncryptedPreview: encryptPii(input.counterpartyPhone) ? maskPhone(input.counterpartyPhone) : undefined,
              phoneHash: pHash,
              depositMoney: input.depositAmount,
              expectedMoveIn: input.expectedMoveInDate,
            },
          },
        });
        approvalId = approval.id;
      }

      await appendOutboxEvent(tx, tenant.companyId, 'Room', room.id, 'room.deposit_registered', {
        billId: createdBillId,
        approvalId,
        depositAmount: input.depositAmount,
      });

      return {
        room: projectRoomWithFieldMasking(updatedRoom, tenant),
        billId: createdBillId,
        billCode,
        approvalId,
      };
    });
  }

  async refundDeposit(
    tenant: TenantContext,
    roomId: string,
    input: {
      refundAmount: string;
      reason: string;
      refundAccountName?: string | null;
      refundBankName?: string | null;
      refundAccountNo?: string | null;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const room = await tx.room.findFirst({
        where: { id: roomId, deletedAt: null },
        include: { housing: { include: { community: true } } },
      });
      if (!room) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Room not found');
      }
      if (room.leaseState !== 'RESERVED') {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.STATE_TRANSITION_INVALID,
          '仅已定状态 (RESERVED) 的房间支持发起退定金',
        );
      }

      const addressSnapshot = `${room.housing.community.communityName} ${room.housing.doorNumber} ${room.roomNumber}`;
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
      const gatePayload = (gateConfig?.rulePayload || {}) as { earnestRefund?: boolean };

      if (gatePayload.earnestRefund === false) {
        const subj =
          (await tx.feeSubject.findFirst({ where: { groupCode: '121', subjectCode: 'earnest' } })) ??
          (await tx.feeSubject.findFirst({ where: { groupCode: '121' } }));
        let refundBillId: string | null = null;
        if (subj) {
          const bill = await tx.financeBill.create({
            data: {
              companyId: tenant.companyId,
              billCode: `ZD-TD-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 3).toUpperCase()}`,
              storeId: room.storeId,
              housingId: room.housingId,
              roomId: room.id,
              sourceType: 'DEPOSIT_EARNEST',
              tradeDirection: 'PAYABLE',
              counterpartyType: 'TENANT',
              counterpartyName: input.refundAccountName || '定金退还租客',
              propertyAddressSnapshot: addressSnapshot,
              houseCodeSnapshot: room.houseCode,
              billTerm: '退还定金结算单',
              tradeDate: new Date(),
              receivableAmount: input.refundAmount,
              realAmount: '0.00',
              debtAmount: input.refundAmount,
              billStatus: 'PENDING',
              salesmanMemberId: tenant.memberId,
            },
          });
          refundBillId = bill.id;
          await tx.financeBillItem.create({
            data: {
              companyId: tenant.companyId,
              billId: bill.id,
              billItemCode: `ZDMX-TD-${randomUUID().slice(0, 6).toUpperCase()}`,
              feeSubjectId: subj.id,
              level1Code: subj.groupCode,
              level2Code: subj.subjectCode,
              tradeDirection: 'PAYABLE',
              itemTradeDate: new Date(),
              amount: input.refundAmount,
              costBearingParty: 'COMPANY',
              remark: `定金退还：${input.reason}`,
            },
          });
        }
        await tx.room.update({ where: { id: room.id }, data: { leaseState: 'VACANT', version: { increment: 1 } } });
        await appendOutboxEvent(tx, tenant.companyId, 'Room', room.id, 'room.deposit_refunded', {
          refundBillId,
          refundAmount: input.refundAmount,
        });
        return { mode: 'DIRECT_REFUNDED' as const, refundBillId, approvalId: null };
      }

      const approvalNo = `SP-TD-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 3).toUpperCase()}`;
      const approval = await tx.approvalInstance.create({
        data: {
          companyId: tenant.companyId,
          approvalNo,
          bizScene: 'EARNEST_REFUND',
          bizEntityType: 'Room',
          bizEntityId: room.id,
          requiredAuthCode: 'approval:business:decide',
          storeId: room.storeId,
          applicantMemberId: tenant.memberId,
          auditStatus: 'PENDING',
          payloadSnapshot: {
            roomId: room.id,
            address: addressSnapshot,
            refundAmount: input.refundAmount,
            reason: input.reason,
            refundAccountName: input.refundAccountName ?? null,
            refundBankName: input.refundBankName ?? null,
            refundAccountMasked: input.refundAccountNo ? maskBankAccount(input.refundAccountNo) : null,
          },
        },
      });
      return { mode: 'PENDING_APPROVAL' as const, approvalId: approval.id, approvalNo: approval.approvalNo };
    });
  }

  async submitDeliveryApproval(tenant: TenantContext, roomId: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const room = await tx.room.findFirst({
        where: { id: roomId, deletedAt: null },
        include: { housing: { include: { community: true } } },
      });
      if (!room) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Room not found');
      }
      const assets = await tx.roomDeliveryAsset.findMany({ where: { roomId } });
      if (assets.length === 0) {
        throw new DomainHttpException(
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
          '请先录入至少一条房间交割清单物品再提交审批',
        );
      }

      await tx.roomDeliveryAsset.updateMany({ where: { roomId }, data: { isVerified: false } });
      let totalVal = '0.00';
      for (const a of assets) {
        if (a.unitValue) {
          totalVal = addMoney(totalVal, (Number(a.unitValue.toString()) * a.quantity).toFixed(2));
        }
      }

      const addressSnapshot = `${room.housing.community.communityName} ${room.housing.doorNumber} ${room.roomNumber}`;
      const approvalNo = `SP-JG-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 3).toUpperCase()}`;
      const approval = await tx.approvalInstance.create({
        data: {
          companyId: tenant.companyId,
          approvalNo,
          bizScene: 'DELIVERY_ORDER',
          bizEntityType: 'Room',
          bizEntityId: roomId,
          requiredAuthCode: 'approval:business:decide',
          storeId: room.storeId,
          applicantMemberId: tenant.memberId,
          auditStatus: 'PENDING',
          payloadSnapshot: {
            address: addressSnapshot,
            assetCount: `${assets.length} 项物品（估值 ¥${totalVal}）`,
            totalValue: totalVal,
          },
        },
      });

      return { approvalId: approval.id, approvalNo: approval.approvalNo, assetCount: assets.length };
    });
  }

  async grantCoupon(
    tenant: TenantContext,
    roomId: string,
    input: {
      contractId?: string | null;
      billId?: string | null;
      couponName: string;
      couponType: 'FIRST_MONTH' | 'CASH';
      amount: string;
      reason?: string;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const room = await tx.room.findFirst({
        where: { id: roomId, deletedAt: null },
        include: { housing: { include: { community: true } } },
      });
      if (!room) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Room not found');
      }

      if (input.billId) {
        const bill = await tx.financeBill.findFirst({ where: { id: input.billId, deletedAt: null } });
        if (!bill || bill.billStatus === 'SETTLED' || bill.billStatus === 'CANCELLED') {
          throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.STATE_TRANSITION_INVALID, 'Target bill is unavailable for coupon');
        }
      }

      const addressSnapshot = `${room.housing.community.communityName} ${room.housing.doorNumber} ${room.roomNumber}`;
      const approvalNo = `SP-Q-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 3).toUpperCase()}`;
      const approval = await tx.approvalInstance.create({
        data: {
          companyId: tenant.companyId,
          approvalNo,
          bizScene: 'COUPON_GRANT',
          bizEntityType: input.billId ? 'FinanceBill' : 'Room',
          bizEntityId: input.billId ?? roomId,
          requiredAuthCode: 'approval:business:decide',
          storeId: room.storeId,
          applicantMemberId: tenant.memberId,
          auditStatus: 'PENDING',
          payloadSnapshot: {
            address: addressSnapshot,
            couponName: input.couponName,
            couponType: input.couponType,
            amount: input.amount,
            reason: input.reason ?? '门店营销代金券抵扣',
            roomId,
            contractId: input.contractId ?? room.activeContractId,
            billId: input.billId ?? null,
          },
        },
      });

      return { approvalId: approval.id, approvalNo: approval.approvalNo, bizScene: 'COUPON_GRANT' };
    });
  }

  async getDeliveryAssets(companyId: string, roomId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const items = await tx.roomDeliveryAsset.findMany({
        where: { roomId },
        orderBy: [{ itemCode: 'asc' }],
      });
      return items.map((a) => ({
        id: a.id,
        roomId: a.roomId,
        itemCode: a.itemCode,
        itemName: a.itemName,
        quantity: a.quantity,
        unitValue: a.unitValue ? toMoneyStr(a.unitValue) : null,
        condition: a.condition,
        isVerified: a.isVerified,
        remark: a.remark,
      }));
    });
  }

  async upsertDeliveryAssets(
    tenant: TenantContext,
    roomId: string,
    items: Array<{
      itemCode: string;
      itemName: string;
      quantity: number;
      unitValue?: string | null;
      condition: string;
      isVerified: boolean;
      remark?: string | null;
    }>,
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const room = await tx.room.findFirst({ where: { id: roomId, deletedAt: null } });
      if (!room) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Room not found');
      }

      await tx.roomDeliveryAsset.deleteMany({ where: { roomId } });
      if (items.length > 0) {
        await tx.roomDeliveryAsset.createMany({
          data: items.map((it) => ({
            companyId: tenant.companyId,
            roomId,
            itemCode: it.itemCode,
            itemName: it.itemName,
            quantity: it.quantity,
            unitValue: it.unitValue ?? null,
            condition: it.condition,
            isVerified: it.isVerified,
            remark: it.remark ?? null,
          })),
        });
      }

      const saved = await tx.roomDeliveryAsset.findMany({ where: { roomId }, orderBy: { itemCode: 'asc' } });
      return saved.map((a) => ({
        id: a.id,
        roomId: a.roomId,
        itemCode: a.itemCode,
        itemName: a.itemName,
        quantity: a.quantity,
        unitValue: a.unitValue ? toMoneyStr(a.unitValue) : null,
        condition: a.condition,
        isVerified: a.isVerified,
        remark: a.remark,
      }));
    });
  }

  async softDeleteHousing(tenant: TenantContext, housingId: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const housing = await tx.housing.findFirst({
        where: { id: housingId, deletedAt: null },
        include: { rooms: { where: { deletedAt: null } } },
      });
      if (!housing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Housing not found');
      }
      const busyRoom = housing.rooms.find((r) => r.leaseState === 'LEASED' || r.leaseState === 'RESERVED');
      if (busyRoom) {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.CONFLICT,
          `房间 ${busyRoom.roomNumber} 仍处于在租或已定状态，无法移入回收站`,
        );
      }

      const now = new Date();
      await tx.room.updateMany({ where: { housingId, deletedAt: null }, data: { deletedAt: now, version: { increment: 1 } } });
      await tx.housing.update({ where: { id: housingId }, data: { deletedAt: now, version: { increment: 1 } } });

      const roomCnt = housing.rooms.length;
      const ledger = await tx.tenantQuotaLedger.findUnique({
        where: { companyId_quotaType: { companyId: tenant.companyId, quotaType: 'ROOM_COUNT' } },
      });
      if (ledger && roomCnt > 0) {
        const nextUsed = Math.max(0, ledger.usedAmount - roomCnt);
        const updatedLedger = await tx.tenantQuotaLedger.update({
          where: { id: ledger.id },
          data: { usedAmount: nextUsed, version: { increment: 1 } },
        });
        await tx.tenantQuotaTransaction.create({
          data: {
            companyId: tenant.companyId,
            ledgerId: ledger.id,
            quotaType: 'ROOM_COUNT',
            delta: roomCnt,
            balanceAfter: updatedLedger.totalPurchased - updatedLedger.usedAmount - updatedLedger.reservedAmount,
            bizRefType: 'Housing',
            bizRefId: housingId,
            operatorMemberId: tenant.memberId,
            remark: `房源移入回收站释放 ${roomCnt} 间配额`,
          },
        });
      }

      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'Housing',
        entityId: housingId,
        actionCode: 'HOUSING_SOFT_DELETED',
        actorMemberId: tenant.memberId,
        requestId: tenant.requestId,
      });

      return { id: housingId, deletedRoomCount: roomCnt, deletedAt: now.toISOString() };
    });
  }

  async listRecycleBinHousings(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const deleted = await tx.housing.findMany({
        where: { deletedAt: { not: null } },
        include: {
          community: { select: { communityName: true, areaName: true } },
          store: { select: { storeName: true } },
          rooms: { select: { id: true, roomNumber: true, pricingAmount: true } },
        },
        orderBy: { deletedAt: 'desc' },
      });
      return deleted.map((h) => ({
        id: h.id,
        houseCode: h.houseCode,
        businessType: h.businessType,
        storeName: h.store.storeName,
        areaName: h.community.areaName,
        communityName: h.community.communityName,
        doorNumber: h.doorNumber,
        roomCount: h.rooms.length,
        ownerFloorPrice: h.ownerFloorPrice ? toMoneyStr(h.ownerFloorPrice) : null,
        deletedAt: h.deletedAt?.toISOString() ?? null,
      }));
    });
  }

  async restoreHousingFromRecycleBin(tenant: TenantContext, housingId: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const housing = await tx.housing.findFirst({
        where: { id: housingId, deletedAt: { not: null } },
        include: { rooms: true },
      });
      if (!housing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Deleted housing not found');
      }

      const roomCnt = housing.rooms.length;
      const ledger = await tx.tenantQuotaLedger.findUnique({
        where: { companyId_quotaType: { companyId: tenant.companyId, quotaType: 'ROOM_COUNT' } },
      });
      if (ledger && ledger.usedAmount + ledger.reservedAmount + roomCnt > ledger.totalPurchased) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.QUOTA_EXCEEDED, 'ROOM_COUNT quota exceeded on restore');
      }

      await tx.housing.update({ where: { id: housingId }, data: { deletedAt: null, version: { increment: 1 } } });
      await tx.room.updateMany({ where: { housingId }, data: { deletedAt: null, version: { increment: 1 } } });

      if (ledger && roomCnt > 0) {
        const updatedLedger = await tx.tenantQuotaLedger.update({
          where: { id: ledger.id },
          data: { usedAmount: { increment: roomCnt }, version: { increment: 1 } },
        });
        await tx.tenantQuotaTransaction.create({
          data: {
            companyId: tenant.companyId,
            ledgerId: ledger.id,
            quotaType: 'ROOM_COUNT',
            delta: -roomCnt,
            balanceAfter: updatedLedger.totalPurchased - updatedLedger.usedAmount - updatedLedger.reservedAmount,
            bizRefType: 'Housing',
            bizRefId: housingId,
            operatorMemberId: tenant.memberId,
            remark: `回收站恢复房源占用 ${roomCnt} 间配额`,
          },
        });
      }

      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'Housing',
        entityId: housingId,
        actionCode: 'HOUSING_RESTORED',
        actorMemberId: tenant.memberId,
        requestId: tenant.requestId,
      });

      return { id: housingId, restoredRoomCount: roomCnt };
    });
  }

  async softDeleteRoom(tenant: TenantContext, roomId: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const room = await tx.room.findFirst({ where: { id: roomId, deletedAt: null } });
      if (!room) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Room not found');
      }
      if (room.leaseState === 'LEASED' || room.leaseState === 'RESERVED') {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.CONFLICT,
          `房间 ${room.roomNumber} 仍处于在租或已定状态，无法删除`,
        );
      }
      const activeContractCount = await tx.contractTreaty.count({
        where: { roomId, deletedAt: null, contractStatus: { in: ['ACTIVE', 'CHECKING_OUT'] } },
      });
      if (activeContractCount > 0) {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.CONFLICT,
          `房间 ${room.roomNumber} 仍存在关联履约中合同，无法删除`,
        );
      }

      const now = new Date();
      await tx.room.update({
        where: { id: roomId },
        data: { deletedAt: now, version: { increment: 1 } },
      });

      const ledger = await tx.tenantQuotaLedger.findUnique({
        where: { companyId_quotaType: { companyId: tenant.companyId, quotaType: 'ROOM_COUNT' } },
      });
      if (ledger) {
        const nextUsed = Math.max(0, ledger.usedAmount - 1);
        const updatedLedger = await tx.tenantQuotaLedger.update({
          where: { id: ledger.id },
          data: { usedAmount: nextUsed, version: { increment: 1 } },
        });
        await tx.tenantQuotaTransaction.create({
          data: {
            companyId: tenant.companyId,
            ledgerId: ledger.id,
            quotaType: 'ROOM_COUNT',
            delta: 1,
            balanceAfter: updatedLedger.totalPurchased - updatedLedger.usedAmount - updatedLedger.reservedAmount,
            bizRefType: 'Room',
            bizRefId: roomId,
            operatorMemberId: tenant.memberId,
            remark: `房间 ${room.roomNumber} 移入回收站释放 1 间配额`,
          },
        });
      }

      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'Room',
        entityId: roomId,
        actionCode: 'ROOM_SOFT_DELETED',
        actorMemberId: tenant.memberId,
        requestId: tenant.requestId,
      });

      return { id: roomId, roomNumber: room.roomNumber, deletedAt: now.toISOString() };
    });
  }

  async listRecycleBinRooms(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const deleted = await tx.room.findMany({
        where: { deletedAt: { not: null } },
        include: {
          store: { select: { storeName: true } },
          housing: {
            select: {
              doorNumber: true,
              deletedAt: true,
              community: { select: { communityName: true } },
            },
          },
        },
        orderBy: { deletedAt: 'desc' },
      });
      return deleted.map((r) => ({
        id: r.id,
        housingId: r.housingId,
        houseCode: r.houseCode,
        roomNumber: r.roomNumber,
        businessType: r.businessType,
        storeName: r.store.storeName,
        communityName: r.housing.community.communityName,
        doorNumber: r.housing.doorNumber,
        pricingAmount: toMoneyStr(r.pricingAmount),
        housingDeleted: Boolean(r.housing.deletedAt),
        deletedAt: r.deletedAt?.toISOString() ?? null,
      }));
    });
  }

  async restoreRoomFromRecycleBin(tenant: TenantContext, roomId: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const room = await tx.room.findFirst({
        where: { id: roomId, deletedAt: { not: null } },
        include: { housing: { select: { deletedAt: true } } },
      });
      if (!room) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Deleted room not found');
      }
      if (room.housing.deletedAt) {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.CONFLICT,
          '所属整套房源也在回收站中，请先恢复整套房源',
        );
      }

      const ledger = await tx.tenantQuotaLedger.findUnique({
        where: { companyId_quotaType: { companyId: tenant.companyId, quotaType: 'ROOM_COUNT' } },
      });
      if (ledger && ledger.usedAmount + ledger.reservedAmount + 1 > ledger.totalPurchased) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.QUOTA_EXCEEDED, 'ROOM_COUNT quota exceeded on restore');
      }

      await tx.room.update({ where: { id: roomId }, data: { deletedAt: null, version: { increment: 1 } } });

      if (ledger) {
        const updatedLedger = await tx.tenantQuotaLedger.update({
          where: { id: ledger.id },
          data: { usedAmount: { increment: 1 }, version: { increment: 1 } },
        });
        await tx.tenantQuotaTransaction.create({
          data: {
            companyId: tenant.companyId,
            ledgerId: ledger.id,
            quotaType: 'ROOM_COUNT',
            delta: -1,
            balanceAfter: updatedLedger.totalPurchased - updatedLedger.usedAmount - updatedLedger.reservedAmount,
            bizRefType: 'Room',
            bizRefId: roomId,
            operatorMemberId: tenant.memberId,
            remark: `回收站恢复房间 ${room.roomNumber} 占用 1 间配额`,
          },
        });
      }

      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'Room',
        entityId: roomId,
        actionCode: 'ROOM_RESTORED',
        actorMemberId: tenant.memberId,
        requestId: tenant.requestId,
      });

      return { id: roomId, roomNumber: room.roomNumber };
    });
  }

  private async ensureNoLinkedRecordsInTx(
    tx: Prisma.TransactionClient,
    params: { housingId?: string; roomIds: string[]; label: string },
  ): Promise<void> {
    const roomFilter = params.roomIds.length > 0 ? { roomId: { in: params.roomIds } } : null;
    const housingOrRoomWhere = (housingId?: string) =>
      housingId
        ? { OR: [{ housingId }, ...(roomFilter ? [roomFilter] : [])] }
        : roomFilter ?? { roomId: '__none__' };

    const [contracts, bills, workOrders, devices, viewings, complains, checkoutReqs] = await Promise.all([
      tx.contractTreaty.count({ where: housingOrRoomWhere(params.housingId) }),
      tx.financeBill.count({ where: housingOrRoomWhere(params.housingId) }),
      roomFilter ? tx.repairWorkOrder.count({ where: roomFilter }) : Promise.resolve(0),
      tx.smartDevice.count({ where: housingOrRoomWhere(params.housingId) }),
      roomFilter ? tx.viewingAppointment.count({ where: roomFilter }) : Promise.resolve(0),
      roomFilter ? tx.weChatComplain.count({ where: roomFilter }) : Promise.resolve(0),
      roomFilter ? tx.checkoutSubleaseRequest.count({ where: roomFilter }) : Promise.resolve(0),
    ]);

    if (contracts + bills + workOrders + devices + viewings + complains + checkoutReqs > 0) {
      throw new DomainHttpException(
        HttpStatus.CONFLICT,
        ERROR_CODES.CONFLICT,
        `${params.label}存在历史合同、账单、工单、智能设备或服务关联记录，为保障账务审计完整性不允许彻底删除`,
      );
    }
  }

  async purgeRoomFromRecycleBin(tenant: TenantContext, roomId: string): Promise<void> {
    await this.prisma.withTenant(tenant.companyId, async (tx) => {
      const room = await tx.room.findFirst({ where: { id: roomId, deletedAt: { not: null } } });
      if (!room) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Deleted room not found');
      }
      await this.ensureNoLinkedRecordsInTx(tx, { roomIds: [roomId], label: '该房间' });

      await tx.roomDeliveryAsset.deleteMany({ where: { roomId } });
      await tx.roomMediaAsset.deleteMany({ where: { roomId } });
      await tx.roomFollowUpRecord.deleteMany({ where: { roomId } });
      await tx.roomMemoReminder.deleteMany({ where: { roomId } });
      await tx.room.delete({ where: { id: roomId } });

      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'Room',
        entityId: roomId,
        actionCode: 'ROOM_PURGED',
        actorMemberId: tenant.memberId,
        requestId: tenant.requestId,
      });
    });
  }

  async purgeHousingFromRecycleBin(tenant: TenantContext, housingId: string): Promise<void> {
    await this.prisma.withTenant(tenant.companyId, async (tx) => {
      const housing = await tx.housing.findFirst({
        where: { id: housingId, deletedAt: { not: null } },
        include: { rooms: { select: { id: true } } },
      });
      if (!housing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Deleted housing not found');
      }
      const roomIds = housing.rooms.map((r) => r.id);
      await this.ensureNoLinkedRecordsInTx(tx, { housingId, roomIds, label: '该房源及其下属房间' });

      await tx.roomMediaAsset.deleteMany({ where: { housingId } });
      if (roomIds.length > 0) {
        await tx.roomDeliveryAsset.deleteMany({ where: { roomId: { in: roomIds } } });
        await tx.roomFollowUpRecord.deleteMany({ where: { roomId: { in: roomIds } } });
        await tx.roomMemoReminder.deleteMany({ where: { roomId: { in: roomIds } } });
        await tx.room.deleteMany({ where: { housingId } });
      }
      await tx.housing.delete({ where: { id: housingId } });

      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'Housing',
        entityId: housingId,
        actionCode: 'HOUSING_PURGED',
        actorMemberId: tenant.memberId,
        requestId: tenant.requestId,
      });
    });
  }

  // ============================================================================
  // Room 360 Panoramic Detail Profile, Follow-Ups & Memo Reminders
  // ============================================================================

  async getRoomProfile(tenant: TenantContext, roomId: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const scopeWhere = buildRoomDataScopeWhere(tenant) as Prisma.RoomWhereInput;
      const room = await tx.room.findFirst({
        where: { AND: [scopeWhere, { id: roomId }] },
        include: {
          housing: { include: { community: true } },
          store: { select: { id: true, storeName: true } },
          salesman: { select: { id: true, displayName: true } },
          butler: { select: { id: true, displayName: true } },
        },
      });
      if (!room) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Room not found or outside data scope');
      }

      const [
        mediaRows,
        devices,
        bills,
        flows,
        contracts,
        checkoutReqs,
        followUps,
        memos,
        workOrders,
        couponApprovals,
        auditLogs,
        viewings,
        meterRecords,
        deliveryAssets,
      ] = await Promise.all([
        tx.roomMediaAsset.findMany({
          where: { roomId: room.id },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        }),
        tx.smartDevice.findMany({
          where: { roomId: room.id },
          include: { brand: { select: { brandName: true } } },
          orderBy: { deviceType: 'asc' },
        }),
        tx.financeBill.findMany({
          where: { roomId: room.id, deletedAt: null },
          include: {
            items: {
              select: {
                id: true,
                billItemCode: true,
                level2Code: true,
                amount: true,
                remark: true,
                feeSubject: { select: { subjectName: true } },
              },
            },
          },
          orderBy: [{ tradeDate: 'desc' }, { createdAt: 'desc' }],
          take: 100,
        }),
        tx.financeFlowRecord.findMany({
          where: { allocations: { some: { bill: { roomId: room.id } } } },
          include: {
            allocations: {
              include: { bill: { select: { billCode: true, counterpartyName: true, billTerm: true } } },
            },
          },
          orderBy: { transactionAt: 'desc' },
          take: 80,
        }),
        tx.contractTreaty.findMany({
          where: {
            deletedAt: null,
            OR: [{ roomId: room.id }, { housingId: room.housingId, rentType: 'LANDLORD_PAYABLE' }],
          },
          orderBy: { createdAt: 'desc' },
          take: 80,
        }),
        tx.checkoutSubleaseRequest.findMany({
          where: { roomId: room.id },
          include: { contract: { select: { contractNo: true, counterpartyNameSnapshot: true } } },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        tx.roomFollowUpRecord.findMany({
          where: { roomId: room.id },
          orderBy: { createdAt: 'desc' },
          take: 80,
        }),
        tx.roomMemoReminder.findMany({
          where: { roomId: room.id },
          orderBy: [{ isCompleted: 'asc' }, { remindAt: 'asc' }],
          take: 80,
        }),
        tx.repairWorkOrder.findMany({
          where: { roomId: room.id, deletedAt: null },
          include: { assignee: { select: { displayName: true } } },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        tx.approvalInstance.findMany({
          where: { bizScene: 'COUPON_GRANT' },
          orderBy: { updatedAt: 'desc' },
          take: 100,
        }),
        tx.financialAuditLog.findMany({
          where: { entityType: 'Room', entityId: room.id },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        tx.viewingAppointment.findMany({
          where: { roomId: room.id },
          orderBy: { lookingTime: 'desc' },
          take: 50,
        }),
        tx.iotMeterRecord.findMany({
          where: { roomId: room.id },
          include: { device: { select: { deviceSerialNo: true, deviceName: true, deviceType: true } } },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        tx.roomDeliveryAsset.findMany({
          where: { roomId: room.id },
          orderBy: { itemCode: 'asc' },
        }),
      ]);

      const projectedRoom = projectRoomWithFieldMasking(room, tenant);
      const formattedMedia = mediaRows.map((m) => this.roomMediaService.formatMediaRow(m));

      const formatBillRow = (b: (typeof bills)[number]) => ({
        id: b.id,
        billCode: b.billCode,
        sourceType: b.sourceType,
        tradeDirection: b.tradeDirection,
        counterpartyType: b.counterpartyType,
        counterpartyName: b.counterpartyName,
        billTerm: b.billTerm,
        tradeDate: b.tradeDate.toISOString().slice(0, 10),
        receivableAmount: toMoneyStr(b.receivableAmount),
        realAmount: toMoneyStr(b.realAmount),
        debtAmount: toMoneyStr(b.debtAmount),
        billStatus: b.billStatus,
        isOverdue: b.isOverdue,
        overdueDays: b.overdueDays,
        itemSummary: b.items.map((i) => i.remark || i.feeSubject?.subjectName || i.level2Code).join(' / '),
      });

      const formattedBills = bills.map(formatBillRow);
      const tenantBills = formattedBills.filter(
        (b) => b.tradeDirection === 'RECEIVABLE' && b.sourceType !== 'OTHER_INCOME_EXPEND',
      );
      const otherPlans = formattedBills.filter(
        (b) => b.sourceType === 'OTHER_INCOME_EXPEND' || b.sourceType === 'MANUAL_ENTRY',
      );
      const arrearsBills = formattedBills.filter((b) => b.billStatus !== 'CANCELLED' && Number(b.debtAmount) > 0);
      const depositBills = formattedBills.filter((b) => b.sourceType === 'DEPOSIT_EARNEST');

      const tenantContractsAll = contracts.filter((c) => c.roomId === room.id || c.rentType === 'TENANT_RECEIVABLE');
      const landlordContracts = contracts.filter((c) => c.rentType === 'LANDLORD_PAYABLE');
      const activeOrLatestLandlord =
        landlordContracts.find((c) => c.contractStatus === 'ACTIVE') ?? landlordContracts[0] ?? null;

      const formatContractRow = (c: (typeof contracts)[number]) => ({
        id: c.id,
        contractNo: c.contractNo,
        rentType: c.rentType,
        contractType: c.contractType,
        contractNature: c.contractNature,
        signStatus: c.signStatus,
        contractStatus: c.contractStatus,
        counterpartyName: c.counterpartyNameSnapshot,
        counterpartyPhoneMasked: c.counterpartyPhoneMasked,
        contractStart: c.contractStart.toISOString().slice(0, 10),
        contractEnd: c.contractEnd.toISOString().slice(0, 10),
        rentPrice: toMoneyStr(c.rentPrice),
        depositMoney: toMoneyStr(c.depositMoney),
        checkoutAt: c.checkoutAt ? c.checkoutAt.toISOString().slice(0, 10) : null,
        checkoutTypeCode: c.checkoutTypeCode,
        isRenewed: c.isRenewed,
      });

      const checkoutExchangeRecords = [
        ...tenantContractsAll
          .filter(
            (c) =>
              c.checkoutAt !== null ||
              c.contractNature === 'ROOM_EXCHANGE' ||
              c.contractStatus === 'CHECKING_OUT' ||
              c.contractStatus === 'SETTLED_CLOSED',
          )
          .map((c) => ({
            id: c.id,
            kind: c.contractNature === 'ROOM_EXCHANGE' ? '换房合同' : '退房结算',
            contractNo: c.contractNo,
            tenantName: c.counterpartyNameSnapshot,
            eventDate: c.checkoutAt?.toISOString().slice(0, 10) ?? c.contractEnd.toISOString().slice(0, 10),
            status: c.contractStatus,
            remark: c.checkoutTypeCode || '合同办结/换房',
          })),
        ...checkoutReqs
          .filter((r) => r.requestType === 'CHECKOUT')
          .map((r) => ({
            id: r.id,
            kind: '微信自助退房申请',
            contractNo: r.contract.contractNo,
            tenantName: r.contract.counterpartyNameSnapshot,
            eventDate: r.expectedDate.toISOString().slice(0, 10),
            status: r.status,
            remark: r.reason || '租客提交自助退房',
          })),
      ];

      const subleaseRecords = [
        ...tenantContractsAll
          .filter((c) => c.contractNature === 'SUBLEASE')
          .map((c) => ({
            id: c.id,
            kind: '转租新签合同',
            contractNo: c.contractNo,
            tenantName: c.counterpartyNameSnapshot,
            eventDate: c.contractStart.toISOString().slice(0, 10),
            status: c.contractStatus,
            remark: `月租 ¥${toMoneyStr(c.rentPrice)}`,
          })),
        ...checkoutReqs
          .filter((r) => r.requestType === 'SUBLEASE')
          .map((r) => ({
            id: r.id,
            kind: '微信转租申请',
            contractNo: r.contract.contractNo,
            tenantName: r.contract.counterpartyNameSnapshot,
            eventDate: r.expectedDate.toISOString().slice(0, 10),
            status: r.status,
            remark: r.reason || '租客发起转租换签',
          })),
      ];

      const renewalRecords = tenantContractsAll
        .filter((c) => c.contractNature === 'RENEWAL' || c.isRenewed || c.renewedFromContractId !== null)
        .map(formatContractRow);

      const roomCoupons = couponApprovals
        .filter((a) => {
          const snap = (a.payloadSnapshot ?? {}) as Record<string, unknown>;
          return a.bizEntityId === room.id || snap.roomId === room.id;
        })
        .map((a) => {
          const snap = (a.payloadSnapshot ?? {}) as Record<string, unknown>;
          return {
            id: a.id,
            approvalNo: a.approvalNo,
            auditStatus: a.auditStatus,
            couponName: String(snap.couponName || '代金券'),
            couponType: String(snap.couponType || 'CASH'),
            amount: String(snap.amount || '0.00'),
            reason: String(snap.reason || ''),
            createdAt: a.updatedAt.toISOString().slice(0, 10),
          };
        });

      const activeEarnest = depositBills.filter((b) => b.billStatus !== 'CANCELLED');

      return {
        room: {
          ...projectedRoom,
          storeName: room.store.storeName,
          communityId: room.housing.communityId,
          communityName: room.housing.community.communityName,
          address: room.housing.community.address,
          doorNumber: room.housing.doorNumber,
          building: room.housing.building,
          unitName: room.housing.unitName,
          huxing: room.housing.huxing,
          insideAreaSqm: room.insideAreaSqm ? toMoneyStr(room.insideAreaSqm) : null,
          orientation: room.orientation,
          floorNumber: room.floorNumber,
          roomTypeName: room.roomTypeName,
          hasPrivateBath: room.hasPrivateBath,
          hasBalcony: room.hasBalcony,
          hasAirConditioner: room.hasAirConditioner,
          houseTags: Array.isArray(room.houseTags) ? (room.houseTags as string[]) : [],
          salesmanName: room.salesman?.displayName ?? null,
          butlerName: room.butler?.displayName ?? null,
        },
        landlordInfo: {
          housingId: room.housing.id,
          houseCode: room.housing.houseCode,
          communityName: room.housing.community.communityName,
          doorNumber: room.housing.doorNumber,
          huxing: room.housing.huxing,
          totalAreaSqm: room.housing.totalAreaSqm ? toMoneyStr(room.housing.totalAreaSqm) : null,
          ownerFloorPrice: projectedRoom.ownerFloorPrice,
          landlordContract: activeOrLatestLandlord
            ? {
                id: activeOrLatestLandlord.id,
                contractNo: activeOrLatestLandlord.contractNo,
                counterpartyName: activeOrLatestLandlord.counterpartyNameSnapshot,
                counterpartyPhoneMasked: activeOrLatestLandlord.counterpartyPhoneMasked,
                contractStart: activeOrLatestLandlord.contractStart.toISOString().slice(0, 10),
                contractEnd: activeOrLatestLandlord.contractEnd.toISOString().slice(0, 10),
                rentPrice: toMoneyStr(activeOrLatestLandlord.rentPrice),
                depositMoney: toMoneyStr(activeOrLatestLandlord.depositMoney),
                contractStatus: activeOrLatestLandlord.contractStatus,
              }
            : null,
        },
        media: {
          photos: formattedMedia.filter((m) => m.mediaCategory === 'PHOTO'),
          videos: formattedMedia.filter((m) => m.mediaCategory === 'VIDEO'),
          docs: formattedMedia.filter((m) => m.mediaCategory === 'DOC'),
        },
        smartDevices: devices.map((d) => ({
          id: d.id,
          deviceType: d.deviceType,
          deviceSerialNo: d.deviceSerialNo,
          deviceName: d.deviceName,
          brandName: d.brand.brandName,
          onlineState: d.onlineState,
          relayState: d.relayState,
          batteryPct: d.batteryPct,
          payModel: d.payModel,
          unitPrice: d.unitPrice ? toRateStr(d.unitPrice) : null,
          surplusQuantity: d.surplusQuantity ? toRateStr(d.surplusQuantity) : null,
          abnormalCode: d.abnormalCode,
        })),
        hardwareFlags: {
          hasLock: devices.some((d) => d.deviceType === 'SMART_LOCK'),
          hasElectricity: devices.some((d) => d.deviceType === 'ELECTRICITY_METER'),
          hasColdWater: devices.some((d) => d.deviceType === 'COLD_WATER_METER'),
          hasHotWater: devices.some((d) => d.deviceType === 'HOT_WATER_METER'),
          hasActiveDeposit: activeEarnest.length > 0,
        },
        tenantBills,
        otherPlans,
        financeFlows: flows.map((f) => ({
          id: f.id,
          serialNumber: f.serialNumber,
          tradeDirection: f.tradeDirection,
          paymentMethodCode: f.paymentMethodCode,
          natureCode: f.natureCode,
          tradeAmount: toMoneyStr(f.tradeAmount),
          auditStatus: f.auditStatus,
          finalAuditStatus: f.finalAuditStatus,
          isReversed: f.isReversed,
          transactionAt: f.transactionAt.toISOString(),
          billCodes: Array.from(new Set(f.allocations.map((a) => a.bill.billCode))),
          counterpartyName: f.allocations[0]?.bill.counterpartyName ?? '-',
        })),
        arrearsBills,
        depositBills,
        contracts: tenantContractsAll.map(formatContractRow),
        checkoutExchangeRecords,
        subleaseRecords,
        renewalRecords,
        followUps: followUps.map((f) => ({
          id: f.id,
          followType: f.followType,
          content: f.content,
          authorName: f.authorName,
          createdAt: f.createdAt.toISOString(),
        })),
        memos: memos.map((m) => ({
          id: m.id,
          title: m.title,
          content: m.content,
          remindAt: m.remindAt.toISOString(),
          priority: m.priority,
          isCompleted: m.isCompleted,
          completedAt: m.completedAt ? m.completedAt.toISOString() : null,
          creatorName: m.creatorName,
          createdAt: m.createdAt.toISOString(),
        })),
        repairOrders: workOrders
          .filter((w) => w.kind === 'REPAIR')
          .map((w) => ({
            id: w.id,
            orderNo: w.orderNo,
            source: w.source,
            description: w.description,
            orderStatus: w.orderStatus,
            collectCost: toMoneyStr(w.collectCost),
            partsCost: toMoneyStr(w.partsCost),
            assigneeName: w.assignee?.displayName ?? null,
            createdAt: w.createdAt.toISOString().slice(0, 10),
          })),
        cleaningOrders: workOrders
          .filter((w) => w.kind === 'CLEANING' || w.kind === 'PATROL')
          .map((w) => ({
            id: w.id,
            orderNo: w.orderNo,
            kind: w.kind,
            source: w.source,
            description: w.description,
            orderStatus: w.orderStatus,
            collectCost: toMoneyStr(w.collectCost),
            assigneeName: w.assignee?.displayName ?? null,
            createdAt: w.createdAt.toISOString().slice(0, 10),
          })),
        coupons: roomCoupons,
        auditLogs: auditLogs.map((a) => ({
          id: a.id,
          actionCode: a.actionCode,
          beforeState: a.beforeState,
          afterState: a.afterState,
          deltaAmount: a.deltaAmount ? toMoneyStr(a.deltaAmount) : null,
          createdAt: a.createdAt.toISOString(),
        })),
        viewings: viewings.map((v) => ({
          id: v.id,
          visitorName: v.visitorName,
          visitorPhoneMasked: v.visitorPhoneMasked,
          lookingTime: v.lookingTime.toISOString(),
          timeSlot: v.timeSlot,
          allowDirectEnter: v.allowDirectEnter,
          channelSource: v.channelSource,
          resultCode: v.resultCode,
          resultRemark: v.resultRemark,
        })),
        meterRecords: meterRecords.map((m) => ({
          id: m.id,
          deviceId: m.deviceId,
          deviceSerialNo: m.device.deviceSerialNo,
          deviceName: m.device.deviceName,
          deviceType: m.device.deviceType,
          eventType: m.eventType,
          quantityDelta: m.quantityDelta ? toRateStr(m.quantityDelta) : null,
          readingAfter: m.readingAfter ? toRateStr(m.readingAfter) : null,
          amountYuan: m.amountYuan ? toMoneyStr(m.amountYuan) : null,
          operatorName: m.operatorName,
          remark: m.remark,
          createdAt: m.createdAt.toISOString(),
        })),
        deliveryAssets: deliveryAssets.map((a) => ({
          id: a.id,
          itemCode: a.itemCode,
          itemName: a.itemName,
          quantity: a.quantity,
          unitValue: a.unitValue ? toMoneyStr(a.unitValue) : null,
          condition: a.condition,
          isVerified: a.isVerified,
          remark: a.remark,
        })),
      };
    });
  }

  async createRoomFollowUp(
    tenant: TenantContext,
    roomId: string,
    input: { followType: string; content: string },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const room = await tx.room.findFirst({ where: { id: roomId, deletedAt: null }, select: { id: true } });
      if (!room) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Room not found');
      }
      const created = await tx.roomFollowUpRecord.create({
        data: {
          companyId: tenant.companyId,
          roomId,
          followType: input.followType,
          content: input.content.trim(),
          authorMemberId: tenant.memberId,
          authorName: tenant.displayName,
        },
      });
      return {
        id: created.id,
        followType: created.followType,
        content: created.content,
        authorName: created.authorName,
        createdAt: created.createdAt.toISOString(),
      };
    });
  }

  async deleteRoomFollowUp(tenant: TenantContext, roomId: string, followUpId: string): Promise<void> {
    await this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.roomFollowUpRecord.findFirst({ where: { id: followUpId, roomId } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '跟进记录不存在');
      }
      await tx.roomFollowUpRecord.delete({ where: { id: existing.id } });
    });
  }

  async createRoomMemo(
    tenant: TenantContext,
    roomId: string,
    input: { title: string; content?: string | null; remindAt: string; priority: string },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const room = await tx.room.findFirst({ where: { id: roomId, deletedAt: null }, select: { id: true } });
      if (!room) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Room not found');
      }
      const created = await tx.roomMemoReminder.create({
        data: {
          companyId: tenant.companyId,
          roomId,
          title: input.title.trim(),
          content: input.content?.trim() || null,
          remindAt: new Date(input.remindAt),
          priority: input.priority,
          creatorMemberId: tenant.memberId,
          creatorName: tenant.displayName,
        },
      });
      return {
        id: created.id,
        title: created.title,
        content: created.content,
        remindAt: created.remindAt.toISOString(),
        priority: created.priority,
        isCompleted: created.isCompleted,
        completedAt: null,
        creatorName: created.creatorName,
        createdAt: created.createdAt.toISOString(),
      };
    });
  }

  async updateRoomMemo(
    tenant: TenantContext,
    roomId: string,
    memoId: string,
    input: { title?: string; content?: string | null; remindAt?: string; priority?: string; isCompleted?: boolean },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.roomMemoReminder.findFirst({ where: { id: memoId, roomId } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '备忘提醒不存在');
      }
      const updated = await tx.roomMemoReminder.update({
        where: { id: existing.id },
        data: {
          ...(input.title !== undefined ? { title: input.title.trim() } : {}),
          ...(input.content !== undefined ? { content: input.content } : {}),
          ...(input.remindAt !== undefined ? { remindAt: new Date(input.remindAt) } : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.isCompleted !== undefined
            ? {
                isCompleted: input.isCompleted,
                completedAt: input.isCompleted ? new Date() : null,
              }
            : {}),
        },
      });
      return {
        id: updated.id,
        title: updated.title,
        content: updated.content,
        remindAt: updated.remindAt.toISOString(),
        priority: updated.priority,
        isCompleted: updated.isCompleted,
        completedAt: updated.completedAt ? updated.completedAt.toISOString() : null,
        creatorName: updated.creatorName,
        createdAt: updated.createdAt.toISOString(),
      };
    });
  }

  async deleteRoomMemo(tenant: TenantContext, roomId: string, memoId: string): Promise<void> {
    await this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.roomMemoReminder.findFirst({ where: { id: memoId, roomId } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '备忘提醒不存在');
      }
      await tx.roomMemoReminder.delete({ where: { id: existing.id } });
    });
  }

  /**
   * QFT Classic Split Mode 14-tab aggregated bundle for a selected Housing.
   */
  async getHousingClassicBundle(tenant: TenantContext, housingId: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const housing = await tx.housing.findFirst({
        where: { id: housingId, deletedAt: null },
        include: {
          community: true,
          store: { select: { storeName: true } },
          salesman: { select: { displayName: true } },
          butler: { select: { displayName: true } },
          rooms: { where: { deletedAt: null }, orderBy: [{ roomNumber: 'asc' }] },
        },
      });
      if (!housing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, '房源套房不存在');
      }

      const roomIds = housing.rooms.map((r) => r.id);
      const [
        contracts,
        bills,
        deliveryAssets,
        workOrders,
        patrolTasks,
        followUps,
        memos,
        auditLogs,
      ] = await Promise.all([
        tx.contractTreaty.findMany({
          where: { housingId, deletedAt: null },
          orderBy: [{ createdAt: 'desc' }],
          take: 50,
        }),
        tx.financeBill.findMany({
          where: { OR: [{ housingId }, { roomId: { in: roomIds } }], deletedAt: null },
          include: { items: { select: { remark: true, amount: true }, take: 3 } },
          orderBy: [{ tradeDate: 'desc' }],
          take: 80,
        }),
        roomIds.length > 0
          ? tx.roomDeliveryAsset.findMany({ where: { roomId: { in: roomIds } } })
          : Promise.resolve([]),
        roomIds.length > 0
          ? tx.repairWorkOrder.findMany({
              where: { roomId: { in: roomIds }, deletedAt: null },
              orderBy: [{ createdAt: 'desc' }],
              take: 50,
            })
          : Promise.resolve([]),
        roomIds.length > 0
          ? tx.patrolTask.findMany({
              where: { roomId: { in: roomIds } },
              orderBy: [{ scheduledDate: 'desc' }],
              take: 30,
            })
          : Promise.resolve([]),
        roomIds.length > 0
          ? tx.roomFollowUpRecord.findMany({
              where: { roomId: { in: roomIds } },
              orderBy: [{ createdAt: 'desc' }],
              take: 50,
            })
          : Promise.resolve([]),
        roomIds.length > 0
          ? tx.roomMemoReminder.findMany({
              where: { roomId: { in: roomIds } },
              orderBy: [{ remindAt: 'desc' }],
              take: 50,
            })
          : Promise.resolve([]),
        tx.financialAuditLog.findMany({
          where: {
            OR: [
              { entityId: housingId },
              ...(roomIds.length > 0 ? [{ entityId: { in: roomIds } }] : []),
            ],
          },
          orderBy: [{ createdAt: 'desc' }],
          take: 50,
        }),
      ]);

      const billIds = bills.map((b) => b.id);
      const flows =
        billIds.length > 0
          ? await tx.financeFlowRecord.findMany({
              where: { allocations: { some: { billId: { in: billIds } } } },
              orderBy: [{ transactionAt: 'desc' }],
              take: 50,
            })
          : [];

      const canSeeFloor = tenant.isSuperManager || tenant.fieldMaskingConfig.viewHouseJoePrice === true;
      const roomLabelMap = new Map(housing.rooms.map((r) => [r.id, r.roomNumber]));
      const landlordMain = contracts.find((c) => c.rentType === 'LANDLORD_PAYABLE') ?? null;

      return {
        housing: {
          id: housing.id,
          houseCode: housing.houseCode,
          doorNumber: housing.doorNumber,
          communityName: housing.community.communityName,
          address: housing.community.address,
          storeName: housing.store.storeName,
          businessType: housing.businessType,
          huxing: housing.huxing,
          totalAreaSqm: housing.totalAreaSqm ? toMoneyStr(housing.totalAreaSqm) : null,
          entrustMode: landlordMain?.contractType === 'ENTRUST_MANAGED' ? '轻托管' : '包租',
          landlordName: landlordMain?.counterpartyNameSnapshot ?? '房东产权方',
          landlordContractStart: landlordMain ? landlordMain.contractStart.toISOString().slice(0, 10) : null,
          landlordContractEnd: landlordMain ? landlordMain.contractEnd.toISOString().slice(0, 10) : null,
          salesmanName: housing.salesman?.displayName ?? null,
          butlerName: housing.butler?.displayName ?? null,
          ownerFloorPrice: canSeeFloor && housing.ownerFloorPrice ? toMoneyStr(housing.ownerFloorPrice) : null,
        },
        rooms: housing.rooms.map((r) => projectRoomWithFieldMasking(r, tenant)),
        landlordContracts: contracts
          .filter((c) => c.rentType === 'LANDLORD_PAYABLE')
          .map((c) => ({
            id: c.id,
            contractNo: c.contractNo,
            counterpartyName: c.counterpartyNameSnapshot,
            contractStart: c.contractStart.toISOString().slice(0, 10),
            contractEnd: c.contractEnd.toISOString().slice(0, 10),
            rentPrice: toMoneyStr(c.rentPrice),
            contractStatus: c.contractStatus,
          })),
        otherPlans: bills
          .filter((b) => b.sourceType !== 'CONTRACT_CYCLE')
          .map((b) => ({
            id: b.id,
            billCode: b.billCode,
            counterpartyName: b.counterpartyName,
            tradeDate: b.tradeDate.toISOString().slice(0, 10),
            receivableAmount: toMoneyStr(b.receivableAmount),
            debtAmount: toMoneyStr(b.debtAmount),
            billStatus: b.billStatus,
            summary: b.items[0]?.remark || b.billTerm || b.sourceType,
          })),
        renewalRecords: contracts
          .filter((c) => c.contractNature === 'RENEWAL')
          .map((c) => ({
            id: c.id,
            roomNumber: c.roomId ? roomLabelMap.get(c.roomId) || '-' : '整套',
            contractNo: c.contractNo,
            counterpartyName: c.counterpartyNameSnapshot,
            contractStart: c.contractStart.toISOString().slice(0, 10),
            contractEnd: c.contractEnd.toISOString().slice(0, 10),
            rentPrice: toMoneyStr(c.rentPrice),
            contractStatus: c.contractStatus,
          })),
        renovationRecords: workOrders
          .filter((w) => w.kind === 'PATROL' || w.categoryCode === 'DECORATION')
          .map((w) => ({
            id: w.id,
            orderNo: w.orderNo,
            roomNumber: roomLabelMap.get(w.roomId) || '-',
            description: w.description,
            orderStatus: w.orderStatus,
            collectCost: toMoneyStr(w.collectCost),
          })),
        tenantContracts: contracts
          .filter((c) => c.rentType === 'TENANT_RECEIVABLE')
          .map((c) => ({
            id: c.id,
            roomNumber: c.roomId ? roomLabelMap.get(c.roomId) || '-' : '整套',
            contractNo: c.contractNo,
            counterpartyName: c.counterpartyNameSnapshot,
            contractStart: c.contractStart.toISOString().slice(0, 10),
            contractEnd: c.contractEnd.toISOString().slice(0, 10),
            rentPrice: toMoneyStr(c.rentPrice),
            contractStatus: c.contractStatus,
          })),
        tenantBills: bills
          .filter((b) => b.tradeDirection === 'RECEIVABLE')
          .map((b) => ({
            id: b.id,
            billCode: b.billCode,
            counterpartyName: b.counterpartyName,
            tradeDate: b.tradeDate.toISOString().slice(0, 10),
            receivableAmount: toMoneyStr(b.receivableAmount),
            debtAmount: toMoneyStr(b.debtAmount),
            billStatus: b.billStatus,
            summary: b.items[0]?.remark || b.billTerm || b.sourceType,
          })),
        landlordBills: bills
          .filter((b) => b.tradeDirection === 'PAYABLE')
          .map((b) => ({
            id: b.id,
            billCode: b.billCode,
            counterpartyName: b.counterpartyName,
            tradeDate: b.tradeDate.toISOString().slice(0, 10),
            receivableAmount: toMoneyStr(b.receivableAmount),
            debtAmount: toMoneyStr(b.debtAmount),
            billStatus: b.billStatus,
            summary: b.items[0]?.remark || b.billTerm || b.sourceType,
          })),
        arrearsBills: bills
          .filter((b) => toDecimal(b.debtAmount).gt(0) && ['PENDING', 'PARTIAL', 'OVERDUE'].includes(b.billStatus))
          .map((b) => ({
            id: b.id,
            billCode: b.billCode,
            counterpartyName: b.counterpartyName,
            tradeDate: b.tradeDate.toISOString().slice(0, 10),
            debtAmount: toMoneyStr(b.debtAmount),
            overdueDays: b.overdueDays,
            billStatus: b.billStatus,
          })),
        flows: flows.map((f) => ({
          id: f.id,
          serialNumber: f.serialNumber,
          paymentMethodCode: f.paymentMethodCode,
          tradeAmount: toMoneyStr(f.tradeAmount),
          finalAuditStatus: f.finalAuditStatus,
          transactionAt: f.transactionAt.toISOString().slice(0, 16).replace('T', ' '),
        })),
        deliveryAssets: deliveryAssets.map((d) => ({
          id: d.id,
          roomNumber: roomLabelMap.get(d.roomId) || '-',
          itemName: d.itemName,
          quantity: d.quantity,
          unitValue: d.unitValue ? toMoneyStr(d.unitValue) : '-',
          condition: d.condition,
          isVerified: d.isVerified,
        })),
        repairs: workOrders
          .filter((w) => w.kind === 'REPAIR')
          .map((w) => ({
            id: w.id,
            orderNo: w.orderNo,
            roomNumber: roomLabelMap.get(w.roomId) || '-',
            description: w.description,
            orderStatus: w.orderStatus,
            collectCost: toMoneyStr(w.collectCost),
          })),
        cleanings: workOrders
          .filter((w) => w.kind === 'CLEANING')
          .map((w) => ({
            id: w.id,
            orderNo: w.orderNo,
            roomNumber: roomLabelMap.get(w.roomId) || '-',
            description: w.description,
            orderStatus: w.orderStatus,
            collectCost: toMoneyStr(w.collectCost),
          })),
        patrols: patrolTasks.map((p) => ({
          id: p.id,
          taskNo: p.taskNo,
          roomAddress: p.roomAddress,
          inspectorName: p.inspectorName,
          scheduledDate: p.scheduledDate.toISOString().slice(0, 10),
          status: p.status,
          score: p.score,
          issueSummary: p.issueSummary,
        })),
        followUps: followUps.map((f) => ({
          id: f.id,
          roomNumber: roomLabelMap.get(f.roomId) || '-',
          followType: f.followType,
          content: f.content,
          authorName: f.authorName,
          createdAt: f.createdAt.toISOString().slice(0, 16).replace('T', ' '),
        })),
        memos: memos.map((m) => ({
          id: m.id,
          roomNumber: roomLabelMap.get(m.roomId) || '-',
          title: m.title,
          remindAt: m.remindAt.toISOString().slice(0, 16).replace('T', ' '),
          priority: m.priority,
          isCompleted: m.isCompleted,
        })),
        auditLogs: auditLogs.map((l) => ({
          id: l.id,
          actionCode: l.actionCode,
          deltaAmount: l.deltaAmount ? toMoneyStr(l.deltaAmount) : null,
          createdAt: l.createdAt.toISOString().slice(0, 16).replace('T', ' '),
        })),
      };
    });
  }

  /**
   * QFT 18-column Room Export (.xlsx)
   */
  async exportRoomsXlsx(tenant: TenantContext, filters: Parameters<PropertyService['listRooms']>[1]) {
    const { items } = await this.listRooms(tenant, filters, 1, 500);
    const bizMap: Record<string, string> = { JOINT: '合租', WHOLE: '整租', CENTRALIZED: '集中式' };
    const stateMap: Record<string, string> = { VACANT: '未租/空置', RESERVED: '已下定', LEASED: '已出租', EXPIRED: '已到期' };
    const headers = [
      '房源编号',
      '门店',
      '小区项目',
      '门牌号',
      '房间号',
      '业态',
      '主出租态',
      '定价(元)',
      '底价(元)',
      '收房底价(元)',
      '套内面积(㎡)',
      '朝向',
      '楼层',
      '房型',
      '租客姓名',
      '租客电话',
      '空置天数',
      '水电欠费天数',
    ];
    const rows = items.map((r) => [
      r.houseCode,
      r.storeName ?? '',
      r.communityName ?? '',
      r.doorNumber ?? '',
      r.roomNumber,
      bizMap[r.businessType] ?? r.businessType,
      stateMap[r.leaseState] ?? r.leaseState,
      r.pricingAmount,
      r.lowPriceAmount ?? '',
      r.ownerFloorPrice ?? '***',
      r.insideAreaSqm ?? '',
      r.orientation ?? '',
      r.floorNumber ?? '',
      r.roomTypeName ?? '',
      r.activeTenantNameMasked ?? '',
      r.activeTenantPhoneMasked ?? '',
      r.vacantDays,
      r.wegArrearsDays ?? 0,
    ]);
    return buildQftExcelBuffer(headers, rows, '房源房间明细表');
  }

  /**
   * QFT Room Batch Import from Excel/CSV (.xlsx/.csv)
   */
  async importRoomsFromExcel(tenant: TenantContext, dataBase64: string) {
    const parsed = parseUploadedExcelRows(dataBase64, 500);
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const [stores, communities, ledger] = await Promise.all([
        tx.storeFront.findMany({ orderBy: { createdAt: 'asc' } }),
        tx.propertyCommunity.findMany({ where: { deletedAt: null }, orderBy: { createdAt: 'asc' } }),
        tx.tenantQuotaLedger.findUnique({
          where: { companyId_quotaType: { companyId: tenant.companyId, quotaType: 'ROOM_COUNT' } },
        }),
      ]);

      const defaultStore = stores.find((s) => s.id === tenant.storeId) ?? stores[0];
      const defaultCommunity = communities[0];
      if (!defaultStore || !defaultCommunity) {
        throw new DomainHttpException(
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
          '企业缺少可用门店或小区字典，请先完成基础档案配置',
        );
      }

      const bizRevMap: Record<string, 'JOINT' | 'WHOLE' | 'CENTRALIZED'> = {
        合租: 'JOINT',
        JOINT: 'JOINT',
        整租: 'WHOLE',
        WHOLE: 'WHOLE',
        集中: 'CENTRALIZED',
        集中式: 'CENTRALIZED',
        CENTRALIZED: 'CENTRALIZED',
      };

      const existingCount = parsed.rows.length;
      if (ledger && ledger.usedAmount + ledger.reservedAmount + existingCount > ledger.totalPurchased) {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.QUOTA_EXCEEDED,
          `导入 ${existingCount} 间房源将超出企业 ROOM_COUNT 剩余配额`,
        );
      }

      let importedCount = 0;
      const skippedRows: Array<{ rowNo: number; reason: string }> = [];

      for (const row of parsed.rows) {
        const v = row.values;
        const doorNumber = (v['门牌号'] || v['门牌'] || '').trim();
        const priceRaw = (v['定价(元)'] || v['定价'] || v['挂牌月租'] || '').trim();
        if (!doorNumber || !priceRaw || Number.isNaN(Number(priceRaw))) {
          skippedRows.push({ rowNo: row.rowNo, reason: '缺少门牌号或有效定价' });
          continue;
        }
        const storeName = (v['门店'] || '').trim();
        const commName = (v['小区项目'] || v['小区'] || '').trim();
        const matchedStore = stores.find((s) => s.storeName === storeName) ?? defaultStore;
        const matchedComm = communities.find((c) => c.communityName === commName) ?? defaultCommunity;
        const bizRaw = (v['业态'] || '整租').trim();
        const businessType = bizRevMap[bizRaw] ?? 'WHOLE';
        const houseCode = (v['房源编号'] || '').trim() || `IMP-${Date.now().toString().slice(-6)}-${row.rowNo}`;
        const roomNumber = (v['房间号'] || '').trim() || (businessType === 'WHOLE' ? '整套' : 'A卧');
        const pricingAmount = toMoneyStr(priceRaw);
        const ownerFloorRaw = (v['收房底价(元)'] || v['收房底价'] || '').trim();
        const ownerFloorPrice = ownerFloorRaw && !Number.isNaN(Number(ownerFloorRaw)) && !ownerFloorRaw.includes('*')
          ? toMoneyStr(ownerFloorRaw)
          : null;

        let housing = await tx.housing.findFirst({ where: { houseCode, deletedAt: null } });
        if (!housing) {
          housing = await tx.housing.create({
            data: {
              companyId: tenant.companyId,
              storeId: matchedStore.id,
              groupId: tenant.groupId,
              communityId: matchedComm.id,
              businessType,
              houseCode,
              doorNumber,
              ownerFloorPrice,
              salesmanMemberId: tenant.memberId,
              butlerMemberId: tenant.memberId,
              takeoverAuditStatus: 'APPROVED',
            },
          });
        }

        const dupRoom = await tx.room.findFirst({ where: { housingId: housing.id, roomNumber, deletedAt: null } });
        if (dupRoom) {
          skippedRows.push({ rowNo: row.rowNo, reason: `房号 ${houseCode} ${roomNumber} 已存在` });
          continue;
        }

        await tx.room.create({
          data: {
            companyId: tenant.companyId,
            housingId: housing.id,
            storeId: matchedStore.id,
            groupId: tenant.groupId,
            businessType,
            houseCode,
            roomNumber,
            orientation: (v['朝向'] || '').trim() || null,
            floorNumber: v['楼层'] && Number.isFinite(Number(v['楼层'])) ? Math.floor(Number(v['楼层'])) : null,
            insideAreaSqm: v['套内面积(㎡)'] && Number.isFinite(Number(v['套内面积(㎡)'])) ? toMoneyStr(v['套内面积(㎡)']) : null,
            roomTypeName: (v['房型'] || '').trim() || null,
            pricingAmount,
            ownerFloorPrice,
            salesmanMemberId: tenant.memberId,
            butlerMemberId: tenant.memberId,
          },
        });
        importedCount += 1;
      }

      if (ledger && importedCount > 0) {
        const updatedLedger = await tx.tenantQuotaLedger.update({
          where: { id: ledger.id },
          data: { usedAmount: { increment: importedCount }, version: { increment: 1 } },
        });
        await tx.tenantQuotaTransaction.create({
          data: {
            companyId: tenant.companyId,
            ledgerId: ledger.id,
            quotaType: 'ROOM_COUNT',
            delta: -importedCount,
            balanceAfter: Math.max(0, updatedLedger.totalPurchased - updatedLedger.usedAmount - updatedLedger.reservedAmount),
            bizRefType: 'RoomExcelImport',
            operatorMemberId: tenant.memberId,
            remark: `Excel 批量导入新增 ${importedCount} 间房源`,
          },
        });
      }

      if (importedCount > 0) {
        await appendAuditLog(tx, {
          companyId: tenant.companyId,
          entityType: 'Room',
          entityId: tenant.companyId,
          actionCode: 'ROOMS_EXCEL_IMPORT',
          actorMemberId: tenant.memberId,
          requestId: tenant.requestId,
          afterState: { importedCount, skippedCount: skippedRows.length },
        });
      }

      return { importedCount, skippedCount: skippedRows.length, skippedRows };
    });
  }
}
