-- ProjectLog 正文改为纯文本。
-- 本站的「富文本」一直是纯文本 + @提及 + 自动链接（MentionEditor / RichContent），
-- 没有 HTML 编辑器，日志正文也不做内联排版：图片走 images[]，视频走 bvId。
-- 上一批迁移刚建表、尚无数据，直接改名，不做数据回填。

ALTER TABLE "ProjectLog" RENAME COLUMN "bodyHtml" TO "bodyText";
