import { describe, expect, it, vi } from 'vitest';
import type { TenantTxClient } from '@mengine/database';
import { AUTH_CODES } from '@mengine/contracts';
import { DEFAULT_VISIBLE_RANGE } from '../src/common/auth.guards';
import type { TenantContext } from '../src/common/tenant.context';
import { loadSignableReserveCustomerInTx } from '../src/modules/contract/tenant-registration.helper';

const STORE_ID = '11111111-0002-4000-8000-000000000001';
const OTHER_STORE_ID = '11111111-0002-4000-8000-000000000002';

const SELF_TENANT: TenantContext = {
  companyId: '公司-测试',
  userId: '用户-测试',
  memberId: '成员-本人',
  storeId: STORE_ID,
  groupId: null,
  positionId: '职位-测试',
  cityId: '城市-测试',
  sessionId: '会话-测试',
  requestId: '请求-测试',
  displayName: '测试员工',
  phoneMasked: '000****0000',
  visibleRangePolicy: DEFAULT_VISIBLE_RANGE,
  fieldMaskingConfig: {},
  authCodes: [AUTH_CODES.LEASE_HOUSING_VIEW],
  isSuperManager: false,
  dataRange: 'SELF',
};

/** 有租赁签约权限、但岗位没有客源列表的 `lease:housing:view`。 */
const NO_VIEW_TENANT: TenantContext = {
  ...SELF_TENANT,
  authCodes: [AUTH_CODES.CONTRACT_TREATY_CREATE],
};

function txWithFindFirst(result: unknown) {
  const findFirst = vi.fn().mockResolvedValue(result);
  return {
    findFirst,
    tx: { reserveCustomer: { findFirst } } as unknown as TenantTxClient,
  };
}

describe('签约预检先按客源可见范围查找', () => {
  it('不可见 / 不存在统一 404，且查询带上 SELF 的私客 / 本人可见条件', async () => {
    const { findFirst, tx } = txWithFindFirst(null);
    await expect(
      loadSignableReserveCustomerInTx(tx, SELF_TENANT, '22222222-0000-4000-8000-000000000001'),
    ).rejects.toMatchObject({
      status: 404,
      message: '关联预定客户不存在',
    });

    expect(findFirst).toHaveBeenCalledOnce();
    const where = findFirst.mock.calls[0][0].where;
    expect(where.AND[1]).toEqual({
      id: '22222222-0000-4000-8000-000000000001',
      companyId: '公司-测试',
    });
    const scope = where.AND[0];
    const conditions = scope.AND[1];
    expect(scope.AND[0]).toEqual({});
    expect(conditions.deletedAt).toBeNull();
    expect(conditions.AND[0]).toEqual({ storeId: { equals: STORE_ID } });
    expect(conditions.AND[1].OR).toEqual([
      { publicOrPrivate: 2 },
      { salesmanMemberId: '成员-本人' },
      { followerMemberId: '成员-本人' },
    ]);
    expect(conditions.AND[0]).not.toEqual({ storeId: OTHER_STORE_ID });
  });

  it('可见的求购行才返回「求购签约待采集」，可见的求租行通过', async () => {
    const buy = txWithFindFirst({
      id: '33333333-0000-4000-8000-000000000001',
      demandKind: 'BUY',
      salesmanMemberId: '成员-本人',
      sourceChannelCode: '闲鱼',
    });
    await expect(
      loadSignableReserveCustomerInTx(buy.tx, SELF_TENANT, '33333333-0000-4000-8000-000000000001'),
    ).rejects.toMatchObject({
      status: 400,
      message: '求购客源签约流程待采集，暂不支持走租赁签约',
    });

    const rentRow = {
      id: '33333333-0000-4000-8000-000000000002',
      demandKind: 'RENT',
      salesmanMemberId: '成员-本人',
      sourceChannelCode: '58同城',
    };
    const rent = txWithFindFirst(rentRow);
    await expect(
      loadSignableReserveCustomerInTx(rent.tx, SELF_TENANT, '33333333-0000-4000-8000-000000000002'),
    ).resolves.toEqual(rentRow);
  });

  it('无客源查看权限时，范围内 BUY / RENT 与不存在 ID 一律 404，不泄露求购类型', async () => {
    const cases: Array<{ id: string; existing: unknown }> = [
      {
        id: '44444444-0000-4000-8000-000000000001',
        existing: {
          id: '44444444-0000-4000-8000-000000000001',
          demandKind: 'BUY',
          salesmanMemberId: '成员-本人',
          sourceChannelCode: '闲鱼',
        },
      },
      {
        id: '44444444-0000-4000-8000-000000000002',
        existing: {
          id: '44444444-0000-4000-8000-000000000002',
          demandKind: 'RENT',
          salesmanMemberId: '成员-本人',
          sourceChannelCode: '58同城',
        },
      },
      { id: '44444444-0000-4000-8000-000000000003', existing: null },
    ];

    for (const { id, existing } of cases) {
      const { findFirst, tx } = txWithFindFirst(existing);
      await expect(
        loadSignableReserveCustomerInTx(tx, NO_VIEW_TENANT, id),
      ).rejects.toMatchObject({
        status: 404,
        message: '关联预定客户不存在',
      });
      expect(findFirst).toHaveBeenCalledOnce();
    }
  });
});