/**
 * 首页时间轴的单条卡片。
 * 版式：左侧轴上挂发布者头像，右侧卡片里一行标题 + 至多两行摘要；
 * 作品封面不当缩略图，而是压在卡片最右、向左渐隐成底纹，
 * 这样一张卡片能同时交代"谁、做了什么、属于哪款作品"。
 */

import Link from "next/link";
import { formatLogDate } from "@/lib/works/log-date";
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

export default function HomeUpdateItem({ log, lang }: { log: HomeUpdateLog; lang: Lang }) {
  const publishedAt = log.publishedAt ?? log.createdAt;
  const excerpt = log.excerpt?.trim() || null;
  const title = log.title?.trim() || null;
  const isStage = log.kind === "STAGE" && !!log.stageTo;
  const fromKey = log.stageFrom ? TYPE_LABEL_KEYS[log.stageFrom] : null;
  const toKey = log.stageTo ? TYPE_LABEL_KEYS[log.stageTo] : null;

  // 标题只有一行。没写标题的日志不拿正文冒充标题（会只剩一行半句），
  // 直接让正文占满两行；阶段变更这种没有正文的，就用「开发中 → 提供试玩」当标题。
  const heading = title ?? (isStage ? t(lang, (toKey ?? "works.log.title") as DictKey) : null);
  const body = excerpt && (title || !isStage) ? excerpt : null;

  // 图源优先级：本条日志的首图 → 日志图集第一张 → 作品封面
  const image = log.coverImage || log.images?.[0] || log.project.coverImage || null;
  const logHref = `/log/${log.id}`;
  const authorInitial = (log.author.name || "?").trim().slice(0, 1);
  const dateText = formatLogDate(publishedAt);

  return (
    <li className="relative pb-3 pl-5 last:pb-0 sm:grid sm:grid-cols-[104px_minmax(0,1fr)] sm:pb-3.5 sm:pl-0">
      {/* 宽屏：日期是轴线左侧的刻度，右对齐贴着轨道 */}
      <time
        dateTime={new Date(publishedAt).toISOString()}
        className="hidden whitespace-nowrap pr-5 pt-[9px] text-right text-xs leading-5 tabular-nums text-brand-text-muted sm:block"
      >
        {dateText}
      </time>

      <div className="relative min-w-0 pl-5 sm:pl-6">
        {/* 轴上的节点就是发布者头像，谁推动的进度一眼可见 */}
        <span
          aria-hidden
          className="absolute left-0 top-3 z-10 block h-6 w-6 -translate-x-1/2 overflow-hidden rounded-full bg-brand-surface ring-2 ring-white"
        >
          {log.author.image ? (
            <SafeImage src={log.author.image} alt="" fill className="object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center bg-brand-blue/10 text-[11px] font-semibold text-brand-navy">
              {authorInitial}
            </span>
          )}
        </span>

        <Link
          href={logHref}
          className="group relative block overflow-hidden rounded-lg border border-brand-border-subtle bg-card transition-[border-color,box-shadow] duration-200 hover:border-brand-blue/40 hover:shadow-sm"
        >
          {/* 封面做底纹：贴右边缘，向左拉丝到完全透明 */}
          {image && (
            <div
              aria-hidden
              className="pointer-events-none absolute -bottom-3 -right-3 -top-3 w-[42%] overflow-hidden sm:w-[50%]"
            >
              <SafeImage
                src={image}
                alt=""
                fill
                className="scale-105 object-cover opacity-[0.5] blur-[4px] transition-transform duration-500 group-hover:scale-[1.08] [mask-image:linear-gradient(to_left,rgba(0,0,0,1)_0%,rgba(0,0,0,0.55)_30%,rgba(0,0,0,0.18)_62%,rgba(0,0,0,0)_92%)] [-webkit-mask-image:linear-gradient(to_left,rgba(0,0,0,1)_0%,rgba(0,0,0,0.55)_30%,rgba(0,0,0,0.18)_62%,rgba(0,0,0,0)_92%)]"
              />
            </div>
          )}

          <div className="relative min-h-[76px] py-3.5 pl-4 pr-[32%] sm:pr-[44%]">
            {heading && (
              <h3 className="truncate text-[15px] font-semibold leading-snug text-brand-navy">
                {isStage && fromKey ? (
                  <>
                    <span className="mr-1.5 text-[13px] font-normal text-brand-text-muted">
                      {t(lang, fromKey as DictKey)}
                    </span>
                    <span aria-hidden className="mr-1.5 text-[13px] font-normal text-brand-orange">
                      →
                    </span>
                  </>
                ) : null}
                {heading}
              </h3>
            )}

            {body && (
              <p
                className={`line-clamp-2 break-words text-[13px] leading-relaxed text-brand-text-secondary ${
                  heading ? "mt-1.5" : ""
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
