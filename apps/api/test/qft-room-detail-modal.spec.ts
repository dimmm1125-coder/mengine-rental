import 'reflect-metadata';
import path from 'node:path';
import dotenv from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEMO_IDS } from '@mengine/database/scripts/seed-demo';
import { AppModule } from '../src/app.module';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

describe('QFT 房间详情弹窗 API', () => {
  let app: NestFastifyApplication;
  let adminToken = '';

  async function req(
    method: 'GET' | 'POST' | 'PUT',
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
    return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null };
  }

  beforeAll(async () => {
    app = await NestFactory.create<NestFastifyApplication>(
      AppModule,
      new FastifyAdapter({ logger: false }),
      { logger: false },
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    const login = await req('POST', '/api/v1/auth/login', {
      body: { account: 'admin@demo.local', password: 'DemoPass123!', companyId: DEMO_IDS.companyAlpha },
    });
    expect(login.status).toBe(200);
    adminToken = login.json.data.tokens.accessToken;
    const workCtx = await req('PUT', '/api/v1/auth/work-context', {
      token: adminToken,
      body: { mode: 'COMPANY' },
    });
    expect(workCtx.status).toBe(200);
  });

  it('GET /qft-replica/rooms/:id/detail-modal 返回弹窗标题、四块已采面与右栏', async () => {
    const roomId = DEMO_IDS.roomAlphaXuhuiLeased;
    const res = await req('GET', `/api/v1/qft-replica/rooms/${roomId}/detail-modal`, { token: adminToken });
    expect(res.status).toBe(200);
    const data = res.json.data;
    expect(data.modalTitle).toBeTruthy();
    expect(data.roomInfo?.basic).toBeTruthy();
    expect(Array.isArray(data.tenantBills)).toBe(true);
    expect(Array.isArray(data.followUps)).toBe(true);
    expect(Array.isArray(data.memos)).toBe(true);
    expect(data.rightRail?.lockLabel).toMatch(/已安装|未安装/);
    expect(data.placeholderTabs).toContain('finance_flows');
  });

  it('无权访问的房间返回 404', async () => {
    const res = await req('GET', `/api/v1/qft-replica/rooms/${crypto.randomUUID()}/detail-modal`, { token: adminToken });
    expect(res.status).toBe(404);
  });
});