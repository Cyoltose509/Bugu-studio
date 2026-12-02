/**
 * 首页时间轴的单条卡片（左图右文）。
 * 从 HomeUpdates 抽出来，是为了 /dev 预览页能拿 mock 数据单独渲染，
 * 不必造真日志。服务端组件，只有图片是客户端（SafeImage）。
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
  author: { id: string; name: string | null };
  project: { slug: string; title: string; coverImage: string | null };
};

export default function HomeUpdateItem({ log, lang }: { log: HomeUpdateLog; lang: Lang }) {
  const publishedAt = log.publishedAt ?? log.createdAt;
  const excerpt = log.excerpt?.trim() || null;
  const title = log.title?.trim() || null;
  const isStage = log.kind === "STAGE" && !!log.stageTo;
  const fromKey = log.stageFrom ? TYPE_LABEL_KEYS[log.stageFrom] : null;
  const toKey = log.stageTo ? TYPE_LABEL_KEYS[log.stageTo] : null;

  // 无标题时拿摘要第一行当标题，标题与摘要不重复显示
  const heading =
    title ??
    (isStage
      ? t(lang, (toKey ?? "works.log.title") as DictKey)
      : excerpt ?? t(lang, "works.log.title"));
  const showExcerpt = !!excerpt && !!title;

  // 图源优先级：本条日志的首图 → 日志图集第一张 → 作品封面
  const image = log.coverImage || log.images?.[0] || log.project.coverImage || null;
  const logHref = `/log/${log.id}`;
  const initial = (log.project.title || "?").trim().slice(0, 1);
  const dateText = formatLogDate(publishedAt);

  return (
    <li className="relative pb-4 pl-5 last:pb-0 sm:grid sm:grid-cols-[84px_minmax(0,1fr)] sm:pb-5 sm:pl-0">
      {/* 宽屏：日期是轴线左侧的刻度，右对齐贴着轨道 */}
      <time
        dateTime={new Date(publishedAt).toISOString()}
        className="hidden whitespace-nowrap pr-2.5 pt-[19px] text-right text-xs leading-5 tabular-nums text-brand-text-muted sm:block"
      >
        {dateText}
      </time>

      <div className="relative min-w-0 pl-4 sm:pl-6">
        <span
          aria-hidden
          className={`absolute left-0 top-[19px] h-[9px] w-[9px] -translate-x-1/2 rounded-full ${
            LOG_NODE_SOLID[log.kind as keyof typeof LOG_NODE_SOLID]
          }`}
        />

        <div className="group overflow-hidden rounded-lg border border-brand-border-subtle bg-card transition-[border-color,box-shadow] duration-200 hover:border-brand-blue/40 hover:shadow-sm">
          <div className="grid grid-cols-[104px_minmax(0,1fr)] sm:min-h-[106px] sm:grid-cols-[176px_minmax(0,1fr)]">
            {/* 窄屏卡片被文字拉高，铺满会把 16:9 封面裁成竖条，改成定尺寸 4:3 缩略图居中 */}
            <Link
              href={logHref}
              aria-hidden
              tabIndex={-1}
              className="relative flex items-center justify-center overflow-hidden bg-brand-surface px-1 sm:block sm:px-0"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded bg-brand-surface sm:aspect-auto sm:h-full sm:rounded-none">
                {image ? (
                  <SafeImage
                    src={image}
                    alt={log.project.title}
                    fill
                    className="object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-brand-surface text-xl font-semibold text-brand-text-muted/40">
                    {initial}
                  </div>
                )}
              </div>
            </Link>

            <div className="min-w-0 px-3 py-2.5 sm:px-4 sm:py-3">
              <h3 className="line-clamp-2 break-words text-[15px] font-semibold leading-snug text-brand-navy">
                <Link href={logHref} className="transition-colors hover:text-brand-blue">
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
                </Link>
              </h3>

              <div className="mt-1 flex items-center gap-x-1.5 overflow-hidden text-xs text-brand-text-muted">
                {/* 窄屏没有日期列，日期跟着元信息走 */}
                <span className="shrink-0 tabular-nums sm:hidden">{dateText}</span>
                <span aria-hidden className="shrink-0 text-brand-text-muted/50 sm:hidden">
                  ·
                </span>
                <Link
                  href={`/works/${log.project.slug}`}
                  className="min-w-0 truncate transition-colors hover:text-brand-blue"
                >
                  {log.project.title}
                </Link>
                {log.author.name ? (
                  <>
                    <span aria-hidden className="shrink-0 text-brand-text-muted/50">
                      ·
                    </span>
                    <Link
                      href={`/members/${log.author.id}`}
                      className="shrink-0 truncate transition-colors hover:text-brand-blue"
                    >
                      {log.author.name}
                    </Link>
                  </>
                ) : null}
              </div>

              {showExcerpt && (
                <p className="mt-1.5 line-clamp-2 break-words text-[13px] leading-relaxed text-brand-text-secondary">
                  {excerpt}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}
