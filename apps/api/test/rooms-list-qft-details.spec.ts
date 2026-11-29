import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_IDS } from '@mengine/database/scripts/seed-demo';
import { encryptPii, hashPassword, hmacBlindIndex } from '@mengine/domain-rules';
import { AppModule } from '../src/app.module';
import { TenantPrismaService } from '../src/common/tenant-prisma.service';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

function requireE2ESeedPassword(): string {
  const value = process.env.E2E_SEED_PASSWORD;
  if (!value) {
    throw new Error('E2E_SEED_PASSWORD must be set for rooms-list-qft-details.spec.ts');
  }
  return value;
}

const SEED_PASSWORD = requireE2ESeedPassword();

/** 6 间在租房的月租（手写字面量，不用被测函数输出当期望值）。 */
const RENT_AMOUNTS = [1000, 1500, 2000, 2500, 3000, 3500];
/** 1500–2500 命中 1500 / 2000 / 2500 三间，合计 6000.00。 */
const EXPECTED_RENT_HITS = 3;
const EXPECTED_RENT_TOTAL = '6000.00';

/**
 * 第 4 批 4.5：房间列表细节（集中默认排序、区域 / 租价 / 核验状态筛选）。
 *
 * 假数据一律带「测试-勿用」前缀，`afterAll` 清理。
 */
describe('QFT 房间列表细节（集中排序与缺失筛选）', () => {
  let app: NestFastifyApplication;
  let tenantPrisma: TenantPrismaService;
  let adminToken = '';
  let betaAdminToken = '';
  let xuhuiStoreToken = '';
  let noAmountToken = '';

  const createdStoreIds: string[] = [];
  const createdCommunityIds: string[] = [];
  const createdHousingIds: string[] = [];
  const createdRoomIds: string[] = [];
  const createdContractIds: string[] = [];
  const createdVerifyRecordIds: string[] = [];
  const createdPositionIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdMemberIds: string[] = [];

  const stamp = Date.now().toString().slice(-6);
  const sortKeyword = `QFT45SORT-${stamp}`;
  const rentKeyword = `QFT45RENT-${stamp}`;
  const areaA = `测试-勿用 区域甲-${stamp}`;
  const areaB = `测试-勿用 区域乙-${stamp}`;
  /** 6 间在租房的 id（按 1000 → 3500 顺序）。 */
  const rentRoomIds: string[] = [];
  /** 默认排序期望：store A(小区A,门牌1) → A(小区A,门牌2) → A(小区B,门牌1) → B → C。 */
  const expectedSortHouseCodes: string[] = [];

  async function req(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    opts?: { token?: string; body?: unknown },
  ) {
    const res = await app.inject({
      method,
      url,
      headers: {
        ...(opts?.token ? { authorization: `Bearer ${opts.token}` } : {}),
        ...(opts?.body ? { 'content-type': 'application/json' } : {}),
      },
      payload: opts?.body ? JSON.stringify(opts.body) : undefined,
    });
    const json = res.body ? JSON.parse(res.body) : null;
    return { status: res.statusCode, json };
  }

  /** 造一个只用于本测试套件的职位 + 账号，`afterAll` 清理。 */
  async function mintPositionToken(options: {
    roleSuffix: string;
    storeId: string;
    canSeeStoreIds: string[];
    fieldMaskingConfig: Record<string, boolean>;
  }): Promise<string> {
    const posRes = await req('POST', '/api/v1/rbac/positions', {
      token: adminToken,
      body: {
        roleCode: `QFT45-${options.roleSuffix}-${stamp}`,
        roleName: `测试-勿用-房间列表-${options.roleSuffix}-${stamp}`,
        dataRange: 'STORE',
        viewHousingDataMode: 1,
        authCodes: ['lease:housing:view'],
        fieldMaskingConfig: options.fieldMaskingConfig,
        corePermissions: {
          WHOLE: {
            landlordFields: { landlordName: true, landlordPhone: true, purchasePrice: true, houseDeposit: true },
            tenantFields: {
              tenantName: true,
              tenantPhone: true,
              leasePrice: true,
              tenantDeposit: true,
              assistantName: true,
            },
            creatorSelfBypass: false,
            salesmanSelfBypass: false,
            butlerSelfBypass: false,
          },
          JOINT: {
            landlordFields: { landlordName: true, landlordPhone: true, purchasePrice: true, houseDeposit: true },
            tenantFields: {
              tenantName: true,
              tenantPhone: true,
              leasePrice: true,
              tenantDeposit: true,
              assistantName: true,
            },
            creatorSelfBypass: false,
            salesmanSelfBypass: false,
            butlerSelfBypass: false,
          },
          CENTRALIZED: {
            landlordFields: { landlordName: true, landlordPhone: true, purchasePrice: true, houseDeposit: true },
            tenantFields: {
              tenantName: true,
              tenantPhone: true,
              leasePrice: true,
              tenantDeposit: true,
              assistantName: true,
            },
            creatorSelfBypass: false,
            salesmanSelfBypass: false,
            butlerSelfBypass: false,
          },
        },
        visibleRangePolicy: {
          viewRefineDataMode: 1,
          primaryScopeMode: 'ALL',
          canSeeCityIds: [],
          canSeeStoreIds: options.canSeeStoreIds,
          canSeeStoreGroupIds: [],
          canSeeOtherDepositStatus: true,
          canSeeOtherTreatCheckOut: true,
          canSeeOtherTreatBarter: true,
          canSeeOtherTreatSublease: true,
          canSeeRoomIsFreeze: true,
          otherStoreCityIds: [],
          otherStoreIds: [],
          otherStoreGroupIds: [],
          otherStoreNotRented: true,
          otherStoreOneselfDepositStatus: true,
          otherStoreOneselfAlreadyRented: true,
          otherStoreOneselfAlreadyRecv: true,
          otherStoreOtherTreatCheckOut: true,
          otherStoreOtherTreatBarter: true,
          otherStoreOtherTreatSublease: true,
          otherStoreRoomIsFreeze: true,
        },
      },
    });
    expect(posRes.status).toBe(201);
    const positionId = posRes.json.data.id as string;
    createdPositionIds.push(positionId);

    const userId = randomUUID();
    const memberId = randomUUID();
    createdUserIds.push(userId);
    createdMemberIds.push(memberId);
    const username = `qft.45.${options.roleSuffix}.${stamp}@demo.local`;
    await tenantPrisma.runtime.userAccount.create({
      data: {
        id: userId,
        username,
        realName: `测试-勿用 岗位-${options.roleSuffix}`,
        phoneEncrypted: `enc-${userId}`,
        phoneHash: `ph-${userId}`,
        phoneMasked: '138****0000',
        passwordHash: hashPassword(SEED_PASSWORD),
        status: 'ACTIVE',
      },
    });
    await tenantPrisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
      await tx.companyMember.create({
        data: {
          id: memberId,
          companyId: DEMO_IDS.companyAlpha,
          userId,
          displayName: `测试-勿用 岗位-${options.roleSuffix}`,
          userNumber: `QFT45${stamp}${options.roleSuffix}`,
          departmentId: DEMO_IDS.deptAlphaPudong,
          storeId: options.storeId,
          positionId,
          employmentStatus: 'ACTIVE',
        },
      });
    });
    const login = await req('POST', '/api/v1/auth/login', {
      body: { account: username, password: SEED_PASSWORD, companyId: DEMO_IDS.companyAlpha },
    });
    expect(login.status).toBe(200);
    return login.json.data.tokens.accessToken as string;
  }

  async function createStore(name: string): Promise<string> {
    const res = await req('POST', '/api/v1/org/stores', {
      token: adminToken,
      body: {
        cityId: DEMO_IDS.cityShanghai,
        storeCode: `QFT45-${String(createdStoreIds.length + 1)}-${stamp}`,
        storeName: name,
        isHeadquarters: false,
      },
    });
    expect(res.status).toBe(201);
    const id = res.json.data.id as string;
    createdStoreIds.push(id);
    return id;
  }

  async function createCommunity(areaName: string, communityName: string): Promise<string> {
    const res = await req('POST', '/api/v1/properties/communities', {
      token: adminToken,
      body: {
        cityId: DEMO_IDS.cityShanghai,
        areaName,
        communityName,
        address: `测试-勿用 地址-${stamp}`,
      },
    });
    expect(res.status).toBe(201);
    const id = res.json.data.id as string;
    createdCommunityIds.push(id);
    return id;
  }

  async function createCentralizedHousing(params: {
    storeId: string;
    communityId: string;
    houseCode: string;
    doorNumber: string;
    roomCount: number;
  }): Promise<{ housingId: string; roomIds: string[] }> {
    const res = await req('POST', '/api/v1/housings', {
      token: adminToken,
      body: {
        storeId: params.storeId,
        communityId: params.communityId,
        businessType: 'CENTRALIZED',
        houseCode: params.houseCode,
        doorNumber: params.doorNumber,
        roomCount: params.roomCount,
        defaultPricingAmount: '999.00',
      },
    });
    expect(res.status).toBe(201);
    const housingId = res.json.data.id as string;
    const roomIds = (res.json.data.rooms as Array<{ id: string }>).map((r) => r.id);
    expect(roomIds).toHaveLength(params.roomCount);
    createdHousingIds.push(housingId);
    createdRoomIds.push(...roomIds);
    return { housingId, roomIds };
  }

  beforeAll(async () => {
    app = await NestFactory.create<NestFastifyApplication>(
      AppModule,
      new FastifyAdapter({ logger: false }),
      { logger: false },
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    tenantPrisma = app.get(TenantPrismaService);

    const adminLogin = await req('POST', '/api/v1/auth/login', {
      body: { account: 'admin@demo.local', password: SEED_PASSWORD, companyId: DEMO_IDS.companyAlpha },
    });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.json.data.tokens.accessToken;
    // 默认工作范围是单店（浦东），造数据要落在本套件新建的 3 个店面，
    // 先把超管切到全公司；与本套件断言无关。
    const switchToCompany = await req('PUT', '/api/v1/auth/work-context', {
      token: adminToken,
      body: { mode: 'COMPANY' },
    });
    expect(switchToCompany.status).toBe(200);

    const betaLogin = await req('POST', '/api/v1/auth/login', {
      body: { account: 'admin@demo.local', password: SEED_PASSWORD, companyId: DEMO_IDS.companyBeta },
    });
    expect(betaLogin.status).toBe(200);
    betaAdminToken = betaLogin.json.data.tokens.accessToken;

    // —— 默认排序：3 个店面 + 2 个小区，覆盖 店面 → 物业地址 → 门牌号 三级 ——
    const storeA = await createStore(`测试-勿用 A店-${stamp}`);
    const storeB = await createStore(`测试-勿用 B店-${stamp}`);
    const storeC = await createStore(`测试-勿用 C店-${stamp}`);
    const communityA = await createCommunity(areaA, `测试-勿用 小区A-${stamp}`);
    const communityB = await createCommunity(areaB, `测试-勿用 小区B-${stamp}`);

    const sortFixtures = [
      { storeId: storeA, communityId: communityA, doorNumber: '1-1', suffix: '1' },
      { storeId: storeA, communityId: communityB, doorNumber: '1-1', suffix: '2' },
      { storeId: storeA, communityId: communityA, doorNumber: '2-1', suffix: '3' },
      { storeId: storeB, communityId: communityA, doorNumber: '1-1', suffix: '4' },
      { storeId: storeC, communityId: communityA, doorNumber: '1-1', suffix: '5' },
    ];
    for (const fixture of sortFixtures) {
      const { roomIds } = await createCentralizedHousing({
        storeId: fixture.storeId,
        communityId: fixture.communityId,
        houseCode: `${sortKeyword}-${fixture.suffix}`,
        doorNumber: fixture.doorNumber,
        roomCount: 1,
      });
      await tenantPrisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
        await tx.room.update({ where: { id: roomIds[0] }, data: { roomNumber: `S${fixture.suffix}` } });
      });
    }
    // 预期顺序：A 店小区A门牌1 → A 店小区A门牌2 → A 店小区B → B 店 → C 店
    expectedSortHouseCodes.push(
      `${sortKeyword}-1`,
      `${sortKeyword}-3`,
      `${sortKeyword}-2`,
      `${sortKeyword}-4`,
      `${sortKeyword}-5`,
    );

    // —— 租价 / 核验状态：同一集中项目下 6 间在租房，定价统一 999（证明租价不是定价）——
    const rentHousing = await createCentralizedHousing({
      storeId: storeA,
      communityId: communityA,
      houseCode: rentKeyword,
      doorNumber: '9-9',
      roomCount: 6,
    });
    rentRoomIds.push(...rentHousing.roomIds);
    await tenantPrisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
      for (const [index, roomId] of rentHousing.roomIds.entries()) {
        const contractId = randomUUID();
        await tx.contractTreaty.create({
          data: {
            id: contractId,
            companyId: DEMO_IDS.companyAlpha,
            contractNo: `测试-勿用-租价合同-${stamp}-${index + 1}`,
            rentType: 'TENANT_RECEIVABLE',
            businessType: 'CENTRALIZED',
            contractType: 'PAPER_ARCHIVE',
            contractNature: 'NEW_SIGN',
            storeId: storeA,
            housingId: rentHousing.housingId,
            roomId,
            lifecycleVersion: 2,
            signStatus: 'SIGNED',
            contractStatus: 'ACTIVE',
            propertyAddressSnapshot: `测试-勿用 小区A-${stamp} 9-9`,
            houseCodeSnapshot: rentKeyword,
            roomNumberSnapshot: `R${index + 1}`,
            counterpartyNameSnapshot: `测试-勿用 租客${index + 1}`,
            counterpartyPhoneEncrypted: encryptPii('13800000000'),
            counterpartyPhoneHash: hmacBlindIndex('13800000000'),
            counterpartyPhoneMasked: '138****0000',
            contractStart: new Date('2026-01-01T00:00:00Z'),
            contractEnd: new Date('2027-12-31T00:00:00Z'),
            rentPrice: RENT_AMOUNTS[index].toFixed(2),
            depositMoney: '1000.00',
            paymentMethodCode: '1',
            creatorMemberId: DEMO_IDS.memberAlphaAdmin,
            salesmanMemberId: DEMO_IDS.memberAlphaAdmin,
          },
        });
        createdContractIds.push(contractId);
        await tx.room.update({
          where: { id: roomId },
          data: {
            leaseState: 'LEASED',
            activeContractId: contractId,
            roomNumber: `R${index + 1}`,
            pricingAmount: '999.00',
          },
        });
      }

      // 前 4 间各造一条核验记录：UNVERIFIED / VERIFYING / VERIFIED / FAILED；
      // 后 2 间没有记录，按列表口径折算为 UNVERIFIED。
      const verifyStatuses = ['UNVERIFIED', 'VERIFYING', 'VERIFIED', 'FAILED'];
      for (const [index, status] of verifyStatuses.entries()) {
        const id = randomUUID();
        createdVerifyRecordIds.push(id);
        await tx.propertyVerifyRecord.create({
          data: {
            id,
            companyId: DEMO_IDS.companyAlpha,
            verifyNo: `QFT45-${stamp}-${index + 1}`,
            roomId: rentHousing.roomIds[index],
            houseCode: rentKeyword,
            roomAddress: `测试-勿用 小区A-${stamp} 9-9 R${index + 1}`,
            cityName: '上海市',
            verifyChannel: '测试-勿用 线下核验',
            verifyStatus: status,
            operatorName: '测试-勿用 核验员',
          },
        });
      }
    });

    // R8：同公司、只授权徐汇店。
    xuhuiStoreToken = await mintPositionToken({
      roleSuffix: 'XUHUI',
      storeId: DEMO_IDS.storeXuhui,
      canSeeStoreIds: [DEMO_IDS.storeXuhui],
      fieldMaskingConfig: {},
    });

    // R6：本店范围、有页面权限但金额 view* 全关。
    noAmountToken = await mintPositionToken({
      roleSuffix: 'NOAMOUNT',
      storeId: storeA,
      canSeeStoreIds: [storeA],
      fieldMaskingConfig: {
        viewLeasePrice: false,
        viewTenantsDepositMoney: false,
        viewHouseJoePrice: false,
        viewHouseDepositMoney: false,
        viewTenantsName: true,
        viewHouseName: true,
      },
    });
  });

  afterAll(async () => {
    await tenantPrisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
      if (createdVerifyRecordIds.length > 0) {
        await tx.propertyVerifyRecord.deleteMany({ where: { id: { in: createdVerifyRecordIds } } });
      }
      if (createdContractIds.length > 0) {
        await tx.contractRentStage.deleteMany({ where: { contractId: { in: createdContractIds } } });
        await tx.contractTreaty.deleteMany({ where: { id: { in: createdContractIds } } });
      }
      if (createdRoomIds.length > 0) {
        await tx.room.updateMany({ where: { id: { in: createdRoomIds } }, data: { activeContractId: null } });
        await tx.room.deleteMany({ where: { id: { in: createdRoomIds } } });
      }
      if (createdHousingIds.length > 0) {
        await tx.housing.deleteMany({ where: { id: { in: createdHousingIds } } });
      }
      if (createdCommunityIds.length > 0) {
        await tx.propertyCommunity.deleteMany({ where: { id: { in: createdCommunityIds } } });
      }
      // 成员挂在新建门店上，必须先删成员再删门店。
      if (createdPositionIds.length > 0) {
        await tx.companyMember.deleteMany({ where: { positionId: { in: createdPositionIds } } });
        await tx.positionPermission.deleteMany({ where: { positionId: { in: createdPositionIds } } });
        await tx.positionRole.deleteMany({ where: { id: { in: createdPositionIds } } });
      }
      if (createdStoreIds.length > 0) {
        await tx.storeFront.deleteMany({ where: { id: { in: createdStoreIds } } });
      }
    });
    if (createdUserIds.length > 0) {
      await tenantPrisma.runtime.userAccount.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await app.close();
  });

  it('默认排序：集中列表按 店面 → 物业地址 → 门牌号 排序（G-R12）', async () => {
    const res = await req(
      'GET',
      `/api/v1/rooms?businessType=CENTRALIZED&keyword=${sortKeyword}&pageSize=100`,
      { token: adminToken },
    );
    expect(res.status).toBe(200);
    const houseCodes = (res.json.data as Array<{ houseCode: string }>).map((row) => row.houseCode);
    expect(houseCodes).toEqual(expectedSortHouseCodes);
    // 反例：排序不是按创建时间（最后创建的 5 号不应排在第一个）。
    expect(houseCodes[0]).toBe(`${sortKeyword}-1`);
  });

  it('区域筛选：正例只返回该区域房间，反例返回 0 间（CE-34）', async () => {
    const positive = await req(
      'GET',
      `/api/v1/rooms?businessType=CENTRALIZED&keyword=${sortKeyword}&areaName=${encodeURIComponent(areaA)}&pageSize=100`,
      { token: adminToken },
    );
    expect(positive.status).toBe(200);
    const positiveCodes = (positive.json.data as Array<{ houseCode: string }>).map((row) => row.houseCode);
    expect(positiveCodes).toEqual([
      `${sortKeyword}-1`,
      `${sortKeyword}-3`,
      `${sortKeyword}-4`,
      `${sortKeyword}-5`,
    ]);

    const negative = await req(
      'GET',
      `/api/v1/rooms?businessType=CENTRALIZED&keyword=${sortKeyword}&areaName=${encodeURIComponent(`测试-勿用 区域不存在-${stamp}`)}`,
      { token: adminToken },
    );
    expect(negative.status).toBe(200);
    expect(negative.json.data).toEqual([]);
    expect(negative.json.meta.pagination.total).toBe(0);
  });

  it('租价筛选：1500–2500 命中 3 间，聚合 6000.00（CE-41 金额核对）', async () => {
    const list = await req(
      'GET',
      `/api/v1/rooms?businessType=CENTRALIZED&keyword=${rentKeyword}&minRentPrice=1500&maxRentPrice=2500&pageSize=100`,
      { token: adminToken },
    );
    expect(list.status).toBe(200);
    const rows = list.json.data as Array<{ roomNumber: string; activeLeasePrice: string | null }>;
    expect(rows.map((row) => row.roomNumber).sort()).toEqual(['R2', 'R3', 'R4']);
    expect(rows.map((row) => row.activeLeasePrice).sort()).toEqual(['1500.00', '2000.00', '2500.00']);
    expect(list.json.meta.pagination.total).toBe(EXPECTED_RENT_HITS);

    const stats = await req(
      'GET',
      `/api/v1/rooms/statistics?businessType=CENTRALIZED&keyword=${rentKeyword}&minRentPrice=1500&maxRentPrice=2500`,
      { token: adminToken },
    );
    expect(stats.status).toBe(200);
    expect(stats.json.data.totalRooms).toBe(EXPECTED_RENT_HITS);
    expect(stats.json.data.totalTenantRent).toBe(EXPECTED_RENT_TOTAL);

    const negative = await req(
      'GET',
      `/api/v1/rooms?businessType=CENTRALIZED&keyword=${rentKeyword}&minRentPrice=4000&maxRentPrice=5000&pageSize=100`,
      { token: adminToken },
    );
    expect(negative.status).toBe(200);
    expect(negative.json.data).toEqual([]);
  });

  it('核验状态筛选：正例命中 VERIFIED，反例命中 FAILED 且不含 VERIFIED（CE-58）', async () => {
    const positive = await req(
      'GET',
      `/api/v1/rooms?businessType=CENTRALIZED&keyword=${rentKeyword}&verifyStatus=VERIFIED&pageSize=100`,
      { token: adminToken },
    );
    expect(positive.status).toBe(200);
    const positiveIds = (positive.json.data as Array<{ id: string }>).map((row) => row.id);
    expect(positiveIds).toEqual([rentRoomIds[2]]);

    const negative = await req(
      'GET',
      `/api/v1/rooms?businessType=CENTRALIZED&keyword=${rentKeyword}&verifyStatus=FAILED&pageSize=100`,
      { token: adminToken },
    );
    expect(negative.status).toBe(200);
    const negativeIds = (negative.json.data as Array<{ id: string }>).map((row) => row.id);
    expect(negativeIds).toEqual([rentRoomIds[3]]);
    expect(negativeIds).not.toContain(rentRoomIds[2]);
  });

  it('无金额权限角色按租价筛选被 403 拒绝，不能借筛选结果反推价格', async () => {
    const list = await req(
      'GET',
      `/api/v1/rooms?businessType=CENTRALIZED&keyword=${rentKeyword}&minRentPrice=1500&maxRentPrice=2500&pageSize=100`,
      { token: noAmountToken },
    );
    expect(list.status).toBe(403);
    expect(list.json.error.code).toBe('FORBIDDEN');
    expect(list.json.data).toBeUndefined();

    const stats = await req(
      'GET',
      `/api/v1/rooms/statistics?businessType=CENTRALIZED&keyword=${rentKeyword}&minRentPrice=1500&maxRentPrice=2500`,
      { token: noAmountToken },
    );
    expect(stats.status).toBe(403);
    expect(stats.json.data).toBeUndefined();
  });

  it('他店用户列表不可见且房间详情 404（R8）', async () => {
    const list = await req(
      'GET',
      `/api/v1/rooms?businessType=CENTRALIZED&keyword=${rentKeyword}&pageSize=100`,
      { token: xuhuiStoreToken },
    );
    expect(list.status).toBe(200);
    expect(list.json.data).toEqual([]);
    expect(list.json.meta.pagination.total).toBe(0);

    const detail = await req('GET', `/api/v1/rooms/${rentRoomIds[0]}`, { token: xuhuiStoreToken });
    expect(detail.status).toBe(404);
    expect(detail.json.data).toBeUndefined();
  });

  it('他公司管理员列表与详情都读不到（R9）', async () => {
    const list = await req(
      'GET',
      `/api/v1/rooms?businessType=CENTRALIZED&keyword=${sortKeyword}&pageSize=100`,
      { token: betaAdminToken },
    );
    expect(list.status).toBe(200);
    expect(list.json.data).toEqual([]);
    expect(list.json.meta.pagination.total).toBe(0);

    const detail = await req('GET', `/api/v1/rooms/${rentRoomIds[0]}`, { token: betaAdminToken });
    expect(detail.status).toBe(404);
  });
});
