import 'reflect-metadata';
import path from 'node:path';
import dotenv from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_IDS } from '@mengine/database/scripts/seed-demo';
import { AppModule } from '../src/app.module';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

/**
 * 9.6 复审 #3/#4：个人视图保存不得用过期载荷覆盖最新配置，
 * 只改列设置时必须保留原有名称、筛选与非默认标记。
 */
describe('个人视图保存的并发与字段保留', () => {
  let app: NestFastifyApplication;
  let adminToken = '';
  const viewCode = `TEST_ROOM_CONCURRENCY_${Date.now()}`;
  const createdIds: string[] = [];

  async function req(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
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
    for (const id of createdIds) {
      await req('DELETE', `/api/v1/views/${viewCode}/${id}`, { token: adminToken });
    }
    await app.close();
  });

  it('带版本更新：过期载荷返回 409，不覆盖最新配置，并保留原筛选与名称', async () => {
    const created = await req('POST', `/api/v1/views/${viewCode}`, {
      token: adminToken,
      body: {
        scope: 'PERSONAL',
        viewName: '我的房态',
        isDefault: false,
        rowHeight: 'COMPACT',
        filterConfig: { frozenColCount: 1, leaseState: 'VACANT', hiddenTabs: ['bill'] },
        columnConfig: [{ key: 'storeName', label: '店面', visible: true }],
      },
    });
    expect([200, 201]).toContain(created.status);
    const viewId = created.json.data.id as string;
    createdIds.push(viewId);
    expect(created.json.data.updatedAt).toBeTruthy();

    const listed = await req('GET', `/api/v1/views/${viewCode}`, { token: adminToken });
    expect(listed.status).toBe(200);
    const snapshot = (listed.json.data as Array<{ id: string; updatedAt: string }>).find(
      (view) => view.id === viewId,
    );
    expect(snapshot).toBeTruthy();
    const firstVersion = snapshot!.updatedAt;

    // 最新一笔保存：只改列 / 冻结数 / 行高，名称与非默认标记原样带回。
    const saved = await req('PUT', `/api/v1/views/${viewCode}/${viewId}`, {
      token: adminToken,
      body: {
        scope: 'PERSONAL',
        viewName: '我的房态',
        isDefault: false,
        rowHeight: 'RELAXED',
        filterConfig: { frozenColCount: 2 },
        columnConfig: [{ key: 'storeName', label: '店面', visible: true }],
        expectedUpdatedAt: firstVersion,
      },
    });
    expect(saved.status).toBe(200);
    expect(saved.json.data.viewName).toBe('我的房态');
    expect(saved.json.data.isDefault).toBe(false);
    expect(saved.json.data.rowHeight).toBe('RELAXED');
    // 服务端合并筛选配置：原有 leaseState / hiddenTabs 不丢，只覆写 frozenColCount。
    expect(saved.json.data.filterConfig).toEqual({
      frozenColCount: 2,
      leaseState: 'VACANT',
      hiddenTabs: ['bill'],
    });
    const latestVersion = saved.json.data.updatedAt as string;
    expect(latestVersion).not.toBe(firstVersion);

    // 较早的保存晚到：仍带第一次读取到的版本号，必须被拒绝。
    const stale = await req('PUT', `/api/v1/views/${viewCode}/${viewId}`, {
      token: adminToken,
      body: {
        scope: 'PERSONAL',
        viewName: '默认房态列',
        isDefault: true,
        rowHeight: 'COMPACT',
        filterConfig: { frozenColCount: 0 },
        columnConfig: [{ key: 'storeName', label: '店面', visible: false }],
        expectedUpdatedAt: firstVersion,
      },
    });
    expect(stale.status).toBe(409);

    // 最新配置没有被旧载荷覆盖。
    const after = await req('GET', `/api/v1/views/${viewCode}`, { token: adminToken });
    const current = (
      after.json.data as Array<{
        id: string;
        viewName: string;
        isDefault: boolean;
        rowHeight: string;
        filterConfig: Record<string, unknown>;
        updatedAt: string;
      }>
    ).find((view) => view.id === viewId)!;
    expect(current.viewName).toBe('我的房态');
    expect(current.isDefault).toBe(false);
    expect(current.rowHeight).toBe('RELAXED');
    expect(current.filterConfig).toEqual({
      frozenColCount: 2,
      leaseState: 'VACANT',
      hiddenTabs: ['bill'],
    });
    expect(current.updatedAt).toBe(latestVersion);

    // 不带版本号的旧调用仍可整份更新（兼容既有客户端）。
    const legacy = await req('PUT', `/api/v1/views/${viewCode}/${viewId}`, {
      token: adminToken,
      body: {
        scope: 'PERSONAL',
        viewName: '我的房态',
        isDefault: false,
        rowHeight: 'DEFAULT',
        filterConfig: { frozenColCount: 1 },
        columnConfig: [],
      },
    });
    expect(legacy.status).toBe(200);
    expect(legacy.json.data.rowHeight).toBe('DEFAULT');
    // 不带版本号也仍保留原有筛选键。
    expect(legacy.json.data.filterConfig).toEqual({
      frozenColCount: 1,
      leaseState: 'VACANT',
      hiddenTabs: ['bill'],
    });
  });
});