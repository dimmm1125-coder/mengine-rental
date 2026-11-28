import 'reflect-metadata';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import dotenv from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaClient } from '@mengine/database';
import { DEMO_IDS } from '@mengine/database/scripts/seed-demo';
import { AppModule } from '../src/app.module';
import { TenantPrismaService } from '../src/common/tenant-prisma.service';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

describe('QFT Security Fixes regression suite', () => {
  let app: NestFastifyApplication;
  let tenantPrisma: TenantPrismaService;
  let prisma: PrismaClient;
  let adminToken = '';
  let betaAdminToken = '';
  let agentToken = '';
  const createdHousingIds: string[] = [];
  const createdRoomIds: string[] = [];
  const createdMediaIds: string[] = [];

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
    prisma = tenantPrisma.runtime;

    const adminLogin = await req('POST', '/api/v1/auth/login', {
      body: { account: 'admin@demo.local', password: 'DemoPass123!', companyId: DEMO_IDS.companyAlpha },
    });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.json.data.tokens.accessToken;

    const betaLogin = await req('POST', '/api/v1/auth/login', {
      body: { account: 'admin@demo.local', password: 'DemoPass123!', companyId: DEMO_IDS.companyBeta },
    });
    expect(betaLogin.status).toBe(200);
    betaAdminToken = betaLogin.json.data.tokens.accessToken;

    const agentLogin = await req('POST', '/api/v1/auth/login', {
      body: { account: 'agent@demo.local', password: 'DemoPass123!', companyId: DEMO_IDS.companyAlpha },
    });
    expect(agentLogin.status).toBe(200);
    agentToken = agentLogin.json.data.tokens.accessToken;
  });

  afterAll(async () => {
    for (const id of createdMediaIds) {
      await tenantPrisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
        await tx.roomMediaAsset.deleteMany({ where: { id } }).catch(() => undefined);
      });
    }
    for (const id of createdRoomIds) {
      await tenantPrisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
        await tx.room.updateMany({ where: { id }, data: { deletedAt: new Date() } }).catch(() => undefined);
      });
    }
    for (const id of createdHousingIds) {
      await tenantPrisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
        await tx.housing.updateMany({ where: { id }, data: { deletedAt: new Date() } }).catch(() => undefined);
      });
    }
    await app?.close();
  });

  it('blocks unauthenticated media file access and allows signed mediaAccess URLs', async () => {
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

    const unauth = await req('GET', `/api/v1/media/files/${DEMO_IDS.companyAlpha}/${upload.json.data.fileToken}`, {
      raw: true,
    });
    expect(unauth.status).toBe(401);

    const viaSigned = await req('GET', signedUrl.replace(/^\/api\/v1/, '/api/v1'), { raw: true });
    expect(viaSigned.status).toBe(200);
    expect(viaSigned.headers?.['content-type']).toContain('image');

    const crossTenant = await req(
      'GET',
      signedUrl.replace(/^\/api\/v1/, '/api/v1'),
      { token: betaAdminToken, raw: true },
    );
    expect([403, 404]).toContain(crossTenant.status);
  });

  it('requires FOCUS_ADD_HOUSING for register-project', async () => {
    const res = await req('POST', '/api/v1/housings/register-project', {
      token: agentToken,
      body: {
        storeId: DEMO_IDS.storePudong,
        communityId: DEMO_IDS.communityAlpha1,
        businessType: 'CENTRALIZED',
        trustType: 'LEASED_FROM_LANDLORD',
        houseCode: `QFT-PROJ-${Date.now().toString(36)}`,
        doorNumber: `P-${Date.now().toString(36)}`,
        projectName: '安全测试集中项目',
        salesmanMemberId: DEMO_IDS.memberAlphaAdmin,
      },
    });
    expect(res.status).toBe(403);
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
        ],
      },
    });
    expect(res.status).toBe(400);
    const msg = res.json?.message ?? res.json?.error?.message ?? JSON.stringify(res.json);
    expect(msg).toContain('集中式');
  });

  it('returns per-period grossRentAmount in landlord expend preview', async () => {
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
    expect(stage0.grossRentAmount).toBeTruthy();
    expect(stage0.depositAmount).toBeTruthy();
    expect(stage0.stageAmount).toBeTruthy();
  });
});