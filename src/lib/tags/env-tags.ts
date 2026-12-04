/**
 * 环境标签：作品跑在哪（Windows / macOS / Web）
 *
 * 与「平台」组（Steam / itch 这类分发渠道）不是一回事：
 * 平台回答「在哪买」，环境回答「装在哪台机器上」。
 *
 * 侧栏即使 0 件也展示，否则一个都没填 macOS 时这一栏会凭空少一项，
 * 用户会以为是漏做了。卡片上只放图标，靠 title 兜住语义。
 */

export const ENV_SLUGS = ["env-windows", "env-macos", "env-web"] as const;

export type EnvSlug = (typeof ENV_SLUGS)[number];

/** 组名，Tag.group 存的就是这个中文串 */
export const ENV_GROUP = "环境";

/** 中文显示名。Windows 缩成 Win，侧栏一行才放得下三个 */
export const ENV_TAG_NAMES: Record<EnvSlug, string> = {
  "env-windows": "Win",
  "env-macos": "macOS",
  "env-web": "Web",
};

export const ENV_TAG_ORDER: Record<EnvSlug, number> = {
  "env-windows": 0,
  "env-macos": 1,
  "env-web": 2,
};

export function isEnvTagSlug(slug: string): slug is EnvSlug {
  return (ENV_SLUGS as readonly string[]).includes(slug);
}

/** 排序权重。未知 slug 排最后，不会因为新加环境把现有顺序打乱 */
export function envRank(slug: string): number {
  return ENV_TAG_ORDER[slug as EnvSlug] ?? 99;
}

/** 按 Windows → macOS → Web 固定顺序排，卡片上的图标不会随标签顺序抖动 */
export function sortEnvTags<T extends { slug: string }>(tags: T[]): T[] {
  return [...tags].sort((a, b) => envRank(a.slug) - envRank(b.slug));
}
