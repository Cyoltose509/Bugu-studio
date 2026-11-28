import type { Metadata } from "next";
import Link from "next/link";
import { ProjectStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { formatLogDate } from "@/lib/works/log-date";
import { LOG_NODE_SOLID } from "@/lib/works/log-node";
import { getLang } from "@/lib/i18n/getLang";
import { t } from "@/lib/i18n/dict";
import type { DictKey } from "@/lib/i18n/dict";
import { TYPE_LABEL_KEYS } from "@/lib/works/stage-labels";
import UserAvatar from "@/components/ui/UserAvatar";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: t(lang, "updates.title"), description: t(lang, "updates.desc") };
}

const PAGE_SIZE = 20;

type PageProps = { searchParams: Promise<{ page?: string }> };

export default async function UpdatesPage({ searchParams }: PageProps) {
  const lang = await getLang();
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);

  const where = {
    publishedAt: { not: null },
    project: { status: ProjectStatus.PUBLISHED },
  } as const;

  const [logs, total] = await Promise.all([
    prisma.projectLog.findMany({
      where,
      orderBy: [{ publishedAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        kind: true,
        title: true,
        excerpt: true,
        images: true,
        stageFrom: true,
        stageTo: true,
        isPinned: true,
        publishedAt: true,
        createdAt: true,
        author: { select: { id: true, name: true, image: true } },
        project: { select: { slug: true, title: true } },
      },
    }),
    prisma.projectLog.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="container mx-auto px-4 py-10 animate-fade-in">
      {/* 阅读型页面，收成窄列并居中；满宽会让每行 40+ 字，读起来累 */}
      <div className="mx-auto max-w-3xl">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-brand-navy">{t(lang, "updates.title")}</h1>
            <p className="mt-1 text-sm text-brand-text-muted">{t(lang, "updates.desc")}</p>
          </div>
          <a
            href="/updates/atom.xml"
            className="inline-flex items-center gap-1 text-sm text-brand-text-muted transition-colors hover:text-brand-blue"
          >
            <span aria-hidden>◈</span>
            {t(lang, "updates.rss")}
          </a>
        </header>

        {logs.length === 0 ? (
          <p className="pl-[96px] text-sm text-brand-text-muted sm:pl-[108px]">
            {t(lang, "updates.empty")}
          </p>
        ) : (
          /* 全站时间轴：与作品页日志同一套轨道语言，只有线、节点和文字，不画卡片。
             日期单独占轴线左侧一列，右对齐贴着轨道，正文在轴线右侧 */
          <ol className="relative list-none py-1">
            <span
              aria-hidden
              className="absolute bottom-2 left-[76px] top-2 w-px -translate-x-1/2 rounded bg-brand-border-subtle sm:left-[84px]"
            />
            {logs.map((log) => {
              const publishedAt = log.publishedAt ?? log.createdAt;
              const excerpt = log.excerpt?.trim() || null;
              const isStage = log.kind === "STAGE" && !!log.stageTo;
              const fromKey = log.stageFrom ? TYPE_LABEL_KEYS[log.stageFrom] : null;
              const toKey = log.stageTo ? TYPE_LABEL_KEYS[log.stageTo] : null;

              // 无标题时拿摘要第一行当标题，标题与摘要不重复显示
              const title = log.title?.trim() || null;
              const heading =
                title ??
                (isStage ? t(lang, (toKey ?? "works.log.title") as DictKey) : excerpt ?? t(lang, "works.log.title"));
              const showExcerpt = !!excerpt && !!title;

              return (
                <li
                  key={log.id}
                  className="grid grid-cols-[76px_minmax(0,1fr)] pb-6 last:pb-0 sm:grid-cols-[84px_minmax(0,1fr)]"
                >
                  {/* 日期是轴线左侧的刻度，右对齐贴着轨道 */}
                  <time
                    dateTime={new Date(publishedAt).toISOString()}
                    className="whitespace-nowrap pr-2 pt-[1px] text-right text-[11px] leading-5 tabular-nums text-brand-text-muted sm:pr-2.5 sm:text-xs"
                  >
                    {formatLogDate(publishedAt)}
                  </time>

                  <div className="relative min-w-0 pl-5 sm:pl-6">
                    <span
                      aria-hidden
                      className={`absolute left-0 top-[6px] h-[9px] w-[9px] -translate-x-1/2 rounded-full ${LOG_NODE_SOLID[log.kind]}`}
                    />

                    <h2 className="line-clamp-2 min-w-0 text-[15px] font-semibold leading-snug text-brand-navy sm:text-base">
                      <Link href={`/log/${log.id}`} className="transition-colors hover:text-brand-blue">
                        {isStage && fromKey ? (
                          <>
                            <span className="mr-1.5 text-sm font-normal text-brand-text-muted">
                              {t(lang, fromKey as DictKey)}
                            </span>
                            <span aria-hidden className="mr-1.5 text-sm font-normal text-brand-orange">
                              →
                            </span>
                          </>
                        ) : null}
                        {heading}
                      </Link>
                    </h2>

                    {/* 元信息：作品 + 发布者。跨作品浏览时这两项比正文更有用 */}
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-brand-text-muted">
                      <Link
                        href={`/works/${log.project.slug}`}
                        className="max-w-[14rem] truncate text-brand-text-body transition-colors hover:text-brand-blue"
                      >
                        {log.project.title}
                      </Link>
                      <span aria-hidden className="text-brand-text-muted/50">
                        ·
                      </span>
                      <Link
                        href={`/members/${log.author.id}`}
                        className="inline-flex min-w-0 items-center gap-1.5 transition-colors hover:text-brand-blue"
                      >
                        <UserAvatar src={log.author.image} name={log.author.name} size={20} />
                        <span className="max-w-[10rem] truncate">
                          {log.author.name || t(lang, "profile.unknownUser")}
                        </span>
                      </Link>
                      {log.isPinned && (
                        <span className="shrink-0 rounded-full bg-brand-surface px-1.5 py-px text-[11px] text-brand-orange">
                          {t(lang, "works.log.pinned")}
                        </span>
                      )}
                    </div>

                    {showExcerpt && (
                      <p className="mt-2 line-clamp-2 break-words text-sm leading-relaxed text-brand-text-secondary">
                        {excerpt}
                      </p>
                    )}

                    {log.images.length > 0 && (
                      <div className="mt-2.5 grid max-w-[368px] grid-cols-3 gap-2">
                        {log.images.slice(0, 3).map((url, i) => (
                          <Link
                            key={`${url}-${i}`}
                            href={`/log/${log.id}`}
                            className="block overflow-hidden rounded-sm"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={url}
                              alt=""
                              loading="lazy"
                              className="aspect-video w-full object-cover transition-opacity hover:opacity-90"
                            />
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {totalPages > 1 && (
          <nav className="mt-8 flex items-center justify-center gap-4 text-sm text-brand-text-muted">
            {page > 1 && (
              <Link href={`/updates?page=${page - 1}`} className="hover:text-brand-blue">
                {t(lang, "updates.prev")}
              </Link>
            )}
            <span className="tabular-nums">
              {page} / {totalPages}
            </span>
            {page < totalPages && (
              <Link href={`/updates?page=${page + 1}`} className="hover:text-brand-blue">
                {t(lang, "updates.next")}
              </Link>
            )}
          </nav>
        )}
      </div>
    </div>
  );
}
