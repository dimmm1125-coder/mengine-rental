-- ============================================================================
-- mengine-rental: PostgreSQL 16+ Row-Level Security (RLS), Triggers,
-- Domain CHECK Constraints, and Partial Unique Indexes
-- Apply strictly AFTER 01-schema.sql via migrator role (mengine_migrator).
-- ============================================================================
--
-- ROLE SEPARATION CONTRACT:
--   * mengine_migrator : Owns tables & runs DDL migrations (`01-schema.sql`, `02-*.sql`).
--   * mengine_app      : Runtime connection pool role (NestJS + Workers).
--                        MUST be non-superuser and NOBYPASSRLS so FORCE RLS applies.
--
-- EXPLICITLY GLOBAL (NON-RLS) TABLES (4 tables):
--   1. user_accounts               (cross-company natural-person login identity)
--   2. refresh_sessions            (session & active company_id switcher)
--   3. platform_permission_catalog (shared 10-module + authCode tree)
--   4. platform_iot_brands         (shared 32 hardware vendor registry)
--
-- ALL OTHER 50 TABLES ARE TENANT-ISOLATED WITH ENABLE + FORCE ROW LEVEL SECURITY.
-- ============================================================================

-- 1. Role & Privilege Bootstrap (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mengine_app') THEN
    CREATE ROLE mengine_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO mengine_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO mengine_app;
-- Financial audit log is append-only even at runtime privilege level:
REVOKE UPDATE, DELETE, TRUNCATE ON "financial_audit_logs" FROM mengine_app;

-- 2. Transaction-Local Tenant Context Function
-- Using NULLIF(..., '')::uuid ensures unset or reset local config yields NULL (deny all),
-- never throwing a cast exception under PgBouncer transaction pooling.
CREATE OR REPLACE FUNCTION app_current_company_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.current_company_id', true), '')::uuid;
$$;

-- 3. Controlled SECURITY DEFINER Login Helper for Multi-Company Selection
-- Executed immediately after credential verification BEFORE app.current_company_id is set.
CREATE OR REPLACE FUNCTION auth_list_user_companies(p_user_id uuid)
RETURNS TABLE (
  company_id uuid,
  company_code varchar,
  company_name varchar,
  member_id uuid,
  employment_status "EmploymentStatus"
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    c.id AS company_id,
    c.company_code,
    c.company_name,
    m.id AS member_id,
    m.employment_status
  FROM "company_members" m
  JOIN "companies" c ON c.id = m.company_id
  WHERE m.user_id = p_user_id
    AND c.status = 'ACTIVE'
    AND m.employment_status IN ('PROBATION', 'ACTIVE')
    AND m.is_disabled = false
  ORDER BY c.company_name ASC;
$$;

REVOKE ALL ON FUNCTION auth_list_user_companies(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_list_user_companies(uuid) TO mengine_app;

-- 4. Generic updated_at Trigger & Immutable Audit Guard
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION prevent_audit_log_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'financial_audit_logs is append-only; UPDATE/DELETE is prohibited';
END;
$$;

DROP TRIGGER IF EXISTS trg_financial_audit_logs_immutable ON "financial_audit_logs";
CREATE TRIGGER trg_financial_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON "financial_audit_logs"
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

-- Attach updated_at trigger to all 41 mutable tables
DO $$
DECLARE
  t text;
  mutable_tables text[] := ARRAY[
    'companies', 'company_feature_flags', 'tenant_quota_ledgers', 'user_accounts',
    'company_cities', 'store_fronts', 'store_groups', 'org_departments', 'position_roles',
    'visible_range_policies', 'company_members', 'sys_dictionary_items',
    'legal_contract_subjects', 'business_rule_configs', 'user_view_preferences',
    'property_communities', 'housings', 'rooms', 'room_delivery_assets',
    'reserve_housings', 'reserve_customers', 'viewing_appointments',
    'contract_templates', 'ca_signature_channels', 'enterprise_contracts',
    'contract_treaties', 'tenant_blacklists', 'payment_merchant_wallets',
    'finance_bills', 'finance_bill_items', 'finance_flow_records',
    'entrust_payout_orders', 'invoice_records', 'approval_instances',
    'iot_vendor_accounts', 'smart_devices', 'lock_password_auths',
    'utility_rule_configs', 'repair_work_orders', 'wechat_complains',
    'checkout_sublease_requests', 'hr_payroll_batches',
    'hr_attendance_records', 'wechat_landlord_feedbacks', 'wechat_house_listings',
    'room_media_assets', 'room_memo_reminders', 'system_announcements',
    'admin_approval_applications', 'hr_job_duties', 'hr_outing_records',
    'hr_warehouses', 'hr_warehouse_items', 'wechat_announcements',
    'wechat_landlord_joins', 'wechat_satisfaction_reviews',
    'marketing_coupon_campaigns', 'marketing_coupon_issues',
    'marketing_promotion_channels', 'marketing_promotion_listings',
    'marketing_tenant58_orders', 'marketing_capital_supervisions',
    'business_service_orders', 'business_app_subscriptions',
    'patrol_rules', 'patrol_tasks', 'property_verify_records', 'hotel_short_orders',
    'butler_assignment_records', 'suppliers', 'supplier_workers',
    'decorate_reports', 'property_assets', 'goods_work_orders'
  ];
BEGIN
  FOREACH t IN ARRAY mutable_tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON %I;', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at();',
      t, t
    );
  END LOOP;
END
$$;

-- ============================================================================
-- 5. ENABLE + FORCE ROW LEVEL SECURITY ON ALL 50 TENANT TABLES
-- ============================================================================

-- Tenant root table (`companies` checks `id`)
ALTER TABLE "companies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "companies" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tenant_isolation_companies" ON "companies";
CREATE POLICY "tenant_isolation_companies" ON "companies"
  USING ("id" = app_current_company_id())
  WITH CHECK ("id" = app_current_company_id());

-- All 49 tenant-owned child tables (`company_id = app_current_company_id()`)
DO $$
DECLARE
  t text;
  tenant_tables text[] := ARRAY[
    'company_feature_flags',
    'tenant_quota_ledgers',
    'tenant_quota_transactions',
    'company_cities',
    'store_fronts',
    'store_groups',
    'org_departments',
    'position_roles',
    'position_permissions',
    'visible_range_policies',
    'company_members',
    'sys_dictionary_categories',
    'sys_dictionary_items',
    'legal_contract_subjects',
    'business_rule_configs',
    'user_view_preferences',
    'property_communities',
    'housings',
    'rooms',
    'room_delivery_assets',
    'reserve_housings',
    'reserve_customers',
    'viewing_appointments',
    'contract_templates',
    'ca_signature_channels',
    'enterprise_contracts',
    'contract_treaties',
    'contract_rent_stages',
    'tenant_blacklists',
    'fee_subjects',
    'payment_merchant_wallets',
    'finance_bills',
    'finance_bill_items',
    'finance_flow_records',
    'finance_flow_allocations',
    'entrust_payout_orders',
    'invoice_records',
    'approval_instances',
    'approval_step_records',
    'iot_vendor_accounts',
    'smart_devices',
    'lock_password_auths',
    'utility_rule_configs',
    'repair_work_orders',
    'wechat_complains',
    'checkout_sublease_requests',
    'hr_payroll_batches',
    'financial_audit_logs',
    'audit_todo_alerts',
    'domain_outbox_events',
    'hr_attendance_records',
    'wechat_landlord_feedbacks',
    'wechat_house_listings',
    'iot_meter_records',
    'room_media_assets',
    'room_follow_up_records',
    'room_memo_reminders',
    'system_announcements',
    'admin_approval_applications',
    'hr_job_duties',
    'hr_outing_records',
    'hr_warehouses',
    'hr_warehouse_items',
    'hr_warehouse_transactions',
    'wechat_announcements',
    'wechat_landlord_joins',
    'wechat_satisfaction_reviews',
    'marketing_coupon_campaigns',
    'marketing_coupon_issues',
    'marketing_promotion_channels',
    'marketing_promotion_listings',
    'marketing_tenant58_orders',
    'marketing_capital_supervisions',
    'business_service_orders',
    'business_app_subscriptions',
    'patrol_rules',
    'patrol_tasks',
    'property_verify_records',
    'hotel_short_orders',
    'butler_assignment_records',
    'suppliers',
    'supplier_workers',
    'decorate_reports',
    'property_assets',
    'goods_work_orders'
  ];
BEGIN
  FOREACH t IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I;', 'tenant_isolation_' || t, t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING ("company_id" = app_current_company_id()) WITH CHECK ("company_id" = app_current_company_id());',
      'tenant_isolation_' || t, t
    );
  END LOOP;
END
$$;

-- ============================================================================
-- 6. DOMAIN INTEGRITY CHECK CONSTRAINTS (MONEY, DATES, QUOTAS, PAYOUT EQUATION)
-- ============================================================================

ALTER TABLE "tenant_quota_ledgers"
  ADD CONSTRAINT "chk_quota_ledger_bounds"
  CHECK (
    "total_purchased" >= 0
    AND "used_amount" >= 0
    AND "reserved_amount" >= 0
    AND ("used_amount" + "reserved_amount") <= "total_purchased"
  );

ALTER TABLE "visible_range_policies"
  ADD CONSTRAINT "chk_visible_range_refine_mode"
  CHECK ("view_refine_data_mode" IN (1, 2, 3));

ALTER TABLE "visible_range_policies"
  ADD CONSTRAINT "chk_visible_range_primary_scope_mode"
  CHECK ("primary_scope_mode" IN ('ALL', 'SELF_RELATED'));

ALTER TABLE "rooms"
  ADD CONSTRAINT "chk_room_non_negative_prices"
  CHECK (
    "pricing_amount" >= 0
    AND ("low_price_amount" IS NULL OR "low_price_amount" >= 0)
    AND ("owner_floor_price" IS NULL OR "owner_floor_price" >= 0)
    AND "vacant_days" >= 0
    AND "cumulative_vacant_days" >= 0
    AND "weg_arrears_days" >= 0
  );

ALTER TABLE "contract_treaties"
  ADD CONSTRAINT "chk_contract_treaty_invariants"
  CHECK (
    "contract_end" >= "contract_start"
    AND ("lease_end" IS NULL OR "lease_start" IS NULL OR "lease_end" >= "lease_start")
    AND "rent_price" >= 0
    AND "deposit_money" >= 0
    AND "free_rent_days" >= 0
  );

ALTER TABLE "contract_rent_stages"
  ADD CONSTRAINT "chk_rent_stage_bounds"
  CHECK (
    "end_date" >= "start_date"
    AND "pay_count" >= 1
    AND "free_rent_days" >= 0
    AND "stage_amount" >= 0
  );

ALTER TABLE "enterprise_contracts"
  ADD CONSTRAINT "chk_enterprise_contract_bounds"
  CHECK (
    "contract_end" >= "contract_start"
    AND "bundle_count" >= 1
    AND "rent_price_per_period" >= 0
    AND "deposit_money" >= 0
  );

ALTER TABLE "payment_merchant_wallets"
  ADD CONSTRAINT "chk_wallet_non_negative_balances"
  CHECK (
    "channel_fee_rate" >= 0
    AND "able_balance" >= 0
    AND "freeze_balance" >= 0
    AND "settling_able_balance" >= 0
    AND "settling_freeze_balance" >= 0
  );

ALTER TABLE "finance_bills"
  ADD CONSTRAINT "chk_finance_bill_amounts"
  CHECK (
    "receivable_amount" >= 0
    AND "real_amount" >= 0
    AND "debt_amount" >= 0
    AND "late_fee_amount" >= 0
    AND "service_fee_amount" >= 0
    AND "overdue_days" >= 0
    AND ("bill_period_end" IS NULL OR "bill_period_start" IS NULL OR "bill_period_end" >= "bill_period_start")
  );

ALTER TABLE "finance_bill_items"
  ADD CONSTRAINT "chk_finance_bill_item_deductions"
  CHECK (
    "amount" >= 0
    AND "real_amount" >= 0
    AND "coupon_money" >= 0
    AND "earnest_money" >= 0
    AND "arrears_carry_money" >= 0
    AND "discount_money" >= 0
    AND "rent_free_money" >= 0
    AND "unfinance_money" >= 0
    AND "late_money" >= 0
    AND "reduction_late_money" >= 0
  );

ALTER TABLE "finance_flow_records"
  ADD CONSTRAINT "chk_finance_flow_amounts"
  CHECK (
    "trade_amount" > 0
    AND "late_amount" >= 0
    AND "company_service_fee" >= 0
    AND "tenant_service_fee" >= 0
    AND "payee_service_fee" >= 0
    AND "coupon_applied" >= 0
    AND "earnest_applied" >= 0
  );

ALTER TABLE "finance_flow_allocations"
  ADD CONSTRAINT "chk_flow_allocation_positive"
  CHECK ("allocated_amount" > 0);

-- Exact 4-stage net payout conservation law
ALTER TABLE "entrust_payout_orders"
  ADD CONSTRAINT "chk_entrust_payout_4stage_conservation"
  CHECK (
    "should_amount" >= 0
    AND "platform_fee" >= 0
    AND "channel_fee" >= 0
    AND "final_net_amount" >= 0
    AND "final_net_amount" = ("should_amount" - "platform_fee" - "channel_fee")
  );

ALTER TABLE "invoice_records"
  ADD CONSTRAINT "chk_invoice_positive_amount"
  CHECK ("invoice_amount" > 0);

ALTER TABLE "utility_rule_configs"
  ADD CONSTRAINT "chk_utility_rule_bounds"
  CHECK (
    "base_price" >= 0
    AND "surcharge_price" >= 0
    AND ("hot_water_price" IS NULL OR "hot_water_price" >= 0)
    AND "protection_start_hour" BETWEEN 0 AND 23
    AND "protection_end_hour" BETWEEN 0 AND 23
    AND "bill_overdue_days" >= 0
    AND "cut_threshold" >= 0
    AND "low_alert_threshold" >= 0
    AND ("max_power_watts" IS NULL OR "max_power_watts" > 0)
  );

ALTER TABLE "repair_work_orders"
  ADD CONSTRAINT "chk_work_order_costs"
  CHECK (
    "collect_cost" >= 0
    AND "parts_cost" >= 0
    AND ("tenant_comment_rating" IS NULL OR "tenant_comment_rating" BETWEEN 1 AND 5)
  );

ALTER TABLE "admin_approval_applications"
  ADD CONSTRAINT "chk_admin_app_amounts"
  CHECK (
    "duration_hours" >= 0
    AND "deduct_amount" >= 0
    AND "amount" >= 0
  );

ALTER TABLE "hr_job_duties"
  ADD CONSTRAINT "chk_hr_duty_amounts"
  CHECK (
    "reward_amount" >= 0
    AND "penalty_amount" >= 0
    AND "reward_count" >= 0
    AND "penalty_count" >= 0
  );

ALTER TABLE "hr_warehouse_items"
  ADD CONSTRAINT "chk_warehouse_item_bounds"
  CHECK (
    "unit_price" >= 0
    AND "current_qty" >= 0
    AND "min_alert_qty" >= 0
  );

ALTER TABLE "hr_warehouse_transactions"
  ADD CONSTRAINT "chk_warehouse_tx_bounds"
  CHECK (
    "quantity" > 0
    AND "before_qty" >= 0
    AND "after_qty" >= 0
    AND "unit_price" >= 0
    AND "total_amount" >= 0
  );

ALTER TABLE "wechat_satisfaction_reviews"
  ADD CONSTRAINT "chk_wechat_review_scores"
  CHECK (
    "overall_score" BETWEEN 1 AND 5
    AND "response_score" BETWEEN 1 AND 5
    AND "attitude_score" BETWEEN 1 AND 5
    AND "professional_score" BETWEEN 1 AND 5
  );

ALTER TABLE "marketing_coupon_campaigns"
  ADD CONSTRAINT "chk_marketing_coupon_campaign_bounds"
  CHECK (
    "face_value" > 0
    AND "min_spend_amount" >= 0
    AND "total_quota" >= "issued_count"
    AND "issued_count" >= "used_count"
    AND "used_count" >= 0
    AND "valid_to" >= "valid_from"
  );

ALTER TABLE "marketing_coupon_issues"
  ADD CONSTRAINT "chk_marketing_coupon_issue_face"
  CHECK ("face_value" > 0);

ALTER TABLE "marketing_promotion_listings"
  ADD CONSTRAINT "chk_marketing_promotion_listing_bounds"
  CHECK (
    "listed_price" >= 0
    AND "views_count" >= 0
    AND "inquiries_count" >= 0
  );

ALTER TABLE "marketing_tenant58_orders"
  ADD CONSTRAINT "chk_marketing_tenant58_order_bounds"
  CHECK (
    "monthly_rent" >= 0
    AND "lease_months" > 0
  );

ALTER TABLE "marketing_capital_supervisions"
  ADD CONSTRAINT "chk_marketing_capital_supervision_bounds"
  CHECK (
    "supervised_amount" >= 0
    AND "released_amount" >= 0
    AND "pending_amount" >= 0
    AND "released_amount" <= "supervised_amount"
  );

ALTER TABLE "business_service_orders"
  ADD CONSTRAINT "chk_business_service_order_bounds"
  CHECK (
    "quantity" > 0
    AND "unit_price" >= 0
    AND "total_amount" >= 0
    AND "quota_delta" >= 0
  );

ALTER TABLE "patrol_tasks"
  ADD CONSTRAINT "chk_patrol_task_score_range"
  CHECK ("score" BETWEEN 0 AND 100);

ALTER TABLE "hotel_short_orders"
  ADD CONSTRAINT "chk_hotel_short_order_bounds"
  CHECK (
    "check_out_date" >= "check_in_date"
    AND "nights" > 0
    AND "nightly_rate" >= 0
    AND "total_amount" >= 0
    AND "deposit_amount" >= 0
    AND "paid_amount" >= 0
  );

ALTER TABLE "housings"
  ADD CONSTRAINT "chk_housing_classification_invariants"
  CHECK (
    "trust_type" IN ('LEASED_FROM_LANDLORD', 'SELF_OWNED')
    AND "landlord_nature" IN ('PERSONAL', 'ENTERPRISE')
    AND "landlord_contact_type" IN ('MOBILE', 'LANDLINE')
  );

ALTER TABLE "contract_treaties"
  ADD CONSTRAINT "chk_contract_treaty_m1_terms"
  CHECK (
    "counterparty_nature" IN ('PERSONAL', 'ENTERPRISE')
    AND "advance_type" IN ('ADVANCE', 'POSTPONE', 'FIXED')
    AND "advance_days" >= 0
    AND ("fixed_day" IS NULL OR ("fixed_day" BETWEEN 1 AND 31))
    AND "give_days" >= 0
    AND "free_rent_type" BETWEEN 0 AND 5
    AND "escalation_type" BETWEEN 0 AND 3
    AND ("repair_plan_days" IS NULL OR "repair_plan_days" >= 0)
    AND ("repair_plan_amount" IS NULL OR "repair_plan_amount" >= 0)
  );

ALTER TABLE "butler_assignment_records"
  ADD CONSTRAINT "chk_butler_assign_scope"
  CHECK (
    "target_scope" IN ('HOUSING', 'ROOM')
    AND ("target_scope" = 'HOUSING' OR "room_id" IS NOT NULL)
    AND "insert_type" IN (0, 1, 2, 3)
    AND ("cover_type" IS NULL OR "cover_type" IN (1, 2))
  );

ALTER TABLE "decorate_reports"
  ADD CONSTRAINT "chk_decorate_report_bounds"
  CHECK (
    "decorate_status" IN ('DECORATED', 'NO_DECORATION_PENDING', 'NO_DECORATION_UNNEEDED')
    AND "audit_status" IN ('PENDING_SUBMIT', 'PENDING_AUDIT', 'AUDIT_REJECTED', 'PENDING_RECHECK', 'RECHECK_REJECTED', 'APPROVED')
    AND "ledger_status" IN ('PENDING_LEDGER', 'POSTED')
    AND "decorate_total_amount" >= 0
    AND "plan_count" >= 0
    AND ("end_date" IS NULL OR "start_date" IS NULL OR "end_date" >= "start_date")
  );

ALTER TABLE "property_assets"
  ADD CONSTRAINT "chk_property_asset_bounds"
  CHECK (
    "quantity" > 0
    AND "unit_price" >= 0
    AND "total_value" >= 0
  );

ALTER TABLE "goods_work_orders"
  ADD CONSTRAINT "chk_goods_work_order_bounds"
  CHECK (
    "operation_type" IN ('ADD_ITEM', 'REMOVE_ITEM', 'REPLACE_ITEM')
    AND "quantity" > 0
    AND "unit_price" >= 0
    AND "total_amount" >= 0
  );

-- ============================================================================
-- 7. PARTIAL UNIQUE INDEXES FOR SOFT-DELETE, CONCURRENCY & IDEMPOTENCY
-- ============================================================================

CREATE UNIQUE INDEX IF NOT EXISTS "uq_housings_active_house_code"
  ON "housings" ("company_id", "house_code")
  WHERE "deleted_at" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "uq_rooms_active_number"
  ON "rooms" ("company_id", "housing_id", "room_number")
  WHERE "deleted_at" IS NULL;

-- Guarantees at most 1 active tenant contract per room at any time
CREATE UNIQUE INDEX IF NOT EXISTS "uq_active_tenant_contract_per_room"
  ON "contract_treaties" ("company_id", "room_id")
  WHERE "rent_type" = 'TENANT_RECEIVABLE'
    AND "room_id" IS NOT NULL
    AND "deleted_at" IS NULL
    AND "contract_status" IN ('ACTIVE', 'CHECKING_OUT');

CREATE UNIQUE INDEX IF NOT EXISTS "uq_finance_flow_idempotency"
  ON "finance_flow_records" ("company_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "uq_entrust_payout_idempotency"
  ON "entrust_payout_orders" ("company_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "uq_quota_tx_idempotency"
  ON "tenant_quota_transactions" ("company_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "uq_legal_subject_default"
  ON "legal_contract_subjects" ("company_id")
  WHERE "is_default" = true AND "is_active" = true;

CREATE UNIQUE INDEX IF NOT EXISTS "uq_user_view_default"
  ON "user_view_preferences" (
    "company_id",
    "view_code",
    "scope",
    COALESCE("member_id", '00000000-0000-0000-0000-000000000000'::uuid)
  )
  WHERE "is_default" = true;
