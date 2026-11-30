import { describe, expect, it, vi } from 'vitest';
import {
  CreateReserveCustomerRequestSchema,
  ERROR_CODES,
  RESERVE_CUSTOMER_PENDING_COLLECT_LABEL,
  UpdateReserveCustomerRequestSchema,
  reserveCustomerCreateHasForbiddenStorage,
  reserveCustomerUpdateForbidsCentralizedTransition,
  reserveCustomerUpdateHasForbiddenStorage,
} from '@mengine/contracts';
import { DEFAULT_VISIBLE_RANGE } from '../src/common/auth.guards';
import type { TenantContext } from '../src/common/tenant.context';
import { CrmService } from '../src/modules/crm/crm.service';

const QFT_CREATE_BASE = {
  storeId: '11111111-0001-4000-8000-000000000001',
  demandKind: 'RENT' as const,
  clientSurname: '测试',
  salutation: '先生',
  contactType: 'PHONE' as const,
  dataSource: '手动录入',
  phone: '13900000001',
  seekRentAddress: '测试地址',
  rentScope: 'WHOLE' as const,
  layoutRooms: '2室',
  purposeCode: '自住',
  minArea: '30',
  maxArea: '60',
  minMoney: '1000.00',
  maxMoney: '2000.00',
  urgencyLevel: 'MEDIUM' as const,
  publicOrPrivate: 1 as const,
};

const TENANT: TenantContext = {
  companyId: '测试公司',
  userId: '测试用户',
  memberId: '测试成员',
  storeId: QFT_CREATE_BASE.storeId,
  groupId: null,
  positionId: '测试职位',
  cityId: '测试城市',
  sessionId: '测试会话',
  requestId: '测试请求',
  displayName: '测试员工',
  phoneMasked: '000****0000',
  visibleRangePolicy: DEFAULT_VISIBLE_RANGE,
  fieldMaskingConfig: {},
  authCodes: [],
  isSuperManager: false,
  dataRange: 'COMPANY',
};

const STORAGE_ERROR = {
  status: 400,
  errorCode: ERROR_CODES.VALIDATION_ERROR,
  message: '不得写入展示占位文案',
};

describe('储备客源占位与集中校验分层（N21）', () => {
  it('schema 层：录入 purposeCode 为待采集时 safeParse 失败', () => {
    const parsed = CreateReserveCustomerRequestSchema.safeParse({
      ...QFT_CREATE_BASE,
      purposeCode: RESERVE_CUSTOMER_PENDING_COLLECT_LABEL,
    });
    expect(parsed.success).toBe(false);
  });

  it('contracts 辅助函数：录入 purposeCode 为待采集时 reserveCustomerCreateHasForbiddenStorage 为 true', () => {
    const body = { ...QFT_CREATE_BASE, purposeCode: RESERVE_CUSTOMER_PENDING_COLLECT_LABEL };
    expect(reserveCustomerCreateHasForbiddenStorage(body)).toBe(true);
  });

  it('schema 层：编辑 rentScope CENTRALIZED 时 safeParse 失败（MF11b）', () => {
    const parsed = UpdateReserveCustomerRequestSchema.safeParse({ rentScope: 'CENTRALIZED' });
    expect(parsed.success).toBe(false);
  });

  it('contracts 辅助函数：非集中行 businessType CENTRALIZED 时 forbids 为 true', () => {
    expect(reserveCustomerUpdateForbidsCentralizedTransition({ businessType: 'CENTRALIZED' }, 'WHOLE')).toBe(
      true,
    );
  });

  it('contracts 辅助函数：编辑 purposeCode 待采集时 reserveCustomerUpdateHasForbiddenStorage 为 true', () => {
    expect(
      reserveCustomerUpdateHasForbiddenStorage({ purposeCode: RESERVE_CUSTOMER_PENDING_COLLECT_LABEL }),
    ).toBe(true);
  });
});

describe('求购必填字段纯空白（B12）', () => {
  const BUY_BASE = {
    ...QFT_CREATE_BASE,
    demandKind: 'BUY' as const,
    sourceChannelCode: '闲鱼',
    buyHouseType: '高层',
    layoutRooms: '2室1厅',
    purposeCode: '投资',
    paymentMethod: '按揭',
  };

  it.each([
    ['客户姓名', { clientSurname: ' ' }],
    ['联系电话', { phone: ' ' }],
    ['求租地址', { seekRentAddress: ' ' }],
    ['客户来源', { sourceChannelCode: ' ' }],
    ['求购房型', { buyHouseType: ' ' }],
    ['客户姓名', { clientSurname: '\u200b' }],
    ['联系电话', { phone: '\u200b' }],
    ['求租地址', { seekRentAddress: '\u200b' }],
    ['客户来源', { sourceChannelCode: '\u200b' }],
    ['求购房型', { buyHouseType: '\u200b' }],
  ])('%s 纯空白（含零宽空格）与缺省 / 空串一样被 schema 拒绝', (_label, override) => {
    const parsed = CreateReserveCustomerRequestSchema.safeParse({ ...BUY_BASE, ...override });
    expect(parsed.success).toBe(false);
  });

  it.each([
    ['客户姓名', { clientSurname: ' ' }],
    ['联系电话', { phone: ' ' }],
    ['求租地址', { seekRentAddress: ' ' }],
    ['客户来源', { sourceChannelCode: ' ' }],
    ['求购房型', { buyHouseType: ' ' }],
    ['客户姓名', { clientSurname: '\u200b' }],
    ['联系电话', { phone: '\u200b' }],
    ['求租地址', { seekRentAddress: '\u200b' }],
    ['客户来源', { sourceChannelCode: '\u200b' }],
    ['求购房型', { buyHouseType: '\u200b' }],
  ])('%s 纯空白（含零宽空格）时存储守卫同样为 true', (_label, override) => {
    expect(
      reserveCustomerCreateHasForbiddenStorage(
        { ...BUY_BASE, ...override } as Parameters<typeof reserveCustomerCreateHasForbiddenStorage>[0],
      ),
    ).toBe(true);
  });
});

describe('CrmService 储备客源占位写入守卫（B11）', () => {
  it('录入 purposeCode 为待采集时直接拒绝且不访问数据库', async () => {
    const withTenant = vi.fn(() => {
      throw new Error('占位录入不应访问数据库');
    });
    const service: CrmService = Object.assign(Object.create(CrmService.prototype), { prisma: { withTenant } });

    await expect(service.createReserveCustomer(TENANT, {
      ...QFT_CREATE_BASE,
      purposeCode: RESERVE_CUSTOMER_PENDING_COLLECT_LABEL,
    })).rejects.toMatchObject(STORAGE_ERROR);
    expect(withTenant).not.toHaveBeenCalled();
  });

  it('编辑 purposeCode 为待采集时读取桩记录后直接拒绝且不执行后续查询或写入', async () => {
    const id = '测试储备客源';
    const unexpectedQuery = vi.fn(() => {
      throw new Error('占位编辑不应执行后续数据库操作');
    });
    const rowLock = vi.fn().mockResolvedValue(1);
    const findFirst = vi.fn()
      .mockResolvedValueOnce({ id, businessType: 'WHOLE' })
      .mockImplementation(unexpectedQuery);
    const tx = {
      $executeRaw: rowLock,
      reserveCustomer: { findFirst, update: unexpectedQuery },
      businessRuleConfig: { findUnique: unexpectedQuery },
    };
    const withTenant = vi.fn((_companyId: string, run: (transaction: typeof tx) => Promise<unknown>) => run(tx));
    const service: CrmService = Object.assign(Object.create(CrmService.prototype), { prisma: { withTenant } });

    await expect(service.updateReserveCustomer(TENANT, id, {
      purposeCode: RESERVE_CUSTOMER_PENDING_COLLECT_LABEL,
    })).rejects.toMatchObject(STORAGE_ERROR);
    expect(withTenant).toHaveBeenCalledOnce();
    expect(rowLock).toHaveBeenCalledOnce();
    expect(findFirst).toHaveBeenCalledExactlyOnceWith({ where: { id, deletedAt: null } });
    expect(unexpectedQuery).not.toHaveBeenCalled();
  });
});

describe('求租创建户型 / 旧格式预算 / 编辑联系方式（第 9 批复审）', () => {
  const LEGACY_BASE = {
    storeId: QFT_CREATE_BASE.storeId,
    clientSurname: '测试',
    phone: '13900000001',
    minMoney: '200.00',
    maxMoney: '100.00',
    publicOrPrivate: 1 as const,
  };

  it.each([' ', '\u200b', '2室1厅', '8室9厅'])('求租创建户型 %j 不在已采七个档位内时被 schema 拒绝', (layoutRooms) => {
    const parsed = CreateReserveCustomerRequestSchema.safeParse({ ...QFT_CREATE_BASE, layoutRooms });
    expect(parsed.success).toBe(false);
  });

  it.each(['1室', '2室', '3室', '4室', '5室', '6室', '7室以上'])(
    '求租创建户型 %s 属于已采七个档位，可通过 schema',
    (layoutRooms) => {
      const parsed = CreateReserveCustomerRequestSchema.safeParse({ ...QFT_CREATE_BASE, layoutRooms });
      expect(parsed.success).toBe(true);
    },
  );

  it('旧格式创建下限大于上限时被 schema 拒绝', () => {
    const parsed = CreateReserveCustomerRequestSchema.safeParse(LEGACY_BASE);
    expect(parsed.success).toBe(false);
  });

  it('旧格式创建上下限相等、只提交一侧或未提交预算时仍可通过', () => {
    expect(
      CreateReserveCustomerRequestSchema.safeParse({ ...LEGACY_BASE, minMoney: '100.00', maxMoney: '100.00' }).success,
    ).toBe(true);
    const onlyMin = { ...LEGACY_BASE };
    delete (onlyMin as { maxMoney?: string }).maxMoney;
    expect(CreateReserveCustomerRequestSchema.safeParse(onlyMin).success).toBe(true);
    expect(
      CreateReserveCustomerRequestSchema.safeParse({
        storeId: QFT_CREATE_BASE.storeId,
        clientSurname: '测试',
        phone: '13900000001',
      }).success,
    ).toBe(true);
  });

  it.each([
    ['联系电话', { phone: ' ' }],
    ['联系电话', { phone: '\u200b' }],
    ['客户姓名', { clientSurname: ' ' }],
    ['客户姓名', { clientSurname: '\u200b' }],
  ])('编辑%s为纯空白 %j 时被 schema 拒绝', (_label, override) => {
    expect(UpdateReserveCustomerRequestSchema.safeParse(override).success).toBe(false);
  });

  it('编辑省略联系方式或只改备注时仍可通过，未提交字段不要求补值', () => {
    expect(UpdateReserveCustomerRequestSchema.safeParse({}).success).toBe(true);
    expect(UpdateReserveCustomerRequestSchema.safeParse({ remark: '测试-勿用 只改备注' }).success).toBe(true);
  });
});

describe('防撞单规则读写顺序（第 9 批复审）', () => {
  it('创建先取规则共享锁再读开关；关闭时仍写空去重键', async () => {
    const order: string[] = [];
    const tx = {
      $executeRaw: vi.fn(async (strings: TemplateStringsArray) => {
        const sql = String(strings?.raw?.join('') ?? '');
        order.push(sql.includes('pg_advisory_xact_lock_shared') ? 'policy-lock' : 'unexpected-lock');
        return 1;
      }),
      storeFront: { findFirst: vi.fn().mockResolvedValue({ id: QFT_CREATE_BASE.storeId }) },
      storeGroup: { findFirst: vi.fn() },
      companyMember: { findFirst: vi.fn() },
      businessRuleConfig: {
        findUnique: vi.fn(async () => {
          order.push('policy-read');
          return { rulePayload: { preventDuplicatePhone: false, maxPrivateCustomersPerStaff: 0 } };
        }),
      },
      reserveCustomer: {
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          order.push('create');
          return { ...data, store: { storeName: '测试-勿用 门店' } };
        }),
      },
    };
    const withTenant = vi.fn((_companyId: string, run: (transaction: typeof tx) => Promise<unknown>) => run(tx));
    const service: CrmService = Object.assign(Object.create(CrmService.prototype), { prisma: { withTenant } });

    await service.createReserveCustomer(TENANT, { ...QFT_CREATE_BASE });

    expect(order).toEqual(['policy-lock', 'policy-read', 'create']);
    expect(tx.reserveCustomer.create).toHaveBeenCalledOnce();
    expect(tx.reserveCustomer.create.mock.calls[0][0].data.phoneDedupeKey).toBeNull();
  });

  it('改号先取规则共享锁再读开关，再按新号码取号码锁', async () => {
    const order: string[] = [];
    const existing = {
      id: '测试储备客源',
      demandKind: 'RENT',
      businessType: 'WHOLE',
      publicOrPrivate: 1,
      salesmanMemberId: null,
      followerMemberId: null,
      clientSurname: '测试',
      salutation: null,
      phoneMasked: '139****0000',
      clientState: 'FOLLOWING',
      urgencyLevel: 'MEDIUM',
      followUpAt: null,
      followUpLogs: [],
      minArea: null,
      maxArea: null,
      minMoney: null,
      maxMoney: null,
    };
    const tx = {
      $executeRaw: vi.fn(async (strings: TemplateStringsArray) => {
        const sql = String(strings?.raw?.join('') ?? '');
        order.push(
          sql.includes('pg_advisory_xact_lock_shared')
            ? 'policy-lock'
            : sql.includes('pg_advisory_xact_lock(')
              ? 'phone-lock'
              : 'row-lock',
        );
        return 1;
      }),
      reserveCustomer: {
        findFirst: vi.fn()
          .mockResolvedValueOnce(existing)
          .mockResolvedValue(null),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          order.push('update');
          return { ...existing, ...data };
        }),
      },
      businessRuleConfig: {
        findUnique: vi.fn(async () => {
          order.push('policy-read');
          return { rulePayload: { preventDuplicatePhone: true, maxPrivateCustomersPerStaff: 0 } };
        }),
      },
    };
    const withTenant = vi.fn((_companyId: string, run: (transaction: typeof tx) => Promise<unknown>) => run(tx));
    const service: CrmService = Object.assign(Object.create(CrmService.prototype), { prisma: { withTenant } });

    await service.updateReserveCustomer(TENANT, existing.id, { phone: '13900000002' });

    expect(order).toEqual(['row-lock', 'policy-lock', 'policy-read', 'phone-lock', 'update']);
    expect(tx.reserveCustomer.update).toHaveBeenCalledOnce();
  });

  it('修改防撞单规则先取排他锁再写配置', async () => {
    const order: string[] = [];
    const payload = {
      privateProtectDays: 15,
      autoReleasePublicDays: 30,
      maxPrivateCustomersPerStaff: 50,
      reserveHousingRequireAudit: true,
      preventDuplicatePhone: true,
    };
    const tx = {
      $executeRaw: vi.fn(async (strings: TemplateStringsArray) => {
        const sql = String(strings?.raw?.join('') ?? '');
        order.push(
          sql.includes('pg_advisory_xact_lock_shared')
            ? 'unexpected-shared-lock'
            : sql.includes('pg_advisory_xact_lock(')
              ? 'policy-lock'
              : 'unexpected-lock',
        );
        return 1;
      }),
      businessRuleConfig: {
        upsert: vi.fn(async ({ create }: { create: { rulePayload: unknown } }) => {
          order.push('upsert');
          return { rulePayload: create.rulePayload };
        }),
      },
    };
    const withTenant = vi.fn((_companyId: string, run: (transaction: typeof tx) => Promise<unknown>) => run(tx));
    const service: CrmService = Object.assign(Object.create(CrmService.prototype), { prisma: { withTenant } });

    await service.upsertProtectRuleConfig(TENANT, payload);

    expect(order).toEqual(['policy-lock', 'upsert']);
  });
});

describe('占位文案 trim / 零宽（N22）', () => {
  const zwsp = `待采集\u200b`;
  const variants = [' 待采集', '待采集 ', zwsp];

  it.each(variants)('contracts 辅助函数识别录入占位变体 %j', (purposeCode) => {
    const body = { ...QFT_CREATE_BASE, purposeCode };
    expect(reserveCustomerCreateHasForbiddenStorage(body)).toBe(true);
  });

  it.each(variants)('schema 层录入拒绝变体 %j', (purposeCode) => {
    const parsed = CreateReserveCustomerRequestSchema.safeParse({ ...QFT_CREATE_BASE, purposeCode });
    expect(parsed.success).toBe(false);
  });
});
