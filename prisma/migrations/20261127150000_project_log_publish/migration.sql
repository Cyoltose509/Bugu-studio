-- 日志支持草稿：publishedAt 为 null 即草稿，只有作品可编辑者可见
ALTER TABLE "ProjectLog" ADD COLUMN IF NOT EXISTS "publishedAt" TIMESTAMP(3);

-- 存量日志一律视为已发布（当前表为空，这条是幂等保险）
UPDATE "ProjectLog" SET "publishedAt" = "createdAt" WHERE "publishedAt" IS NULL;

CREATE INDEX IF NOT EXISTS "ProjectLog_publishedAt_idx" ON "ProjectLog"("publishedAt");
