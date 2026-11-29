import 'reflect-metadata';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import dotenv from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_IDS } from '@mengine/database/scripts/seed-demo';
import { AppModule } from '../src/app.module';
import { TenantPrismaService } from '../src/common/tenant-prisma.service';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const stamp = randomUUID().slice(0, 8);
const CORE_TAG = `测试-勿用-未出纳-${stamp}`;
const PENDING_SERIAL = `${CORE_TAG}-PENDING`;
const APPROVED_SERIAL = `${CORE_TAG}-APPROVED`;
const REVERSED_SERIAL = `${CORE_TAG}-REVERSED`;
const OTHER_STORE_TAG = `测试-勿用-他店-${stamp}`;
const OTHER_STORE_SERIAL = `${OTHER_STORE_TAG}-PENDING`;
const CASHIER_TAG = `测试-勿用-转出纳-${stamp}`;
const CASHIER_SERIAL = `${CASHIER_TAG}-PENDING`;

function requireE2ESeedPassword(): string {
  const value = process.env.E2E_SEED_PASSWORD;
  if (!value) {
    throw new Error('E2E_SEED_PASSWORD must be set for finance-unposted-cashier.spec.ts');
  }
  return value;
}

const SEED_PASSWORD = requireE2ESeedPassword();

describe('未出纳财务：cashierStatus 筛选', () => {
  let app: NestFastifyApplication;
  let prisma: TenantPrismaService;
  let adminToken = '';
  let agentToken = '';
  let xuhuiManagerToken = '';
  const createdFlowIds: string[] = [];

  async function req(
    method: 'GET' | 'POST',
    url: string,
    opts?: { token?: string; body?: unknown },
  ) {
    const res = await app.inject({
      method,
      url,
      headers: {
        ...(opts?.token ? { authorization: `Bearer ${opts.token}` } : {}),
        ...(opts?.body ? { 'content-type': 'application/json' } : {}),
        'idempotency-key': randomUUID(),
      },
      payload: opts?.body ? JSON.stringify(opts.body) : undefined,
    });
    return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null };
  }

  async function login(account: string) {
    const res = await req('POST', '/api/v1/auth/login', {
      body: { account, password: SEED_PASSWORD, companyId: DEMO_IDS.companyAlpha },
    });
    expect(res.status).toBe(200);
    return res.json.data.tokens.accessToken as string;
  }

  async function createFlow(input: {
    serialNumber: string;
    storeId: string;
    cashierStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
    isReversed?: boolean;
    auditStatus?: 'PENDING' | 'APPROVED';
    reviewStatus?: 'PENDING' | 'APPROVED';
  }) {
    const row = await prisma.withTenant(DEMO_IDS.companyAlpha, (tx) =>
      tx.financeFlowRecord.create({
        data: {
          companyId: DEMO_IDS.companyAlpha,
          storeId: input.storeId,
          serialNumber: input.serialNumber,
          tradeDirection: 'RECEIVABLE',
          paymentMethodCode: 'cash',
          tradeAmount: '12.34',
          natureCode: 'NORMAL',
          auditStatus: input.auditStatus ?? 'PENDING',
          reviewStatus: input.reviewStatus ?? 'PENDING',
          cashierStatus: input.cashierStatus,
          isReversed: input.isReversed ?? false,
          remark: input.serialNumber,
          transactionAt: new Date('2026-11-20T08:00:00.000Z'),
        },
      }),
    );
    createdFlowIds.push(row.id);
    return row;
  }

  beforeAll(async () => {
    app = await NestFactory.create<NestFastifyApplication>(
      AppModule,
      new FastifyAdapter({ logger: false }),
      { logger: false },
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(TenantPrismaService);

    adminToken = await login('admin@demo.local');
    agentToken = await login('agent@demo.local');
    xuhuiManagerToken = await login('manager@demo.local');

    await createFlow({
      serialNumber: PENDING_SERIAL,
      storeId: DEMO_IDS.storePudong,
      cashierStatus: 'PENDING',
    });
    await createFlow({
      serialNumber: APPROVED_SERIAL,
      storeId: DEMO_IDS.storePudong,
      cashierStatus: 'APPROVED',
      auditStatus: 'APPROVED',
      reviewStatus: 'APPROVED',
    });
    await createFlow({
      serialNumber: REVERSED_SERIAL,
      storeId: DEMO_IDS.storePudong,
      cashierStatus: 'REJECTED',
      isReversed: true,
    });
    await createFlow({
      serialNumber: OTHER_STORE_SERIAL,
      storeId: DEMO_IDS.storeXuhui,
      cashierStatus: 'PENDING',
    });
  });

  afterAll(async () => {
    if (createdFlowIds.length > 0) {
      await prisma.withTenant(DEMO_IDS.companyAlpha, (tx) =>
        tx.financeFlowRecord.deleteMany({ where: { id: { in: createdFlowIds } } }),
      );
    }
    await app.close();
  });

  it('cashierStatus=PENDING 只返回出纳未完成的流水', async () => {
    const res = await req(
      'GET',
      `/api/v1/finance/flows?cashierStatus=PENDING&keyword=${encodeURIComponent(CORE_TAG)}&pageSize=20`,
      { token: adminToken },
    );
    expect(res.status).toBe(200);
    expect(res.json.data.map((row: { serialNumber: string }) => row.serialNumber)).toEqual([PENDING_SERIAL]);
  });

  it('cashierStatus=APPROVED 只返回出纳已完成的流水', async () => {
    const res = await req(
      'GET',
      `/api/v1/finance/flows?cashierStatus=APPROVED&keyword=${encodeURIComponent(CORE_TAG)}&pageSize=20`,
      { token: adminToken },
    );
    expect(res.status).toBe(200);
    expect(res.json.data.map((row: { serialNumber: string }) => row.serialNumber)).toEqual([APPROVED_SERIAL]);
  });

  it('前端同款 cashierStatus=PENDING&natureCode=NORMAL 不返回已冲红流水', async () => {
    const res = await req(
      'GET',
      `/api/v1/finance/flows?cashierStatus=PENDING&natureCode=NORMAL&keyword=${encodeURIComponent(CORE_TAG)}&pageSize=20`,
      { token: adminToken },
    );
    expect(res.status).toBe(200);
    expect(res.json.data.map((row: { serialNumber: string }) => row.serialNumber)).toEqual([PENDING_SERIAL]);
    expect(res.json.data.some((row: { serialNumber: string }) => row.serialNumber === REVERSED_SERIAL)).toBe(false);
  });

  it('流水汇总沿用 cashierStatus 筛选', async () => {
    const res = await req(
      'GET',
      `/api/v1/finance/flows/summary?cashierStatus=PENDING&keyword=${encodeURIComponent(CORE_TAG)}`,
      { token: adminToken },
    );
    expect(res.status).toBe(200);
    expect(res.json.data.totalCount).toBe(1);
    expect(res.json.data.incomeTotal).toBe('12.34');
  });

  it('非法 cashierStatus 返回 400 且文案精确', async () => {
    const res = await req('GET', '/api/v1/finance/flows?cashierStatus=abc', { token: adminToken });
    expect(res.status).toBe(400);
    expect(res.json.error.message).toBe('cashierStatus 必须为 PENDING 或 APPROVED');
  });

  it('没有流水查看权限的角色返回 403', async () => {
    const res = await req('GET', '/api/v1/finance/flows?cashierStatus=PENDING', { token: agentToken });
    expect(res.status).toBe(403);
  });

  it('徐汇店长只看到本店流水，看不到浦东本店流水（双向）', async () => {
    const otherStore = await req(
      'GET',
      `/api/v1/finance/flows?cashierStatus=PENDING&keyword=${encodeURIComponent(CORE_TAG)}&pageSize=20`,
      { token: xuhuiManagerToken },
    );
    expect(otherStore.status).toBe(200);
    expect(otherStore.json.data).toEqual([]);

    const ownStore = await req(
      'GET',
      `/api/v1/finance/flows?cashierStatus=PENDING&keyword=${encodeURIComponent(OTHER_STORE_TAG)}&pageSize=20`,
      { token: xuhuiManagerToken },
    );
    expect(ownStore.status).toBe(200);
    expect(ownStore.json.data.map((row: { serialNumber: string }) => row.serialNumber)).toEqual([
      OTHER_STORE_SERIAL,
    ]);
  });

  it('批量出纳成功后该流水不再出现在 cashierStatus=PENDING 列表', async () => {
    const target = await createFlow({
      serialNumber: CASHIER_SERIAL,
      storeId: DEMO_IDS.storePudong,
      cashierStatus: 'PENDING',
      auditStatus: 'APPROVED',
      reviewStatus: 'APPROVED',
    });

    const before = await req(
      'GET',
      `/api/v1/finance/flows?cashierStatus=PENDING&keyword=${encodeURIComponent(CASHIER_TAG)}&pageSize=20`,
      { token: adminToken },
    );
    expect(before.status).toBe(200);
    expect(before.json.data.map((row: { serialNumber: string }) => row.serialNumber)).toEqual([CASHIER_SERIAL]);

    const batch = await req('POST', '/api/v1/finance/flows/batch-audit-transition', {
      token: adminToken,
      body: { flowIds: [target.id], targetStage: 'CASHIER', decision: 'APPROVED' },
    });
    expect(batch.status).toBe(200);
    expect(batch.json.data.advancedCount).toBe(1);
    expect(batch.json.data.errors).toEqual([]);

    const after = await req(
      'GET',
      `/api/v1/finance/flows?cashierStatus=PENDING&keyword=${encodeURIComponent(CASHIER_TAG)}&pageSize=20`,
      { token: adminToken },
    );
    expect(after.status).toBe(200);
    expect(after.json.data).toEqual([]);
  });
});