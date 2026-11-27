import 'reflect-metadata';
import path from 'node:path';
import dotenv from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_IDS } from '@mengine/database/scripts/seed-demo';
import { AppModule } from '../src/app.module';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

/** PR4：整租 / 合租 / 集中列表 API 按业态与工作范围过滤 */
describe('QFT PR4 租赁列表按业态筛选', () => {
  let app: NestFastifyApplication;
  let adminToken = '';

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
        ...(opts?.body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      payload: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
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

    const login = await req('POST', '/api/v1/auth/login', {
      body: { account: 'admin@demo.local', password: 'DemoPass123!', companyId: DEMO_IDS.companyAlpha },
    });
    expect(login.status).toBe(200);
    adminToken = login.json.data.tokens.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it.each([
    ['WHOLE', 'WHOLE'],
    ['JOINT', 'JOINT'],
    ['CENTRALIZED', 'CENTRALIZED'],
  ] as const)('GET /api/v1/rooms?businessType=%s 仅返回对应业态', async (queryType, rowType) => {
    const res = await req('GET', `/api/v1/rooms?businessType=${queryType}&pageSize=50`, { token: adminToken });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.json.data)).toBe(true);
    if (rowType !== 'CENTRALIZED') {
      expect(res.json.data.length).toBeGreaterThan(0);
    }
    for (const row of res.json.data) {
      expect(row.businessType).toBe(rowType);
    }
  });

  it('GET /api/v1/rooms/statistics 支持 businessType 与列表口径一致', async () => {
    const list = await req('GET', '/api/v1/rooms?businessType=JOINT&pageSize=5', { token: adminToken });
    const stats = await req('GET', '/api/v1/rooms/statistics?businessType=JOINT', { token: adminToken });
    expect(list.status).toBe(200);
    expect(stats.status).toBe(200);
    expect(list.json.meta.pagination.total).toBe(stats.json.data.totalRooms);
  });
});