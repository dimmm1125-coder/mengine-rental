import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Prisma } from '@prisma/client';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// 保租项目业务需求：租客合同的住建备案进度（不是全房通行为，全房通无此功能）。
const migrations = path.resolve(__dirname, '../prisma/migrations');
const baseline = '20261204090000_exchange_deposit_refund_contract';
const candidate = '20261205090000_contract_housing_filing';
const contractFk = 'contract_housing_filings_company_id_contract_id_fkey';
const filingFk = 'contract_housing_filing_events_company_id_filing_id_fkey';

it('Prisma 映射住建备案记录与进度流水', () => {
  const { models, enums } = Prisma.dmmf.datamodel;
  expect(enums.find(({ name }) => name === 'HousingFilingStatus')?.values.map(({ name }) => name))
    .toEqual(['PENDING_ENTRY', 'ENTERED', 'UNDER_REVIEW', 'FILED', 'REJECTED']);
  expect(enums.find(({ name }) => name === 'HousingFilingRejectionOutcome')?.values.map(({ name }) => name))
    .toEqual(['TERMINATE', 'RESUBMIT']);

  const filing = models.find(({ name }) => name === 'ContractHousingFiling');
  expect(filing?.dbName).toBe('contract_housing_filings');
  expect(filing?.fields.find(({ name }) => name === 'status')).toMatchObject({
    kind: 'enum', type: 'HousingFilingStatus', isRequired: true, hasDefaultValue: true,
  });
  expect(filing?.fields.find(({ name }) => name === 'contract')).toMatchObject({
    type: 'ContractTreaty', relationFromFields: ['companyId', 'contractId'],
    relationToFields: ['companyId', 'id'], relationOnDelete: 'Cascade',
  });
  expect(filing?.uniqueFields).toContainEqual(['companyId', 'contractId']);
  expect(filing?.uniqueFields).toContainEqual(['companyId', 'id']);

  const event = models.find(({ name }) => name === 'ContractHousingFilingEvent');
  expect(event?.dbName).toBe('contract_housing_filing_events');
  expect(event?.fields.find(({ name }) => name === 'filing')).toMatchObject({
    type: 'ContractHousingFiling', relationFromFields: ['companyId', 'filingId'],
    relationToFields: ['companyId', 'id'], relationOnDelete: 'Cascade',
  });
  expect(models.find(({ name }) => name === 'ContractTreaty')?.fields.find(({ name }) => name === 'housingFiling'))
    .toMatchObject({ type: 'ContractHousingFiling', isList: false, isRequired: false });
});

// 所有业务表均来自版本化迁移。管理连接只负责创建、删除本次随机命名的空库。
describe('住建备案进度结构迁移', () => {
  const dbName = `test_hf_${randomUUID().replaceAll('-', '')}`;
  const versions = readdirSync(migrations, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name <= candidate)
    .map((entry) => entry.name).sort();
  let admin: Client;
  let db: Client;
  let created = false;

  function migrationSql(name: string) {
    return readFileSync(path.join(migrations, name, 'migration.sql'), 'utf8');
  }

  beforeAll(async () => {
    const url = process.env.MIGRATOR_DATABASE_URL;
    if (!url) throw new Error('一次性库演练需要 MIGRATOR_DATABASE_URL');
    admin = new Client({ connectionString: url });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${dbName}" TEMPLATE template0`);
    created = true;
    const testUrl = new URL(url);
    testUrl.pathname = `/${dbName}`;
    db = new Client({ connectionString: testUrl.href });
    await db.connect();
    const previous = versions.filter((name) => name <= baseline);
    expect(previous.at(-1)).toBe(baseline);
    for (const name of previous) await db.query(migrationSql(name));
  });

  afterAll(async () => {
    try {
      await db?.end();
      if (created) await admin.query(`DROP DATABASE "${dbName}"`);
    } finally {
      await admin?.end();
    }
  });

  async function seedCompany(tag: string) {
    const id = async (sql: string, args: string[]) => (await db.query<{ id: string }>(sql, args)).rows[0].id;
    const companyId = await id(`INSERT INTO companies (company_code, company_name, use_start_at, use_end_at)
      VALUES ($1, $1, '2026-01-01', '2028-01-01') RETURNING id`, [tag]);
    const cityId = await id(`INSERT INTO company_cities (company_id, city_code, city_name)
      VALUES ($1, $2, $2) RETURNING id`, [companyId, tag]);
    const storeId = await id(`INSERT INTO store_fronts (company_id, city_id, store_code, store_name)
      VALUES ($1, $2, $3, $3) RETURNING id`, [companyId, cityId, tag]);
    const communityId = await id(`INSERT INTO property_communities (company_id, city_id, community_name, address)
      VALUES ($1, $2, $3, $3) RETURNING id`, [companyId, cityId, tag]);
    const housingId = await id(`INSERT INTO housings (company_id, store_id, community_id, business_type, house_code, door_number)
      VALUES ($1, $2, $3, 'CENTRALIZED', $4, $4) RETURNING id`, [companyId, storeId, communityId, tag]);
    return { companyId, storeId, housingId };
  }

  async function seedContract({ companyId, storeId, housingId }: Awaited<ReturnType<typeof seedCompany>>, tag: string) {
    const contract = await db.query<{ id: string }>(`INSERT INTO contract_treaties (company_id, store_id, housing_id,
      contract_no, rent_type, business_type, contract_type, property_address_snapshot, house_code_snapshot,
      counterparty_name_snapshot, counterparty_phone_encrypted, counterparty_phone_hash, counterparty_phone_masked,
      contract_start, contract_end, rent_price)
      VALUES ($1, $2, $3, $4::text, 'TENANT_RECEIVABLE', 'CENTRALIZED', 'PAPER_ARCHIVE',
        $4::text, $4::text, $4::text, $4::text, $4::text, $4::text, '2026-01-01', '2027-01-01', 0) RETURNING id`,
    [companyId, storeId, housingId, tag]);
    return contract.rows[0].id;
  }

  it('升级后每份合同一条备案记录，默认待录入；状态与终审结果受约束；拒绝跨企业；删合同连带清理', async () => {
    const company = await seedCompany('测试-勿用-甲');
    const other = await seedCompany('测试-勿用-乙');
    const contractId = await seedContract(company, '测试-勿用-合同');
    const foreign = await seedContract(other, '测试-勿用-外企');

    const readFilings = 'SELECT contract_id, status::text FROM contract_housing_filings ORDER BY created_at';
    await expect(db.query(readFilings)).rejects.toMatchObject({ code: '42P01' }); // 旧库确实没有表
    for (const name of versions.filter((version) => version > baseline)) await db.query(migrationSql(name));

    const insertFiling = `INSERT INTO contract_housing_filings (company_id, contract_id) VALUES ($1, $2) RETURNING id`;
    const filingId = (await db.query<{ id: string }>(insertFiling, [company.companyId, contractId])).rows[0].id;
    expect((await db.query(readFilings)).rows).toEqual([{ contract_id: contractId, status: 'PENDING_ENTRY' }]);
    await db.query(migrationSql(candidate)); // 重放不改已有记录
    expect((await db.query(readFilings)).rows).toEqual([{ contract_id: contractId, status: 'PENDING_ENTRY' }]);

    // 一份合同只有一条备案记录；不能挂到别家企业的合同上
    await expect(db.query(insertFiling, [company.companyId, contractId])).rejects.toMatchObject({ code: '23505' });
    await expect(db.query(insertFiling, [company.companyId, foreign])).rejects.toMatchObject({ code: '23503', constraint: contractFk });

    // 已备案必须有备案时间；终审结果只能在终审不通过时填写
    const setStatus = `UPDATE contract_housing_filings SET status = $2::"HousingFilingStatus", filed_at = $3,
      rejection_outcome = $4::"HousingFilingRejectionOutcome" WHERE id = $1`;
    await expect(db.query(setStatus, [filingId, 'FILED', null, null])).rejects.toMatchObject({ code: '23514' });
    await expect(db.query(setStatus, [filingId, 'UNDER_REVIEW', null, 'RESUBMIT'])).rejects.toMatchObject({ code: '23514' });
    expect((await db.query(setStatus, [filingId, 'REJECTED', null, null])).rowCount).toBe(1); // 结果可以稍后再定
    expect((await db.query(setStatus, [filingId, 'REJECTED', null, 'RESUBMIT'])).rowCount).toBe(1);
    expect((await db.query(setStatus, [filingId, 'FILED', '2026-02-01T00:00:00Z', null])).rowCount).toBe(1);

    // 进度流水挂在同企业的备案记录上
    const insertEvent = `INSERT INTO contract_housing_filing_events (company_id, filing_id, from_status, to_status)
      VALUES ($1, $2, 'PENDING_ENTRY', 'ENTERED')`;
    expect((await db.query(insertEvent, [company.companyId, filingId])).rowCount).toBe(1);
    await expect(db.query(insertEvent, [other.companyId, filingId])).rejects.toMatchObject({ code: '23503', constraint: filingFk });

    expect((await db.query('DELETE FROM contract_treaties WHERE id = $1', [contractId])).rowCount).toBe(1);
    expect((await db.query('SELECT count(*)::int AS n FROM contract_housing_filings')).rows).toEqual([{ n: 0 }]);
    expect((await db.query('SELECT count(*)::int AS n FROM contract_housing_filing_events')).rows).toEqual([{ n: 0 }]);
  });

  it('两张表都强制按企业隔离，并授权给应用角色', async () => {
    const tables = ['contract_housing_filings', 'contract_housing_filing_events'];
    expect((await db.query(`SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class
      WHERE relname = ANY($1::text[]) ORDER BY relname`, [tables])).rows).toEqual([
      { relname: 'contract_housing_filing_events', relrowsecurity: true, relforcerowsecurity: true },
      { relname: 'contract_housing_filings', relrowsecurity: true, relforcerowsecurity: true },
    ]);
    expect((await db.query(`SELECT tablename, qual, with_check FROM pg_policies
      WHERE tablename = ANY($1::text[]) ORDER BY tablename`, [tables])).rows).toEqual(tables.slice().sort().map((tablename) => ({
      tablename, qual: '(company_id = app_current_company_id())', with_check: '(company_id = app_current_company_id())',
    })));
    expect((await db.query(`SELECT table_name, string_agg(privilege_type, ',' ORDER BY privilege_type) AS p
      FROM information_schema.role_table_grants WHERE grantee = 'mengine_app' AND table_name = ANY($1::text[])
      GROUP BY table_name ORDER BY table_name`, [tables])).rows).toEqual(tables.slice().sort().map((table_name) => ({
      table_name, p: 'DELETE,INSERT,SELECT,UPDATE',
    })));
  });
});
