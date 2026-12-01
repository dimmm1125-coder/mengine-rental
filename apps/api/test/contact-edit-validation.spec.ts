import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DEMO_IDS } from '@mengine/database/scripts/seed-demo';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { TenantPrismaService } from '../src/common/tenant-prisma.service';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

describe('联系方式编辑拒绝控制字符、格式字符和空白拆开的掩码', () => {
  let app: NestFastifyApplication;
  let prisma: TenantPrismaService;
  let token: string;
  const companyId = DEMO_IDS.companyAlpha;
  const tag = randomUUID().slice(0, 8);
  const created: string[] = [];
  const phoneCases = [
    '138\u007f12340000',
    '138\u000012340000',
    '138\u001f12340000',
    '138\u009f12340000',
    '\u007f\u001f\u009f'.repeat(2),
    '\t13812340000',
    '13812 340000',
    '13812\u2060340000',
    '138**\u007f**0000',
    '138**\u2003**0000',
    '138**\u2060**0000',
  ];
  const nameCases = ['\u007f', '\u001f', '\u009f', '王\u007f玲', '王\u0000玲', '王* *', '王*\u2003*', '王*\u2060*'];

  function req(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, body?: Record<string, unknown>) {
    return app.inject({
      method,
      url,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'idempotency-key': randomUUID() },
      payload: body,
    });
  }

  async function create(url: string, body: Record<string, unknown>): Promise<string> {
    const response = await req('POST', url, body);
    expect(response.statusCode, response.body).toBe(201);
    const id = response.json().data.id as string;
    created.push(`${url}/${id}`);
    return id;
  }

  async function expectRejectedEdits(
    url: string,
    readContact: () => Promise<unknown>,
    fields: { phone: string; name: string },
    methods: ReadonlyArray<'PUT' | 'PATCH'> = ['PATCH'],
    extraPhoneCases: string[] = [],
  ): Promise<void> {
    const before = await readContact();
    for (const method of methods) {
      for (const [field, values] of [[fields.phone, [...phoneCases, ...extraPhoneCases]], [fields.name, nameCases]] as const) {
        for (const value of values) {
          const body = { [field]: value };
          const result = await req(method, url, body);
          expect(result.statusCode, `${method} ${JSON.stringify(body)} ${result.body}`).toBe(400);
          if (value.includes('*')) expect(result.json().error.message).toMatch(/为脱敏占位/u);
          expect(await readContact()).toStrictEqual(before);
        }
      }
    }
  }

  beforeAll(async () => {
    app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(), { logger: false });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(TenantPrismaService);

    const login = await req('POST', '/api/v1/auth/login', {
      account: 'admin@demo.local', password: process.env.E2E_SEED_PASSWORD, companyId,
    });
    expect(login.statusCode, login.body).toBe(200);
    token = login.json().data.tokens.accessToken as string;
    const context = await req('PUT', '/api/v1/auth/work-context', { mode: 'COMPANY' });
    expect(context.statusCode, context.body).toBe(200);
  });

  afterAll(async () => {
    if (!app) return;
    try {
      for (const url of created.reverse()) {
        const response = await req('DELETE', url);
        expect(response.statusCode, response.body).toBe(url.startsWith('/api/v1/crm/') ? 204 : 200);
      }
    } finally {
      await app.close();
    }
  });

  it('储备客源拒绝非法姓名和电话，保留密文、哈希、去重键与掩码', async () => {
    const url = '/api/v1/crm/reserve-customers';
    const id = await create(url, {
      storeId: DEMO_IDS.storePudong,
      clientSurname: `测试-勿用${tag}`,
      phone: `139${randomInt(10_000_000, 100_000_000)}`,
    });
    const readContact = () => prisma.withTenant(companyId, (tx) => tx.reserveCustomer.findUniqueOrThrow({
      where: { id },
      select: { clientSurname: true, phoneEncrypted: true, phoneHash: true, phoneDedupeKey: true, phoneMasked: true },
    }));
    await expectRejectedEdits(`${url}/${id}`, readContact, { phone: 'phone', name: 'clientSurname' }, ['PATCH'], [
      '\u007f', '\u001f', '\u009f', '\u200313812340000', '13812\u3000340000',
    ]);
  });

  it('储备房源拒绝非法业主姓名和电话，保留原联系方式', async () => {
    const url = '/api/v1/crm/reserve-housings';
    const id = await create(url, {
      storeId: DEMO_IDS.storePudong,
      businessType: 'WHOLE',
      propertyAddress: `测试-勿用房源${tag}`,
      ownerSurname: '测试业主',
      ownerPhone: '13900000061',
    });
    const readContact = () => prisma.withTenant(companyId, (tx) => tx.reserveHousing.findUniqueOrThrow({
      where: { id }, select: { ownerSurname: true, ownerPhoneEncrypted: true, ownerPhoneMasked: true },
    }));
    await expectRejectedEdits(`${url}/${id}`, readContact, { phone: 'ownerPhone', name: 'ownerSurname' });
  });

  it('供应商及工人的 PATCH 和 PUT 都拒绝非法姓名和电话，保留原联系方式', async () => {
    const suppliersUrl = '/api/v1/suppliers';
    const supplierId = await create(suppliersUrl, {
      supplierName: `测试-勿用供应商${tag}`, contactName: '测试联系人', contactPhone: '13900000062',
    });
    const supplierUrl = `${suppliersUrl}/${supplierId}`;
    const workersUrl = `${supplierUrl}/workers`;
    const workerId = await create(workersUrl, { supplierId, workerName: '测试工人', workerPhone: '13900000063' });
    const readContact = () => prisma.withTenant(companyId, (tx) => tx.supplier.findUniqueOrThrow({
      where: { id: supplierId },
      select: {
        contactName: true, contactPhoneEncrypted: true, contactPhoneHash: true, contactPhoneMasked: true,
        workers: {
          where: { id: workerId },
          select: { workerName: true, phoneEncrypted: true, phoneHash: true, phoneMasked: true },
        },
      },
    }));
    await expectRejectedEdits(supplierUrl, readContact, { phone: 'contactPhone', name: 'contactName' }, ['PATCH', 'PUT']);
    await expectRejectedEdits(`${workersUrl}/${workerId}`, readContact, { phone: 'workerPhone', name: 'workerName' }, ['PATCH', 'PUT']);
  });

  it('员工编辑拒绝非法姓名和电话，保留员工和账号中的原联系方式', async () => {
    const url = '/api/v1/rbac/employees';
    const id = await create(url, {
      realName: `测试-勿用员工${tag}`,
      phone: `137${randomInt(10_000_000, 100_000_000)}`,
      positionId: DEMO_IDS.posAlphaStoreMgr,
      storeId: DEMO_IDS.storePudong,
    });
    const readContact = () => prisma.withTenant(companyId, (tx) => tx.companyMember.findUniqueOrThrow({
      where: { id },
      select: { displayName: true, user: { select: { realName: true, phoneEncrypted: true, phoneHash: true, phoneMasked: true } } },
    }));
    await expectRejectedEdits(`${url}/${id}`, readContact, { phone: 'phone', name: 'realName' });
  });
});
