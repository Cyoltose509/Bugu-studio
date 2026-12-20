import { SHARE_HEADER_COLORS, SHARE_HEADER_COLOR_LABELS, type ShareHeaderColor } from "@/lib/share";

export type ActivityCoverPreset = {
  /** 与分享纯色卡头同源的品牌色 id */
  id: ShareHeaderColor;
  /** 站内静态预设封面（public/images/covers/） */
  url: string;
  color: string;
  label: { cn: string; en: string };
};

/**
 * 品牌预设封面：分享卡头那 4 个品牌色 + 布谷底纹（7.5% 透明度），
 * 与 SharePoster 纯色卡头的观感一致。点击即直接设为活动封面，无需上传。
 */
export const ACTIVITY_COVER_PRESETS: readonly ActivityCoverPreset[] = (
  Object.keys(SHARE_HEADER_COLORS) as ShareHeaderColor[]
).map((id) => ({
  id,
  url: `/images/covers/preset-${id}.webp`,
  color: SHARE_HEADER_COLORS[id],
  label: SHARE_HEADER_COLOR_LABELS[id],
}));

const PRESET_URLS = new Set(ACTIVITY_COVER_PRESETS.map((preset) => preset.url));

export function isActivityCoverPreset(url: string | null | undefined): boolean {
  return !!url && PRESET_URLS.has(url);
}
