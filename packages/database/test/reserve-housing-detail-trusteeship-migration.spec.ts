import path from 'node:path';
import dotenv from 'dotenv';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRuntimePrismaClient, runInTenantTx } from '../src/client';
import { DEMO_IDS } from '../scripts/seed-demo';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

/**
 * 储备房源录入下半截补列：新列全部可空、旧行读出不变；物业小区删除时置空。
 * 迁移目录 `20261130090000_reserve_housing_detail_trusteeship_fields` 与
 * `20261201010000_reserve_housing_property_community`。
 */
describe('储备房源下半截字段迁移（第9批 9.1）', () => {
  const runtimePrisma = createRuntimePrismaClient(process.env.DATABASE_URL);

  beforeAll(async () => {
    await runtimePrisma.$connect();
  });

  afterAll(async () => {
    await runtimePrisma.$disconnect();
  });

  it('新列全部可空、无默认值，类型与迁移一致', async () => {
    const columns = await runtimePrisma.$queryRaw<
      Array<{
        column_name: string;
        is_nullable: string;
        column_default: string | null;
        data_type: string;
        character_maximum_length: number | null;
      }>
    >`
      SELECT column_name, is_nullable, column_default, data_type, character_maximum_length
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'reserve_housings'
        AND column_name IN (
          'owner_salutation','trusteeship_info','remark','housing_status','property_community_id'
        )
      ORDER BY column_name;
    `;

    expect(columns).toHaveLength(5);
    for (const column of columns) {
      expect(column.is_nullable, `${column.column_name} 必须可空`).toBe('YES');
      expect(column.column_default, `${column.column_name} 不应带默认值`).toBeNull();
    }

    const types = new Map(columns.map((c) => [c.column_name, c.data_type]));
    expect(types.get('owner_salutation')).toBe('character varying');
    expect(types.get('trusteeship_info')).toBe('jsonb');
    expect(types.get('remark')).toBe('character varying');
    expect(types.get('housing_status')).toBe('character varying');
    expect(types.get('property_community_id')).toBe('uuid');

    const lengths = new Map(columns.map((c) => [c.column_name, c.character_maximum_length]));
    expect(lengths.get('owner_salutation')).toBe(24);
    expect(lengths.get('remark')).toBe(2000);
    expect(lengths.get('housing_status')).toBe(32);
  });

  it('物业小区外键为 ON DELETE SET NULL，不级联删除储备房源', async () => {
    const constraints = await runtimePrisma.$queryRaw<
      Array<{ constraint_name: string; delete_action: string; update_action: string }>
    >`
      SELECT con.conname AS constraint_name,
             CASE con.confdeltype
               WHEN 'a' THEN 'NO ACTION'
               WHEN 'r' THEN 'RESTRICT'
               WHEN 'c' THEN 'CASCADE'
               WHEN 'n' THEN 'SET NULL'
               WHEN 'd' THEN 'SET DEFAULT'
             END AS delete_action,
             CASE con.confupdtype
               WHEN 'a' THEN 'NO ACTION'
               WHEN 'r' THEN 'RESTRICT'
               WHEN 'c' THEN 'CASCADE'
               WHEN 'n' THEN 'SET NULL'
               WHEN 'd' THEN 'SET DEFAULT'
             END AS update_action
      FROM pg_constraint con
      JOIN pg_class child ON child.oid = con.conrelid
      JOIN pg_class parent ON parent.oid = con.confrelid
      JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
      JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
      WHERE con.contype = 'f'
        AND child_ns.nspname = 'public' AND child.relname = 'reserve_housings'
        AND parent_ns.nspname = 'public' AND parent.relname = 'property_communities';
    `;

    expect(constraints).toHaveLength(1);
    expect(constraints[0].constraint_name).toBe('reserve_housings_property_community_id_fkey');
    expect(constraints[0].delete_action).toBe('SET NULL');
    expect(constraints[0].update_action).toBe('CASCADE');
  });

  it('旧行（只写必填列）读出时下半截新列全是 null', async () => {
    const inserted = await runInTenantTx(runtimePrisma, DEMO_IDS.companyAlpha, async (tx) => {
      const store = await tx.storeFront.findFirstOrThrow({ where: { companyId: DEMO_IDS.companyAlpha } });
      return tx.reserveHousing.create({
        data: {
          companyId: DEMO_IDS.companyAlpha,
          storeId: store.id,
          businessType: 'WHOLE',
          propertyAddress: `测试-勿用 下半截迁移旧行 ${Date.now()}`,
        },
      });
    });

    try {
      expect(inserted.ownerSalutation).toBeNull();
      expect(inserted.trusteeshipInfo).toBeNull();
      expect(inserted.remark).toBeNull();
      expect(inserted.housingStatus).toBeNull();
      expect(inserted.propertyCommunityId).toBeNull();
    } finally {
      await runInTenantTx(runtimePrisma, DEMO_IDS.companyAlpha, async (tx) => {
        await tx.reserveHousing.deleteMany({ where: { id: inserted.id } });
      });
    }
  });

  it('删除物业小区后储备房源保留且 property_community_id 置空', async () => {
    let communityId: string | null = null;
    let reserveId: string | null = null;

    try {
      await runInTenantTx(runtimePrisma, DEMO_IDS.companyAlpha, async (tx) => {
        const tag = Date.now();
        const city = await tx.companyCity.findFirstOrThrow({ where: { companyId: DEMO_IDS.companyAlpha } });
        const community = await tx.propertyCommunity.create({
          data: {
            companyId: DEMO_IDS.companyAlpha,
            cityId: city.id,
            communityName: `测试-勿用 下半截小区 ${tag}`,
            address: '测试-勿用 迁移外键地址',
          },
        });
        communityId = community.id;

        const store = await tx.storeFront.findFirstOrThrow({ where: { companyId: DEMO_IDS.companyAlpha } });
        const reserve = await tx.reserveHousing.create({
          data: {
            companyId: DEMO_IDS.companyAlpha,
            storeId: store.id,
            businessType: 'WHOLE',
            propertyAddress: `测试-勿用 下半截外键房源 ${tag}`,
            propertyCommunityId: community.id,
          },
        });
        reserveId = reserve.id;
        expect(reserve.propertyCommunityId).toBe(community.id);

        await tx.propertyCommunity.delete({ where: { id: community.id } });
        communityId = null;

        const afterDelete = await tx.reserveHousing.findUniqueOrThrow({ where: { id: reserve.id } });
        expect(afterDelete.propertyCommunityId).toBeNull();
      });
    } finally {
      await runInTenantTx(runtimePrisma, DEMO_IDS.companyAlpha, async (tx) => {
        if (reserveId) await tx.reserveHousing.deleteMany({ where: { id: reserveId } });
        if (communityId) await tx.propertyCommunity.deleteMany({ where: { id: communityId } });
      });
    }
  });
});