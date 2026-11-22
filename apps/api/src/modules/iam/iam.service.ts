import { randomBytes } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ERROR_CODES, type VisibleRangePolicyDto } from '@mengine/contracts';
import { Prisma } from '@mengine/database';
import {
  encryptPii,
  hashPassword,
  hmacBlindIndex,
  maskPhone,
  sha256Hex,
  verifyPassword,
} from '@mengine/domain-rules';
import * as jwt from 'jsonwebtoken';
import { getJwtSecret } from '../../common/auth.guards';
import { DomainHttpException } from '../../common/http-envelope';
import { appendAuditLog, appendOutboxEvent } from '../../common/outbox.service';
import type { TenantContext } from '../../common/tenant.context';
import { TenantPrismaService } from '../../common/tenant-prisma.service';

@Injectable()
export class IamService {
  constructor(private readonly prisma: TenantPrismaService) {}

  private signAccessToken(claims: { userId: string; companyId: string; memberId: string; sessionId: string }) {
    const expiresInSeconds = 3600;
    const accessToken = jwt.sign(
      { sub: claims.userId, cid: claims.companyId, mid: claims.memberId, sid: claims.sessionId },
      getJwtSecret(),
      { expiresIn: expiresInSeconds },
    );
    return { accessToken, expiresInSeconds };
  }

  async login(input: { account: string; password: string; companyId?: string | null; terminalMode?: string }) {
    const cleanAccount = input.account.trim();
    const accountHash = hmacBlindIndex(cleanAccount);

    const user = await this.prisma.runtime.userAccount.findFirst({
      where: {
        OR: [{ username: cleanAccount }, { phoneHash: accountHash }],
      },
    });

    if (!user || !verifyPassword(input.password, user.passwordHash)) {
      throw new DomainHttpException(HttpStatus.UNAUTHORIZED, ERROR_CODES.UNAUTHORIZED, 'Invalid account or password');
    }
    if (user.status !== 'ACTIVE') {
      throw new DomainHttpException(HttpStatus.FORBIDDEN, ERROR_CODES.FORBIDDEN, 'User account is locked or disabled');
    }

    const availableCompanies = await this.prisma.listUserCompanies(user.id);
    if (availableCompanies.length === 0) {
      throw new DomainHttpException(HttpStatus.FORBIDDEN, ERROR_CODES.FORBIDDEN, 'No active company memberships');
    }

    const target = input.companyId
      ? availableCompanies.find((c) => c.company_id === input.companyId)
      : availableCompanies[0];

    if (!target) {
      throw new DomainHttpException(HttpStatus.FORBIDDEN, ERROR_CODES.FORBIDDEN, 'Requested company is not accessible');
    }

    const rawRefresh = randomBytes(48).toString('hex');
    const session = await this.prisma.runtime.refreshSession.create({
      data: {
        userId: user.id,
        currentCompanyId: target.company_id,
        tokenHash: sha256Hex(rawRefresh),
        terminalMode: input.terminalMode || 'PC',
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
      },
    });

    await this.prisma.runtime.userAccount.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date(), failedLoginAttempts: 0 },
    });

    const { accessToken, expiresInSeconds } = this.signAccessToken({
      userId: user.id,
      companyId: target.company_id,
      memberId: target.member_id,
      sessionId: session.id,
    });

    return {
      tokens: {
        accessToken,
        refreshToken: rawRefresh,
        expiresInSeconds,
        activeCompanyId: target.company_id,
      },
      availableCompanies: availableCompanies.map((c) => ({
        companyId: c.company_id,
        companyCode: c.company_code,
        companyName: c.company_name,
        memberId: c.member_id,
      })),
    };
  }

  async switchCompany(tenant: TenantContext, targetCompanyId: string) {
    const companies = await this.prisma.listUserCompanies(tenant.userId);
    const target = companies.find((c) => c.company_id === targetCompanyId);
    if (!target) {
      throw new DomainHttpException(
        HttpStatus.FORBIDDEN,
        ERROR_CODES.FORBIDDEN,
        'User does not hold an active membership in target company',
      );
    }

    const nextRefresh = randomBytes(48).toString('hex');
    await this.prisma.runtime.refreshSession.update({
      where: { id: tenant.sessionId },
      data: {
        currentCompanyId: target.company_id,
        tokenHash: sha256Hex(nextRefresh),
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
      },
    });

    const { accessToken, expiresInSeconds } = this.signAccessToken({
      userId: tenant.userId,
      companyId: target.company_id,
      memberId: target.member_id,
      sessionId: tenant.sessionId,
    });

    return {
      accessToken,
      refreshToken: nextRefresh,
      expiresInSeconds,
      activeCompanyId: target.company_id,
    };
  }

  async refreshTokens(refreshToken: string) {
    const hash = sha256Hex(refreshToken);
    const session = await this.prisma.runtime.refreshSession.findUnique({
      where: { tokenHash: hash },
    });
    if (!session || session.revokedAt !== null || session.expiresAt < new Date() || !session.currentCompanyId) {
      throw new DomainHttpException(HttpStatus.UNAUTHORIZED, ERROR_CODES.UNAUTHORIZED, 'Invalid or expired refresh token');
    }

    const companies = await this.prisma.listUserCompanies(session.userId);
    const target = companies.find((c) => c.company_id === session.currentCompanyId);
    if (!target) {
      throw new DomainHttpException(HttpStatus.UNAUTHORIZED, ERROR_CODES.UNAUTHORIZED, 'Membership is no longer active');
    }

    const nextRefresh = randomBytes(48).toString('hex');
    await this.prisma.runtime.refreshSession.update({
      where: { id: session.id },
      data: {
        tokenHash: sha256Hex(nextRefresh),
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
      },
    });

    const { accessToken, expiresInSeconds } = this.signAccessToken({
      userId: session.userId,
      companyId: target.company_id,
      memberId: target.member_id,
      sessionId: session.id,
    });

    return {
      accessToken,
      refreshToken: nextRefresh,
      expiresInSeconds,
      activeCompanyId: target.company_id,
    };
  }

  async logout(sessionId: string): Promise<void> {
    await this.prisma.runtime.refreshSession.update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
    });
  }

  async getSessionProfile(tenant: TenantContext) {
    const availableCompanies = await this.prisma.listUserCompanies(tenant.userId);
    return {
      userId: tenant.userId,
      memberId: tenant.memberId,
      companyId: tenant.companyId,
      displayName: tenant.displayName,
      phoneMasked: tenant.phoneMasked,
      storeId: tenant.storeId,
      groupId: tenant.groupId,
      positionId: tenant.positionId,
      isSuperManager: tenant.isSuperManager,
      dataRange: tenant.dataRange,
      authCodes: tenant.authCodes,
      fieldMaskingConfig: tenant.fieldMaskingConfig,
      visibleRangePolicy: tenant.visibleRangePolicy,
      availableCompanies: availableCompanies.map((c) => ({
        companyId: c.company_id,
        companyCode: c.company_code,
        companyName: c.company_name,
        memberId: c.member_id,
      })),
    };
  }

  async listQuotas(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const items = await tx.tenantQuotaLedger.findMany({ orderBy: { quotaType: 'asc' } });
      return items.map((q) => ({
        id: q.id,
        quotaType: q.quotaType,
        totalPurchased: q.totalPurchased,
        usedAmount: q.usedAmount,
        reservedAmount: q.reservedAmount,
        expiresAt: q.expiresAt ? q.expiresAt.toISOString() : null,
      }));
    });
  }

  async listFeatureFlags(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const flags = await tx.companyFeatureFlag.findMany({ orderBy: { flagKey: 'asc' } });
      return flags.map((f) => ({
        flagKey: f.flagKey,
        flagValue: f.flagValue,
        valueType: f.valueType,
      }));
    });
  }

  async listCities(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      return tx.companyCity.findMany({
        orderBy: { sortOrder: 'asc' },
        select: { id: true, cityCode: true, cityName: true },
      });
    });
  }

  async listStores(companyId: string, cityId?: string, page = 1, pageSize = 20) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const where = { deletedAt: null, ...(cityId ? { cityId } : {}) };
      const [stores, total] = await Promise.all([
        tx.storeFront.findMany({
          where,
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: {
            city: { select: { cityName: true } },
            _count: { select: { members: true, rooms: true } },
          },
        }),
        tx.storeFront.count({ where }),
      ]);

      const vacantCounts = await tx.room.groupBy({
        by: ['storeId'],
        where: { deletedAt: null, leaseState: 'VACANT' },
        _count: { _all: true },
      });
      const vacantMap = new Map(vacantCounts.map((v) => [v.storeId, v._count._all]));

      return {
        items: stores.map((s) => ({
          id: s.id,
          cityId: s.cityId,
          cityName: s.city.cityName,
          storeCode: s.storeCode,
          storeName: s.storeName,
          isHeadquarters: s.isHeadquarters,
          staffCount: s._count.members,
          totalRooms: s._count.rooms,
          vacantRooms: vacantMap.get(s.id) ?? 0,
        })),
        total,
      };
    });
  }

  async createStore(
    tenant: TenantContext,
    input: { cityId: string; storeCode: string; storeName: string; isHeadquarters: boolean },
  ) {
    return this.prisma.withTenant(tenant.companyId, async (tx) => {
      const created = await tx.storeFront.create({
        data: {
          companyId: tenant.companyId,
          cityId: input.cityId,
          storeCode: input.storeCode,
          storeName: input.storeName,
          isHeadquarters: input.isHeadquarters,
        },
      });
      return {
        id: created.id,
        cityId: created.cityId,
        storeCode: created.storeCode,
        storeName: created.storeName,
        isHeadquarters: created.isHeadquarters,
        staffCount: 0,
        totalRooms: 0,
        vacantRooms: 0,
      };
    });
  }

  async listGroups(companyId: string, storeId?: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const groups = await tx.storeGroup.findMany({
        where: { deletedAt: null, ...(storeId ? { storeId } : {}) },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
      return groups.map((g) => ({
        id: g.id,
        storeId: g.storeId,
        parentGroupId: g.parentGroupId,
        groupName: g.groupName,
      }));
    });
  }

  async createGroup(
    companyId: string,
    input: { storeId: string; parentGroupId?: string | null; groupName: string },
  ) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const g = await tx.storeGroup.create({
        data: {
          companyId,
          storeId: input.storeId,
          parentGroupId: input.parentGroupId ?? null,
          groupName: input.groupName,
        },
      });
      return {
        id: g.id,
        storeId: g.storeId,
        parentGroupId: g.parentGroupId,
        groupName: g.groupName,
      };
    });
  }

  async getOrganizationTree(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const [cities, stores, groups, members] = await Promise.all([
        tx.companyCity.findMany({ orderBy: { sortOrder: 'asc' } }),
        tx.storeFront.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: 'asc' } }),
        tx.storeGroup.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: 'asc' } }),
        tx.companyMember.findMany({
          where: { employmentStatus: { in: ['PROBATION', 'ACTIVE'] } },
          include: { position: { select: { roleName: true } } },
          orderBy: { userNumber: 'asc' },
        }),
      ]);

      return cities.map((city) => ({
        nodeType: 'CITY' as const,
        id: city.id,
        label: city.cityName,
        children: stores
          .filter((s) => s.cityId === city.id)
          .map((store) => {
            const storeGroups = groups.filter((g) => g.storeId === store.id);
            const ungroupedMembers = members
              .filter((m) => m.storeId === store.id && !m.groupId)
              .map((m) => ({
                nodeType: 'MEMBER' as const,
                id: m.id,
                label: `${m.displayName} (${m.position.roleName})`,
                children: [],
              }));
            const groupNodes = storeGroups.map((g) => ({
              nodeType: 'GROUP' as const,
              id: g.id,
              label: g.groupName,
              children: members
                .filter((m) => m.groupId === g.id)
                .map((m) => ({
                  nodeType: 'MEMBER' as const,
                  id: m.id,
                  label: `${m.displayName} (${m.position.roleName})`,
                  children: [],
                })),
            }));
            return {
              nodeType: 'STORE' as const,
              id: store.id,
              label: store.storeName,
              children: [...groupNodes, ...ungroupedMembers],
            };
          }),
      }));
    });
  }

  async listMembers(
    companyId: string,
    filters: { storeId?: string; employmentStatus?: string },
    page = 1,
    pageSize = 20,
  ) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const where: Prisma.CompanyMemberWhereInput = {
        ...(filters.storeId ? { storeId: filters.storeId } : {}),
        ...(filters.employmentStatus ? { employmentStatus: filters.employmentStatus as Prisma.EnumEmploymentStatusFilter } : {}),
      };
      const [items, total] = await Promise.all([
        tx.companyMember.findMany({
          where,
          include: {
            store: { select: { storeName: true } },
            group: { select: { groupName: true } },
            position: { select: { roleName: true } },
          },
          orderBy: { userNumber: 'asc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.companyMember.count({ where }),
      ]);

      return {
        items: items.map((m) => ({
          id: m.id,
          userId: m.userId,
          storeId: m.storeId,
          storeName: m.store.storeName,
          groupId: m.groupId,
          groupName: m.group?.groupName ?? null,
          positionId: m.positionId,
          positionName: m.position.roleName,
          userNumber: m.userNumber,
          displayName: m.displayName,
          employmentStatus: m.employmentStatus,
        })),
        total,
      };
    });
  }

  async onboardMember(
    companyId: string,
    input: {
      phone: string;
      realName: string;
      storeId: string;
      groupId?: string | null;
      positionId: string;
      userNumber: string;
    },
  ) {
    const cleanPhone = input.phone.trim();
    const phoneHash = hmacBlindIndex(cleanPhone);

    let user = await this.prisma.runtime.userAccount.findUnique({ where: { phoneHash } });
    if (!user) {
      user = await this.prisma.runtime.userAccount.create({
        data: {
          username: `u_${cleanPhone}`,
          phoneEncrypted: encryptPii(cleanPhone),
          phoneHash,
          phoneMasked: maskPhone(cleanPhone),
          passwordHash: hashPassword('DemoPass123!'),
          realName: input.realName,
          status: 'ACTIVE',
        },
      });
    }

    return this.prisma.withTenant(companyId, async (tx) => {
      const member = await tx.companyMember.create({
        data: {
          companyId,
          userId: user.id,
          storeId: input.storeId,
          groupId: input.groupId ?? null,
          positionId: input.positionId,
          userNumber: input.userNumber,
          displayName: input.realName,
          employmentStatus: 'ACTIVE',
        },
      });
      return {
        id: member.id,
        userId: member.userId,
        storeId: member.storeId,
        groupId: member.groupId,
        positionId: member.positionId,
        userNumber: member.userNumber,
        displayName: member.displayName,
        employmentStatus: member.employmentStatus,
      };
    });
  }

  async updateMemberAssignment(
    companyId: string,
    memberId: string,
    input: {
      storeId?: string;
      groupId?: string | null;
      positionId?: string;
      employmentStatus?: 'PROBATION' | 'ACTIVE' | 'RESIGNED' | 'TRANSFERRED';
    },
  ) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const existing = await tx.companyMember.findUnique({ where: { id: memberId } });
      if (!existing) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Company member not found');
      }
      const updated = await tx.companyMember.update({
        where: { id: memberId },
        data: {
          ...(input.storeId !== undefined ? { storeId: input.storeId } : {}),
          ...(input.groupId !== undefined ? { groupId: input.groupId } : {}),
          ...(input.positionId !== undefined ? { positionId: input.positionId } : {}),
          ...(input.employmentStatus !== undefined ? { employmentStatus: input.employmentStatus } : {}),
        },
        include: {
          store: { select: { storeName: true } },
          position: { select: { roleName: true } },
        },
      });
      return {
        id: updated.id,
        storeId: updated.storeId,
        storeName: updated.store.storeName,
        positionId: updated.positionId,
        positionName: updated.position.roleName,
        employmentStatus: updated.employmentStatus,
      };
    });
  }

  async resignAndTransfer(
    tenant: TenantContext,
    memberId: string,
    input: { successorMemberId: string; leaveDate: string; leaveReason?: string | null },
  ) {
    if (memberId === input.successorMemberId) {
      throw new DomainHttpException(
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
        'Successor member must differ from resigning member',
      );
    }

    const result = await this.prisma.withTenant(tenant.companyId, async (tx) => {
      const target = await tx.companyMember.findUnique({ where: { id: memberId } });
      const successor = await tx.companyMember.findUnique({ where: { id: input.successorMemberId } });
      if (!target || !successor) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Target or successor member not found');
      }
      if (successor.employmentStatus === 'RESIGNED') {
        throw new DomainHttpException(HttpStatus.CONFLICT, ERROR_CODES.CONFLICT, 'Successor member is already resigned');
      }

      const [hSales, hButler, rSales, rButler, cSales, cKeeper, woAssign, woDisp] = await Promise.all([
        tx.housing.updateMany({ where: { salesmanMemberId: memberId }, data: { salesmanMemberId: successor.id } }),
        tx.housing.updateMany({ where: { butlerMemberId: memberId }, data: { butlerMemberId: successor.id } }),
        tx.room.updateMany({ where: { salesmanMemberId: memberId }, data: { salesmanMemberId: successor.id } }),
        tx.room.updateMany({ where: { butlerMemberId: memberId }, data: { butlerMemberId: successor.id } }),
        tx.contractTreaty.updateMany({
          where: { salesmanMemberId: memberId, contractStatus: { not: 'SETTLED_CLOSED' } },
          data: { salesmanMemberId: successor.id },
        }),
        tx.contractTreaty.updateMany({
          where: { housekeeperMemberId: memberId, contractStatus: { not: 'SETTLED_CLOSED' } },
          data: { housekeeperMemberId: successor.id },
        }),
        tx.repairWorkOrder.updateMany({
          where: { assigneeMemberId: memberId, orderStatus: { not: 'CLOSED_ARCHIVED' } },
          data: { assigneeMemberId: successor.id },
        }),
        tx.repairWorkOrder.updateMany({
          where: { dispatcherMemberId: memberId, orderStatus: { not: 'CLOSED_ARCHIVED' } },
          data: { dispatcherMemberId: successor.id },
        }),
      ]);

      await tx.companyMember.update({
        where: { id: memberId },
        data: {
          employmentStatus: 'RESIGNED',
          leaveDate: new Date(`${input.leaveDate}T00:00:00Z`),
          leaveReason: input.leaveReason ?? null,
        },
      });

      const summary = {
        transferredHousings: hSales.count + hButler.count,
        transferredRooms: rSales.count + rButler.count,
        transferredContracts: cSales.count + cKeeper.count,
        transferredWorkOrders: woAssign.count + woDisp.count,
      };

      await appendAuditLog(tx, {
        companyId: tenant.companyId,
        entityType: 'CompanyMember',
        entityId: memberId,
        actionCode: 'MEMBER_RESIGN_ASSET_TRANSFER',
        actorMemberId: tenant.memberId,
        requestId: tenant.requestId,
        afterState: { successorMemberId: successor.id, ...summary },
      });

      await appendOutboxEvent(tx, tenant.companyId, 'CompanyMember', memberId, 'member.resigned_transferred', {
        memberId,
        successorMemberId: successor.id,
        ...summary,
      });

      return { targetUserId: target.userId, summary };
    });

    // Revoke active refresh sessions bound to this company for the resigned user
    await this.prisma.runtime.refreshSession.updateMany({
      where: { userId: result.targetUserId, currentCompanyId: tenant.companyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    return result.summary;
  }

  async listPositions(companyId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const roles = await tx.positionRole.findMany({
        where: { deletedAt: null },
        include: { _count: { select: { members: true } } },
        orderBy: { createdAt: 'asc' },
      });
      return roles.map((r) => ({
        id: r.id,
        roleCode: r.roleCode,
        roleName: r.roleName,
        isSuperManager: r.isSuperManager,
        dataRange: r.dataRange,
        memberCount: r._count.members,
      }));
    });
  }

  async getPositionDetail(companyId: string, positionId: string) {
    return this.prisma.withTenant(companyId, async (tx) => {
      const role = await tx.positionRole.findFirst({
        where: { id: positionId, deletedAt: null },
        include: {
          permissions: { select: { authCode: true } },
          visibleRangePolicy: true,
          _count: { select: { members: true } },
        },
      });
      if (!role) {
        throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'PositionRole not found');
      }
      const vr = role.visibleRangePolicy;
      return {
        id: role.id,
        roleCode: role.roleCode,
        roleName: role.roleName,
        isSuperManager: role.isSuperManager,
        dataRange: role.dataRange,
        memberCount: role._count.members,
        authCodes: role.permissions.map((p) => p.authCode),
        fieldMaskingConfig: role.fieldMaskingConfig as Record<string, boolean>,
        visibleRangePolicy: vr
          ? {
              viewRefineDataMode: vr.viewRefineDataMode as 1 | 2 | 3,
              canSeeStoreGroupIds: (vr.canSeeStoreGroupIds as string[]) || [],
              canSeeOtherDepositStatus: vr.canSeeOtherDepositStatus,
              canSeeOtherTreatCheckOut: vr.canSeeOtherTreatCheckOut,
              canSeeOtherTreatBarter: vr.canSeeOtherTreatBarter,
              canSeeOtherTreatSublease: vr.canSeeOtherTreatSublease,
              canSeeRoomIsFreeze: vr.canSeeRoomIsFreeze,
              otherStoreGroupIds: (vr.otherStoreGroupIds as string[]) || [],
              otherStoreNotRented: vr.otherStoreNotRented,
              otherStoreOneselfDepositStatus: vr.otherStoreOneselfDepositStatus,
              otherStoreOneselfAlreadyRented: vr.otherStoreOneselfAlreadyRented,
              otherStoreOneselfAlreadyRecv: vr.otherStoreOneselfAlreadyRecv,
              otherStoreOtherTreatCheckOut: vr.otherStoreOtherTreatCheckOut,
              otherStoreOtherTreatBarter: vr.otherStoreOtherTreatBarter,
              otherStoreOtherTreatSublease: vr.otherStoreOtherTreatSublease,
              otherStoreRoomIsFreeze: vr.otherStoreRoomIsFreeze,
            }
          : null,
      };
    });
  }

  async upsertPosition(
    tenant: TenantContext,
    positionId: string | null,
    input: {
      roleCode: string;
      roleName: string;
      dataRange: 'SELF' | 'GROUP' | 'STORE' | 'CITY' | 'COMPANY';
      authCodes: string[];
      fieldMaskingConfig: Record<string, boolean>;
      visibleRangePolicy: VisibleRangePolicyDto;
    },
  ) {
    const catalog = await this.prisma.runtime.platformPermissionCatalog.findMany({
      where: { authCode: { in: input.authCodes } },
    });

    const savedId = await this.prisma.withTenant(tenant.companyId, async (tx) => {
      let roleId = positionId;
      if (!roleId) {
        const created = await tx.positionRole.create({
          data: {
            companyId: tenant.companyId,
            roleCode: input.roleCode,
            roleName: input.roleName,
            dataRange: input.dataRange,
            fieldMaskingConfig: input.fieldMaskingConfig as Prisma.InputJsonValue,
          },
        });
        roleId = created.id;
      } else {
        const existing = await tx.positionRole.findFirst({ where: { id: roleId, deletedAt: null } });
        if (!existing) {
          throw new DomainHttpException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'PositionRole not found');
        }
        await tx.positionRole.update({
          where: { id: roleId },
          data: {
            roleCode: input.roleCode,
            roleName: input.roleName,
            dataRange: input.dataRange,
            fieldMaskingConfig: input.fieldMaskingConfig as Prisma.InputJsonValue,
          },
        });
        await tx.positionPermission.deleteMany({ where: { positionId: roleId } });
      }

      if (catalog.length > 0) {
        await tx.positionPermission.createMany({
          data: catalog.map((c) => ({
            companyId: tenant.companyId,
            positionId: roleId!,
            permissionId: c.id,
            authCode: c.authCode,
            grantedByMemberId: tenant.memberId,
          })),
        });
      }

      const p = input.visibleRangePolicy;
      await tx.visibleRangePolicy.upsert({
        where: { positionId: roleId! },
        create: {
          companyId: tenant.companyId,
          positionId: roleId!,
          viewRefineDataMode: p.viewRefineDataMode,
          canSeeStoreGroupIds: p.canSeeStoreGroupIds as Prisma.InputJsonValue,
          canSeeOtherDepositStatus: p.canSeeOtherDepositStatus,
          canSeeOtherTreatCheckOut: p.canSeeOtherTreatCheckOut,
          canSeeOtherTreatBarter: p.canSeeOtherTreatBarter,
          canSeeOtherTreatSublease: p.canSeeOtherTreatSublease,
          canSeeRoomIsFreeze: p.canSeeRoomIsFreeze,
          otherStoreGroupIds: p.otherStoreGroupIds as Prisma.InputJsonValue,
          otherStoreNotRented: p.otherStoreNotRented,
          otherStoreOneselfDepositStatus: p.otherStoreOneselfDepositStatus,
          otherStoreOneselfAlreadyRented: p.otherStoreOneselfAlreadyRented,
          otherStoreOneselfAlreadyRecv: p.otherStoreOneselfAlreadyRecv,
          otherStoreOtherTreatCheckOut: p.otherStoreOtherTreatCheckOut,
          otherStoreOtherTreatBarter: p.otherStoreOtherTreatBarter,
          otherStoreOtherTreatSublease: p.otherStoreOtherTreatSublease,
          otherStoreRoomIsFreeze: p.otherStoreRoomIsFreeze,
        },
        update: {
          viewRefineDataMode: p.viewRefineDataMode,
          canSeeStoreGroupIds: p.canSeeStoreGroupIds as Prisma.InputJsonValue,
          canSeeOtherDepositStatus: p.canSeeOtherDepositStatus,
          canSeeOtherTreatCheckOut: p.canSeeOtherTreatCheckOut,
          canSeeOtherTreatBarter: p.canSeeOtherTreatBarter,
          canSeeOtherTreatSublease: p.canSeeOtherTreatSublease,
          canSeeRoomIsFreeze: p.canSeeRoomIsFreeze,
          otherStoreGroupIds: p.otherStoreGroupIds as Prisma.InputJsonValue,
          otherStoreNotRented: p.otherStoreNotRented,
          otherStoreOneselfDepositStatus: p.otherStoreOneselfDepositStatus,
          otherStoreOneselfAlreadyRented: p.otherStoreOneselfAlreadyRented,
          otherStoreOneselfAlreadyRecv: p.otherStoreOneselfAlreadyRecv,
          otherStoreOtherTreatCheckOut: p.otherStoreOtherTreatCheckOut,
          otherStoreOtherTreatBarter: p.otherStoreOtherTreatBarter,
          otherStoreOtherTreatSublease: p.otherStoreOtherTreatSublease,
          otherStoreRoomIsFreeze: p.otherStoreRoomIsFreeze,
        },
      });

      return roleId!;
    });

    return this.getPositionDetail(tenant.companyId, savedId);
  }

  async getPermissionCatalog() {
    const all = await this.prisma.runtime.platformPermissionCatalog.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }],
    });

    const modules = all.filter((n) => n.operType === 'MODULE');
    return modules.map((mod) => ({
      authCode: mod.authCode,
      name: mod.name,
      moduleCode: mod.moduleCode,
      operType: mod.operType,
      children: all
        .filter((n) => n.operType !== 'MODULE' && n.moduleCode === mod.moduleCode)
        .map((c) => ({
          authCode: c.authCode,
          name: c.name,
          moduleCode: c.moduleCode,
          operType: c.operType,
          children: [],
        })),
    }));
  }
}
