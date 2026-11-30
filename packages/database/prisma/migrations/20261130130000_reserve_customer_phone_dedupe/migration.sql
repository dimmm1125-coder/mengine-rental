-- 防撞单开启时按公司 + 号码串行判重：新增可空对账键，只在开启期间写入号码哈希。
-- 关闭防撞单时保持 NULL，历史合法重复与未来关闭期间的重复都不会被唯一索引拦截；
-- 不回填旧行，避免把历史上允许的重复数据在迁移时判为冲突。
ALTER TABLE "reserve_customers"
  ADD COLUMN IF NOT EXISTS "phone_dedupe_key" CHAR(64);

CREATE UNIQUE INDEX IF NOT EXISTS "reserve_customers_company_id_phone_dedupe_key"
  ON "reserve_customers"("company_id", "phone_dedupe_key")
  WHERE "deleted_at" IS NULL AND "phone_dedupe_key" IS NOT NULL;
