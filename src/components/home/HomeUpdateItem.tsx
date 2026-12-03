/**
 * 首页时间轴的单条卡片。
 *
 * 整卡是一块从封面提取的浅纯色（服务端算好传进来），右端直接接一张清晰的
 * 封面图，不做模糊、不做渐隐映射——色是色、图是图，边界干净才通透。
 * 状态变更是独立胶囊；轴上节点是彩色小圆点，头像挂在轴左侧、日期下方。
 */

import Link from "next/link";
import { formatLogDate } from "@/lib/works/log-date";
import { LOG_NODE_SOLID } from "@/lib/works/log-node";
import { TYPE_LABEL_KEYS } from "@/lib/works/stage-labels";
import SafeImage from "@/components/ui/SafeImage";
import { t, type DictKey } from "@/lib/i18n/dict";
import type { Lang } from "@/lib/i18n/config";

export type HomeUpdateLog = {
  id: string;
  kind: string;
  title: string | null;
  excerpt: string | null;
  coverImage: string | null;
  images: string[];
  stageFrom: string | null;
  stageTo: string | null;
  publishedAt: Date | string | null;
  createdAt: Date | string;
  author: { id: string; name: string | null; image: string | null };
  project: { slug: string; title: string; coverImage: string | null };
};

export default function HomeUpdateItem({
  log,
  lang,
  tint,
}: {
  log: HomeUpdateLog;
  lang: Lang;
  tint?: string;
}) {
  const publishedAt = log.publishedAt ?? log.createdAt;
  const excerpt = log.excerpt?.trim() || null;
  const title = log.title?.trim() || null;
  const isStage = log.kind === "STAGE" && !!log.stageTo;
  const fromKey = log.stageFrom ? TYPE_LABEL_KEYS[log.stageFrom] : null;
  const toKey = log.stageTo ? TYPE_LABEL_KEYS[log.stageTo] : null;

  const stagePill = isStage && (fromKey || toKey);
  const fromLabel = fromKey ? t(lang, fromKey as DictKey) : null;
  const toLabel = toKey ? t(lang, toKey as DictKey) : null;
  const heading = title;
  const body = excerpt;

  // 图源优先级：本条日志的首图 → 日志图集第一张 → 作品封面
  const image = log.coverImage || log.images?.[0] || log.project.coverImage || null;
  const logHref = `/log/${log.id}`;
  const authorInitial = (log.author.name || "?").trim().slice(0, 1);
  const dateText = formatLogDate(publishedAt);
  // 窄屏左列只有 40px，跨年日期放不下，只留 MM/DD
  const shortDateText = dateText.split("/").slice(-2).join("/");

  return (
    <li className="relative grid grid-cols-[40px_minmax(0,1fr)] pb-3 last:pb-0 sm:grid-cols-[76px_minmax(0,1fr)] sm:pb-3.5">
      {/* 轴左侧：日期在上、头像在下，两种尺寸都保持这个上下关系 */}
      <div className="relative z-10 flex flex-col items-center pt-1 sm:items-end sm:pr-3">
        <time
          dateTime={new Date(publishedAt).toISOString()}
          className="text-[10px] leading-4 tabular-nums text-brand-text-muted sm:hidden"
        >
          {shortDateText}
        </time>
        <time
          dateTime={new Date(publishedAt).toISOString()}
          className="hidden whitespace-nowrap text-xs leading-5 tabular-nums text-brand-text-muted sm:block"
        >
          {dateText}
        </time>
        <span
          aria-hidden
          className="relative mt-1.5 block h-6 w-6 overflow-hidden rounded-full bg-brand-surface ring-2 ring-white sm:mt-2"
        >
          {log.author.image ? (
            <SafeImage src={log.author.image} alt="" fill className="object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center bg-brand-blue/10 text-[11px] font-semibold text-brand-navy">
              {authorInitial}
            </span>
          )}
        </span>
      </div>

      <div className="relative min-w-0 pl-3 sm:pl-5">
        <span
          aria-hidden
          className={`absolute left-0 top-[19px] z-10 h-[9px] w-[9px] -translate-x-1/2 rounded-full ring-2 ring-white ${
            LOG_NODE_SOLID[log.kind as keyof typeof LOG_NODE_SOLID]
          }`}
        />

        <Link
          href={logHref}
          style={{ backgroundColor: tint ?? "hsl(210 16% 94%)" }}
          className="group relative block overflow-hidden rounded-lg border border-black/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-[border-color,box-shadow] duration-200 hover:border-brand-blue/40 hover:shadow-md"
        >
          {image && (
            /* 清晰封面直接贴在右端，硬边界；一条极细白线让色块与图分界干净 */
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 right-0 w-[24%] overflow-hidden sm:w-[30%]"
            >
              <SafeImage
                src={image}
                alt=""
                fill
                className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
              />
              <span className="absolute inset-y-0 left-0 w-px bg-white/60" />
            </div>
          )}

          <div
            className={`relative min-h-[76px] py-3.5 pl-4 ${
              image ? "pr-[26%] sm:pr-[32%]" : "pr-4 sm:pr-6"
            }`}
          >
            {(heading || stagePill) && (
              <div className="flex min-w-0 items-center gap-2">
                {stagePill && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-brand-orange/35 bg-white/80 px-2 py-[3px] text-[11px] leading-none text-brand-orange">
                    {fromLabel && <span>{fromLabel}</span>}
                    {fromLabel && toLabel && <span aria-hidden>→</span>}
                    {toLabel && <span className="font-semibold">{toLabel}</span>}
                  </span>
                )}
                {heading && (
                  <h3 className="min-w-0 truncate text-[15px] font-semibold leading-snug text-brand-navy">
                    {heading}
                  </h3>
                )}
              </div>
            )}

            {body && (
              <p
                className={`line-clamp-2 break-words text-[13px] leading-relaxed text-brand-text-secondary ${
                  heading || stagePill ? "mt-1.5" : ""
                }`}
              >
                {body}
              </p>
            )}
          </div>
        </Link>
      </div>
    </li>
  );
}
