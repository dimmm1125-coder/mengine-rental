import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';
import { createMigratorPrismaClient } from '../src/client';
import { seedCleanRoomDemo } from './seed-demo';

const ROOT_DIR = path.resolve(__dirname, '../../..');
dotenv.config({ path: path.join(ROOT_DIR, '.env') });

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const shouldReset = args.has('--reset');
  const migratorUrl = process.env.MIGRATOR_DATABASE_URL || process.env.DATABASE_URL;
  if (!migratorUrl) {
    throw new Error('MIGRATOR_DATABASE_URL is required');
  }

  const sqlDir = path.join(ROOT_DIR, 'docs/architecture/database');
  const schemaSql = fs.readFileSync(path.join(sqlDir, '01-schema.sql'), 'utf8');
  const rlsSql = fs.readFileSync(path.join(sqlDir, '02-rls-and-constraints.sql'), 'utf8');
  const seedRefSql = fs.readFileSync(path.join(sqlDir, '03-seed-reference.sql'), 'utf8');

  const pgClient = new Client({ connectionString: migratorUrl });
  await pgClient.connect();

  try {
    if (shouldReset) {
      console.log('[bootstrap-db] --reset detected: recreating public schema...');
      await pgClient.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
    }

    const existsRes = await pgClient.query<{ tbl: string | null }>(
      `SELECT to_regclass('public.companies')::text AS tbl`,
    );

    if (!existsRes.rows[0]?.tbl) {
      console.log('[bootstrap-db] Applying 01-schema.sql...');
      await pgClient.query(schemaSql);
      console.log('[bootstrap-db] Applying 02-rls-and-constraints.sql...');
      await pgClient.query(rlsSql);
    } else {
      console.log('[bootstrap-db] Schema already present (skipping 01/02 DDL; pass --reset to rebuild).');
    }

    console.log('[bootstrap-db] Applying 03-seed-reference.sql...');
    await pgClient.query(seedRefSql);

    // Ensure runtime app role can log in and read sequences while keeping NOSUPERUSER NOBYPASSRLS
    console.log('[bootstrap-db] Configuring runtime role mengine_app (NOBYPASSRLS)...');
    await pgClient.query(`
      ALTER ROLE mengine_app WITH LOGIN PASSWORD 'mengine_app_dev';
      GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO mengine_app;
      GRANT EXECUTE ON FUNCTION seed_company_defaults(uuid) TO mengine_app;
    `);
  } finally {
    await pgClient.end();
  }

  const prisma = createMigratorPrismaClient(migratorUrl);
  try {
    console.log('[bootstrap-db] Seeding Clean-Room 2-company demo baseline...');
    await seedCleanRoomDemo(prisma);
  } finally {
    await prisma.$disconnect();
  }

  console.log('[bootstrap-db] Completed cleanly.');
}

main().catch((err) => {
  console.error('[bootstrap-db] Failed:', err);
  process.exit(1);
});
