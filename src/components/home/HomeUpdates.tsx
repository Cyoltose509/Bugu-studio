/**
 * 首页 - 最新更新
 * 全站作品日志的最近几条，时间轴形态，与 /updates 用同一套轨道语言。
 * 首页只做"最近发生了什么"，正文、配图、阶段变更细节都留给详情页。
 * 宽屏分两栏，避免窄列拖出大片空白。
 */

import Link from "next/link";
import { ProjectStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { cachedQuery } from "@/lib/db/cache";
import { formatLogDate } from "@/lib/works/log-date";
import { LOG_NODE_SOLID } from "@/lib/works/log-node";
import { TYPE_LABEL_KEYS } from "@/lib/works/stage-labels";
import { t, type DictKey } from "@/lib/i18n/dict";
import type { Lang } from "@/lib/i18n/config";

const TAKE = 4;

async function getRecentLogs() {
  try {
    return await cachedQuery(
      "home:updates:v1",
      () =>
        prisma.projectLog.findMany({
          where: {
            publishedAt: { not: null },
            project: { status: ProjectStatus.PUBLISHED },
          },
          orderBy: { publishedAt: "desc" },
          take: TAKE,
          select: {
            id: true,
            kind: true,
            title: true,
            excerpt: true,
            stageTo: true,
            publishedAt: true,
            createdAt: true,
            author: { select: { id: true, name: true } },
            project: { select: { slug: true, title: true } },
          },
        }),
      120,
    );
  } catch {
    return [];
  }
}

function LogRow({ log, lang }: { log: any; lang: Lang }) {
  const publishedAt = log.publishedAt ?? log.createdAt;
  const excerpt = log.excerpt?.trim() || null;
  const title = log.title?.trim() || null;
  const isStage = log.kind === "STAGE" && !!log.stageTo;
  const toKey = log.stageTo ? TYPE_LABEL_KEYS[log.stageTo] : null;
  const heading =
    title ??
    (isStage
      ? t(lang, (toKey ?? "works.log.title") as DictKey)
      : excerpt ?? t(lang, "works.log.title"));

  return (
    <li className="grid grid-cols-[76px_minmax(0,1fr)] pb-5 last:pb-0 sm:grid-cols-[84px_minmax(0,1fr)]">
      <time
        dateTime={new Date(publishedAt).toISOString()}
        className="whitespace-nowrap pr-2 pt-[1px] text-right text-[11px] leading-5 tabular-nums text-brand-text-muted sm:pr-2.5 sm:text-xs"
      >
        {formatLogDate(publishedAt)}
      </time>

      <div className="relative min-w-0 pl-5 sm:pl-6">
        <span
          aria-hidden
          className={`absolute left-0 top-[6px] h-[9px] w-[9px] -translate-x-1/2 rounded-full ${LOG_NODE_SOLID[log.kind as keyof typeof LOG_NODE_SOLID]}`}
        />

        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <h3 className="min-w-0 text-[15px] font-semibold leading-snug text-brand-navy">
            <Link href={`/log/${log.id}`} className="transition-colors hover:text-brand-blue">
              {heading}
            </Link>
          </h3>
          <span className="text-xs text-brand-text-muted">
            <Link
              href={`/works/${log.project.slug}`}
              className="transition-colors hover:text-brand-blue"
            >
              {log.project.title}
            </Link>
            {log.author.name ? (
              <>
                <span aria-hidden className="mx-1.5 text-brand-text-muted/50">
                  ·
                </span>
                <Link
                  href={`/members/${log.author.id}`}
                  className="transition-colors hover:text-brand-blue"
                >
                  {log.author.name}
                </Link>
              </>
            ) : null}
          </span>
        </div>

        {excerpt && title && (
          <p className="mt-1 line-clamp-1 break-words text-sm text-brand-text-secondary">
            {excerpt}
          </p>
        )}
      </div>
    </li>
  );
}

export default async function HomeUpdates({ lang = "cn" }: { lang?: Lang }) {
  const logs = await getRecentLogs();
  if (logs.length === 0) return null;

  // 宽屏两栏，移动端堆叠
  const half = Math.ceil(logs.length / 2);
  const columns = [logs.slice(0, half), logs.slice(half)].filter((c) => c.length > 0);

  return (
    <section className="py-16 container mx-auto px-4">
      <div className="flex items-center justify-between mb-8">
        <h2 className="text-2xl font-bold text-brand-navy">{t(lang, "home.recentUpdates")}</h2>
        <Link href="/updates" className="text-sm hover:underline text-brand-blue">
          {t(lang, "home.viewAll")} →
        </Link>
      </div>

      <div className="grid gap-x-14 gap-y-5 md:grid-cols-2">
        {columns.map((col, i) => (
          <ol key={i} className="relative list-none">
            <span
              aria-hidden
              className="absolute bottom-2 left-[76px] top-2 w-px -translate-x-1/2 rounded bg-brand-border-subtle sm:left-[84px]"
            />
            {col.map((log) => (
              <LogRow key={log.id} log={log} lang={lang} />
            ))}
          </ol>
        ))}
      </div>
    </section>
  );
}
