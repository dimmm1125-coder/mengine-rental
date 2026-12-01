-- 复刻全房通储备客源 9.2：求购录入新增可空列，不动已有列与数据。
-- 只加列，不设默认值；求购 / 求租未填时保持 null。

ALTER TABLE "reserve_customers"
  ADD COLUMN IF NOT EXISTS "buy_house_type" VARCHAR(32),
  ADD COLUMN IF NOT EXISTS "payment_method" VARCHAR(32),
  ADD COLUMN IF NOT EXISTS "decoration_demand" VARCHAR(32),
  ADD COLUMN IF NOT EXISTS "remark" VARCHAR(300);