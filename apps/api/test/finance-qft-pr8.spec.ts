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

describe('QFT PR8 流水账审核链 / 冲红 / 未出帐', () => {
  let app: NestFastifyApplication;
  let prisma: TenantPrismaService;
  let adminToken = '';
  let feeSubjectId = '';
  let defaultStoreId = '';

  async function req(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    opts?: { token?: string; body?: unknown; headers?: Record<string, string> },
  ) {
    const res = await app.inject({
      method,
      url,
      headers: {
        ...(opts?.token ? { authorization: `Bearer ${opts.token}` } : {}),
        ...(opts?.body ? { 'content-type': 'application/json' } : {}),
        'idempotency-key': randomUUID(),
        ...(opts?.headers || {}),
      },
      payload: opts?.body ? JSON.stringify(opts.body) : undefined,
    });
    const json = res.body ? JSON.parse(res.body) : null;
    return { status: res.statusCode, json };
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

    const login = await req('POST', '/api/v1/auth/login', {
      body: { account: 'admin@demo.local', password: 'DemoPass123!', companyId: DEMO_IDS.companyAlpha },
    });
    expect(login.status).toBe(200);
    adminToken = login.json.data.tokens.accessToken;

    await prisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
      const subject = await tx.feeSubject.findFirstOrThrow({ where: { tradeDirection: 'RECEIVABLE' } });
      feeSubjectId = subject.id;
      const store = await tx.storeFront.findFirstOrThrow({ where: { companyId: DEMO_IDS.companyAlpha } });
      defaultStoreId = store.id;
    });
  });

  afterAll(async () => {
    await app.close();
  });

  async function createPendingFlow() {
    const tag = randomUUID().slice(0, 8);
    const billRes = await req('POST', '/api/v1/finance/bills', {
      token: adminToken,
      body: {
        storeId: defaultStoreId,
        tradeDirection: 'RECEIVABLE',
        sourceType: 'MANUAL_ENTRY',
        counterpartyType: 'OTHER',
        counterpartyName: `PR8假数据对象-${tag}`,
        propertyAddressSnapshot: '示例小区A 1栋101',
        tradeDate: '2032-06-01',
        settleImmediately: true,
        paymentMethodCode: 'cash',
        items: [
          {
            feeSubjectId,
            itemTradeDate: '2032-06-01',
            amount: '120.50',
            costBearingParty: 'TENANT',
            remark: 'PR8 审核链测试',
          },
        ],
      },
    });
    expect(billRes.status).toBe(201);
    const flowsRes = await req(
      'GET',
      `/api/v1/finance/flows?keyword=${encodeURIComponent(`PR8假数据对象-${tag}`)}&pageSize=10`,
      { token: adminToken },
    );
    expect(flowsRes.status).toBe(200);
    const row = flowsRes.json.data[0];
    expect(row?.auditStatus).toBe('PENDING');
    return row as { id: string; version: number };
  }

  it('拒绝跳级复核（须先审核）', async () => {
    const flow = await createPendingFlow();
    const skip = await req('POST', `/api/v1/finance/flows/${flow.id}/audit-transition`, {
      token: adminToken,
      body: { stage: 'REVIEW', decision: 'APPROVED', version: flow.version },
    });
    expect(skip.status).toBe(409);
  });

  it('审核→复核→出纳后自动隐藏终审（finalAuditStatus=SKIPPED）', async () => {
    const flow = await createPendingFlow();
    const t1 = await req('POST', `/api/v1/finance/flows/${flow.id}/audit-transition`, {
      token: adminToken,
      body: { stage: 'AUDIT', decision: 'APPROVED', version: flow.version },
    });
    expect(t1.status).toBe(200);
    const t2 = await req('POST', `/api/v1/finance/flows/${flow.id}/audit-transition`, {
      token: adminToken,
      body: { stage: 'REVIEW', decision: 'APPROVED', version: t1.json.data.version },
    });
    expect(t2.status).toBe(200);
    const t3 = await req('POST', `/api/v1/finance/flows/${flow.id}/audit-transition`, {
      token: adminToken,
      body: { stage: 'CASHIER', decision: 'APPROVED', version: t2.json.data.version },
    });
    expect(t3.status).toBe(200);
    expect(t3.json.data.cashierStatus).toBe('APPROVED');
    expect(t3.json.data.finalAuditStatus).toBe('SKIPPED');
  });

  it('批量审核接口按目标阶段推进', async () => {
    const flow = await createPendingFlow();
    const batch = await req('POST', '/api/v1/finance/flows/batch-audit-transition', {
      token: adminToken,
      body: { flowIds: [flow.id], targetStage: 'AUDIT', decision: 'APPROVED' },
    });
    expect(batch.status).toBe(200);
    expect(batch.json.data.advancedCount).toBeGreaterThan(0);
  });

  it('冲红新增反向流水且不修改原流水金额', async () => {
    const target = await createPendingFlow();

    const before = await prisma.withTenant(DEMO_IDS.companyAlpha, (tx) =>
      tx.financeFlowRecord.findUniqueOrThrow({ where: { id: target.id } }),
    );
    const originalAmount = before.tradeAmount.toString();

    const rev = await req('POST', `/api/v1/finance/flows/${target.id}/reverse`, {
      token: adminToken,
      body: { reverseReason: 'QFT PR8 假数据冲红测试', version: target.version },
    });
    expect(rev.status).toBe(200);

    const after = await prisma.withTenant(DEMO_IDS.companyAlpha, (tx) =>
      tx.financeFlowRecord.findUniqueOrThrow({ where: { id: target.id } }),
    );
    expect(after.isReversed).toBe(true);
    expect(after.tradeAmount.toString()).toBe(originalAmount);

    const reversal = await prisma.withTenant(DEMO_IDS.companyAlpha, (tx) =>
      tx.financeFlowRecord.findFirst({ where: { reversedFromFlowId: target.id } }),
    );
    expect(reversal).toBeTruthy();
    expect(reversal!.natureCode).toBe('REVERSAL');
  });

  it('未出帐 UNPOSTED 流水可按 ledgerStatus 筛选', async () => {
    const stamp = randomUUID().slice(0, 8);
    await prisma.withTenant(DEMO_IDS.companyAlpha, async (tx) => {
      const store = await tx.storeFront.findFirstOrThrow({ where: { companyId: DEMO_IDS.companyAlpha } });
      await tx.financeFlowRecord.create({
        data: {
          companyId: DEMO_IDS.companyAlpha,
          storeId: store.id,
          serialNumber: `UNPOST-${stamp}`,
          tradeDirection: 'RECEIVABLE',
          paymentMethodCode: 'cash',
          tradeAmount: '88.88',
          ledgerStatus: 'UNPOSTED',
          transactionAt: new Date(),
          remark: 'PR8假数据未出帐占位',
        },
      });
    });

    const listed = await req('GET', '/api/v1/finance/flows?ledgerStatus=UNPOSTED&pageSize=20', { token: adminToken });
    expect(listed.status).toBe(200);
    expect(listed.json.data.some((f: { serialNumber: string }) => f.serialNumber === `UNPOST-${stamp}`)).toBe(true);
  });

  it('账单收支余额统计返回 QFT 口径分组', async () => {
    const summary = await req('GET', '/api/v1/finance/bills/balance-summary', { token: adminToken });
    expect(summary.status).toBe(200);
    expect(summary.json.data.income).toMatchObject({
      pendingRecv: expect.any(String),
      receivable: expect.any(String),
      received: expect.any(String),
    });
    expect(summary.json.data.expense.payable).toEqual(expect.any(String));
  });
});