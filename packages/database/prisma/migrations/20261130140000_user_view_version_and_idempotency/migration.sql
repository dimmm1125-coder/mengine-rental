-- 第 9 批 9.6 复审 #5/#8：
-- 1) 个人视图改用整数版本号做条件更新，避免 TIMESTAMPTZ(6) 微秒精度被 JS Date 截断后
--    连「刚保存返回的最新版本」都会误判为过期。
-- 2) 个人视图按「公司 + viewCode + 成员」唯一，首次创建响应丢失后的重试返回已有记录，
--    不再插入第二条个人视图。公司视图 member_id 为空，不受该唯一索引限制。

ALTER TABLE "user_view_preferences" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX "user_view_preferences_company_id_view_code_scope_member_id_key"
  ON "user_view_preferences"("company_id", "view_code", "scope", "member_id");