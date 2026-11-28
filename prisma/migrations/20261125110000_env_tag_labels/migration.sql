-- 环境标签显示名收紧：Windows → Win
-- 侧栏一行要并排三个环境（Win / macOS / Web），"Windows" 多占四位，
-- 窄侧栏里会把 macOS 挤到第二行。
-- slug 保持 env-windows 不变，筛选链接与已分享的 URL 才不会失效。

UPDATE "Tag" SET name = 'Win'   WHERE slug = 'env-windows';
UPDATE "Tag" SET name = 'macOS' WHERE slug = 'env-macos';
UPDATE "Tag" SET name = 'Web'   WHERE slug = 'env-web';
