import Link from "next/link";
import { RichContent } from "@/components/ui/RichContent";
import { t } from "@/lib/i18n/dict";
import type { DictKey } from "@/lib/i18n/dict";
import type { Lang } from "@/lib/i18n/config";
import ProjectLogActions from "@/components/projects/ProjectLogActions";
import { TYPE_LABEL_KEYS } from "@/lib/works/stage-labels";
import { formatLogDate } from "@/lib/works/log-date";
import { LOG_NODE_OUTLINE, LOG_NODE_SOLID } from "@/lib/works/log-node";
import type { ProjectLogKind } from "@/lib/works/log-node";

export type ProjectLogView = {
  id: string;
  kind: ProjectLogKind;
  title: string | null;
  bodyText: string;
  images: string[];
  bvId: string | null;
  linkUrl: string | null;
  linkLabel: string | null;
  stageFrom: string | null;
  stageTo: string | null;
  isPinned: boolean;
  publishedAt: Date | string | null;
  createdAt: Date | string;
  author: { id: string; name: string | null; image: string | null };
};

interface ProjectLogTimelineProps {
  logs: ProjectLogView[];
  projectId: string;
  projectSlug: string;
  lang: Lang;
  canEdit: boolean;
  currentUserId?: string | null;
}

/**
 * 作品更新日志：单列时间轴，跟活动议程同一套轨道语言——细线贯穿、左侧实心节点，
 * 不画卡片、不用分隔横线。层级靠日期眉标 / 标题 / 正文三级字号拉开。
 * 每条带 #log-<id> 锚点，标题链到该条自己的页面。
 */
export default function ProjectLogTimeline({
  logs,
  projectId,
  projectSlug,
  lang,
  canEdit,
  currentUserId,
}: ProjectLogTimelineProps) {
  return (
    <section className="mb-8">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-semibold text-brand-navy">
          {t(lang, "works.log.title")}
          {logs.length > 0 && (
            <span className="ml-2 text-sm font-normal tabular-nums text-brand-text-muted">
              {logs.length}
            </span>
          )}
        </h2>
        <div className="flex items-center gap-3">
          <Link
            href="/updates"
            className="text-xs text-brand-text-muted transition-colors hover:text-brand-blue"
          >
            {t(lang, "works.log.viewAll")} →
          </Link>
          {canEdit && <ProjectLogActions mode="create" projectId={projectId} />}
        </div>
      </div>

      {logs.length === 0 ? (
        <p className="pl-1.5 text-sm text-brand-text-muted">
          {t(lang, canEdit ? "works.log.emptyOwner" : "works.log.empty")}
        </p>
      ) : (
        <ol className="relative list-none py-1 pl-1.5">
          {/* 时间轴轨道：细线贯穿，节点半压在线上；pl-1.5 给节点留出左半半径，避免被裁掉 */}
          <span
            aria-hidden
            className="absolute bottom-2 left-[6px] top-2 w-px -translate-x-1/2 rounded bg-brand-border-subtle"
          />
          {logs.map((log) => {
            const isDraft = !log.publishedAt;
            const href = `/log/${log.id}`;
            return (
              <li
                key={log.id}
                id={`log-${log.id}`}
                className="relative scroll-mt-24 pb-6 pl-6 last:pb-0"
              >
                <span
                  aria-hidden
                  className={`absolute left-0 top-[6px] h-[9px] w-[9px] -translate-x-1/2 rounded-full ${
                    isDraft
                      ? `border-2 bg-card ${LOG_NODE_OUTLINE[log.kind]}`
                      : LOG_NODE_SOLID[log.kind]
                  }`}
                />

                <div className="min-w-0">
                  {/* 日期与标题同行：日期是轴线上的刻度，标题紧跟其后，不单独占一行 */}
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    {log.title?.trim() ? (
                      <time
                        dateTime={new Date(log.publishedAt ?? log.createdAt).toISOString()}
                        className="shrink-0 text-xs tabular-nums text-brand-text-muted"
                      >
                        {formatLogDate(log.publishedAt ?? log.createdAt)}
                      </time>
                    ) : (
                      // 没有标题时，日期就是唯一的入口，让它承担跳转
                      <Link
                        href={href}
                        className="shrink-0 text-xs tabular-nums text-brand-text-muted transition-colors hover:text-brand-blue"
                      >
                        {formatLogDate(log.publishedAt ?? log.createdAt)}
                      </Link>
                    )}
                    <LogHeadline log={log} href={href} lang={lang} />
                    {log.isPinned && (
                      <span className="shrink-0 rounded-full bg-brand-surface px-1.5 py-px text-[11px] text-brand-orange">
                        {t(lang, "works.log.pinned")}
                      </span>
                    )}
                    {isDraft && (
                      <span className="shrink-0 rounded-full bg-brand-surface px-1.5 py-px text-[11px] text-brand-orange">
                        {t(lang, "works.log.draft")}
                      </span>
                    )}
                  </div>

                  {log.bodyText.trim() && (
                    <p className="mt-1 break-words text-sm leading-relaxed text-brand-text-secondary">
                      <RichContent text={log.bodyText} />
                    </p>
                  )}

                  {log.images.length > 0 && (
                    <div className="mt-2.5 grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">
                      {log.images.map((url, i) => (
                        <a
                          key={`${url}-${i}`}
                          href={href}
                          className="block overflow-hidden rounded-lg"
                        >
                          {/* 时间轴是列表态，统一裁 16:9；原尺寸留给 /log/[id] */}
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={url}
                            alt={log.title ?? ""}
                            loading="lazy"
                            className="aspect-video w-full object-cover transition-opacity hover:opacity-90"
                          />
                        </a>
                      ))}
                    </div>
                  )}

                  {log.bvId && (
                    <div className="mt-2.5 aspect-video w-full overflow-hidden rounded-lg bg-black">
                      <iframe
                        src={`https://player.bilibili.com/player.html?bvid=${log.bvId}&autoplay=0&high_quality=1`}
                        title={log.title ?? log.bvId}
                        allowFullScreen
                        scrolling="no"
                        frameBorder="0"
                        loading="lazy"
                        className="h-full w-full"
                      />
                    </div>
                  )}

                  {log.linkUrl && (
                    <a
                      href={log.linkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-sm text-brand-blue hover:underline"
                    >
                      {log.linkLabel || log.linkUrl}
                      <span aria-hidden>↗</span>
                    </a>
                  )}

                  {(canEdit || log.author.id === currentUserId) && (
                    <ProjectLogActions
                      mode="edit"
                      projectId={projectId}
                      log={{
                        id: log.id,
                        title: log.title,
                        bodyText: log.bodyText,
                        images: log.images,
                        bvId: log.bvId,
                        linkUrl: log.linkUrl,
                        linkLabel: log.linkLabel,
                        isPinned: log.isPinned,
                        isDraft,
                      }}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/** 条目主行：普通日志是标题，阶段变更是「旧阶段 → 新阶段」，都没有时只剩日期 */
function LogHeadline({
  log,
  href,
  lang,
}: {
  log: ProjectLogView;
  href: string;
  lang: Lang;
}) {
  const headlineClass =
    "min-w-0 text-[15px] font-semibold leading-snug text-brand-navy transition-colors sm:text-base";

  if (log.kind === "STAGE") {
    const toKey = log.stageTo ? TYPE_LABEL_KEYS[log.stageTo] : null;
    const fromKey = log.stageFrom ? TYPE_LABEL_KEYS[log.stageFrom] : null;
    return (
      <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
        {fromKey ? (
          <>
            <span className="text-sm text-brand-text-muted">{t(lang, fromKey as DictKey)}</span>
            <span className="text-sm text-brand-orange" aria-hidden>
              →
            </span>
          </>
        ) : null}
        <Link href={href} className={`${headlineClass} hover:text-brand-blue`}>
          {toKey ? t(lang, toKey as DictKey) : log.stageTo}
        </Link>
      </p>
    );
  }

  if (!log.title) return null;
  return (
    <h3 className={headlineClass}>
      <Link href={href} className="hover:text-brand-blue">
        {log.title}
      </Link>
    </h3>
  );
}
