import type { DictKey } from "@/lib/i18n/dict";

/**
 * ProjectType → 文案 key。
 * 详情页信息栏、日志时间轴、阶段步进条共用一份，别各处再抄。
 */
export const TYPE_LABEL_KEYS: Record<string, DictKey> = {
  IN_DEVELOPMENT: "work.status.IN_DEVELOPMENT",
  TRIAL_DEMO: "work.status.TRIAL_DEMO",
  OFFICIAL_RELEASE: "work.status.OFFICIAL_RELEASE",
};
