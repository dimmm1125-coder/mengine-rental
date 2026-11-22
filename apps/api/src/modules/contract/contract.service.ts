import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '@mengine/contracts';
import { Prisma } from '@mengine/database';
import {
  addMoney,
  calculateCheckoutPreview,
  encryptPii,
  generateContractRentStages,
  hmacBlindIndex,
  maskBankAccount,
  maskPersonName,
  maskPhone,
  toDecimal,
  toMoneyStr,
} from '@mengine/domain-rules';
import { DomainHttpException } from '../../common/http-envelope';
import { appendAuditLog, appendOutboxEvent } from '../../common/outbox.service';
import type { TenantContext } from '../../common/tenant.context';
import { TenantPrismaService } from '../../common/tenant-prisma.service';

@Injectable()
export class ContractService {
  constructor(private readonly prisma: TenantPrismaService) {}

  private serializeContractSummary(c: {
    id: string;
    contractNo: string;
    rentType: 'TENANT_RECEIVABLE' | 'LANDLORD_PAYABLE';
    businessType: 'CENTRALIZED' | 'WHOLE' | 'JOINT';
    contractStatus: string;
    signStatus: string;
    beforeAuditStatus: string;
    afterAuditStatus: string;
    propertyAddressSnapshot: string;
    roomNumberSnapshot: string | null;
    counterpartyNameSnapshot: string;
    counterpartyPhoneMasked: string;
    contractStart: Date;
    contractEnd: Date;
    rentPrice: { toString(): string };
    depositMoney: { toString(): string };
    isFrozen: boolean;
    isRenewed: boolean;
    version: number;
  }, tenant: TenantContext) {
    const canSeePhone = tenant.isSuperManager || tenant.fieldMaskingConfig.viewTenantsPhone === true;
    const canSeeName = tenant.isSuperManager || tenant.fieldMaskingConfig.viewTenantsName === true;
    const fp = {
      viewTenantsPhone: canSeePhone,
      viewTenantsName: canSeeName,
      viewLeasePrice: tenant.isSuperManager || tenant.fieldMaskingConfig.viewLeasePrice !== false,
    };

    return {
      id: c.id,
      contractNo: c.contractNo,
      rentType: c.rentType,
      businessType: c.businessType,
      contractStatus: c.contractStatus,
      signStatus: c.signStatus,
      beforeAuditStatus: c.beforeAuditStatus,
      afterAuditStatus: c.afterAuditStatus,
      propertyAddressSnapshot: c.propertyAddressSnapshot,
      roomNumberSnapshot: c.roomNumberSnapshot,
      counterpartyNameSnapshot: canSeeName ? c.counterpartyNameSnapshot : maskPersonName(c.counterpartyNameSnapshot),
      counterpartyPhoneMasked: canSeePhone ? c.counterpartyPhoneMasked : maskPhone(c.counterpartyPhoneMasked),
      contractStart: c.contractStart.toISOString().slice(0, 10),
      contractEnd: c.contractEnd.toISOString().slice(0, 10),
      rentPrice: toMoneyStr(c.rentPrice),
      depositMoney: toMoneyStr(c.depositMoney),
      isFrozen: c.isFrozen,
      isRenewed: c.isRenewed,
      _fieldPermissions: fp,
      version: c.version,
    };
  }

  async listContracts(
    tenant: TenantContext,
    filters: { rentType: 'TENANT_RECEIVABLE' | 'LANDLORD_PAYABLE'; businessType?: string; contractStatus?: string; keyword?: string },
    page = 1,
    pageSize = 20,
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const where: Prisma.ContractTreatyWhereInput = {
        deletedAt: null,
        rentType: filters.rentType,
        ...(filters.businessType ? { businessType: filters.businessType as Prisma.EnumBusinessTypeFilter } : {}),
        ...(filters.contractStatus ? { contractStatus: filters.contractStatus as Prisma.EnumContractStatusFilter } : {}),
        ...(filters.keyword
          ? {
              OR: [
                { contractNo: { contains: filters.keyword, mode: 'insensitive' } },
                { propertyAddressSnapshot: { contains: filters.keyword, mode: 'insensitive' } },
                { counterpartyNameSnapshot: { contains: filters.keyword, mode: 'insensitive' } },
              ],
            }
          : {}),
      };

      const [items, total] = await Promise.all([
        tx.contractTreaty.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.contractTreaty.count({ where }),
      ]);

      return {
        items: items.map((c) => this.serializeContractSummary(c, tenant)),
        total,
      };
    });
  }

  async getSummaryCounts(companyId: string, rentType: 'TENANT_RECEIVABLE' | 'LANDLORD_PAYABLE') {
    return this.prisma.withTenant(companyId, async (tx) => {
      const all = await tx.contractTreaty.findMany({
        where: { deletedAt: null, rentType },
        select: { contractStatus: true, signStatus: true, contractEnd: true, isRenewed: true },
      });
      const now = new Date();
      const in30Days = new Date(now.getTime() + 30 * 86_400_000);

      let toBeSignCount = 0;
      let signedCount = 0;
      let willExpireCount = 0;
      let expiredCount = 0;
      let renewedCount = 0;

      for (const c of all) {
        if (c.signStatus === 'PENDING_SIGN' || c.contractStatus === 'TO_BE_SIGNED') toBeSignCount += 1;
        if (c.signStatus === 'SIGNED') signedCount += 1;
        if (c.contractStatus === 'ACTIVE' && c.contractEnd <= in30Days && c.contractEnd >= now) willExpireCount += 1;
        if (c.contractStatus === 'ACTIVE' && c.contractEnd < now) expiredCount += 1;
        if (c.isRenewed) renewedCount += 1;
      }

      return {
        allCount: all.length,
        toBeSignCount,
        signedCount,
        willExpireCount,
        expiredCount,
        renewedCount,
      };
    });
  }

  async getContractDetail(tenant: TenantContext, contractId: string) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const c = await tx.contractTreaty.findFirst({
        where: { id: contractId, deletedAt: null },
        include: { rentStages: { orderBy: { payCount: 'asc' } } },
      });
      if (!c) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Contract not found');
      }
      return {
        ...this.serializeContractSummary(c, tenant),
        housingId: c.housingId,
        roomId: c.roomId,
        rentStages: c.rentStages.map((s) => ({
          payCount: s.payCount,
          startDate: s.startDate.toISOString().slice(0, 10),
          endDate: s.endDate.toISOString().slice(0, 10),
          dueDate: s.dueDate.toISOString().slice(0, 10),
          freeRentDays: s.freeRentDays,
          stageAmount: toMoneyStr(s.stageAmount),
        })),
      };
    });
  }

  async createContract(
    tenant: TenantContext,
    input: {
      rentType: 'TENANT_RECEIVABLE' | 'LANDLORD_PAYABLE';
      businessType: 'CENTRALIZED' | 'WHOLE' | 'JOINT';
      contractType: 'STANDARD_ELECTRONIC' | 'PAPER_ARCHIVE' | 'ENTRUST_MANAGED' | 'SUBLEASE_AGREEMENT' | 'ENTERPRISE_BULK';
      housingId: string;
      roomId?: string | null;
      templateId?: string | null;
      counterpartyName: string;
      counterpartyPhone: string;
      counterpartyIdType: string;
      counterpartyIdNumber?: string | null;
      contractStart: string;
      contractEnd: string;
      rentPrice: string;
      depositMoney: string;
      paymentMethodCode: string;
      freeRentDays: number;
      rentStages?: Array<{
        payCount: number;
        startDate: string;
        endDate: string;
        dueDate: string;
        freeRentDays: number;
        stageAmount: string;
      }>;
    },
  ) {
    const createdId = await this.prisma.withTenant(tenant.companyId, async (tx) => {
      const housing = await tx.housing.findFirst({
        where: { id: input.housingId, deletedAt: null },
        include: { community: true },
      });
      if (!housing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Housing not found');
      }

      let roomNumberSnapshot: string | null = null;
      if (input.rentType === 'TENANT_RECEIVABLE') {
        const pHash = hmacBlindIndex(input.counterpartyPhone);
        const idHash = input.counterpartyIdNumber ? hmacBlindIndex(input.counterpartyIdNumber) : null;
        const blacklisted = await tx.tenantBlacklist.findFirst({
          where: {
            isActive: true,
            OR: [{ phoneHash: pHash }, ...(idHash ? [{ idNoHash: idHash }] : [])],
          },
        });
        if (blacklisted) {
          throw new DomainHttpException(
            HttpStatus.CONFLICT,
            ERROR_CODES.CONFLICT,
            `租客已被列入企业黑名单 (${blacklisted.personName})：${blacklisted.reason}`,
          );
        }

        if (!input.roomId) {
          throw new DomainHttpException(HttpStatus.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, 'roomId is required for TENANT_RECEIVABLE contract');
        }
        const room = await tx.room.findFirst({ where: { id: input.roomId, deletedAt: null } });
        if (!room) {
          throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Room not found');
        }
        const existingActive = await tx.contractTreaty.findFirst({
          where: {
            roomId: room.id,
            rentType: 'TENANT_RECEIVABLE',
            deletedAt: null,
            contractStatus: { in: ['ACTIVE', 'CHECKING_OUT'] },
          },
        });
        if (existingActive) {
          throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.CONFLICT, 'Room already holds an active tenant contract');
        }
        roomNumberSnapshot = room.roomNumber;
      }

      // Inspect AUDIT_GATE rule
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
      const gatePayload = (gateConfig?.rulePayload || {}) as { tenantsBefore?: boolean; housingBefore?: boolean };
      const requireBeforeAudit =
        input.rentType === 'TENANT_RECEIVABLE' ? Boolean(gatePayload.tenantsBefore) : Boolean(gatePayload.housingBefore);

      const contractNo = `HT-${input.rentType === 'TENANT_RECEIVABLE' ? 'ZK' : 'FD'}-${Date.now().toString().slice(-8)}-${randomUUID().slice(0, 4).toUpperCase()}`;
      const contract = await tx.contractTreaty.create({
        data: {
          companyId: tenant.companyId,
          contractNo,
          rentType: input.rentType,
          businessType: input.businessType,
          contractType: input.contractType,
          contractNature: 'NEW_SIGN',
          storeId: housing.storeId,
          housingId: housing.id,
          roomId: input.roomId ?? null,
          templateId: input.templateId ?? null,
          signStatus: 'PENDING_SIGN',
          contractStatus: requireBeforeAudit ? 'PENDING_BEFORE_AUDIT' : 'TO_BE_SIGNED',
          beforeAuditStatus: requireBeforeAudit ? 'PENDING' : 'NOT_REQUIRED',
          afterAuditStatus: 'NOT_REQUIRED',
          propertyAddressSnapshot: `${housing.community.communityName} ${housing.doorNumber}`,
          houseCodeSnapshot: housing.houseCode,
          roomNumberSnapshot,
          counterpartyNameSnapshot: input.counterpartyName,
          counterpartyPhoneEncrypted: encryptPii(input.counterpartyPhone),
          counterpartyPhoneHash: hmacBlindIndex(input.counterpartyPhone),
          counterpartyPhoneMasked: maskPhone(input.counterpartyPhone),
          counterpartyIdType: input.counterpartyIdType,
          counterpartyIdEncrypted: input.counterpartyIdNumber ? encryptPii(input.counterpartyIdNumber) : null,
          counterpartyIdHash: input.counterpartyIdNumber ? hmacBlindIndex(input.counterpartyIdNumber) : null,
          contractStart: new Date(`${input.contractStart}T00:00:00Z`),
          contractEnd: new Date(`${input.contractEnd}T00:00:00Z`),
          rentPrice: input.rentPrice,
          depositMoney: input.depositMoney,
          paymentMethodCode: input.paymentMethodCode,
          freeRentDays: input.freeRentDays,
          salesmanMemberId: tenant.memberId,
          housekeeperMemberId: tenant.memberId,
        },
      });

      const stages =
        input.rentStages && input.rentStages.length > 0
          ? input.rentStages
          : generateContractRentStages({
              contractStart: input.contractStart,
              contractEnd: input.contractEnd,
              rentPrice: input.rentPrice,
              paymentMethodCode: input.paymentMethodCode,
              freeRentDays: input.freeRentDays,
            });

      for (const s of stages) {
        await tx.contractRentStage.create({
          data: {
            companyId: tenant.companyId,
            contractId: contract.id,
            payCount: s.payCount,
            startDate: new Date(`${s.startDate}T00:00:00Z`),
            endDate: new Date(`${s.endDate}T00:00:00Z`),
            dueDate: new Date(`${s.dueDate}T00:00:00Z`),
            freeRentDays: s.freeRentDays,
            stageAmount: s.stageAmount,
          },
        });
      }

      // Generate initial Stage-1 FinanceBill (plus deposit for tenant contract)
      const rentSubj = await tx.feeSubject.findFirst({
        where:
          input.rentType === 'TENANT_RECEIVABLE'
            ? { groupCode: '121', subjectCode: 'rent' }
            : { groupCode: '102', subjectCode: 'landlord_rent' },
      });
      const depositSubj = await tx.feeSubject.findFirst({
        where: { groupCode: '121', subjectCode: 'deposit' },
      });

      const firstStageAmount = stages[0]?.stageAmount ?? input.rentPrice;
      const includeDeposit = toDecimal(input.depositMoney).greaterThan(0) && depositSubj;
      const totalReceivable = includeDeposit
        ? addMoney(firstStageAmount, input.depositMoney)
        : firstStageAmount;

      if (rentSubj) {
        const billCode = `ZD-${Date.now().toString().slice(-8)}-${randomUUID().slice(0, 4).toUpperCase()}`;
        const tradeDir = input.rentType === 'TENANT_RECEIVABLE' ? 'RECEIVABLE' : 'PAYABLE';
        const bill = await tx.financeBill.create({
          data: {
            companyId: tenant.companyId,
            billCode,
            storeId: housing.storeId,
            housingId: housing.id,
            roomId: input.roomId ?? null,
            contractId: contract.id,
            sourceType: 'CONTRACT_CYCLE',
            tradeDirection: tradeDir,
            counterpartyType: input.rentType === 'TENANT_RECEIVABLE' ? 'TENANT' : 'LANDLORD',
            counterpartyName: input.counterpartyName,
            propertyAddressSnapshot: `${housing.community.communityName} ${housing.doorNumber}${roomNumberSnapshot ? `-${roomNumberSnapshot}` : ''}`,
            houseCodeSnapshot: housing.houseCode,
            billTerm: `1/${stages.length}期`,
            tradeDate: new Date(`${stages[0]?.dueDate ?? input.contractStart}T00:00:00Z`),
            receivableAmount: totalReceivable,
            realAmount: '0.00',
            debtAmount: totalReceivable,
            billStatus: 'PENDING',
            salesmanMemberId: tenant.memberId,
            butlerMemberId: tenant.memberId,
          },
        });

        await tx.financeBillItem.create({
          data: {
            companyId: tenant.companyId,
            billId: bill.id,
            billItemCode: `ZDMX-${randomUUID().slice(0, 8).toUpperCase()}`,
            feeSubjectId: rentSubj.id,
            level1Code: rentSubj.groupCode,
            level2Code: rentSubj.subjectCode,
            tradeDirection: tradeDir,
            itemTradeDate: new Date(`${stages[0]?.dueDate ?? input.contractStart}T00:00:00Z`),
            amount: firstStageAmount,
            costBearingParty: input.rentType === 'TENANT_RECEIVABLE' ? 'TENANT' : 'COMPANY',
          },
        });

        if (includeDeposit && depositSubj) {
          await tx.financeBillItem.create({
            data: {
              companyId: tenant.companyId,
              billId: bill.id,
              billItemCode: `ZDMX-${randomUUID().slice(0, 8).toUpperCase()}`,
              feeSubjectId: depositSubj.id,
              level1Code: depositSubj.groupCode,
              level2Code: depositSubj.subjectCode,
              tradeDirection: tradeDir,
              itemTradeDate: new Date(`${input.contractStart}T00:00:00Z`),
              amount: input.depositMoney,
              costBearingParty: input.rentType === 'TENANT_RECEIVABLE' ? 'TENANT' : 'COMPANY',
            },
          });
        }
      }

      if (requireBeforeAudit) {
        await tx.approvalInstance.create({
          data: {
            companyId: tenant.companyId,
            approvalNo: `SP-${Date.now().toString().slice(-8)}-${randomUUID().slice(0, 4).toUpperCase()}`,
            bizScene: input.rentType === 'TENANT_RECEIVABLE' ? 'TENANT_BEFORE_SIGN' : 'LANDLORD_BEFORE_SIGN',
            bizEntityType: 'ContractTreaty',
            bizEntityId: contract.id,
            requiredAuthCode: 'approval:business:decide',
            storeId: housing.storeId,
            applicantMemberId: tenant.memberId,
            auditStatus: 'PENDING',
            payloadSnapshot: {
              contractNo,
              counterpartyName: input.counterpartyName,
              rentPrice: input.rentPrice,
              depositMoney: input.depositMoney,
            },
          },
        });
      }

      await appendOutboxEvent(tx, tenant.companyId, 'ContractTreaty', contract.id, 'contract.created', {
        contractNo,
        rentType: input.rentType,
        requireBeforeAudit,
      });

      return contract.id;
    });

    return this.getContractDetail(tenant, createdId);
  }

  async signContract(
    tenant: TenantContext,
    contractId: string,
    input: { signMode: 'ELECTRONIC_CA' | 'PAPER_UPLOAD'; caChannelId?: string | null; paperFileUrls: string[] },
  ) {
    await this.prisma.withTenant(tenant.companyId, async (tx) => {
      const c = await tx.contractTreaty.findFirst({ where: { id: contractId, deletedAt: null } });
      if (!c) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Contract not found');
      }
      if (c.contractStatus !== 'TO_BE_SIGNED') {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.STATE_TRANSITION_INVALID,
          `Contract must be TO_BE_SIGNED to sign (current: ${c.contractStatus})`,
        );
      }

      if (input.signMode === 'ELECTRONIC_CA') {
        const ledger = await tx.tenantQuotaLedger.findUnique({
          where: { companyId_quotaType: { companyId: tenant.companyId, quotaType: 'ELECTRONIC_CONTRACT' } },
        });
        if (ledger && ledger.usedAmount + ledger.reservedAmount + 1 > ledger.totalPurchased) {
          throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.QUOTA_EXCEEDED, 'ELECTRONIC_CONTRACT quota exceeded');
        }
        if (ledger) {
          await tx.tenantQuotaLedger.update({
            where: { id: ledger.id },
            data: { usedAmount: { increment: 1 }, version: { increment: 1 } },
          });
        }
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
      const gatePayload = (gateConfig?.rulePayload || {}) as { tenantsAfter?: boolean; housingAfter?: boolean };
      const requireAfterAudit =
        c.rentType === 'TENANT_RECEIVABLE' ? Boolean(gatePayload.tenantsAfter) : Boolean(gatePayload.housingAfter);

      await tx.contractTreaty.update({
        where: { id: c.id },
        data: {
          signStatus: 'SIGNED',
          signedAt: new Date(),
          caChannelId: input.caChannelId ?? c.caChannelId,
          paperFilesJson: input.paperFileUrls,
          afterAuditStatus: requireAfterAudit ? 'PENDING' : 'NOT_REQUIRED',
          contractStatus: requireAfterAudit ? 'PENDING_AFTER_AUDIT' : 'ACTIVE',
          version: { increment: 1 },
        },
      });

      if (c.rentType === 'TENANT_RECEIVABLE' && c.roomId) {
        await tx.room.update({
          where: { id: c.roomId },
          data: {
            leaseState: 'LEASED',
            activeContractId: c.id,
            vacantDays: 0,
            version: { increment: 1 },
          },
        });
      }

      if (requireAfterAudit) {
        await tx.approvalInstance.create({
          data: {
            companyId: tenant.companyId,
            approvalNo: `SP-${Date.now().toString().slice(-8)}-${randomUUID().slice(0, 4).toUpperCase()}`,
            bizScene: c.rentType === 'TENANT_RECEIVABLE' ? 'TENANT_AFTER_SIGN' : 'LANDLORD_AFTER_SIGN',
            bizEntityType: 'ContractTreaty',
            bizEntityId: c.id,
            requiredAuthCode: 'approval:business:decide',
            storeId: c.storeId,
            applicantMemberId: tenant.memberId,
            auditStatus: 'PENDING',
            payloadSnapshot: {
              contractNo: c.contractNo,
              counterpartyName: c.counterpartyNameSnapshot,
              rentPrice: toMoneyStr(c.rentPrice),
            },
          },
        });
      }

      await appendOutboxEvent(tx, tenant.companyId, 'ContractTreaty', c.id, 'contract.signed', {
        signMode: input.signMode,
        roomId: c.roomId,
        requireAfterAudit,
      });
    });

    return this.getContractDetail(tenant, contractId);
  }

  async renewContract(
    tenant: TenantContext,
    contractId: string,
    input: { newContractEnd: string; newRentPrice: string; version: number },
  ) {
    const renewedId = await this.prisma.withTenant(tenant.companyId, async (tx) => {
      const parent = await tx.contractTreaty.findFirst({ where: { id: contractId, deletedAt: null } });
      if (!parent) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Source contract not found');
      }
      if (parent.version !== input.version) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.VERSION_CONFLICT, 'Contract version mismatch');
      }

      const nextStart = new Date(parent.contractEnd.getTime() + 86_400_000);
      const nextEnd = new Date(`${input.newContractEnd}T00:00:00Z`);
      if (nextEnd < nextStart) {
        throw new DomainHttpException(HttpStatus.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, 'newContractEnd must follow existing contractEnd');
      }

      // Close/flag parent as renewed and settled so partial unique index remains satisfied cleanly
      await tx.contractTreaty.update({
        where: { id: parent.id },
        data: { isRenewed: true, contractStatus: 'SETTLED_CLOSED', version: { increment: 1 } },
      });

      const renewalNo = `${parent.contractNo}-R${randomUUID().slice(0, 3).toUpperCase()}`;
      const renewed = await tx.contractTreaty.create({
        data: {
          companyId: tenant.companyId,
          contractNo: renewalNo,
          rentType: parent.rentType,
          businessType: parent.businessType,
          contractType: parent.contractType,
          contractNature: 'RENEWAL',
          storeId: parent.storeId,
          housingId: parent.housingId,
          roomId: parent.roomId,
          signStatus: 'SIGNED',
          contractStatus: 'ACTIVE',
          signedAt: new Date(),
          beforeAuditStatus: 'NOT_REQUIRED',
          afterAuditStatus: 'NOT_REQUIRED',
          propertyAddressSnapshot: parent.propertyAddressSnapshot,
          houseCodeSnapshot: parent.houseCodeSnapshot,
          roomNumberSnapshot: parent.roomNumberSnapshot,
          counterpartyNameSnapshot: parent.counterpartyNameSnapshot,
          counterpartyPhoneEncrypted: parent.counterpartyPhoneEncrypted,
          counterpartyPhoneHash: parent.counterpartyPhoneHash,
          counterpartyPhoneMasked: parent.counterpartyPhoneMasked,
          contractStart: nextStart,
          contractEnd: nextEnd,
          rentPrice: input.newRentPrice,
          depositMoney: parent.depositMoney,
          paymentMethodCode: parent.paymentMethodCode,
          renewedFromContractId: parent.id,
          salesmanMemberId: tenant.memberId,
          housekeeperMemberId: tenant.memberId,
        },
      });

      if (parent.roomId && parent.rentType === 'TENANT_RECEIVABLE') {
        await tx.room.update({
          where: { id: parent.roomId },
          data: { activeContractId: renewed.id, leaseState: 'LEASED', treatRenewal: false, version: { increment: 1 } },
        });
      }

      await appendOutboxEvent(tx, tenant.companyId, 'ContractTreaty', renewed.id, 'contract.renewed', {
        parentContractId: parent.id,
        roomId: parent.roomId,
      });

      return renewed.id;
    });

    return this.getContractDetail(tenant, renewedId);
  }

  async previewCheckout(companyId: string, contractId: string, actualCheckoutDate: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const c = await tx.contractTreaty.findFirst({ where: { id: contractId, deletedAt: null } });
      if (!c) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Contract not found');
      }

      const unpaidBills = await tx.financeBill.findMany({
        where: { contractId: c.id, deletedAt: null, billStatus: { in: ['PENDING', 'OVERDUE', 'PARTIAL'] } },
        select: { debtAmount: true },
      });
      const debtSum = unpaidBills.reduce((acc, b) => addMoney(acc, b.debtAmount), '0.00');

      const preview = calculateCheckoutPreview({
        depositMoney: toMoneyStr(c.depositMoney),
        monthlyRent: toMoneyStr(c.rentPrice),
        contractStart: c.contractStart.toISOString().slice(0, 10),
        actualCheckoutDate,
        unpaidBillDebtSum: debtSum,
      });

      return {
        contractId: c.id,
        ...preview,
      };
    });
  }

  async executeCheckout(
    tenant: TenantContext,
    contractId: string,
    input: {
      actualCheckoutDate: string;
      checkoutTypeCode: string;
      refundAccountName?: string | null;
      refundBankName?: string | null;
      refundAccountNo?: string | null;
      version: number;
    },
  ) {
    await this.prisma.withTenant(tenant.companyId, async (tx) => {
      const c = await tx.contractTreaty.findFirst({ where: { id: contractId, deletedAt: null } });
      if (!c) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Contract not found');
      }
      if (c.version !== input.version) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.VERSION_CONFLICT, 'Contract version mismatch');
      }

      const unpaidBills = await tx.financeBill.findMany({
        where: { contractId: c.id, deletedAt: null, billStatus: { in: ['PENDING', 'OVERDUE', 'PARTIAL'] } },
        select: { debtAmount: true },
      });
      const debtSum = unpaidBills.reduce((acc, b) => addMoney(acc, b.debtAmount), '0.00');
      const preview = calculateCheckoutPreview({
        depositMoney: toMoneyStr(c.depositMoney),
        monthlyRent: toMoneyStr(c.rentPrice),
        contractStart: c.contractStart.toISOString().slice(0, 10),
        actualCheckoutDate: input.actualCheckoutDate,
        unpaidBillDebtSum: debtSum,
      });

      const netDec = toDecimal(preview.netRefundOrCollect);
      if (!netDec.isZero()) {
        const direction = netDec.isPositive() ? 'PAYABLE' : 'RECEIVABLE';
        const absAmt = toMoneyStr(netDec.abs());
        const subj = await tx.feeSubject.findFirst({ where: { groupCode: '121', subjectCode: 'deposit' } });
        if (subj) {
          const bill = await tx.financeBill.create({
            data: {
              companyId: tenant.companyId,
              billCode: `ZD-TF-${Date.now().toString().slice(-7)}-${randomUUID().slice(0, 3).toUpperCase()}`,
              storeId: c.storeId,
              housingId: c.housingId,
              roomId: c.roomId,
              contractId: c.id,
              sourceType: 'CHECKOUT_SETTLEMENT',
              tradeDirection: direction,
              counterpartyType: c.rentType === 'TENANT_RECEIVABLE' ? 'TENANT' : 'LANDLORD',
              counterpartyName: c.counterpartyNameSnapshot,
              propertyAddressSnapshot: c.propertyAddressSnapshot,
              houseCodeSnapshot: c.houseCodeSnapshot,
              billTerm: '退房结算单',
              tradeDate: new Date(`${input.actualCheckoutDate}T00:00:00Z`),
              receivableAmount: absAmt,
              realAmount: '0.00',
              debtAmount: absAmt,
              billStatus: 'PENDING',
              salesmanMemberId: tenant.memberId,
            },
          });
          await tx.financeBillItem.create({
            data: {
              companyId: tenant.companyId,
              billId: bill.id,
              billItemCode: `ZDMX-TF-${randomUUID().slice(0, 6).toUpperCase()}`,
              feeSubjectId: subj.id,
              level1Code: subj.groupCode,
              level2Code: subj.subjectCode,
              tradeDirection: direction,
              itemTradeDate: new Date(`${input.actualCheckoutDate}T00:00:00Z`),
              amount: absAmt,
              costBearingParty: direction === 'PAYABLE' ? 'COMPANY' : 'TENANT',
              remark: `退房结算(${input.checkoutTypeCode})`,
            },
          });
        }
      }

      const refundSnapshot = input.refundAccountNo
        ? {
            refundAccountName: input.refundAccountName ?? c.counterpartyNameSnapshot,
            refundBankName: input.refundBankName ?? '',
            refundAccountMasked: maskBankAccount(input.refundAccountNo),
            refundAccountEncrypted: encryptPii(input.refundAccountNo),
          }
        : undefined;

      await tx.contractTreaty.update({
        where: { id: c.id },
        data: {
          contractStatus: 'SETTLED_CLOSED',
          checkoutAt: new Date(`${input.actualCheckoutDate}T00:00:00Z`),
          checkoutTypeCode: input.checkoutTypeCode,
          ...(refundSnapshot ? { refundAccountSnapshot: refundSnapshot as Prisma.InputJsonValue } : {}),
          version: { increment: 1 },
        },
      });

      if (c.rentType === 'TENANT_RECEIVABLE' && c.roomId) {
        await tx.room.update({
          where: { id: c.roomId },
          data: {
            leaseState: 'VACANT',
            activeContractId: null,
            treatCheckOut: false,
            isDirty: true,
            version: { increment: 1 },
          },
        });
      }

      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'ContractTreaty',
        entityId: c.id,
        actionCode: 'CONTRACT_CHECKOUT_EXECUTED',
        actorMemberId: tenant.memberId,
        requestId: tenant.requestId,
        afterState: preview,
      });

      await appendOutboxEvent(tx, tenant.companyId, 'ContractTreaty', c.id, 'contract.checked_out', {
        roomId: c.roomId,
        actualCheckoutDate: input.actualCheckoutDate,
        netRefundOrCollect: preview.netRefundOrCollect,
      });
    });

    return this.getContractDetail(tenant, contractId);
  }

  async listTemplates(companyId: string, filters: { businessType?: string; rentType?: string }) {
    return this.prisma.withTenant(companyId, async (tx) => {
      return tx.contractTemplate.findMany({
        where: {
          isActive: true,
          ...(filters.businessType ? { businessType: filters.businessType as Prisma.EnumBusinessTypeFilter } : {}),
          ...(filters.rentType ? { rentType: filters.rentType as Prisma.EnumRentTypeFilter } : {}),
        },
        orderBy: { createdAt: 'desc' },
      });
    });
  }

  async createTemplate(
    companyId: string,
    input: {
      templateName: string;
      businessType: 'CENTRALIZED' | 'WHOLE' | 'JOINT';
      rentType: 'TENANT_RECEIVABLE' | 'LANDLORD_PAYABLE';
      contractType: 'STANDARD_ELECTRONIC' | 'PAPER_ARCHIVE' | 'ENTRUST_MANAGED' | 'SUBLEASE_AGREEMENT' | 'ENTERPRISE_BULK';
      legalSubjectId?: string | null;
    },
  ) {
    return this.prisma.withTenant(companyId, async (tx) => {
      return tx.contractTemplate.create({
        data: {
          companyId,
          templateName: input.templateName,
          businessType: input.businessType,
          rentType: input.rentType,
          contractType: input.contractType,
          legalSubjectId: input.legalSubjectId ?? null,
        },
      });
    });
  }

  async listEnterpriseContracts(companyId: string, customerState?: string, page = 1, pageSize = 20) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const where: Prisma.EnterpriseContractWhereInput = {
        deletedAt: null,
        ...(customerState ? { customerState } : {}),
      };
      const [items, total] = await Promise.all([
        tx.enterpriseContract.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.enterpriseContract.count({ where }),
      ]);
      return {
        items: items.map((e) => ({
          id: e.id,
          contractNo: e.contractNo,
          enterpriseName: e.enterpriseName,
          bundleCount: e.bundleCount,
          rentPricePerPeriod: toMoneyStr(e.rentPricePerPeriod),
          depositMoney: toMoneyStr(e.depositMoney),
          customerState: e.customerState,
          contractStart: e.contractStart.toISOString().slice(0, 10),
          contractEnd: e.contractEnd.toISOString().slice(0, 10),
          contactName: e.contactName,
          contactPhoneMasked: e.contactPhoneMasked,
        })),
        total,
      };
    });
  }

  async createEnterpriseContract(
    tenant: TenantContext,
    input: {
      enterpriseName: string;
      bundleCount: number;
      rentPricePerPeriod: string;
      depositMoney: string;
      contractStart: string;
      contractEnd: string;
      contactName: string;
      contactPhone?: string;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const created = await tx.enterpriseContract.create({
        data: {
          companyId: tenant.companyId,
          contractNo: `HT-QY-${Date.now().toString().slice(-8)}`,
          enterpriseName: input.enterpriseName,
          bundleCount: input.bundleCount,
          rentPricePerPeriod: input.rentPricePerPeriod,
          depositMoney: input.depositMoney,
          contractStart: new Date(`${input.contractStart}T00:00:00Z`),
          contractEnd: new Date(`${input.contractEnd}T00:00:00Z`),
          contactName: input.contactName,
          contactPhoneEncrypted: input.contactPhone ? encryptPii(input.contactPhone) : null,
          contactPhoneMasked: input.contactPhone ? maskPhone(input.contactPhone) : null,
          salesmanMemberId: tenant.memberId,
        },
      });
      return {
        id: created.id,
        contractNo: created.contractNo,
        enterpriseName: created.enterpriseName,
        bundleCount: created.bundleCount,
        rentPricePerPeriod: toMoneyStr(created.rentPricePerPeriod),
        customerState: created.customerState,
      };
    });
  }

  async exchangeContract(
    tenant: TenantContext,
    contractId: string,
    input: {
      targetRoomId: string;
      exchangeDate: string;
      newRentPrice: string;
      newDepositMoney: string;
      paymentMethodCode: string;
      version: number;
    },
  ) {
    const newId = await this.prisma.withTenant(tenant.companyId, async (tx) => {
      const oldC = await tx.contractTreaty.findFirst({ where: { id: contractId, deletedAt: null } });
      if (!oldC) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Contract not found');
      }
      if (oldC.version !== input.version) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.VERSION_CONFLICT, 'Contract version mismatch');
      }
      if (oldC.rentType !== 'TENANT_RECEIVABLE' || oldC.contractStatus !== 'ACTIVE') {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.STATE_TRANSITION_INVALID,
          'Only ACTIVE tenant contract can perform room exchange',
        );
      }

      const targetRoom = await tx.room.findFirst({
        where: { id: input.targetRoomId, deletedAt: null },
        include: { housing: { include: { community: true } } },
      });
      if (!targetRoom || targetRoom.leaseState !== 'VACANT' || targetRoom.isFrozen) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.CONFLICT, 'Target room must be VACANT and not frozen');
      }

      const exDate = new Date(`${input.exchangeDate}T00:00:00Z`);
      await tx.contractTreaty.update({
        where: { id: oldC.id },
        data: {
          contractStatus: 'SETTLED_CLOSED',
          checkoutAt: exDate,
          checkoutTypeCode: 'room_exchange',
          version: { increment: 1 },
        },
      });

      if (oldC.roomId) {
        await tx.room.update({
          where: { id: oldC.roomId },
          data: {
            leaseState: 'VACANT',
            activeContractId: null,
            treatBarter: false,
            isDirty: true,
            version: { increment: 1 },
          },
        });
      }

      const newNo = `HT-HF-${Date.now().toString().slice(-7)}-${randomUUID().slice(0, 3).toUpperCase()}`;
      const newContract = await tx.contractTreaty.create({
        data: {
          companyId: tenant.companyId,
          contractNo: newNo,
          rentType: 'TENANT_RECEIVABLE',
          businessType: targetRoom.businessType,
          contractType: oldC.contractType,
          contractNature: 'ROOM_EXCHANGE',
          storeId: targetRoom.storeId,
          housingId: targetRoom.housingId,
          roomId: targetRoom.id,
          signStatus: 'SIGNED',
          signedAt: new Date(),
          contractStatus: 'ACTIVE',
          beforeAuditStatus: 'NOT_REQUIRED',
          afterAuditStatus: 'NOT_REQUIRED',
          propertyAddressSnapshot: `${targetRoom.housing.community.communityName} ${targetRoom.housing.doorNumber}`,
          houseCodeSnapshot: targetRoom.houseCode,
          roomNumberSnapshot: targetRoom.roomNumber,
          counterpartyNameSnapshot: oldC.counterpartyNameSnapshot,
          counterpartyPhoneEncrypted: oldC.counterpartyPhoneEncrypted,
          counterpartyPhoneHash: oldC.counterpartyPhoneHash,
          counterpartyPhoneMasked: oldC.counterpartyPhoneMasked,
          counterpartyIdType: oldC.counterpartyIdType,
          counterpartyIdEncrypted: oldC.counterpartyIdEncrypted,
          counterpartyIdHash: oldC.counterpartyIdHash,
          contractStart: exDate,
          contractEnd: oldC.contractEnd > exDate ? oldC.contractEnd : new Date(exDate.getTime() + 180 * 86400000),
          rentPrice: input.newRentPrice,
          depositMoney: input.newDepositMoney,
          paymentMethodCode: input.paymentMethodCode,
          salesmanMemberId: tenant.memberId,
          housekeeperMemberId: tenant.memberId,
        },
      });

      const endStr = (oldC.contractEnd > exDate ? oldC.contractEnd : new Date(exDate.getTime() + 180 * 86400000))
        .toISOString()
        .slice(0, 10);
      const stages = generateContractRentStages({
        contractStart: input.exchangeDate,
        contractEnd: endStr,
        rentPrice: input.newRentPrice,
        paymentMethodCode: input.paymentMethodCode,
        freeRentDays: 0,
      });
      for (const s of stages) {
        await tx.contractRentStage.create({
          data: {
            companyId: tenant.companyId,
            contractId: newContract.id,
            payCount: s.payCount,
            startDate: new Date(`${s.startDate}T00:00:00Z`),
            endDate: new Date(`${s.endDate}T00:00:00Z`),
            dueDate: new Date(`${s.dueDate}T00:00:00Z`),
            freeRentDays: s.freeRentDays,
            stageAmount: s.stageAmount,
          },
        });
      }

      await tx.room.update({
        where: { id: targetRoom.id },
        data: {
          leaseState: 'LEASED',
          activeContractId: newContract.id,
          treatBarter: false,
          vacantDays: 0,
          version: { increment: 1 },
        },
      });

      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'ContractTreaty',
        entityId: newContract.id,
        actionCode: 'CONTRACT_ROOM_EXCHANGED',
        actorMemberId: tenant.memberId,
        requestId: tenant.requestId,
        beforeState: { oldContractId: oldC.id, oldRoomId: oldC.roomId },
        afterState: { newContractId: newContract.id, targetRoomId: targetRoom.id },
      });

      return newContract.id;
    });

    return this.getContractDetail(tenant, newId);
  }

  async subleaseContract(
    tenant: TenantContext,
    contractId: string,
    input: {
      subleaseDate: string;
      newTenantName?: string;
      newTenantPhone?: string;
      newTenantIdNumber?: string | null;
      newRentPrice?: string;
      newDepositMoney?: string;
      markOnly: boolean;
      version: number;
    },
  ) {
    const result = await this.prisma.withTenant(tenant.companyId, async (tx) => {
      const oldC = await tx.contractTreaty.findFirst({ where: { id: contractId, deletedAt: null } });
      if (!oldC) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Contract not found');
      }
      if (oldC.version !== input.version) {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.VERSION_CONFLICT, 'Contract version mismatch');
      }

      if (input.markOnly || !input.newTenantName || !input.newTenantPhone) {
        if (oldC.roomId) {
          await tx.room.update({
            where: { id: oldC.roomId },
            data: { treatSublease: true, version: { increment: 1 } },
          });
        }
        return { mode: 'MARKED_SUBLEASE' as const, contractId: oldC.id };
      }

      const pHash = hmacBlindIndex(input.newTenantPhone);
      const idHash = input.newTenantIdNumber ? hmacBlindIndex(input.newTenantIdNumber) : null;
      const blacklisted = await tx.tenantBlacklist.findFirst({
        where: { isActive: true, OR: [{ phoneHash: pHash }, ...(idHash ? [{ idNoHash: idHash }] : [])] },
      });
      if (blacklisted) {
        throw new DomainHttpException(
          HttpStatus.CONFLICT,
          ERROR_CODES.CONFLICT,
          `承租人已被列入企业黑名单 (${blacklisted.personName})：${blacklisted.reason}`,
        );
      }

      const subDate = new Date(`${input.subleaseDate}T00:00:00Z`);
      await tx.contractTreaty.update({
        where: { id: oldC.id },
        data: {
          contractStatus: 'SETTLED_CLOSED',
          checkoutAt: subDate,
          checkoutTypeCode: 'sublease_transfer',
          version: { increment: 1 },
        },
      });

      const newC = await tx.contractTreaty.create({
        data: {
          companyId: tenant.companyId,
          contractNo: `HT-ZZR-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 3).toUpperCase()}`,
          rentType: 'TENANT_RECEIVABLE',
          businessType: oldC.businessType,
          contractType: 'SUBLEASE_AGREEMENT',
          contractNature: 'SUBLEASE',
          storeId: oldC.storeId,
          housingId: oldC.housingId,
          roomId: oldC.roomId,
          signStatus: 'SIGNED',
          signedAt: new Date(),
          contractStatus: 'ACTIVE',
          beforeAuditStatus: 'NOT_REQUIRED',
          afterAuditStatus: 'NOT_REQUIRED',
          propertyAddressSnapshot: oldC.propertyAddressSnapshot,
          houseCodeSnapshot: oldC.houseCodeSnapshot,
          roomNumberSnapshot: oldC.roomNumberSnapshot,
          counterpartyNameSnapshot: input.newTenantName,
          counterpartyPhoneEncrypted: encryptPii(input.newTenantPhone),
          counterpartyPhoneHash: pHash,
          counterpartyPhoneMasked: maskPhone(input.newTenantPhone),
          counterpartyIdType: 'ID_CARD',
          counterpartyIdEncrypted: input.newTenantIdNumber ? encryptPii(input.newTenantIdNumber) : null,
          counterpartyIdHash: idHash,
          contractStart: subDate,
          contractEnd: oldC.contractEnd > subDate ? oldC.contractEnd : new Date(subDate.getTime() + 180 * 86400000),
          rentPrice: input.newRentPrice ?? toMoneyStr(oldC.rentPrice),
          depositMoney: input.newDepositMoney ?? toMoneyStr(oldC.depositMoney),
          paymentMethodCode: oldC.paymentMethodCode,
          salesmanMemberId: tenant.memberId,
          housekeeperMemberId: tenant.memberId,
        },
      });

      if (oldC.roomId) {
        await tx.room.update({
          where: { id: oldC.roomId },
          data: {
            leaseState: 'LEASED',
            activeContractId: newC.id,
            treatSublease: false,
            version: { increment: 1 },
          },
        });
      }

      await appendOutboxEvent(tx, tenant.companyId, 'ContractTreaty', newC.id, 'contract.subleased', {
        oldContractId: oldC.id,
        roomId: oldC.roomId,
      });

      return { mode: 'TRANSFERRED' as const, contractId: newC.id };
    });

    return this.getContractDetail(tenant, result.contractId);
  }

  async listBlacklist(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const rows = await tx.tenantBlacklist.findMany({
        where: { isActive: true },
        orderBy: { createdAt: 'desc' },
      });
      return rows.map((b) => ({
        id: b.id,
        personName: b.personName,
        phoneMasked: b.phoneMasked,
        idType: b.idType,
        gender: b.gender,
        reason: b.reason,
        createdAt: b.createdAt.toISOString(),
      }));
    });
  }

  async createBlacklist(
    tenant: TenantContext,
    input: {
      personName: string;
      phone: string;
      idType: string;
      idNumber?: string | null;
      gender?: string | null;
      reason: string;
    },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const row = await tx.tenantBlacklist.create({
        data: {
          companyId: tenant.companyId,
          personName: input.personName,
          phoneEncrypted: encryptPii(input.phone),
          phoneHash: hmacBlindIndex(input.phone),
          phoneMasked: maskPhone(input.phone),
          idType: input.idType,
          idNoEncrypted: input.idNumber ? encryptPii(input.idNumber) : null,
          idNoHash: input.idNumber ? hmacBlindIndex(input.idNumber) : null,
          gender: input.gender ?? null,
          reason: input.reason,
          createdById: tenant.memberId,
          isActive: true,
        },
      });
      return {
        id: row.id,
        personName: row.personName,
        phoneMasked: row.phoneMasked,
        idType: row.idType,
        gender: row.gender,
        reason: row.reason,
        createdAt: row.createdAt.toISOString(),
      };
    });
  }

  async deleteBlacklist(companyId: string, id: string): Promise<void> {
    await this.prisma.withTenant(companyId, async (tx) => {
      await tx.tenantBlacklist.deleteMany({ where: { id } });
    });
  }

  async listLegalSubjects(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      return tx.legalContractSubject.findMany({
        where: { isActive: true },
        orderBy: { subjectName: 'asc' },
      });
    });
  }

  async listCaChannels(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      return tx.caSignatureChannel.findMany({
        include: { legalSubject: { select: { subjectName: true, legalPersonName: true } } },
        orderBy: { createdAt: 'desc' },
      });
    });
  }

  async createCaChannel(
    companyId: string,
    input: {
      legalSubjectId: string;
      providerCode: 'HUIQIANYUE' | 'BESTSIGN' | 'INTERNAL_SEAL';
      externalAccountId?: string | null;
      sealType?: string | null;
      applicableStoreIds: string[];
      noCaSignEnabled: boolean;
    },
  ) {
    return this.prisma.withTenant(companyId, async (tx) => {
      return tx.caSignatureChannel.create({
        data: {
          companyId,
          legalSubjectId: input.legalSubjectId,
          providerCode: input.providerCode,
          externalAccountId: input.externalAccountId ?? null,
          sealType: input.sealType ?? 'COMPANY_OFFICIAL_SEAL',
          enterpriseStatus: 'VERIFIED',
          applicableStoreIds: input.applicableStoreIds,
          noCaSignEnabled: input.noCaSignEnabled,
          isActive: true,
        },
      });
    });
  }
}
