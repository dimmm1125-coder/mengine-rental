import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';
import { createMigratorPrismaClient } from '../src/client';
import { seedQftExtendedDemo } from './seed-qft-extensions';

const ROOT_DIR = path.resolve(__dirname, '../../..');
dotenv.config({ path: path.join(ROOT_DIR, '.env') });

async function main(): Promise<void> {
  const migratorUrl = process.env.MIGRATOR_DATABASE_URL || process.env.DATABASE_URL;
  if (!migratorUrl) {
    throw new Error('MIGRATOR_DATABASE_URL is required');
  }

  const sqlDir = path.join(ROOT_DIR, 'docs/architecture/database');
  const m1Sql = fs.readFileSync(path.join(sqlDir, '04-m1-leasing-parity.sql'), 'utf8');
  const seedRefSql = fs.readFileSync(path.join(sqlDir, '03-seed-reference.sql'), 'utf8');

  const pgClient = new Client({ connectionString: migratorUrl });
  await pgClient.connect();

  try {
    console.log('[apply-m1-ddl] Applying 04-m1-leasing-parity.sql (idempotent)...');
    await pgClient.query(m1Sql);

    console.log('[apply-m1-ddl] Applying 03-seed-reference.sql (catalog & defaults sync)...');
    await pgClient.query(seedRefSql);

    await pgClient.query(`
      GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO mengine_app;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO mengine_app;
      REVOKE UPDATE, DELETE, TRUNCATE ON "financial_audit_logs" FROM mengine_app;
    `);
  } finally {
    await pgClient.end();
  }

  const prisma = createMigratorPrismaClient(migratorUrl);
  try {
    console.log('[apply-m1-ddl] Seeding M1 QFT extension demo rows (skipDuplicates)...');
    await seedQftExtendedDemo(prisma);
  } finally {
    await prisma.$disconnect();
  }

  console.log('[apply-m1-ddl] Completed cleanly.');
}

main().catch((err) => {
  console.error('[apply-m1-ddl] Failed:', err);
  process.exit(1);
});
