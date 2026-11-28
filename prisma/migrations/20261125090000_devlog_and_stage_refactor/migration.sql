-- 作品进度模型重构 + 开发日志
--
-- 执行顺序不可调换：必须先分流存量 type，再收缩枚举类型。
-- 本库是 db push 建的，没有 _prisma_migrations 基线，prisma migrate deploy 管不了它，
-- 请逐条执行（多语句 prepared statement 会被拒绝）。

-- ════════════════════════════════════════════════════════════
-- 1. 存量 MINI_GAME 按「是否可获取」分流
--    有链接 = 点进去能玩 → 提供试玩；无链接 = 空壳 → 开发中
-- ════════════════════════════════════════════════════════════
UPDATE "Project" p
SET "type" = 'TRIAL_DEMO'
WHERE p."type" = 'MINI_GAME'
  AND EXISTS (SELECT 1 FROM "ProjectLink" l WHERE l."projectId" = p."id");

UPDATE "Project"
SET "type" = 'IN_DEVELOPMENT'
WHERE "type" = 'MINI_GAME';

-- 更早的遗留值
UPDATE "Project" SET "type" = 'TRIAL_DEMO'       WHERE "type" = 'DEMO';
UPDATE "Project" SET "type" = 'TRIAL_DEMO'       WHERE "type" = 'ITCH';
UPDATE "Project" SET "type" = 'OFFICIAL_RELEASE' WHERE "type" = 'STEAM';
UPDATE "Project" SET "type" = 'IN_DEVELOPMENT'   WHERE "type" = 'OTHER';

-- ════════════════════════════════════════════════════════════
-- 2. 收缩枚举（Postgres 不能直接删枚举值，只能换类型）
-- ════════════════════════════════════════════════════════════
ALTER TYPE "ProjectType" RENAME TO "ProjectType_old";
CREATE TYPE "ProjectType" AS ENUM ('IN_DEVELOPMENT', 'TRIAL_DEMO', 'OFFICIAL_RELEASE');
ALTER TABLE "Project"
  ALTER COLUMN "type" TYPE "ProjectType" USING ("type"::text::"ProjectType");
DROP TYPE "ProjectType_old";

-- ════════════════════════════════════════════════════════════
-- 3. 已鸽叠加态 + 冒泡排序键
-- ════════════════════════════════════════════════════════════
ALTER TABLE "Project" ADD COLUMN "shelvedAt"     TIMESTAMP(3);
ALTER TABLE "Project" ADD COLUMN "shelvedReason" TEXT;
ALTER TABLE "Project" ADD COLUMN "bumpAt"        TIMESTAMP(3);

-- 回填：有上架时间用上架时间，否则用创建时间
UPDATE "Project"
SET "bumpAt" = COALESCE("publishedAt", "createdAt");

CREATE INDEX "Project_bumpAt_idx"    ON "Project" ("bumpAt");
CREATE INDEX "Project_shelvedAt_idx" ON "Project" ("shelvedAt");

-- ════════════════════════════════════════════════════════════
-- 4. 环境标签（group = '环境'，三选一，与 platforms 数组并存一段时间）
-- ════════════════════════════════════════════════════════════
INSERT INTO "Tag" ("id", "name", "slug", "color", "group", "sortOrder", "createdAt")
VALUES
  ('tag_env_windows', 'Windows', 'env-windows', '#0078D4', '环境', 0, CURRENT_TIMESTAMP),
  ('tag_env_macos',   'macOS',   'env-macos',   '#555555', '环境', 1, CURRENT_TIMESTAMP),
  ('tag_env_web',     'Web',     'env-web',     '#D96F3E', '环境', 2, CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;

-- 回填：多选 platforms 按 WINDOWS > MAC > WEB 取第一个落成单选环境标签
WITH picked AS (
  SELECT
    p."id",
    CASE
      WHEN 'WINDOWS' = ANY(p."platforms") THEN 'env-windows'
      WHEN 'MAC'     = ANY(p."platforms") THEN 'env-macos'
      WHEN 'WEB'     = ANY(p."platforms") THEN 'env-web'
    END AS tag_slug
  FROM "Project" p
)
INSERT INTO "ProjectTag" ("projectId", "tagId")
SELECT k."id", t."id"
FROM picked k
JOIN "Tag" t ON t."slug" = k.tag_slug
WHERE k.tag_slug IS NOT NULL
ON CONFLICT DO NOTHING;

-- platforms 列保留不删（停用），避免 LINUX / ANDROID / IOS 存量数据直接丢失。

-- ════════════════════════════════════════════════════════════
-- 5. 开发日志
-- ════════════════════════════════════════════════════════════
CREATE TYPE "ProjectLogKind" AS ENUM ('POST', 'STAGE', 'MILESTONE');

CREATE TABLE "ProjectLog" (
  "id"          TEXT NOT NULL,
  "projectId"   TEXT NOT NULL,
  "authorId"    TEXT NOT NULL,
  "kind"        "ProjectLogKind" NOT NULL DEFAULT 'POST',
  "title"       TEXT,
  "bodyHtml"    TEXT NOT NULL,
  "excerpt"     TEXT,
  "coverImage"  TEXT,
  "images"      TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "bvId"        TEXT,
  "bvCover"     TEXT,
  "bvDuration"  INTEGER,
  "linkUrl"     TEXT,
  "linkLabel"   TEXT,
  "stageFrom"   "ProjectType",
  "stageTo"     "ProjectType",
  "isPinned"    BOOLEAN NOT NULL DEFAULT false,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ProjectLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ProjectLog_projectId_createdAt_idx" ON "ProjectLog" ("projectId", "createdAt");
CREATE INDEX "ProjectLog_authorId_createdAt_idx"  ON "ProjectLog" ("authorId", "createdAt");
CREATE INDEX "ProjectLog_projectId_isPinned_idx"  ON "ProjectLog" ("projectId", "isPinned");
CREATE INDEX "ProjectLog_createdAt_idx"           ON "ProjectLog" ("createdAt");

ALTER TABLE "ProjectLog"
  ADD CONSTRAINT "ProjectLog_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProjectLog"
  ADD CONSTRAINT "ProjectLog_authorId_fkey"
  FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 仅 STAGE 条目允许带 stageFrom / stageTo，其余类型填了也没意义，直接拦住
ALTER TABLE "ProjectLog"
  ADD CONSTRAINT "ProjectLog_stage_only_check"
  CHECK (
    ("kind" = 'STAGE' AND "stageTo" IS NOT NULL)
    OR ("kind" <> 'STAGE' AND "stageFrom" IS NULL AND "stageTo" IS NULL)
  );
