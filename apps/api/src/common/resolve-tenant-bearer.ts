import { HttpStatus } from '@nestjs/common';
import { ERROR_CODES, type VisibleRangePolicyDto } from '@mengine/contracts';
import * as jwt from 'jsonwebtoken';
import { DomainHttpException } from './http-envelope';
import type { TenantContext } from './tenant.context';
import {
  type AccessJwtPayload,
  DEFAULT_VISIBLE_RANGE,
  extractActiveVisibleStoreGroups,
  getJwtSecret,
  isOwnStoreGroupActive,
} from './auth.guards';
import { buildWorkContextOptions } from './work-context';
import { TenantPrismaService } from './tenant-prisma.service';

export async function resolveTenantFromBearer(
  prisma: TenantPrismaService,
  authorizationHeader: string | undefined,
  requestId: string,
): Promise<TenantContext | null> {
  if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authorizationHeader.slice(7).trim();
  let payload: AccessJwtPayload;
  try {
    payload = jwt.verify(token, getJwtSecret()) as AccessJwtPayload;
  } catch {
    throw new DomainHttpException(HttpStatus.UNAUTHORIZED, ERROR_CODES.UNAUTHORIZED, 'Invalid or expired access token');
  }
  if (!payload.sub || !payload.cid || !payload.mid || !payload.sid) {
    throw new DomainHttpException(HttpStatus.UNAUTHORIZED, ERROR_CODES.UNAUTHORIZED, 'Malformed JWT claims');
  }

  const session = await prisma.runtime.refreshSession.findUnique({
    where: { id: payload.sid },
    include: { user: { select: { phoneMasked: true, status: true } } },
  });
  if (
    !session ||
    session.revokedAt !== null ||
    session.expiresAt < new Date() ||
    session.userId !== payload.sub ||
    session.currentCompanyId !== payload.cid ||
    session.user.status !== 'ACTIVE'
  ) {
    throw new DomainHttpException(HttpStatus.UNAUTHORIZED, ERROR_CODES.UNAUTHORIZED, 'Session revoked or company context changed');
  }

  const tenantCtx = await prisma.withTenant(payload.cid, async (tx) => {
    const member = await tx.companyMember.findFirst({
      where: {
        id: payload.mid,
        userId: payload.sub,
        isDisabled: false,
        employmentStatus: { in: ['PROBATION', 'ACTIVE'] },
      },
      include: {
        store: true,
        position: {
          include: {
            permissions: { select: { authCode: true } },
            visibleRangePolicy: true,
          },
        },
      },
    });
    if (!member) return null;

    const stores = await tx.storeFront.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        cityId: true,
        storeName: true,
        city: { select: { cityName: true } },
        groups: { where: { deletedAt: null }, select: { id: true } },
      },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });

    const vr = member.position.visibleRangePolicy;
    const visibleRangePolicy: VisibleRangePolicyDto = vr
      ? {
          viewRefineDataMode: (vr.viewRefineDataMode as 1 | 2 | 3) || 1,
          primaryScopeMode: (vr.primaryScopeMode as 'ALL' | 'SELF_RELATED') || 'ALL',
          canSeeCityIds: Array.isArray(vr.canSeeCityIds) ? (vr.canSeeCityIds as string[]) : [],
          canSeeStoreIds: Array.isArray(vr.canSeeStoreIds) ? (vr.canSeeStoreIds as string[]) : [],
          canSeeStoreGroupIds: Array.isArray(vr.canSeeStoreGroupIds) ? (vr.canSeeStoreGroupIds as string[]) : [],
          canSeeOtherDepositStatus: vr.canSeeOtherDepositStatus,
          canSeeOtherTreatCheckOut: vr.canSeeOtherTreatCheckOut,
          canSeeOtherTreatBarter: vr.canSeeOtherTreatBarter,
          canSeeOtherTreatSublease: vr.canSeeOtherTreatSublease,
          canSeeRoomIsFreeze: vr.canSeeRoomIsFreeze,
          otherStoreCityIds: Array.isArray(vr.otherStoreCityIds) ? (vr.otherStoreCityIds as string[]) : [],
          otherStoreIds: Array.isArray(vr.otherStoreIds) ? (vr.otherStoreIds as string[]) : [],
          otherStoreGroupIds: Array.isArray(vr.otherStoreGroupIds) ? (vr.otherStoreGroupIds as string[]) : [],
          otherStoreNotRented: vr.otherStoreNotRented,
          otherStoreOneselfDepositStatus: vr.otherStoreOneselfDepositStatus,
          otherStoreOneselfAlreadyRented: vr.otherStoreOneselfAlreadyRented,
          otherStoreOneselfAlreadyRecv: vr.otherStoreOneselfAlreadyRecv,
          otherStoreOtherTreatCheckOut: vr.otherStoreOtherTreatCheckOut,
          otherStoreOtherTreatBarter: vr.otherStoreOtherTreatBarter,
          otherStoreOtherTreatSublease: vr.otherStoreOtherTreatSublease,
          otherStoreRoomIsFreeze: vr.otherStoreRoomIsFreeze,
        }
      : DEFAULT_VISIBLE_RANGE;

    const { options: workContextOptions, primaryVisibleStoreIds } = buildWorkContextOptions(
      {
        storeId: member.storeId,
        cityId: member.store.cityId,
        dataRange: member.position.dataRange,
        isSuperManager: member.position.isSuperManager,
        visibleRangePolicy,
      },
      stores.map(({ city, ...store }) => ({ ...store, cityName: city.cityName })),
      session,
    );

    return {
      workContextOptions,
      primaryVisibleStoreIds,
      visibleStoreGroups: extractActiveVisibleStoreGroups(stores, visibleRangePolicy.canSeeStoreGroupIds),
      ownStoreGroupActive: isOwnStoreGroupActive(stores, member.storeId, member.groupId),
      userId: payload.sub,
      memberId: member.id,
      companyId: payload.cid,
      sessionId: payload.sid,
      storeId: member.storeId,
      groupId: member.groupId,
      cityId: member.store.cityId,
      cityStoreIds: stores.filter((s) => s.cityId === member.store.cityId).map((s) => s.id),
      positionId: member.positionId,
      isSuperManager: member.position.isSuperManager,
      dataRange: member.position.dataRange,
      visibleRangePolicy,
      fieldMaskingConfig:
        typeof member.position.fieldMaskingConfig === 'object' && member.position.fieldMaskingConfig !== null
          ? (member.position.fieldMaskingConfig as Record<string, boolean>)
          : {},
      authCodes: member.position.permissions.map((p) => p.authCode),
      displayName: member.displayName,
      phoneMasked: session.user.phoneMasked,
      requestId,
    } satisfies TenantContext;
  });

  if (!tenantCtx) {
    throw new DomainHttpException(HttpStatus.UNAUTHORIZED, ERROR_CODES.UNAUTHORIZED, 'Active company membership not found');
  }
  return tenantCtx;
}

export async function resolveTenantForMediaMember(
  prisma: TenantPrismaService,
  companyId: string,
  memberId: string,
  requestId: string,
): Promise<TenantContext> {
  const tenantCtx = await prisma.withTenant(companyId, async (tx) => {
    const member = await tx.companyMember.findFirst({
      where: {
        id: memberId,
        companyId,
        isDisabled: false,
        employmentStatus: { in: ['PROBATION', 'ACTIVE'] },
      },
      include: {
        store: true,
        position: {
          include: {
            permissions: { select: { authCode: true } },
            visibleRangePolicy: true,
          },
        },
      },
    });
    if (!member) return null;

    const stores = await tx.storeFront.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        cityId: true,
        storeName: true,
        city: { select: { cityName: true } },
        groups: { where: { deletedAt: null }, select: { id: true } },
      },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });

    const vr = member.position.visibleRangePolicy;
    const visibleRangePolicy: VisibleRangePolicyDto = vr
      ? {
          viewRefineDataMode: (vr.viewRefineDataMode as 1 | 2 | 3) || 1,
          primaryScopeMode: (vr.primaryScopeMode as 'ALL' | 'SELF_RELATED') || 'ALL',
          canSeeCityIds: Array.isArray(vr.canSeeCityIds) ? (vr.canSeeCityIds as string[]) : [],
          canSeeStoreIds: Array.isArray(vr.canSeeStoreIds) ? (vr.canSeeStoreIds as string[]) : [],
          canSeeStoreGroupIds: Array.isArray(vr.canSeeStoreGroupIds) ? (vr.canSeeStoreGroupIds as string[]) : [],
          canSeeOtherDepositStatus: vr.canSeeOtherDepositStatus,
          canSeeOtherTreatCheckOut: vr.canSeeOtherTreatCheckOut,
          canSeeOtherTreatBarter: vr.canSeeOtherTreatBarter,
          canSeeOtherTreatSublease: vr.canSeeOtherTreatSublease,
          canSeeRoomIsFreeze: vr.canSeeRoomIsFreeze,
          otherStoreCityIds: Array.isArray(vr.otherStoreCityIds) ? (vr.otherStoreCityIds as string[]) : [],
          otherStoreIds: Array.isArray(vr.otherStoreIds) ? (vr.otherStoreIds as string[]) : [],
          otherStoreGroupIds: Array.isArray(vr.otherStoreGroupIds) ? (vr.otherStoreGroupIds as string[]) : [],
          otherStoreNotRented: vr.otherStoreNotRented,
          otherStoreOneselfDepositStatus: vr.otherStoreOneselfDepositStatus,
          otherStoreOneselfAlreadyRented: vr.otherStoreOneselfAlreadyRented,
          otherStoreOneselfAlreadyRecv: vr.otherStoreOneselfAlreadyRecv,
          otherStoreOtherTreatCheckOut: vr.otherStoreOtherTreatCheckOut,
          otherStoreOtherTreatBarter: vr.otherStoreOtherTreatBarter,
          otherStoreOtherTreatSublease: vr.otherStoreOtherTreatSublease,
          otherStoreRoomIsFreeze: vr.otherStoreRoomIsFreeze,
        }
      : DEFAULT_VISIBLE_RANGE;

    const liveSession = await prisma.runtime.refreshSession.findFirst({
      where: {
        userId: member.userId,
        currentCompanyId: companyId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    const { options: workContextOptions, primaryVisibleStoreIds } = buildWorkContextOptions(
      {
        storeId: member.storeId,
        cityId: member.store.cityId,
        dataRange: member.position.dataRange,
        isSuperManager: member.position.isSuperManager,
        visibleRangePolicy,
      },
      stores.map(({ city, ...store }) => ({ ...store, cityName: city.cityName })),
      liveSession
        ? {
            workScopeMode: liveSession.workScopeMode ?? 'STORE',
            currentWorkCityId: liveSession.currentWorkCityId ?? member.store.cityId,
            currentWorkStoreId: liveSession.currentWorkStoreId ?? member.storeId,
          }
        : {
            workScopeMode: 'STORE',
            currentWorkCityId: member.store.cityId,
            currentWorkStoreId: member.storeId,
          },
    );

    return {
      workContextOptions,
      primaryVisibleStoreIds,
      visibleStoreGroups: extractActiveVisibleStoreGroups(stores, visibleRangePolicy.canSeeStoreGroupIds),
      ownStoreGroupActive: isOwnStoreGroupActive(stores, member.storeId, member.groupId),
      userId: member.userId,
      memberId: member.id,
      companyId,
      sessionId: liveSession?.id ?? '',
      storeId: member.storeId,
      groupId: member.groupId,
      cityId: member.store.cityId,
      cityStoreIds: stores.filter((s) => s.cityId === member.store.cityId).map((s) => s.id),
      positionId: member.positionId,
      isSuperManager: member.position.isSuperManager,
      dataRange: member.position.dataRange,
      visibleRangePolicy,
      fieldMaskingConfig:
        typeof member.position.fieldMaskingConfig === 'object' && member.position.fieldMaskingConfig !== null
          ? (member.position.fieldMaskingConfig as Record<string, boolean>)
          : {},
      authCodes: member.position.permissions.map((p) => p.authCode),
      displayName: member.displayName,
      phoneMasked: '',
      requestId,
    } satisfies TenantContext;
  });

  if (!tenantCtx) {
    throw new DomainHttpException(
      HttpStatus.UNAUTHORIZED,
      ERROR_CODES.UNAUTHORIZED,
      'Active company membership not found',
    );
  }
  return tenantCtx;
}