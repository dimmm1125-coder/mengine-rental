import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '@mengine/contracts';
import { Prisma } from '@mengine/database';
import { encryptPii, isInPowerProtectionWindow, toDecimal, toMoneyStr, toRateStr } from '@mengine/domain-rules';
import { DomainHttpException } from '../../common/http-envelope';
import { appendOutboxEvent } from '../../common/outbox.service';
import type { TenantContext } from '../../common/tenant.context';
import { TenantPrismaService } from '../../common/tenant-prisma.service';
import { IotGatewayRegistry } from './iot-gateway.adapter';

@Injectable()
export class IotService {
  private readonly gatewayRegistry = new IotGatewayRegistry();

  constructor(private readonly prisma: TenantPrismaService) {}

  private async insertMeterRecordInTx(
    tx: Prisma.TransactionClient,
    params: {
      companyId: string;
      deviceId: string;
      roomId?: string | null;
      eventType: string;
      quantityDelta?: string | null;
      readingAfter?: string | null;
      amountYuan?: string | null;
      operatorMemberId?: string | null;
      operatorName?: string | null;
      remark?: string | null;
    },
  ) {
    return tx.iotMeterRecord.create({
      data: {
        companyId: params.companyId,
        deviceId: params.deviceId,
        roomId: params.roomId ?? null,
        eventType: params.eventType,
        quantityDelta: params.quantityDelta ?? null,
        readingAfter: params.readingAfter ?? null,
        amountYuan: params.amountYuan ?? null,
        operatorMemberId: params.operatorMemberId ?? null,
        operatorName: params.operatorName ?? null,
        remark: params.remark ?? null,
      },
    });
  }

  async listBrands() {
    return this.prisma.runtime.platformIotBrand.findMany({
      where: { isActive: true },
      orderBy: { brandNo: 'asc' },
    });
  }

  async listVendorAccounts(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const rows = await tx.iotVendorAccount.findMany({
        include: { brand: { select: { brandName: true, adapterKey: true, supportedDeviceTypes: true } } },
        orderBy: { createdAt: 'desc' },
      });
      return rows.map((a) => ({
        id: a.id,
        brandId: a.brandId,
        brandNo: a.brandNo,
        brandName: a.brand.brandName,
        adapterKey: a.brand.adapterKey,
        supportedDeviceTypes: a.brand.supportedDeviceTypes,
        accountAlias: a.accountAlias,
        applicableStoreIds: a.applicableStoreIds,
        authStatus: a.authStatus,
        gatewayMode: this.gatewayRegistry.resolveAdapter(a.brand.adapterKey).resolveMode(),
        createdAt: a.createdAt.toISOString(),
      }));
    });
  }

  async createVendorAccount(
    companyId: string,
    input: {
      brandNo: string;
      accountAlias: string;
      credentialPlaceholder: string;
      applicableStoreIds: string[];
    },
  ) {
    const brand = await this.prisma.runtime.platformIotBrand.findUnique({ where: { brandNo: input.brandNo } });
    if (!brand) {
      throw new DomainHttpException(HttpStatus.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, `Unknown IoT brandNo ${input.brandNo}`);
    }

    return this.prisma.withTenant(companyId, async (tx) => {
      const created = await tx.iotVendorAccount.create({
        data: {
          companyId,
          brandId: brand.id,
          brandNo: brand.brandNo,
          accountAlias: input.accountAlias,
          encryptedCredentials: encryptPii(input.credentialPlaceholder),
          applicableStoreIds: input.applicableStoreIds,
          authStatus: 'ACTIVE',
        },
        include: { brand: { select: { brandName: true } } },
      });
      return {
        id: created.id,
        brandNo: created.brandNo,
        brandName: created.brand.brandName,
        accountAlias: created.accountAlias,
        authStatus: created.authStatus,
      };
    });
  }

  async getDeviceSummary(companyId: string, deviceType?: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const devices = await tx.smartDevice.findMany({
        where: deviceType ? { deviceType: deviceType as Prisma.EnumIotDeviceTypeFilter } : {},
        select: {
          deviceType: true,
          onlineState: true,
          relayState: true,
          lowBatteryFlag: true,
          abnormalCode: true,
          payModel: true,
          surplusQuantity: true,
        },
      });
      const allDevices = deviceType
        ? await tx.smartDevice.findMany({ select: { deviceType: true, abnormalCode: true, lowBatteryFlag: true } })
        : devices;

      const abnormalByType = { lock: 0, electricity: 0, water: 0 };
      for (const d of allDevices) {
        if (!d.abnormalCode && !d.lowBatteryFlag) continue;
        if (d.deviceType === 'SMART_LOCK') abnormalByType.lock += 1;
        else if (d.deviceType === 'ELECTRICITY_METER') abnormalByType.electricity += 1;
        else if (d.deviceType === 'COLD_WATER_METER' || d.deviceType === 'HOT_WATER_METER') abnormalByType.water += 1;
      }

      return {
        total: devices.length,
        onlineTotal: devices.filter((d) => d.onlineState === 1).length,
        offlineTotal: devices.filter((d) => d.onlineState === 0).length,
        onTotal: devices.filter((d) => d.relayState === 1).length,
        offTotal: devices.filter((d) => d.relayState === 0).length,
        lowBatteryTotal: devices.filter((d) => d.lowBatteryFlag).length,
        prepaidTotal: devices.filter((d) => d.payModel === 'PREPAID').length,
        lowSurplusTotal: devices.filter(
          (d) => d.payModel === 'PREPAID' && d.surplusQuantity !== null && Number(d.surplusQuantity.toString()) <= 20,
        ).length,
        abnormalByType,
      };
    });
  }

  async listDevices(
    companyId: string,
    filters: { deviceType?: string; abnormalOnly?: boolean; brandNo?: string; storeId?: string; keyword?: string; relayState?: number },
    page = 1,
    pageSize = 30,
  ) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const trimmedKw = filters.keyword?.trim();
      const where: Prisma.SmartDeviceWhereInput = {
        ...(filters.deviceType ? { deviceType: filters.deviceType as Prisma.EnumIotDeviceTypeFilter } : {}),
        ...(filters.brandNo ? { brandNo: filters.brandNo } : {}),
        ...(filters.storeId ? { storeId: filters.storeId } : {}),
        ...(filters.relayState === 0 || filters.relayState === 1 ? { relayState: filters.relayState } : {}),
        ...(filters.abnormalOnly
          ? { OR: [{ abnormalCode: { not: null } }, { onlineState: 0 }, { lowBatteryFlag: true }] }
          : {}),
        ...(trimmedKw
          ? {
              OR: [
                { deviceSerialNo: { contains: trimmedKw, mode: 'insensitive' } },
                { deviceName: { contains: trimmedKw, mode: 'insensitive' } },
                { room: { houseCode: { contains: trimmedKw, mode: 'insensitive' } } },
                { room: { roomNumber: { contains: trimmedKw, mode: 'insensitive' } } },
                { housing: { doorNumber: { contains: trimmedKw, mode: 'insensitive' } } },
                { housing: { community: { communityName: { contains: trimmedKw, mode: 'insensitive' } } } },
              ],
            }
          : {}),
      };

      const [items, total] = await Promise.all([
        tx.smartDevice.findMany({
          where,
          include: {
            brand: { select: { brandName: true, adapterKey: true } },
            store: { select: { storeName: true } },
            housing: { select: { doorNumber: true, community: { select: { communityName: true } } } },
            room: { select: { roomNumber: true, houseCode: true } },
            butler: { select: { displayName: true } },
          },
          orderBy: [{ createdAt: 'desc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.smartDevice.count({ where }),
      ]);

      return {
        items: items.map((d) => ({
          id: d.id,
          deviceType: d.deviceType,
          brandNo: d.brandNo,
          brandName: d.brand.brandName,
          gatewayMode: this.gatewayRegistry.resolveAdapter(d.brand.adapterKey).resolveMode(),
          deviceSerialNo: d.deviceSerialNo,
          deviceName: d.deviceName,
          storeName: d.store?.storeName ?? null,
          roomLabel: d.housing
            ? `${d.housing.community.communityName} ${d.housing.doorNumber}${d.room ? ` · ${d.room.roomNumber}` : ''}`
            : d.publicAreaCode || '未绑定房间',
          roomId: d.roomId,
          onlineState: d.onlineState,
          relayState: d.relayState,
          batteryPct: d.batteryPct,
          lowBatteryFlag: d.lowBatteryFlag,
          payModel: d.payModel,
          unitPrice: d.unitPrice ? toRateStr(d.unitPrice) : null,
          surplusQuantity: d.surplusQuantity ? toRateStr(d.surplusQuantity) : null,
          unpaidQuantity: d.unpaidQuantity ? toRateStr(d.unpaidQuantity) : null,
          autoAuthorizeFlag: d.autoAuthorizeFlag,
          abnormalCode: d.abnormalCode,
          abnormalMessage: d.abnormalMessage,
          butlerName: d.butler?.displayName ?? null,
          lastSyncedAt: d.lastSyncedAt?.toISOString() ?? null,
        })),
        total,
      };
    });
  }

  async createDevice(
    tenant: TenantContext,
    input: {
      vendorAccountId: string;
      storeId?: string | null;
      housingId?: string | null;
      roomId?: string | null;
      publicAreaCode?: string | null;
      deviceType: 'SMART_LOCK' | 'ELECTRICITY_METER' | 'COLD_WATER_METER' | 'HOT_WATER_METER' | 'GATEWAY_COLLECTOR' | 'GAS_METER';
      deviceSerialNo: string;
      deviceName?: string | null;
      payModel?: 'PREPAID' | 'POSTPAID' | null;
      unitPrice?: string | null;
      autoAuthorizeFlag: boolean;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const account = await tx.iotVendorAccount.findUnique({ where: { id: input.vendorAccountId } });
      if (!account) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Vendor account not found');
      }
      const room = input.roomId ? await tx.room.findFirst({ where: { id: input.roomId, deletedAt: null } }) : null;
      const created = await tx.smartDevice.create({
        data: {
          companyId: tenant.companyId,
          vendorAccountId: account.id,
          brandId: account.brandId,
          brandNo: account.brandNo,
          storeId: room?.storeId ?? input.storeId ?? null,
          housingId: room?.housingId ?? input.housingId ?? null,
          roomId: room?.id ?? input.roomId ?? null,
          publicAreaCode: input.publicAreaCode ?? null,
          deviceType: input.deviceType,
          deviceSerialNo: input.deviceSerialNo,
          deviceName: input.deviceName ?? input.deviceSerialNo,
          onlineState: 1,
          relayState: input.deviceType === 'SMART_LOCK' || input.deviceType === 'GATEWAY_COLLECTOR' ? null : 1,
          batteryPct: input.deviceType === 'SMART_LOCK' ? 100 : null,
          payModel: input.payModel ?? null,
          unitPrice: input.unitPrice ?? null,
          surplusQuantity: input.payModel === 'PREPAID' ? '0.0000' : null,
          autoAuthorizeFlag: input.autoAuthorizeFlag,
          butlerMemberId: tenant.memberId,
          lastSyncedAt: new Date(),
        },
      });
      return { id: created.id, deviceSerialNo: created.deviceSerialNo, deviceType: created.deviceType };
    });
  }

  async batchBindDevices(
    tenant: TenantContext,
    input: {
      vendorAccountId: string;
      deviceType: 'SMART_LOCK' | 'ELECTRICITY_METER' | 'COLD_WATER_METER' | 'HOT_WATER_METER' | 'GATEWAY_COLLECTOR' | 'GAS_METER';
      payModel?: 'PREPAID' | 'POSTPAID' | null;
      unitPrice?: string | null;
      items: Array<{ roomId?: string | null; deviceSerialNo: string; deviceName?: string }>;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const account = await tx.iotVendorAccount.findUnique({ where: { id: input.vendorAccountId } });
      if (!account) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Vendor account not found');
      }

      const roomIds = input.items.map((it) => it.roomId).filter((id): id is string => Boolean(id));
      const rooms =
        roomIds.length > 0
          ? await tx.room.findMany({ where: { id: { in: roomIds }, deletedAt: null }, select: { id: true, storeId: true, housingId: true } })
          : [];
      const roomMap = new Map(rooms.map((r) => [r.id, r]));

      const existingDevices = await tx.smartDevice.findMany({
        where: { brandNo: account.brandNo, deviceSerialNo: { in: input.items.map((i) => i.deviceSerialNo.trim()) } },
        select: { deviceSerialNo: true },
      });
      const existingSerials = new Set(existingDevices.map((e) => e.deviceSerialNo));

      const created: Array<{ id: string; deviceSerialNo: string }> = [];
      const skippedSerials: string[] = [];

      for (const item of input.items) {
        const serial = item.deviceSerialNo.trim();
        if (existingSerials.has(serial)) {
          skippedSerials.push(serial);
          continue;
        }
        existingSerials.add(serial);
        const room = item.roomId ? roomMap.get(item.roomId) : undefined;
        const dev = await tx.smartDevice.create({
          data: {
            companyId: tenant.companyId,
            vendorAccountId: account.id,
            brandId: account.brandId,
            brandNo: account.brandNo,
            storeId: room?.storeId ?? null,
            housingId: room?.housingId ?? null,
            roomId: room?.id ?? null,
            deviceType: input.deviceType,
            deviceSerialNo: serial,
            deviceName: item.deviceName?.trim() || serial,
            onlineState: 1,
            relayState: input.deviceType === 'SMART_LOCK' || input.deviceType === 'GATEWAY_COLLECTOR' ? null : 1,
            batteryPct: input.deviceType === 'SMART_LOCK' ? 100 : null,
            payModel: input.payModel ?? null,
            unitPrice: input.unitPrice ?? null,
            surplusQuantity: input.payModel === 'PREPAID' ? '0.0000' : null,
            autoAuthorizeFlag: true,
            butlerMemberId: tenant.memberId,
            lastSyncedAt: new Date(),
          },
        });
        created.push({ id: dev.id, deviceSerialNo: dev.deviceSerialNo });
      }

      return { createdCount: created.length, skippedSerials, items: created };
    });
  }

  async updateDevice(
    tenant: TenantContext,
    deviceId: string,
    input: {
      roomId?: string | null;
      deviceName?: string;
      payModel?: 'PREPAID' | 'POSTPAID' | null;
      unitPrice?: string | null;
      unpaidQuantity?: string | null;
      autoAuthorizeFlag?: boolean;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const existing = await tx.smartDevice.findUnique({ where: { id: deviceId } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Smart device not found');
      }

      let roomPatch: { roomId?: string | null; housingId?: string | null; storeId?: string | null } = {};
      if (input.roomId !== undefined) {
        if (input.roomId === null) {
          roomPatch = { roomId: null, housingId: null, storeId: null };
        } else {
          const room = await tx.room.findFirst({ where: { id: input.roomId, deletedAt: null } });
          if (!room) throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Target room not found');
          roomPatch = { roomId: room.id, housingId: room.housingId, storeId: room.storeId };
        }
      }

      const updated = await tx.smartDevice.update({
        where: { id: deviceId },
        data: {
          ...roomPatch,
          ...(input.deviceName !== undefined ? { deviceName: input.deviceName } : {}),
          ...(input.payModel !== undefined ? { payModel: input.payModel } : {}),
          ...(input.unitPrice !== undefined ? { unitPrice: input.unitPrice } : {}),
          ...(input.unpaidQuantity !== undefined ? { unpaidQuantity: input.unpaidQuantity } : {}),
          ...(input.autoAuthorizeFlag !== undefined ? { autoAuthorizeFlag: input.autoAuthorizeFlag } : {}),
          lastSyncedAt: new Date(),
        },
      });

      if (input.unitPrice !== undefined && input.unitPrice !== (existing.unitPrice ? toRateStr(existing.unitPrice) : null)) {
        await this.insertMeterRecordInTx(tx, {
          companyId: tenant.companyId,
          deviceId: existing.id,
          roomId: updated.roomId,
          eventType: 'PRICE_CHANGE',
          amountYuan: input.unitPrice ? toMoneyStr(toDecimal(input.unitPrice)) : null,
          operatorMemberId: tenant.memberId,
          operatorName: tenant.displayName,
          remark: `单表价格调整为 ${input.unitPrice ?? '默认'} 元`,
        });
      }

      return {
        id: updated.id,
        deviceSerialNo: updated.deviceSerialNo,
        payModel: updated.payModel,
        unitPrice: updated.unitPrice ? toRateStr(updated.unitPrice) : null,
        unpaidQuantity: updated.unpaidQuantity ? toRateStr(updated.unpaidQuantity) : null,
      };
    });
  }

  async listMeterRecords(companyId: string, deviceId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.smartDevice.findUnique({ where: { id: deviceId }, select: { id: true } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Smart device not found');
      }
      const rows = await tx.iotMeterRecord.findMany({
        where: { deviceId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
      return rows.map((r) => ({
        id: r.id,
        deviceId: r.deviceId,
        roomId: r.roomId,
        eventType: r.eventType,
        quantityDelta: r.quantityDelta ? toRateStr(r.quantityDelta) : null,
        readingAfter: r.readingAfter ? toRateStr(r.readingAfter) : null,
        amountYuan: r.amountYuan ? toMoneyStr(r.amountYuan) : null,
        operatorName: r.operatorName,
        remark: r.remark,
        createdAt: r.createdAt.toISOString(),
      }));
    });
  }

  async createMeterRecord(
    tenant: TenantContext,
    deviceId: string,
    input: {
      eventType:
        | 'READING_SYNC'
        | 'RECHARGE'
        | 'POWER_OFF'
        | 'POWER_ON'
        | 'PRICE_CHANGE'
        | 'ABNORMAL_DETECTED'
        | 'ABNORMAL_RESOLVED'
        | 'MANUAL_SETTLE';
      quantityDelta?: string;
      readingAfter?: string;
      amountYuan?: string;
      generateBill?: boolean;
      remark?: string;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const dev = await tx.smartDevice.findUnique({
        where: { id: deviceId },
        include: {
          room: { include: { housing: { include: { community: true } } } },
        },
      });
      if (!dev) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Smart device not found');
      }

      const patch: Prisma.SmartDeviceUpdateInput = { lastSyncedAt: new Date() };
      let deltaStr = input.quantityDelta;
      let nextSurplusStr = dev.surplusQuantity ? toRateStr(dev.surplusQuantity) : null;
      let billYuan = input.amountYuan;

      if (input.eventType === 'RECHARGE') {
        const unitPrice = dev.unitPrice ? toDecimal(dev.unitPrice) : toDecimal('0.8000');
        let kwh = deltaStr ? toDecimal(deltaStr) : toDecimal(0);
        if (!deltaStr && billYuan && unitPrice.greaterThan(0)) {
          kwh = toDecimal(billYuan).div(unitPrice);
          deltaStr = toRateStr(kwh);
        }
        if (!billYuan && deltaStr) {
          billYuan = toMoneyStr(kwh.mul(unitPrice));
        }
        const updatedSurplus = toDecimal(dev.surplusQuantity ?? 0).plus(kwh);
        nextSurplusStr = toRateStr(updatedSurplus);
        patch.surplusQuantity = nextSurplusStr;
        if (updatedSurplus.greaterThan(0) && dev.relayState === 0) {
          patch.relayState = 1;
          patch.abnormalCode = null;
          patch.abnormalMessage = null;
        }
      } else if (input.eventType === 'POWER_ON') {
        patch.relayState = 1;
        patch.abnormalCode = null;
        patch.abnormalMessage = null;
      } else if (input.eventType === 'POWER_OFF') {
        patch.relayState = 0;
      } else if (input.eventType === 'ABNORMAL_RESOLVED') {
        patch.onlineState = 1;
        patch.lowBatteryFlag = false;
        patch.abnormalCode = null;
        patch.abnormalMessage = null;
      } else if (input.eventType === 'READING_SYNC' && input.readingAfter) {
        nextSurplusStr = input.readingAfter;
        patch.surplusQuantity = input.readingAfter;
      }

      const updatedDev = await tx.smartDevice.update({ where: { id: dev.id }, data: patch });
      const rec = await this.insertMeterRecordInTx(tx, {
        companyId: tenant.companyId,
        deviceId: dev.id,
        roomId: dev.roomId,
        eventType: input.eventType,
        quantityDelta: deltaStr ?? null,
        readingAfter: input.readingAfter ?? nextSurplusStr ?? null,
        amountYuan: billYuan ?? null,
        operatorMemberId: tenant.memberId,
        operatorName: tenant.displayName,
        remark: input.remark ?? null,
      });

      let generatedBill: { id: string; billCode: string } | null = null;
      if (input.generateBill && dev.room && billYuan && toDecimal(billYuan).greaterThan(0)) {
        const subj =
          (await tx.feeSubject.findFirst({ where: { groupCode: '104' } })) ??
          (await tx.feeSubject.findFirst({ where: { tradeDirection: 'RECEIVABLE' } }));
        if (subj) {
          const activeContract = dev.room.activeContractId
            ? await tx.contractTreaty.findUnique({
                where: { id: dev.room.activeContractId },
                select: { counterpartyNameSnapshot: true },
              })
            : null;
          const todayStr = new Date().toISOString().slice(0, 10);
          const today = new Date(`${todayStr}T00:00:00Z`);
          const billCode = `ZD-SD-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 3).toUpperCase()}`;
          const bill = await tx.financeBill.create({
            data: {
              companyId: tenant.companyId,
              billCode,
              storeId: dev.room.storeId,
              housingId: dev.room.housingId,
              roomId: dev.room.id,
              contractId: dev.room.activeContractId ?? null,
              sourceType: 'UTILITY_METER',
              tradeDirection: 'RECEIVABLE',
              counterpartyType: 'TENANT',
              counterpartyName: activeContract?.counterpartyNameSnapshot || '在租房间水电充值户',
              propertyAddressSnapshot: `${dev.room.housing.community.communityName} ${dev.room.housing.doorNumber} ${dev.room.roomNumber}`,
              houseCodeSnapshot: dev.room.houseCode,
              billTerm: `智能表充值 ${dev.deviceSerialNo}`,
              tradeDate: today,
              receivableAmount: billYuan,
              realAmount: '0.00',
              debtAmount: billYuan,
              billStatus: 'PENDING',
              salesmanMemberId: tenant.memberId,
            },
          });
          await tx.financeBillItem.create({
            data: {
              companyId: tenant.companyId,
              billId: bill.id,
              billItemCode: `ZDMX-SD-${randomUUID().slice(0, 6).toUpperCase()}`,
              feeSubjectId: subj.id,
              level1Code: subj.groupCode,
              level2Code: subj.subjectCode,
              tradeDirection: 'RECEIVABLE',
              itemTradeDate: today,
              amount: billYuan,
              costBearingParty: 'TENANT',
              remark: input.remark || `设备 ${dev.deviceSerialNo} 充值购电 ${deltaStr ?? ''} 度`,
            },
          });
          generatedBill = { id: bill.id, billCode: bill.billCode };
        }
      }

      return {
        record: {
          id: rec.id,
          eventType: rec.eventType,
          quantityDelta: rec.quantityDelta ? toRateStr(rec.quantityDelta) : null,
          readingAfter: rec.readingAfter ? toRateStr(rec.readingAfter) : null,
          amountYuan: rec.amountYuan ? toMoneyStr(rec.amountYuan) : null,
          createdAt: rec.createdAt.toISOString(),
        },
        device: {
          id: updatedDev.id,
          relayState: updatedDev.relayState,
          surplusQuantity: updatedDev.surplusQuantity ? toRateStr(updatedDev.surplusQuantity) : null,
        },
        generatedBill,
      };
    });
  }

  async dispatchCommand(
    tenant: TenantContext,
    deviceId: string,
    input: { commandType: 'UNLOCK' | 'POWER_ON' | 'POWER_OFF' | 'RECHARGE' | 'CLEAR_ABNORMAL'; amount?: string; remark?: string },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const dev = await tx.smartDevice.findUnique({
        where: { id: deviceId },
        include: { brand: { select: { adapterKey: true } } },
      });
      if (!dev) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Smart device not found');
      }

      const gatewayRes = this.gatewayRegistry.resolveAdapter(dev.brand.adapterKey).dispatchCommand({
        brandNo: dev.brandNo,
        adapterKey: dev.brand.adapterKey,
        deviceSerialNo: dev.deviceSerialNo,
        commandType: input.commandType,
        amount: input.amount,
      });

      const data: Prisma.SmartDeviceUpdateInput = { lastSyncedAt: new Date() };
      let qtyDelta: string | null = null;
      if (input.commandType === 'POWER_ON') {
        data.relayState = 1;
        data.abnormalCode = null;
        data.abnormalMessage = null;
      } else if (input.commandType === 'POWER_OFF') {
        data.relayState = 0;
      } else if (input.commandType === 'RECHARGE') {
        const amt = toDecimal(input.amount || '10.00');
        qtyDelta = toRateStr(amt);
        const nextSurplus = toDecimal(dev.surplusQuantity ?? 0).plus(amt);
        data.surplusQuantity = toRateStr(nextSurplus);
        if (nextSurplus.greaterThan(0) && dev.relayState === 0) {
          data.relayState = 1;
          data.abnormalCode = null;
          data.abnormalMessage = null;
        }
      } else if (input.commandType === 'CLEAR_ABNORMAL') {
        data.onlineState = 1;
        data.lowBatteryFlag = false;
        data.abnormalCode = null;
        data.abnormalMessage = null;
      }

      const updated = await tx.smartDevice.update({ where: { id: deviceId }, data });
      const meterEventType =
        input.commandType === 'RECHARGE'
          ? 'RECHARGE'
          : input.commandType === 'POWER_ON'
            ? 'POWER_ON'
            : input.commandType === 'POWER_OFF'
              ? 'POWER_OFF'
              : input.commandType === 'CLEAR_ABNORMAL'
                ? 'ABNORMAL_RESOLVED'
                : 'READING_SYNC';

      if (input.commandType !== 'UNLOCK') {
        await this.insertMeterRecordInTx(tx, {
          companyId: tenant.companyId,
          deviceId: dev.id,
          roomId: dev.roomId,
          eventType: meterEventType,
          quantityDelta: qtyDelta,
          readingAfter: updated.surplusQuantity ? toRateStr(updated.surplusQuantity) : null,
          operatorMemberId: tenant.memberId,
          operatorName: tenant.displayName,
          remark: input.remark || gatewayRes.message,
        });
      }

      await appendOutboxEvent(tx, tenant.companyId, 'SmartDevice', deviceId, 'iot.command_dispatched', {
        commandType: input.commandType,
        gatewayMode: gatewayRes.gatewayMode,
        externalTxId: gatewayRes.externalTxId,
        amount: input.amount ?? null,
        remark: input.remark ?? null,
        actorMemberId: tenant.memberId,
      });

      return {
        id: updated.id,
        deviceSerialNo: updated.deviceSerialNo,
        onlineState: updated.onlineState,
        relayState: updated.relayState,
        surplusQuantity: updated.surplusQuantity ? toRateStr(updated.surplusQuantity) : null,
        abnormalCode: updated.abnormalCode,
        commandExecuted: input.commandType,
        gatewayMode: gatewayRes.gatewayMode,
      };
    });
  }

  async listLockPasswords(companyId: string, deviceId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const list = await tx.lockPasswordAuth.findMany({
        where: { deviceId },
        orderBy: { createdAt: 'desc' },
      });
      return list.map((p) => ({
        id: p.id,
        outPasswordId: p.outPasswordId,
        holderName: p.holderName,
        authMode: p.authMode,
        passwordType: p.passwordType,
        status: p.status,
        autoFrozen: p.autoFrozen,
        validStartAt: p.validStartAt.toISOString(),
        validEndAt: p.validEndAt.toISOString(),
      }));
    });
  }

  async issueLockPassword(
    tenant: TenantContext,
    deviceId: string,
    input: {
      holderName: string;
      authMode: number;
      passwordType: number;
      passcodePlain?: string;
      contractId?: string | null;
      validStartAt: string;
      validEndAt: string;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const dev = await tx.smartDevice.findUnique({ where: { id: deviceId } });
      if (!dev || dev.deviceType !== 'SMART_LOCK') {
        throw new DomainHttpException(HttpStatus.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, 'Target device must be a SMART_LOCK');
      }
      const code = input.passcodePlain || String(Math.floor(100000 + Math.random() * 899999));
      const created = await tx.lockPasswordAuth.create({
        data: {
          companyId: tenant.companyId,
          deviceId,
          outPasswordId: `EXT-PWD-${randomUUID().slice(0, 6).toUpperCase()}`,
          holderName: input.holderName,
          authMode: input.authMode,
          passwordType: input.passwordType,
          credentialEncrypted: encryptPii(code),
          status: 'ACTIVE',
          autoFrozen: false,
          contractId: input.contractId ?? null,
          validStartAt: new Date(input.validStartAt),
          validEndAt: new Date(input.validEndAt),
        },
      });
      return {
        id: created.id,
        outPasswordId: created.outPasswordId,
        holderName: created.holderName,
        status: created.status,
        validStartAt: created.validStartAt.toISOString(),
        validEndAt: created.validEndAt.toISOString(),
      };
    });
  }

  async toggleLockPasswordFreeze(companyId: string, passwordId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.lockPasswordAuth.findUnique({ where: { id: passwordId } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Lock password not found');
      }
      const nextStatus = existing.status === 'FROZEN' ? 'ACTIVE' : 'FROZEN';
      const updated = await tx.lockPasswordAuth.update({
        where: { id: passwordId },
        data: { status: nextStatus, autoFrozen: nextStatus === 'FROZEN' },
      });
      return { id: updated.id, status: updated.status, autoFrozen: updated.autoFrozen };
    });
  }

  async listUtilityRules(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const rows = await tx.utilityRuleConfig.findMany({ orderBy: { utilityType: 'asc' } });
      return rows.map((r) => ({
        id: r.id,
        scopeType: r.scopeType,
        scopeId: r.scopeId,
        utilityType: r.utilityType,
        payModel: r.payModel,
        accountMode: r.accountMode,
        basePrice: toRateStr(r.basePrice),
        surchargePrice: toRateStr(r.surchargePrice),
        hotWaterPrice: r.hotWaterPrice ? toRateStr(r.hotWaterPrice) : null,
        leaseStartClear: r.leaseStartClear,
        leaseEndClear: r.leaseEndClear,
        contractExpirePowerOff: r.contractExpirePowerOff,
        billOverduePowerOff: r.billOverduePowerOff,
        billOverdueDays: r.billOverdueDays,
        controlElectricOnWaterDebt: r.controlElectricOnWaterDebt,
        lowPowerProtectionEnabled: r.lowPowerProtectionEnabled,
        protectionStartHour: r.protectionStartHour,
        protectionEndHour: r.protectionEndHour,
        maxPowerWatts: r.maxPowerWatts,
        cutThreshold: toRateStr(r.cutThreshold),
        lowAlertThreshold: toRateStr(r.lowAlertThreshold),
      }));
    });
  }

  async upsertUtilityRule(
    companyId: string,
    input: {
      scopeType: 'COMPANY' | 'STORE' | 'COMMUNITY' | 'ROOM';
      scopeId?: string;
      utilityType: 'SMART_LOCK' | 'ELECTRICITY_METER' | 'COLD_WATER_METER' | 'HOT_WATER_METER' | 'GATEWAY_COLLECTOR' | 'GAS_METER';
      payModel: 'PREPAID' | 'POSTPAID';
      accountMode: 'DEVICE' | 'ROOM';
      basePrice: string;
      surchargePrice: string;
      hotWaterPrice?: string | null;
      leaseStartClear: boolean;
      leaseEndClear: boolean;
      contractExpirePowerOff: boolean;
      billOverduePowerOff: boolean;
      billOverdueDays: number;
      controlElectricOnWaterDebt: boolean;
      lowPowerProtectionEnabled: boolean;
      protectionStartHour: number;
      protectionEndHour: number;
      maxPowerWatts?: number | null;
      cutThreshold: string;
      lowAlertThreshold: string;
    },
  ) {
    const scopeId = input.scopeType === 'COMPANY' ? companyId : (input.scopeId || companyId);
    return this.prisma.withTenant(companyId, async (tx) => {
      const saved = await tx.utilityRuleConfig.upsert({
        where: {
          companyId_scopeType_scopeId_utilityType: {
            companyId,
            scopeType: input.scopeType,
            scopeId,
            utilityType: input.utilityType,
          },
        },
        create: {
          companyId,
          scopeType: input.scopeType,
          scopeId,
          utilityType: input.utilityType,
          payModel: input.payModel,
          accountMode: input.accountMode,
          basePrice: input.basePrice,
          surchargePrice: input.surchargePrice,
          hotWaterPrice: input.hotWaterPrice ?? null,
          leaseStartClear: input.leaseStartClear,
          leaseEndClear: input.leaseEndClear,
          contractExpirePowerOff: input.contractExpirePowerOff,
          billOverduePowerOff: input.billOverduePowerOff,
          billOverdueDays: input.billOverdueDays,
          controlElectricOnWaterDebt: input.controlElectricOnWaterDebt,
          lowPowerProtectionEnabled: input.lowPowerProtectionEnabled,
          protectionStartHour: input.protectionStartHour,
          protectionEndHour: input.protectionEndHour,
          maxPowerWatts: input.maxPowerWatts ?? null,
          cutThreshold: input.cutThreshold,
          lowAlertThreshold: input.lowAlertThreshold,
        },
        update: {
          payModel: input.payModel,
          accountMode: input.accountMode,
          basePrice: input.basePrice,
          surchargePrice: input.surchargePrice,
          hotWaterPrice: input.hotWaterPrice ?? null,
          leaseStartClear: input.leaseStartClear,
          leaseEndClear: input.leaseEndClear,
          contractExpirePowerOff: input.contractExpirePowerOff,
          billOverduePowerOff: input.billOverduePowerOff,
          billOverdueDays: input.billOverdueDays,
          controlElectricOnWaterDebt: input.controlElectricOnWaterDebt,
          lowPowerProtectionEnabled: input.lowPowerProtectionEnabled,
          protectionStartHour: input.protectionStartHour,
          protectionEndHour: input.protectionEndHour,
          maxPowerWatts: input.maxPowerWatts ?? null,
          cutThreshold: input.cutThreshold,
          lowAlertThreshold: input.lowAlertThreshold,
        },
      });
      return {
        id: saved.id,
        utilityType: saved.utilityType,
        basePrice: toRateStr(saved.basePrice),
        controlElectricOnWaterDebt: saved.controlElectricOnWaterDebt,
        billOverduePowerOff: saved.billOverduePowerOff,
      };
    });
  }

  async receiveWebhook(brandNo: string) {
    const brand = await this.prisma.runtime.platformIotBrand.findUnique({ where: { brandNo } });
    if (!brand) {
      throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, `Unknown brandNo ${brandNo}`);
    }
    return { accepted: true, brandNo: brand.brandNo, adapterKey: brand.adapterKey, receivedAt: new Date().toISOString() };
  }

  async enforceUtilityRules(
    tenant: TenantContext,
    input: { simulatedHour?: number; dryRun?: boolean },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const rules = await tx.utilityRuleConfig.findMany();
      const companyElec = rules.find((r) => r.utilityType === 'ELECTRICITY_METER' && r.scopeType === 'COMPANY');
      const companyWater = rules.find((r) => r.utilityType === 'COLD_WATER_METER' && r.scopeType === 'COMPANY');

      const currentHour = input.simulatedHour ?? new Date().getHours();
      const startHour = companyElec?.protectionStartHour ?? 18;
      const endHour = companyElec?.protectionEndHour ?? 9;
      const inProtectionWindow = Boolean(
        companyElec?.lowPowerProtectionEnabled && isInPowerProtectionWindow(currentHour, startHour, endHour),
      );

      const devices = await tx.smartDevice.findMany({
        include: {
          room: {
            select: {
              id: true,
              roomNumber: true,
              leaseState: true,
              housing: { select: { doorNumber: true, community: { select: { communityName: true } } } },
            },
          },
        },
      });
      const elecMeters = devices.filter((d) => d.deviceType === 'ELECTRICITY_METER' && d.relayState === 1 && d.roomId);

      const overdueBills = await tx.financeBill.findMany({
        where: {
          deletedAt: null,
          roomId: { not: null },
          billStatus: { in: ['PENDING', 'OVERDUE', 'PARTIAL'] },
          isOverdue: true,
        },
        select: { roomId: true, overdueDays: true, billCode: true },
      });

      const actions: Array<{
        deviceId: string;
        deviceSerialNo: string;
        roomLabel: string;
        trigger: string;
        outcome: 'POWERED_OFF' | 'WOULD_POWER_OFF' | 'SKIPPED_NIGHT_PROTECTION';
        reason: string;
      }> = [];

      for (const meter of elecMeters) {
        const roomElecRule =
          rules.find((r) => r.utilityType === 'ELECTRICITY_METER' && r.scopeType === 'ROOM' && r.scopeId === meter.roomId) ??
          companyElec;
        const roomWaterRule =
          rules.find((r) => r.utilityType === 'COLD_WATER_METER' && r.scopeType === 'ROOM' && r.scopeId === meter.roomId) ??
          companyWater;

        const roomLabel = meter.room
          ? `${meter.room.housing.community.communityName} ${meter.room.housing.doorNumber} · ${meter.room.roomNumber}`
          : meter.deviceSerialNo;

        let matchedTrigger: { code: string; msg: string } | null = null;

        // 1. Cross-device Water-Debt -> Power-Off (以电控水)
        if (roomWaterRule?.controlElectricOnWaterDebt && meter.roomId) {
          const cutThresh = Number(roomWaterRule.cutThreshold.toString());
          const debtWater = devices.find(
            (w) =>
              w.roomId === meter.roomId &&
              (w.deviceType === 'COLD_WATER_METER' || w.deviceType === 'HOT_WATER_METER') &&
              ((w.surplusQuantity !== null && Number(w.surplusQuantity.toString()) <= cutThresh) ||
                (w.unpaidQuantity !== null && Number(w.unpaidQuantity.toString()) > 0)),
          );
          if (debtWater) {
            matchedTrigger = {
              code: 'WATER_DEBT_LINKED_POWER_OFF',
              msg: `水表 ${debtWater.deviceSerialNo} 欠费/低于阈值(${cutThresh})，触发以电控水联动拉闸`,
            };
          }
        }

        // 2. Overdue Bill -> Auto Power-Off
        if (!matchedTrigger && roomElecRule?.billOverduePowerOff && meter.roomId) {
          const minDays = roomElecRule.billOverdueDays ?? 3;
          const overdue = overdueBills.find((b) => b.roomId === meter.roomId && b.overdueDays >= minDays);
          if (overdue) {
            matchedTrigger = {
              code: 'BILL_OVERDUE_POWER_OFF',
              msg: `账单 ${overdue.billCode} 逾期 ${overdue.overdueDays} 天（>=${minDays}天），触发自动拉闸断电`,
            };
          }
        }

        // 3. Contract Expired -> Auto Power-Off
        if (!matchedTrigger && roomElecRule?.contractExpirePowerOff && meter.room?.leaseState === 'EXPIRED') {
          matchedTrigger = {
            code: 'CONTRACT_EXPIRED_POWER_OFF',
            msg: '房间合同已到期未续未退，触发自动断电保护',
          };
        }

        if (!matchedTrigger) continue;

        if (inProtectionWindow) {
          actions.push({
            deviceId: meter.id,
            deviceSerialNo: meter.deviceSerialNo,
            roomLabel,
            trigger: matchedTrigger.code,
            outcome: 'SKIPPED_NIGHT_PROTECTION',
            reason: `当前 ${currentHour}:00 处于保电时段 (${startHour}:00–${endHour}:00)，暂缓拉闸：${matchedTrigger.msg}`,
          });
          continue;
        }

        if (!input.dryRun) {
          await tx.smartDevice.update({
            where: { id: meter.id },
            data: {
              relayState: 0,
              abnormalCode: matchedTrigger.code,
              abnormalMessage: matchedTrigger.msg,
              lastSyncedAt: new Date(),
            },
          });
          await appendOutboxEvent(tx, tenant.companyId, 'SmartDevice', meter.id, 'iot.auto_power_off', {
            trigger: matchedTrigger.code,
            deviceSerialNo: meter.deviceSerialNo,
            roomId: meter.roomId,
            actorMemberId: tenant.memberId,
          });
        }

        actions.push({
          deviceId: meter.id,
          deviceSerialNo: meter.deviceSerialNo,
          roomLabel,
          trigger: matchedTrigger.code,
          outcome: input.dryRun ? 'WOULD_POWER_OFF' : 'POWERED_OFF',
          reason: matchedTrigger.msg,
        });
      }

      return {
        evaluatedAt: new Date().toISOString(),
        currentHour,
        inProtectionWindow,
        protectionWindowLabel: `${startHour}:00–${endHour}:00`,
        triggeredCount: actions.length,
        executedCount: actions.filter((a) => a.outcome === 'POWERED_OFF').length,
        skippedCount: actions.filter((a) => a.outcome === 'SKIPPED_NIGHT_PROTECTION').length,
        actions,
      };
    });
  }

  async unbindDevice(companyId: string, deviceId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.smartDevice.findUnique({ where: { id: deviceId } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Smart device not found');
      }
      await tx.smartDevice.delete({ where: { id: deviceId } });
      return { id: deviceId, deviceSerialNo: existing.deviceSerialNo, unbound: true };
    });
  }
}
