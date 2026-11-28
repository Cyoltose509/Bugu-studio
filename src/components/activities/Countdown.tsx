"use client";

/**
 * 活动倒计时胶囊：天数优先，不足一天显示小时。
 *
 * 活动首页的主推卡、推荐卡共用；客户端渲染时 SSR 与 hydrate 相隔毫秒级，
 * 天数不会漂，所以这里直接按渲染时刻算，不做二次挂载。
 */
import { t } from "@/lib/i18n/dict";
import type { Lang } from "@/lib/i18n/config";

export default function Countdown({
  startTime,
  lang,
}: {
  startTime: Date | string;
  lang: Lang;
}) {
  const diff = new Date(startTime).getTime() - Date.now();
  if (diff <= 0) return null;
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  if (days > 0) {
    return (
      <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-orange-50 text-brand-orange">
        {t(lang, "activities.daysLater").replace("{n}", String(days))}
      </span>
    );
  }
  return (
    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-orange-50 text-brand-orange">
      {t(lang, "activities.hoursLater").replace("{n}", String(hours))}
    </span>
  );
}
