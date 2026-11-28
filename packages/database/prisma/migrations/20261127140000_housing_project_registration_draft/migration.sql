-- 集中式「保存并结束」：托管条款草稿（含版本号，续登时生成合同后清空）
ALTER TABLE "housings"
ADD COLUMN IF NOT EXISTS "project_registration_draft" JSONB NOT NULL DEFAULT '{}'::jsonb;