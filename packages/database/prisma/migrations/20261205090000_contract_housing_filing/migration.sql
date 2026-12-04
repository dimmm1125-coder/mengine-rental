-- 保租项目业务需求：租客合同的住建备案进度（全房通无此功能，不属于复刻）。
-- 签约后由租赁负责人在住建平台录入租户资料和合同，住建局终审后备案成功；系统只记进度，不对接住建平台。
-- 一份合同一条备案记录；每次改进度另记一条流水，便于查谁在什么时候改到哪一步。

BEGIN;

DO $$
BEGIN
  IF to_regtype('public."HousingFilingStatus"') IS NULL THEN
    CREATE TYPE public."HousingFilingStatus" AS ENUM ('PENDING_ENTRY', 'ENTERED', 'UNDER_REVIEW', 'FILED', 'REJECTED');
  END IF;
  IF to_regtype('public."HousingFilingRejectionOutcome"') IS NULL THEN
    CREATE TYPE public."HousingFilingRejectionOutcome" AS ENUM ('TERMINATE', 'RESUBMIT');
  END IF;
  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('public."HousingFilingStatus"'::regtype, ARRAY['PENDING_ENTRY', 'ENTERED', 'UNDER_REVIEW', 'FILED', 'REJECTED']),
      ('public."HousingFilingRejectionOutcome"'::regtype, ARRAY['TERMINATE', 'RESUBMIT'])
    ) AS expected(type_id, labels)
    WHERE expected.labels IS DISTINCT FROM (
      SELECT array_agg(enumlabel::text ORDER BY enumsortorder)
      FROM pg_enum WHERE enumtypid = expected.type_id
    )
  ) THEN
    RAISE EXCEPTION '住建备案状态或终审结果的枚举定义不符';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.contract_housing_filings (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "contract_id" UUID NOT NULL,
  "status" public."HousingFilingStatus" NOT NULL DEFAULT 'PENDING_ENTRY',
  "status_changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "entered_at" TIMESTAMPTZ(6),
  "filed_at" TIMESTAMPTZ(6),
  "rejected_at" TIMESTAMPTZ(6),
  "rejection_outcome" public."HousingFilingRejectionOutcome",
  "rejection_reason" VARCHAR(300),
  "remark" VARCHAR(500),
  "updated_by_member_id" UUID,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "contract_housing_filings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "contract_housing_filings_company_id_id_key" UNIQUE ("company_id", "id"),
  CONSTRAINT "contract_housing_filings_company_id_contract_id_key" UNIQUE ("company_id", "contract_id"),
  CONSTRAINT "contract_housing_filings_company_id_fkey" FOREIGN KEY ("company_id")
    REFERENCES public.companies ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "contract_housing_filings_company_id_contract_id_fkey" FOREIGN KEY ("company_id", "contract_id")
    REFERENCES public.contract_treaties ("company_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "contract_housing_filings_updated_by_member_id_fkey" FOREIGN KEY ("updated_by_member_id")
    REFERENCES public.company_members ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  -- 已备案必须记备案时间；终审结果（解除或补材料重报）只在终审不通过时填写，可以稍后再定。
  CONSTRAINT "contract_housing_filings_filed_at_check" CHECK ("status" <> 'FILED' OR "filed_at" IS NOT NULL),
  CONSTRAINT "contract_housing_filings_rejection_check" CHECK (
    "status" = 'REJECTED' OR ("rejection_outcome" IS NULL AND "rejection_reason" IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS "contract_housing_filings_company_status_idx"
  ON public.contract_housing_filings ("company_id", "status", "status_changed_at");

CREATE TABLE IF NOT EXISTS public.contract_housing_filing_events (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "company_id" UUID NOT NULL,
  "filing_id" UUID NOT NULL,
  "from_status" public."HousingFilingStatus",
  "to_status" public."HousingFilingStatus" NOT NULL,
  "rejection_outcome" public."HousingFilingRejectionOutcome",
  "note" VARCHAR(300),
  "operator_member_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "contract_housing_filing_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "contract_housing_filing_events_company_id_fkey" FOREIGN KEY ("company_id")
    REFERENCES public.companies ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "contract_housing_filing_events_company_id_filing_id_fkey" FOREIGN KEY ("company_id", "filing_id")
    REFERENCES public.contract_housing_filings ("company_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "contract_housing_filing_events_operator_member_id_fkey" FOREIGN KEY ("operator_member_id")
    REFERENCES public.company_members ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "contract_housing_filing_events_company_filing_time_idx"
  ON public.contract_housing_filing_events ("company_id", "filing_id", "created_at");

ALTER TABLE public.contract_housing_filings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contract_housing_filings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_contract_housing_filings ON public.contract_housing_filings;
CREATE POLICY tenant_isolation_contract_housing_filings ON public.contract_housing_filings
  USING ("company_id" = app_current_company_id())
  WITH CHECK ("company_id" = app_current_company_id());

ALTER TABLE public.contract_housing_filing_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contract_housing_filing_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_contract_housing_filing_events ON public.contract_housing_filing_events;
CREATE POLICY tenant_isolation_contract_housing_filing_events ON public.contract_housing_filing_events
  USING ("company_id" = app_current_company_id())
  WITH CHECK ("company_id" = app_current_company_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.contract_housing_filings TO mengine_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contract_housing_filing_events TO mengine_app;

COMMIT;
