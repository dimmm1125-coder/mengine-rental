import 'reflect-metadata';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import dotenv from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_IDS } from '@mengine/database/scripts/seed-demo';
import { AppModule } from '../src/app.module';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

describe('mengine-rental Core 5-Domain NestJS Fastify E2E (Live PostgreSQL 16 FORCE RLS)', () => {
  let app: NestFastifyApplication;
  let adminAlphaToken = '';

  async function req(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, opts?: { token?: string; body?: unknown; headers?: Record<string, string> }) {
    const res = await app.inject({
      method,
      url,
      headers: {
        ...(opts?.token ? { authorization: `Bearer ${opts.token}` } : {}),
        ...(opts?.body ? { 'content-type': 'application/json' } : {}),
        ...(opts?.headers || {}),
      },
      payload: opts?.body ? JSON.stringify(opts.body) : undefined,
    });
    const text = res.body;
    const json = text ? JSON.parse(text) : null;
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
  });

  afterAll(async () => {
    await app.close();
  });

  it('enforces multi-company auth switching and strict cross-tenant RLS isolation', async () => {
    const loginRes = await req('POST', '/api/v1/auth/login', {
      body: { account: 'admin@demo.local', password: 'DemoPass123!', companyId: DEMO_IDS.companyAlpha },
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.json.data.availableCompanies.length).toBe(2);
    adminAlphaToken = loginRes.json.data.tokens.accessToken;

    // Switch to Demo Beta
    const switchRes = await req('POST', '/api/v1/auth/switch-company', {
      token: adminAlphaToken,
      body: { companyId: DEMO_IDS.companyBeta },
    });
    expect(switchRes.status).toBe(200);
    const betaToken = switchRes.json.data.accessToken;

    // Previous Alpha token is invalidated as soon as session switched to Beta!
    const staleAlphaRes = await req('GET', '/api/v1/auth/me', { token: adminAlphaToken });
    expect(staleAlphaRes.status).toBe(401);

    // Beta token MUST NOT see Alpha's room or bill (RLS enforces 404)
    const crossRoom = await req('GET', `/api/v1/rooms/${DEMO_IDS.roomAlphaJointA}`, { token: betaToken });
    expect(crossRoom.status).toBe(404);
    const crossBill = await req('GET', `/api/v1/finance/bills/${DEMO_IDS.billAlphaPending}`, { token: betaToken });
    expect(crossBill.status).toBe(404);

    // Beta token sees Beta room
    const betaRoom = await req('GET', `/api/v1/rooms/${DEMO_IDS.roomBetaWhole1}`, { token: betaToken });
    expect(betaRoom.status).toBe(200);

    // Switch back cleanly and refresh fresh adminAlphaToken
    const backRes = await req('POST', '/api/v1/auth/switch-company', {
      token: betaToken,
      body: { companyId: DEMO_IDS.companyAlpha },
    });
    expect(backRes.status).toBe(200);
    adminAlphaToken = backRes.json.data.accessToken;
  });

  it('enforces 16-flag VisibleRangePolicy & physical server-side field masking for restricted agent', async () => {
    const loginAgent = await req('POST', '/api/v1/auth/login', {
      body: { account: 'agent@demo.local', password: 'DemoPass123!' },
    });
    expect(loginAgent.status).toBe(200);
    const agentToken = loginAgent.json.data.tokens.accessToken;

    const roomsRes = await req('GET', '/api/v1/rooms?pageSize=100', { token: agentToken });
    const statsRes = await req('GET', '/api/v1/rooms/statistics', { token: agentToken });
    expect(roomsRes.status).toBe(200);
    expect(statsRes.status).toBe(200);

    const visibleIds = roomsRes.json.data.map((r: { id: string }) => r.id);
    // List count MUST exactly match statistics totalRooms (shared DataScopePredicateBuilder)
    expect(roomsRes.json.meta.pagination.total).toBe(statsRes.json.data.totalRooms);
    // Frozen room managed by another manager MUST be excluded because canSeeRoomIsFreeze=false
    expect(visibleIds).not.toContain(DEMO_IDS.roomAlphaFrozen);
    // Floor price MUST be physically stripped on server & _fieldPermissions set to false
    for (const r of roomsRes.json.data) {
      expect(r.ownerFloorPrice).toBeNull();
      expect(r._fieldPermissions.viewHouseJoePrice).toBe(false);
    }
  });

  it('resolves 4-tier rule inheritance (STORE overrides COMPANY) with source provenance', async () => {
    const putRule = await req('PUT', `/api/v1/rules/STORE/${DEMO_IDS.storePudong}`, {
      token: adminAlphaToken,
      body: {
        ruleDomain: 'RENTAL_DEFAULT',
        businessType: 'WHOLE',
        ruleKey: 'rental_defaults:WHOLE',
        rulePayload: { burnHouseWarnDays: 18 },
      },
    });
    expect(putRule.status).toBe(200);

    const eff = await req(
      'GET',
      `/api/v1/rules/effective?ruleDomain=RENTAL_DEFAULT&businessType=WHOLE&storeId=${DEMO_IDS.storePudong}`,
      { token: adminAlphaToken },
    );
    expect(eff.status).toBe(200);
    const entry = eff.json.data.find((e: { ruleKey: string }) => e.ruleKey === 'rental_defaults:WHOLE');
    expect(entry.sourceScope).toBe('STORE');
    expect(entry.effectiveValue.burnHouseWarnDays).toBe(18);
    expect(entry.effectiveValue.tenantsAdvanceDays).toBe(15);
    expect(entry.keySources.burnHouseWarnDays).toBe('STORE');
    expect(entry.keySources.tenantsAdvanceDays).toBe('COMPANY');
  });

  it('executes complete vertical lifecycle: housing -> contract -> sign -> settle (idempotent) -> 4-stage flow audit -> reverse + audit alert -> checkout', async () => {
    const uniqueSuffix = randomUUID().slice(0, 6).toUpperCase();
    // 1. Create housing + 1 room
    const hRes = await req('POST', '/api/v1/housings', {
      token: adminAlphaToken,
      body: {
        storeId: DEMO_IDS.storePudong,
        communityId: DEMO_IDS.communityAlpha1,
        businessType: 'WHOLE',
        houseCode: `E2E-${uniqueSuffix}`,
        doorNumber: `888-${uniqueSuffix}`,
        roomCount: 1,
        defaultPricingAmount: '3200.00',
        ownerFloorPrice: '2500.00',
      },
    });
    expect(hRes.status).toBe(201);

    const hDetail = await req('GET', `/api/v1/housings/${hRes.json.data.id}`, { token: adminAlphaToken });
    const roomId = hDetail.json.data.rooms[0].id;

    // 2. Create tenant contract
    const cRes = await req('POST', '/api/v1/contracts', {
      token: adminAlphaToken,
      body: {
        rentType: 'TENANT_RECEIVABLE',
        businessType: 'WHOLE',
        housingId: hRes.json.data.id,
        roomId,
        counterpartyName: '测试签约租客',
        counterpartyPhone: '13911112222',
        contractStart: '2026-11-01',
        contractEnd: '2027-10-31',
        rentPrice: '3200.00',
        depositMoney: '3200.00',
        paymentMethodCode: 'monthly',
      },
    });
    expect(cRes.status).toBe(201);
    const contractId = cRes.json.data.id;
    expect(cRes.json.data.contractStatus).toBe('TO_BE_SIGNED');

    // 3. Sign contract -> transitions room to LEASED (and triggers after-audit approval per COMPANY rule)
    const signRes = await req('POST', `/api/v1/contracts/${contractId}/sign`, {
      token: adminAlphaToken,
      body: { signMode: 'ELECTRONIC_CA', paperFileUrls: [] },
    });
    expect(signRes.status).toBe(200);
    const roomAfterSign = await req('GET', `/api/v1/rooms/${roomId}`, { token: adminAlphaToken });
    expect(roomAfterSign.json.data.leaseState).toBe('LEASED');

    // Complete after-audit approval if required
    if (signRes.json.data.contractStatus === 'PENDING_AFTER_AUDIT') {
      const approvals = await req('GET', '/api/v1/approvals?bizScene=TENANT_AFTER_SIGN&auditStatus=PENDING', {
        token: adminAlphaToken,
      });
      const targetApproval = approvals.json.data.find((a: { bizEntityId: string }) => a.bizEntityId === contractId);
      expect(targetApproval).toBeTruthy();
      const decRes = await req('POST', `/api/v1/approvals/${targetApproval.id}/decision`, {
        token: adminAlphaToken,
        body: { decision: 'APPROVE', comment: 'E2E 签后复核通过', version: targetApproval.version },
      });
      expect(decRes.status).toBe(200);
    }

    // 4. Find contract bill & test idempotent settle
    const billsRes = await req('GET', '/api/v1/finance/bills?pageSize=50', { token: adminAlphaToken });
    const bill = billsRes.json.data.find((b: { contractId: string }) => b.contractId === contractId);
    expect(bill).toBeTruthy();

    const settleIdemKey = `e2e-settle-${randomUUID()}`;
    const settle1 = await req('POST', `/api/v1/finance/bills/${bill.id}/settle`, {
      token: adminAlphaToken,
      headers: { 'Idempotency-Key': settleIdemKey },
      body: {
        paymentMethodCode: 'wechat_pay',
        tradeAmount: bill.debtAmount,
        transactionAt: new Date().toISOString(),
        evidencePictureUrls: [],
        version: bill.version,
      },
    });
    expect(settle1.status).toBe(200);
    const flow = settle1.json.data;

    // Exact replay with same Idempotency-Key must return same flow without throwing conflict or double-counting
    const settleReplay = await req('POST', `/api/v1/finance/bills/${bill.id}/settle`, {
      token: adminAlphaToken,
      headers: { 'Idempotency-Key': settleIdemKey },
      body: {
        paymentMethodCode: 'wechat_pay',
        tradeAmount: bill.debtAmount,
        transactionAt: new Date().toISOString(),
        evidencePictureUrls: [],
        version: bill.version,
      },
    });
    expect(settleReplay.status).toBe(200);
    expect(settleReplay.json.data.id).toBe(flow.id);

    // 5. Advance all 4 audit stages: AUDIT -> REVIEW -> CASHIER -> FINAL_AUDIT
    const t1 = await req('POST', `/api/v1/finance/flows/${flow.id}/audit-transition`, {
      token: adminAlphaToken,
      body: { stage: 'AUDIT', decision: 'APPROVED', version: flow.version },
    });
    expect(t1.status).toBe(200);
    const t2 = await req('POST', `/api/v1/finance/flows/${flow.id}/audit-transition`, {
      token: adminAlphaToken,
      body: { stage: 'REVIEW', decision: 'APPROVED', version: t1.json.data.version },
    });
    expect(t2.status).toBe(200);
    const t3 = await req('POST', `/api/v1/finance/flows/${flow.id}/audit-transition`, {
      token: adminAlphaToken,
      body: { stage: 'CASHIER', decision: 'APPROVED', version: t2.json.data.version },
    });
    expect(t3.status).toBe(200);
    const t4 = await req('POST', `/api/v1/finance/flows/${flow.id}/audit-transition`, {
      token: adminAlphaToken,
      body: { stage: 'FINAL_AUDIT', decision: 'APPROVED', version: t3.json.data.version },
    });
    expect(t4.status).toBe(200);
    expect(t4.json.data.finalAuditStatus).toBe('APPROVED');

    // 6. Reverse flow -> must reopen bill AND generate mandatory AuditTodoAlert
    const revRes = await req('POST', `/api/v1/finance/flows/${flow.id}/reverse`, {
      token: adminAlphaToken,
      headers: { 'Idempotency-Key': `e2e-rev-${randomUUID()}` },
      body: { reverseReason: 'E2E 误入账冲正测试', version: t4.json.data.version },
    });
    expect(revRes.status).toBe(200);
    expect(revRes.json.data.natureCode).toBe('REVERSAL');

    const reopenedBill = await req('GET', `/api/v1/finance/bills/${bill.id}`, { token: adminAlphaToken });
    expect(reopenedBill.json.data.billStatus).toBe('PENDING');

    const alertsRes = await req('GET', '/api/v1/audit-alerts?isAcknowledged=false', { token: adminAlphaToken });
    const revAlert = alertsRes.json.data.find((a: { entityId: string; alertType: string }) => a.entityId === flow.id && a.alertType === 'FLOW_REVERSED');
    expect(revAlert).toBeTruthy();

    const ackRes = await req('POST', `/api/v1/audit-alerts/${revAlert.id}/acknowledge`, { token: adminAlphaToken });
    expect(ackRes.status).toBe(200);
    expect(ackRes.json.data.isAcknowledged).toBe(true);

    // 7. Checkout preview & execute -> contract SETTLED_CLOSED and room returns to VACANT
    const latestContract = await req('GET', `/api/v1/contracts/${contractId}`, { token: adminAlphaToken });
    const previewRes = await req('GET', `/api/v1/contracts/${contractId}/checkout-preview?actualCheckoutDate=2026-11-16`, {
      token: adminAlphaToken,
    });
    expect(previewRes.status).toBe(200);

    const checkoutRes = await req('POST', `/api/v1/contracts/${contractId}/checkout`, {
      token: adminAlphaToken,
      body: {
        actualCheckoutDate: '2026-11-16',
        checkoutTypeCode: 'normal_expire',
        refundAccountName: '测试签约租客',
        refundAccountNo: '6222021001112229999',
        version: latestContract.json.data.version,
      },
    });
    expect(checkoutRes.status).toBe(200);
    expect(checkoutRes.json.data.contractStatus).toBe('SETTLED_CLOSED');

    const roomAfterCheckout = await req('GET', `/api/v1/rooms/${roomId}`, { token: adminAlphaToken });
    expect(roomAfterCheckout.json.data.leaseState).toBe('VACANT');
  });

  it('enforces 4-stage entrust payout math, propagates before-sign approval, and transfers assets on resign', async () => {
    // Bad 4-stage payout -> 400
    const badPayout = await req('POST', '/api/v1/finance/payouts', {
      token: adminAlphaToken,
      headers: { 'Idempotency-Key': `e2e-bad-pay-${randomUUID()}` },
      body: {
        financeFlowId: DEMO_IDS.flowAlphaPayable,
        walletId: DEMO_IDS.walletAlpha,
        storeId: DEMO_IDS.storePudong,
        publicTag: 'PRIVATE_PERSON',
        shouldAmount: '100.00',
        platformFee: '70.00',
        channelFee: '50.00',
        payeeName: '测试失败代付',
        bankAccountNo: '6222021001112220000',
        bankName: '示例银行',
      },
    });
    expect(badPayout.status).toBe(400);

    // Valid 4-stage payout -> 201
    const goodPayout = await req('POST', '/api/v1/finance/payouts', {
      token: adminAlphaToken,
      headers: { 'Idempotency-Key': `e2e-good-pay-${randomUUID()}` },
      body: {
        financeFlowId: DEMO_IDS.flowAlphaPayable,
        walletId: DEMO_IDS.walletAlpha,
        storeId: DEMO_IDS.storePudong,
        publicTag: 'PRIVATE_PERSON',
        shouldAmount: '1000.00',
        platformFee: '10.00',
        channelFee: '5.00',
        payeeName: '赵房东（示例）',
        bankAccountNo: '6222021001112223334',
        bankName: '中国工商银行',
      },
    });
    expect(goodPayout.status).toBe(201);
    expect(goodPayout.json.data.finalNetAmount).toBe('985.00');

    // Onboard temporary member and resign-transfer to admin
    const positions = await req('GET', '/api/v1/rbac/positions', { token: adminAlphaToken });
    const posId = positions.json.data[0].id;
    const empSuffix = randomUUID().slice(0, 6).toUpperCase();
    const onboard = await req('POST', '/api/v1/org/members', {
      token: adminAlphaToken,
      body: {
        phone: `138${Math.floor(10000000 + Math.random() * 89999999)}`,
        realName: `离职交接测试_${empSuffix}`,
        storeId: DEMO_IDS.storePudong,
        positionId: posId,
        userNumber: `EMP-TMP-${empSuffix}`,
      },
    });
    expect(onboard.status).toBe(201);

    const resignRes = await req('POST', `/api/v1/org/members/${onboard.json.data.id}/resign-transfer`, {
      token: adminAlphaToken,
      body: {
        successorMemberId: DEMO_IDS.memberAlphaAdmin,
        leaveDate: '2026-11-22',
        leaveReason: 'E2E 离职交接测试',
      },
    });
    expect(resignRes.status).toBe(200);
    expect(typeof resignRes.json.data.transferredRooms).toBe('number');

    // Check seeded TENANT_BEFORE_SIGN approval propagation idempotently
    const beforeApproval = await req('GET', `/api/v1/approvals/${DEMO_IDS.approvalAlpha1}`, { token: adminAlphaToken });
    if (beforeApproval.status === 200 && beforeApproval.json.data.auditStatus === 'PENDING') {
      const approveRes = await req('POST', `/api/v1/approvals/${DEMO_IDS.approvalAlpha1}/decision`, {
        token: adminAlphaToken,
        body: { decision: 'APPROVE', comment: 'E2E 签前审批通过', version: beforeApproval.json.data.version },
      });
      expect(approveRes.status).toBe(200);
      const updatedContract = await req('GET', `/api/v1/contracts/${DEMO_IDS.contractAlphaPendingBefore}`, {
        token: adminAlphaToken,
      });
      expect(updatedContract.json.data.contractStatus).toBe('TO_BE_SIGNED');
    }
  });

  it('executes full QFT operational parity flows: deposit lock, delivery assets, blacklist 409, CRM convert, IoT, WorkOrder post, WeChat, HR & recycle bin', async () => {
    const suffix = randomUUID().slice(0, 6).toUpperCase();

    // 1. Delivery assets roundtrip + enriched statistics
    const assetsGet = await req('GET', `/api/v1/rooms/${DEMO_IDS.roomAlphaJointA}/delivery-assets`, {
      token: adminAlphaToken,
    });
    expect(assetsGet.status).toBe(200);
    expect(assetsGet.json.data.length).toBeGreaterThanOrEqual(2);

    const statsRes = await req('GET', '/api/v1/rooms/statistics', { token: adminAlphaToken });
    expect(statsRes.status).toBe(200);
    expect(statsRes.json.data.byBusinessType.JOINT.total).toBeGreaterThanOrEqual(1);
    expect(statsRes.json.data.vacancyBuckets).toBeDefined();

    // 2. Blacklist interception (409 CONFLICT), then clean delete
    const blkPhone = `139${Math.floor(10000000 + Math.random() * 89999999)}`;
    const blkCreate = await req('POST', '/api/v1/contracts/blacklist', {
      token: adminAlphaToken,
      body: {
        personName: `黑名单拦截测试_${suffix}`,
        phone: blkPhone,
        idType: 'ID_CARD',
        reason: 'E2E 欠租失联风控拦截验证',
      },
    });
    expect(blkCreate.status).toBe(201);

    const blockedContract = await req('POST', '/api/v1/contracts', {
      token: adminAlphaToken,
      body: {
        rentType: 'TENANT_RECEIVABLE',
        businessType: 'JOINT',
        contractType: 'STANDARD_ELECTRONIC',
        housingId: DEMO_IDS.housingAlphaJoint,
        roomId: DEMO_IDS.roomAlphaJointB,
        counterpartyName: '拦截测试客',
        counterpartyPhone: blkPhone,
        counterpartyIdType: 'ID_CARD',
        contractStart: '2026-12-01',
        contractEnd: '2027-11-30',
        rentPrice: '2300.00',
        depositMoney: '2300.00',
        paymentMethodCode: 'monthly',
        freeRentDays: 0,
      },
    });
    expect(blockedContract.status).toBe(409);

    const blkDel = await req('DELETE', `/api/v1/contracts/blacklist/${blkCreate.json.data.id}`, {
      token: adminAlphaToken,
    });
    expect(blkDel.status).toBe(204);

    // 3. CRM Reserve Housing -> Submit Approval -> Approve -> Convert -> SoftDelete -> Recycle Bin -> Restore
    const rhRes = await req('POST', '/api/v1/crm/reserve-housings', {
      token: adminAlphaToken,
      body: {
        storeId: DEMO_IDS.storePudong,
        businessType: 'WHOLE',
        plateType: 'PRIVATE',
        propertyAddress: `储备转正式测试_${suffix}`,
        ownerSurname: '赵示例',
        ownerPhone: '13811112222',
        expectedPrice: '4200.00',
      },
    });
    expect(rhRes.status).toBe(201);
    const rhId = rhRes.json.data.id;

    const subAppRes = await req('POST', `/api/v1/crm/reserve-housings/${rhId}/submit-approval`, {
      token: adminAlphaToken,
    });
    expect(subAppRes.status).toBe(200);
    const appDetail = await req('GET', `/api/v1/approvals/${subAppRes.json.data.approvalId}`, {
      token: adminAlphaToken,
    });
    expect(appDetail.status).toBe(200);

    const appDecide = await req('POST', `/api/v1/approvals/${subAppRes.json.data.approvalId}/decision`, {
      token: adminAlphaToken,
      body: { decision: 'APPROVE', comment: 'E2E 储备房源审批通过', version: appDetail.json.data.version },
    });
    expect(appDecide.status).toBe(200);

    const convertRes = await req('POST', `/api/v1/crm/reserve-housings/${rhId}/convert`, {
      token: adminAlphaToken,
      body: {
        communityId: DEMO_IDS.communityAlpha1,
        doorNumber: `990${suffix.slice(0, 2)}室`,
        roomNumber: '整套',
        pricingAmount: '4600.00',
        ownerFloorPrice: '3800.00',
      },
    });
    expect(convertRes.status).toBe(200);
    const convHousingId = convertRes.json.data.housingId;
    const convRoomId = convertRes.json.data.roomId;

    // Register deposit lock on the newly converted vacant room
    const depRes = await req('POST', `/api/v1/rooms/${convRoomId}/register-deposit`, {
      token: adminAlphaToken,
      body: {
        counterpartyName: `定金客_${suffix}`,
        counterpartyPhone: '13922223333',
        depositAmount: '1000.00',
        expectedMoveInDate: '2026-12-10',
      },
    });
    expect(depRes.status).toBe(200);
    expect(depRes.json.data.room.leaseState).toBe('RESERVED');

    // Create a clean extra housing solely for recycle-bin soft-delete + restore verification
    const tmpHousing = await req('POST', '/api/v1/housings', {
      token: adminAlphaToken,
      body: {
        storeId: DEMO_IDS.storePudong,
        communityId: DEMO_IDS.communityAlpha1,
        businessType: 'WHOLE',
        houseCode: `FY-DEL-${suffix}`,
        doorNumber: `88-${suffix}`,
        roomCount: 1,
        defaultPricingAmount: '3000.00',
      },
    });
    expect(tmpHousing.status).toBe(201);
    const softDel = await req('POST', `/api/v1/housings/${tmpHousing.json.data.id}/soft-delete`, {
      token: adminAlphaToken,
    });
    expect(softDel.status).toBe(200);
    const binList = await req('GET', '/api/v1/recycle-bin/housings', { token: adminAlphaToken });
    expect(binList.status).toBe(200);
    expect(binList.json.data.some((h: { id: string }) => h.id === tmpHousing.json.data.id)).toBe(true);
    const binRestore = await req('POST', `/api/v1/recycle-bin/housings/${tmpHousing.json.data.id}/restore`, {
      token: adminAlphaToken,
    });
    expect(binRestore.status).toBe(200);
    expect(convHousingId).toBeTruthy();

    // 4. IoT real implementation: brands, devices, summary, commands, lock passwords, utility rules
    const brandsRes = await req('GET', '/api/v1/iot/brands', { token: adminAlphaToken });
    expect(brandsRes.status).toBe(200);
    expect(brandsRes.json.data.length).toBeGreaterThanOrEqual(30);

    const iotList = await req('GET', '/api/v1/iot/devices', { token: adminAlphaToken });
    expect(iotList.status).toBe(200);
    expect(iotList.json.data.length).toBeGreaterThanOrEqual(5);

    const iotSummary = await req('GET', '/api/v1/iot/devices/summary', { token: adminAlphaToken });
    expect(iotSummary.status).toBe(200);
    expect(iotSummary.json.data.total).toBeGreaterThanOrEqual(5);

    const elecDev = iotList.json.data.find((d: { deviceType: string }) => d.deviceType === 'ELECTRICITY_METER');
    const cmdRes = await req('POST', `/api/v1/iot/devices/${elecDev.id}/commands`, {
      token: adminAlphaToken,
      body: { commandType: 'RECHARGE', amount: '50.0000' },
    });
    expect(cmdRes.status).toBe(200);
    expect(Number(cmdRes.json.data.surplusQuantity)).toBeGreaterThan(0);

    const lockDev = iotList.json.data.find((d: { deviceType: string }) => d.deviceType === 'SMART_LOCK');
    const pwdsRes = await req('GET', `/api/v1/iot/devices/${lockDev.id}/passwords`, { token: adminAlphaToken });
    expect(pwdsRes.status).toBe(200);

    const rulesRes = await req('GET', '/api/v1/iot/utility-rules', { token: adminAlphaToken });
    expect(rulesRes.status).toBe(200);
    expect(rulesRes.json.data.length).toBeGreaterThanOrEqual(2);

    // 5. Work Order lifecycle -> Post to Finance -> check linked FinanceBill
    const woCreate = await req('POST', '/api/v1/work-orders', {
      token: adminAlphaToken,
      body: {
        storeId: DEMO_IDS.storePudong,
        roomId: DEMO_IDS.roomAlphaJointA,
        kind: 'REPAIR',
        source: 'PC',
        description: `E2E 浴室水阀维修_${suffix}`,
        directEnterRepair: true,
        responsibility: 'TENANT',
        collectCost: '160.00',
        partsCost: '90.00',
      },
    });
    expect(woCreate.status).toBe(201);
    const woId = woCreate.json.data.id;

    const woPost = await req('POST', `/api/v1/work-orders/${woId}/post-to-finance`, {
      token: adminAlphaToken,
      body: { tradeDate: '2026-11-22', version: 1 },
    });
    expect(woPost.status).toBe(200);
    expect(woPost.json.data.creditPostStatus).toBe('POSTED');
    expect(woPost.json.data.billAmount).toBe('160.00');

    // 6. Finance extensions + WeChat + HR + Reports/Dashboard
    const [billItemsRes, arrearsRes, planRes, complainsRes, viewingsRes, checkoutReqRes, hrRes, payrollsRes, dashRes, repRes] =
      await Promise.all([
        req('GET', '/api/v1/finance/bill-items', { token: adminAlphaToken }),
        req('GET', '/api/v1/finance/arrears', { token: adminAlphaToken }),
        req('GET', '/api/v1/finance/plan', { token: adminAlphaToken }),
        req('GET', '/api/v1/wechat/complains', { token: adminAlphaToken }),
        req('GET', '/api/v1/wechat/viewings', { token: adminAlphaToken }),
        req('GET', '/api/v1/wechat/checkout-requests', { token: adminAlphaToken }),
        req('GET', '/api/v1/hr/overview', { token: adminAlphaToken }),
        req('GET', '/api/v1/hr/payrolls', { token: adminAlphaToken }),
        req('GET', '/api/v1/reports/dashboard', { token: adminAlphaToken }),
        req('GET', '/api/v1/reports/summary', { token: adminAlphaToken }),
      ]);
    expect(billItemsRes.status).toBe(200);
    expect(arrearsRes.status).toBe(200);
    expect(planRes.status).toBe(200);
    expect(complainsRes.status).toBe(200);
    expect(viewingsRes.status).toBe(200);
    expect(checkoutReqRes.status).toBe(200);
    expect(hrRes.status).toBe(200);
    expect(payrollsRes.status).toBe(200);
    expect(dashRes.status).toBe(200);
    expect(repRes.status).toBe(200);
    expect(dashRes.json.data.roomOverview.totalRooms).toBeGreaterThanOrEqual(9);
  });
});
