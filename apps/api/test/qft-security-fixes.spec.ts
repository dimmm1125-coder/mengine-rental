import 'reflect-metadata';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import dotenv from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '@mengine/domain-rules';
import { DEMO_IDS } from '@mengine/database/scripts/seed-demo';
import { AppModule } from '../src/app.module';
import { TenantPrismaService } from '../src/common/tenant-prisma.service';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const SEED_PASSWORD = process.env.E2E_SEED_PASSWORD ?? 'DemoPass123!';

const CORE_SLICE_ALL_VISIBLE = {
  landlordFields: {
    landlordName: true,
    landlordPhone: true,
    purchasePrice: true,
    houseDeposit: true,
  },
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
};

describe('QFT Security Fixes regression suite', () => {
  let app: NestFastifyApplication;
  let tenantPrisma: TenantPrismaService;
  let adminToken = '';
  let betaAdminToken = '';
  let agentToken = '';
  const createdHousingIds: string[] = [];
  const createdRoomIds: string[] = [];
  const createdMediaIds: string[] = [];
  const createdPositionIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdMemberIds: string[] = [];

  async function req(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    opts?: { token?: string; body?: unknown; raw?: boolean },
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
    if (opts?.raw) {
      return { status: res.statusCode, body: res.body, headers: res.headers };
    }
    const text = res.body;
    const json = text ? JSON.parse(text) : null;
    return { status: res.statusCode, json };
  }

  beforeAll(async () => {
    app = await NestFactory.create<NestFastifyApplication>(
      AppModule,
      new FastifyAdapter({ logger: false, bodyLimit: 20 * 1024 * 1024, maxParamLength: 2048 }),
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

    const betaLogin = await req('POST', '/api/v1/auth/login', {
      body: { account: 'admin@demo.local', password: SEED_PASSWORD, companyId: DEMO_IDS.companyBeta },
    });
    expect(betaLogin.status).toBe(200);
    betaAdminToken = betaLogin.json.data.tokens.accessToken;

    const agentLogin = await req('POST', '/api/v1/auth/login', {
      body: { account: 'agent@demo.local', password: SEED_PASSWORD, companyId: DEMO_IDS.companyAlpha },
    });
    expect(agentLogin.status).toBe(200);
    agentToken = agentLogin.json.data.tokens.accessToken;
  });

  afterAll(async () => {
    for (const id of createdMemberIds) {
      await tenantPrisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
        await tx.companyMember.deleteMany({ where: { id } });
      });
    }
    for (const id of createdUserIds) {
      await tenantPrisma.runtime.userAccount.deleteMany({ where: { id } });
    }
    for (const id of createdPositionIds) {
      await tenantPrisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
        await tx.positionRole.deleteMany({ where: { id } });
      });
    }
    for (const id of createdMediaIds) {
      await tenantPrisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
        await tx.roomMediaAsset.deleteMany({ where: { id } });
      });
    }
    for (const id of createdRoomIds) {
      await tenantPrisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
        await tx.room.updateMany({ where: { id }, data: { deletedAt: new Date() } });
      });
    }
    for (const id of createdHousingIds) {
      await tenantPrisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
        await tx.housing.updateMany({ where: { id }, data: { deletedAt: new Date() } });
      });
    }
    await app?.close();
  });

  it('media: unauthenticated 401; signed URL 200; cross-tenant Bearer without sign is 404', async () => {
    const roomId = DEMO_IDS.roomAlphaWhole1;
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const upload = await req('POST', `/api/v1/rooms/${roomId}/media`, {
      token: adminToken,
      body: {
        mediaCategory: 'PHOTO',
        spaceTag: '客厅',
        fileName: 'probe.png',
        mimeType: 'image/png',
        dataBase64: tinyPng,
      },
    });
    expect(upload.status).toBe(201);
    createdMediaIds.push(upload.json.data.id);
    const signedUrl = upload.json.data.url as string;
    expect(signedUrl).toContain('mediaAccess=');
    const fileToken = upload.json.data.fileToken as string;

    const unauth = await req('GET', `/api/v1/media/files/${DEMO_IDS.companyAlpha}/${fileToken}`, { raw: true });
    expect(unauth.status).toBe(401);

    const viaSigned = await req('GET', signedUrl.replace(/^\/api\/v1/, '/api/v1'), { raw: true });
    expect(viaSigned.status).toBe(200);

    const crossTenant = await req('GET', `/api/v1/media/files/${DEMO_IDS.companyAlpha}/${fileToken}`, {
      token: betaAdminToken,
      raw: true,
    });
    expect(crossTenant.status).toBe(404);
  });

  it('FOCUS_ADD_HOUSING: register-project / register / POST housings / complete-centralized return 403 without permission', async () => {
    const stamp = Date.now().toString().slice(-6);
    const base = {
      storeId: DEMO_IDS.storePudong,
      communityId: DEMO_IDS.communityAlpha1,
      businessType: 'CENTRALIZED',
      trustType: 'LEASED_FROM_LANDLORD',
      houseCode: `QFT-FOCUS-${stamp}`,
      projectName: '权限测试集中项目',
      salesmanMemberId: DEMO_IDS.memberAlphaAdmin,
    };

    const proj = await req('POST', '/api/v1/housings/register-project', { token: agentToken, body: base });
    expect(proj.status).toBe(403);

    const reg = await req('POST', '/api/v1/housings/register', {
      token: agentToken,
      body: {
        ...base,
        roomTypes: [{ roomTypeName: '大床房', pricingAmount: '3200.00', roomNumbers: ['F1'] }],
        landlordNature: 'PERSONAL',
        landlordPhone: '13800139001',
      },
    });
    expect(reg.status).toBe(403);

    const create = await req('POST', '/api/v1/housings', {
      token: agentToken,
      body: {
        ...base,
        doorNumber: `D-${stamp}`,
        roomTypes: [{ roomTypeName: '大床房', pricingAmount: '3200.00', roomNumbers: ['F2'] }],
        landlordNature: 'PERSONAL',
        landlordPhone: '13800139002',
      },
    });
    expect(create.status).toBe(403);

    const saved = await req('POST', '/api/v1/housings/register-project', { token: adminToken, body: base });
    expect(saved.status).toBe(201);
    const housingId = saved.json.data.id as string;
    createdHousingIds.push(housingId);

    const complete = await req('POST', `/api/v1/housings/${housingId}/complete-centralized-registration`, {
      token: agentToken,
      body: {
        roomTypes: [{ roomTypeName: '大床房', pricingAmount: '3200.00', roomNumbers: ['F3'] }],
        hostingStartTime: '2027-01-01',
        hostingEndTime: '2027-12-31',
        joePrice: '3000.00',
        depositMoney: '3000.00',
        paymentMethod: 3,
        landlordNature: 'PERSONAL',
        landlordPhone: '13800139003',
      },
    });
    expect(complete.status).toBe(403);
  });

  it('rejects centralized expend-bill-preview with paymentMethod=-1', async () => {
    const res = await req('POST', '/api/v1/housings/expend-bill-preview', {
      token: adminToken,
      body: {
        businessType: 'CENTRALIZED',
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2027-01-01',
        hostingEndTime: '2027-12-31',
        joePrice: '5000.00',
        depositMoney: '5000.00',
        paymentMethod: -1,
        irregularPayList: [
          {
            payCount: 1,
            startDate: '2027-01-01',
            endDate: '2027-06-30',
            dueDate: '2027-01-01',
            stageAmount: '30000.00',
          },
          {
            payCount: 2,
            startDate: '2027-07-01',
            endDate: '2027-12-31',
            dueDate: '2027-07-01',
            stageAmount: '30000.00',
          },
        ],
      },
    });
    expect(res.status).toBe(400);
  });

  it('landlord expend preview returns grossRentAmount and net stageAmount with concrete values', async () => {
    const res = await req('POST', '/api/v1/housings/expend-bill-preview', {
      token: adminToken,
      body: {
        trustType: 'LEASED_FROM_LANDLORD',
        hostingStartTime: '2027-01-01',
        hostingEndTime: '2027-12-31',
        joePrice: '3000.00',
        depositMoney: '3000.00',
        paymentMethod: 3,
      },
    });
    expect(res.status).toBe(200);
    const stage0 = res.json.data.stages[0];
    expect(stage0.grossRentAmount).toBe('9000.00');
    expect(stage0.depositAmount).toBe('3000.00');
    expect(stage0.stageAmount).toBe('12000.00');
  });

  it('tenant earnest refund PAYABLE uses tenant deposit permission (bidirectional roles)', async () => {
    const stamp = Date.now().toString().slice(-6);
    await tenantPrisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
      await tx.businessRuleConfig.upsert({
        where: {
          companyId_scopeType_scopeId_ruleDomain_ruleKey: {
            companyId: DEMO_IDS.companyAlpha,
            scopeType: 'COMPANY',
            scopeId: DEMO_IDS.companyAlpha,
            ruleDomain: 'AUDIT_GATE',
            ruleKey: 'contract_gates',
          },
        },
        create: {
          companyId: DEMO_IDS.companyAlpha,
          scopeType: 'COMPANY',
          scopeId: DEMO_IDS.companyAlpha,
          ruleDomain: 'AUDIT_GATE',
          ruleKey: 'contract_gates',
          rulePayload: { earnestRefund: false, earnestRegister: false },
        },
        update: { rulePayload: { earnestRefund: false, earnestRegister: false } },
      });
    });

    const reg = await req('POST', '/api/v1/housings/register', {
      token: adminToken,
      body: {
        storeId: DEMO_IDS.storePudong,
        communityId: DEMO_IDS.communityAlpha1,
        businessType: 'WHOLE',
        trustType: 'LEASED_FROM_LANDLORD',
        houseCode: `QFT-TD-${stamp}`,
        doorNumber: `TD-${stamp}`,
        roomCount: 1,
        defaultPricingAmount: '2800.00',
        landlordNature: 'PERSONAL',
        landlordName: '定金权限房东',
        landlordPhone: '13800139200',
        hostingStartTime: '2027-01-01',
        hostingEndTime: '2028-12-31',
        joePrice: '2800.00',
        depositMoney: '2800.00',
        paymentMethod: 3,
      },
    });
    expect(reg.status).toBe(201);
    const housingId = reg.json.data.id as string;
    const roomId = reg.json.data.rooms[0].id as string;
    createdHousingIds.push(housingId);
    createdRoomIds.push(roomId);

    const earnestRes = await req('POST', `/api/v1/rooms/${roomId}/register-deposit`, {
      token: adminToken,
      body: {
        depositAmount: '500.00',
        counterpartyName: '租客甲',
        counterpartyPhone: '13800139201',
        expectedMoveInDate: '2027-02-01',
      },
    });
    expect(earnestRes.status).toBe(200);

    const refundRes = await req('POST', `/api/v1/rooms/${roomId}/refund-deposit`, {
      token: adminToken,
      body: {
        refundAmount: '500.00',
        reason: '退定金回归',
        refundAccountName: '租客甲',
      },
    });
    expect(refundRes.status).toBe(200);

    const slice = {
      landlordFields: {
        landlordName: true,
        landlordPhone: true,
        purchasePrice: false,
        houseDeposit: false,
      },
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
    };
    const sliceInv = {
      landlordFields: {
        landlordName: true,
        landlordPhone: true,
        purchasePrice: true,
        houseDeposit: true,
      },
      tenantFields: {
        tenantName: true,
        tenantPhone: true,
        leasePrice: true,
        tenantDeposit: false,
        assistantName: true,
      },
      creatorSelfBypass: false,
      salesmanSelfBypass: false,
      butlerSelfBypass: false,
    };

    async function mintToken(roleSuffix: string, coreSlice: typeof slice, authCodes: string[]) {
      const posRes = await req('POST', '/api/v1/rbac/positions', {
        token: adminToken,
        body: {
          roleCode: `QFT-TD-${roleSuffix}-${stamp}`,
          roleName: `定金权限-${roleSuffix}-${stamp}`,
          dataRange: 'STORE',
          viewHousingDataMode: 1,
          authCodes,
          fieldMaskingConfig: {
            viewHouseJoePrice: coreSlice.landlordFields.purchasePrice,
            viewHouseDepositMoney: coreSlice.landlordFields.houseDeposit,
            viewTenantsDepositMoney: coreSlice.tenantFields.tenantDeposit,
            viewLeasePrice: coreSlice.tenantFields.leasePrice,
            viewHouseName: true,
            viewTenantsName: true,
          },
          corePermissions: { WHOLE: coreSlice, JOINT: coreSlice, CENTRALIZED: coreSlice },
          visibleRangePolicy: {
            viewRefineDataMode: 1,
            primaryScopeMode: 'ALL',
            canSeeCityIds: [],
            canSeeStoreIds: [DEMO_IDS.storePudong],
            canSeeStoreGroupIds: [],
            canSeeOtherDepositStatus: false,
            canSeeOtherTreatCheckOut: false,
            canSeeOtherTreatBarter: false,
            canSeeOtherTreatSublease: false,
            canSeeRoomIsFreeze: false,
            otherStoreCityIds: [],
            otherStoreIds: [],
            otherStoreGroupIds: [],
            otherStoreNotRented: false,
            otherStoreOneselfDepositStatus: false,
            otherStoreOneselfAlreadyRented: false,
            otherStoreOneselfAlreadyRecv: false,
            otherStoreOtherTreatCheckOut: false,
            otherStoreOtherTreatBarter: false,
            otherStoreOtherTreatSublease: false,
            otherStoreRoomIsFreeze: false,
          },
        },
      });
      expect(posRes.status).toBe(201);
      const posId = posRes.json.data.id as string;
      createdPositionIds.push(posId);
      const userId = randomUUID();
      const memberId = randomUUID();
      createdUserIds.push(userId);
      createdMemberIds.push(memberId);
      const username = `qft.td.${roleSuffix}.${stamp}@demo.local`;
      await tenantPrisma.runtime.userAccount.create({
        data: {
          id: userId,
          username,
          realName: `定金测试-${roleSuffix}`,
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
            displayName: `定金测试-${roleSuffix}`,
            userNumber: `QFTTD${stamp}${roleSuffix}`,
            departmentId: DEMO_IDS.deptAlphaPudong,
            storeId: DEMO_IDS.storePudong,
            positionId: posId,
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

    const canTenantNotLandlord = await mintToken('A', slice, [
      'lease:housing:view',
      'whole_look_tenant_info',
      'contract:treaty:view',
    ]);
    const canLandlordNotTenant = await mintToken('B', sliceInv, [
      'lease:housing:view',
      'whole_look_tenant_info',
      'contract:treaty:view',
    ]);

    const profA = await req('GET', `/api/v1/rooms/${roomId}/profile`, { token: canTenantNotLandlord });
    expect(profA.status).toBe(200);
    const depA = profA.json.data.depositBills.find(
      (b: { tradeDirection: string; sourceType: string }) =>
        b.sourceType === 'DEPOSIT_EARNEST' && b.tradeDirection === 'PAYABLE',
    );
    expect(depA).toBeTruthy();
    expect(depA.receivableAmount).toBe('500.00');

    const bundleA = await req('GET', `/api/v1/housings/${housingId}/classic-bundle`, {
      token: canTenantNotLandlord,
    });
    expect(bundleA.status).toBe(200);
    const earnA = bundleA.json.data.tenantBills.find((b: { summary: string }) =>
      String(b.summary).includes('定金退还'),
    );
    expect(earnA).toBeTruthy();
    expect(earnA.receivableAmount).toBe('500.00');
    expect(
      bundleA.json.data.landlordBills.every((b: { summary: string }) => !String(b.summary).includes('定金退还')),
    ).toBe(true);

    const profB = await req('GET', `/api/v1/rooms/${roomId}/profile`, { token: canLandlordNotTenant });
    expect(profB.status).toBe(200);
    const depB = profB.json.data.depositBills.find(
      (b: { tradeDirection: string; sourceType: string }) =>
        b.sourceType === 'DEPOSIT_EARNEST' && b.tradeDirection === 'PAYABLE',
    );
    expect(depB).toBeTruthy();
    expect(depB.receivableAmount).toBe('***');
  });

  it('after store transfer, staff scoped to original store gets 404 on room profile', async () => {
    const stamp = Date.now().toString().slice(-6);
    const reg = await req('POST', '/api/v1/housings/register', {
      token: adminToken,
      body: {
        storeId: DEMO_IDS.storePudong,
        communityId: DEMO_IDS.communityAlpha1,
        businessType: 'WHOLE',
        trustType: 'LEASED_FROM_LANDLORD',
        houseCode: `QFT-XF-${stamp}`,
        doorNumber: `XF-${stamp}`,
        roomCount: 1,
        defaultPricingAmount: '3000.00',
        landlordNature: 'PERSONAL',
        landlordName: '调店测试',
        landlordPhone: '13800139300',
        hostingStartTime: '2027-01-01',
        hostingEndTime: '2028-12-31',
        joePrice: '3000.00',
        depositMoney: '3000.00',
        paymentMethod: 3,
      },
    });
    expect(reg.status).toBe(201);
    const housingId = reg.json.data.id as string;
    const roomId = reg.json.data.rooms[0].id as string;
    createdHousingIds.push(housingId);
    createdRoomIds.push(roomId);

    await tenantPrisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
      await tx.storeFront.update({
        where: { id: DEMO_IDS.storeXuhui },
        data: { houseCodePrefix: 'XH' },
      });
      await tx.roomFollowUpRecord.create({
        data: {
          id: randomUUID(),
          companyId: DEMO_IDS.companyAlpha,
          roomId,
          followType: 'CALL',
          content: '调店前跟进',
          authorMemberId: DEMO_IDS.memberAlphaAdmin,
          authorName: '管理员',
        },
      });
    });

    const transfer = await req('POST', '/api/v1/housings/transfer-store', {
      token: adminToken,
      body: {
        transferType: 1,
        businessType: 'WHOLE',
        beforeStoreId: DEMO_IDS.storePudong,
        afterStoreId: DEMO_IDS.storeXuhui,
        housingIds: [housingId],
      },
    });
    expect(transfer.status).toBe(200);

    const posRes = await req('POST', '/api/v1/rbac/positions', {
      token: adminToken,
      body: {
        roleCode: `QFT-XF-${stamp}`,
        roleName: `仅浦东店-${stamp}`,
        dataRange: 'STORE',
        viewHousingDataMode: 1,
        authCodes: ['lease:housing:view', 'whole_look_tenant_info', 'contract:treaty:view'],
        fieldMaskingConfig: {},
        corePermissions: {
          WHOLE: CORE_SLICE_ALL_VISIBLE,
          JOINT: CORE_SLICE_ALL_VISIBLE,
          CENTRALIZED: CORE_SLICE_ALL_VISIBLE,
        },
        visibleRangePolicy: {
          viewRefineDataMode: 1,
          primaryScopeMode: 'ALL',
          canSeeCityIds: [],
          canSeeStoreIds: [DEMO_IDS.storePudong],
          canSeeStoreGroupIds: [],
          canSeeOtherDepositStatus: false,
          canSeeOtherTreatCheckOut: false,
          canSeeOtherTreatBarter: false,
          canSeeOtherTreatSublease: false,
          canSeeRoomIsFreeze: false,
          otherStoreCityIds: [],
          otherStoreIds: [],
          otherStoreGroupIds: [],
          otherStoreNotRented: false,
          otherStoreOneselfDepositStatus: false,
          otherStoreOneselfAlreadyRented: false,
          otherStoreOneselfAlreadyRecv: false,
          otherStoreOtherTreatCheckOut: false,
          otherStoreOtherTreatBarter: false,
          otherStoreOtherTreatSublease: false,
          otherStoreRoomIsFreeze: false,
        },
      },
    });
    expect(posRes.status).toBe(201);
    const posId = posRes.json.data.id as string;
    createdPositionIds.push(posId);
    const userId = randomUUID();
    const memberId = randomUUID();
    createdUserIds.push(userId);
    createdMemberIds.push(memberId);
    const username = `qft.xf.${stamp}@demo.local`;
    await tenantPrisma.runtime.userAccount.create({
      data: {
        id: userId,
        username,
        realName: '浦东仅门店',
        phoneEncrypted: `enc-${userId}`,
        phoneHash: `ph-${userId}`,
        phoneMasked: '138****1111',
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
          displayName: '浦东仅门店',
          userNumber: `QFTXF${stamp}`,
          departmentId: DEMO_IDS.deptAlphaPudong,
          storeId: DEMO_IDS.storePudong,
          positionId: posId,
          employmentStatus: 'ACTIVE',
        },
      });
    });
    const login = await req('POST', '/api/v1/auth/login', {
      body: { account: username, password: SEED_PASSWORD, companyId: DEMO_IDS.companyAlpha },
    });
    expect(login.status).toBe(200);
    const pudongOnlyToken = login.json.data.tokens.accessToken as string;

    const blocked = await req('GET', `/api/v1/rooms/${roomId}/profile`, { token: pudongOnlyToken });
    expect(blocked.status).toBe(404);

    const xuhuiPosRes = await req('POST', '/api/v1/rbac/positions', {
      token: adminToken,
      body: {
        roleCode: `QFT-XF2-${stamp}`,
        roleName: `仅徐汇店-${stamp}`,
        dataRange: 'STORE',
        viewHousingDataMode: 1,
        authCodes: ['lease:housing:view', 'whole_look_tenant_info', 'contract:treaty:view'],
        fieldMaskingConfig: {},
        corePermissions: {
          WHOLE: CORE_SLICE_ALL_VISIBLE,
          JOINT: CORE_SLICE_ALL_VISIBLE,
          CENTRALIZED: CORE_SLICE_ALL_VISIBLE,
        },
        visibleRangePolicy: {
          viewRefineDataMode: 1,
          primaryScopeMode: 'ALL',
          canSeeCityIds: [],
          canSeeStoreIds: [DEMO_IDS.storeXuhui],
          canSeeStoreGroupIds: [],
          canSeeOtherDepositStatus: false,
          canSeeOtherTreatCheckOut: false,
          canSeeOtherTreatBarter: false,
          canSeeOtherTreatSublease: false,
          canSeeRoomIsFreeze: false,
          otherStoreCityIds: [],
          otherStoreIds: [],
          otherStoreGroupIds: [],
          otherStoreNotRented: false,
          otherStoreOneselfDepositStatus: false,
          otherStoreOneselfAlreadyRented: false,
          otherStoreOneselfAlreadyRecv: false,
          otherStoreOtherTreatCheckOut: false,
          otherStoreOtherTreatBarter: false,
          otherStoreOtherTreatSublease: false,
          otherStoreRoomIsFreeze: false,
        },
      },
    });
    expect(xuhuiPosRes.status).toBe(201);
    createdPositionIds.push(xuhuiPosRes.json.data.id as string);
    const xuhuiUserId = randomUUID();
    const xuhuiMemberId = randomUUID();
    createdUserIds.push(xuhuiUserId);
    createdMemberIds.push(xuhuiMemberId);
    const xuhuiUsername = `qft.xf.xh.${stamp}@demo.local`;
    await tenantPrisma.runtime.userAccount.create({
      data: {
        id: xuhuiUserId,
        username: xuhuiUsername,
        realName: '徐汇仅门店',
        phoneEncrypted: `enc-${xuhuiUserId}`,
        phoneHash: `ph-${xuhuiUserId}`,
        phoneMasked: '138****2222',
        passwordHash: hashPassword(SEED_PASSWORD),
        status: 'ACTIVE',
      },
    });
    await tenantPrisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
      await tx.companyMember.create({
        data: {
          id: xuhuiMemberId,
          companyId: DEMO_IDS.companyAlpha,
          userId: xuhuiUserId,
          displayName: '徐汇仅门店',
          userNumber: `QFTXHXH${stamp}`,
          departmentId: DEMO_IDS.deptAlphaPudong,
          storeId: DEMO_IDS.storeXuhui,
          positionId: xuhuiPosRes.json.data.id,
          employmentStatus: 'ACTIVE',
        },
      });
    });
    const xuhuiLogin = await req('POST', '/api/v1/auth/login', {
      body: { account: xuhuiUsername, password: SEED_PASSWORD, companyId: DEMO_IDS.companyAlpha },
    });
    expect(xuhuiLogin.status).toBe(200);
    const xuhuiToken = xuhuiLogin.json.data.tokens.accessToken as string;

    const allowed = await req('GET', `/api/v1/rooms/${roomId}/profile`, { token: xuhuiToken });
    expect(allowed.status).toBe(200);
    expect(allowed.json.data.followUps.length).toBeGreaterThanOrEqual(1);
  });
});