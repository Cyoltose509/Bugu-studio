import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProjectStatus } from "@prisma/client";
import { auth } from "@/lib/auth/auth";
import { prisma } from "@/lib/db/prisma";
import { canEditProject, isAdmin } from "@/lib/auth/rbac";
import { RichContent } from "@/components/ui/RichContent";
import ProjectLogActions from "@/components/projects/ProjectLogActions";
import { TYPE_LABEL_KEYS } from "@/lib/works/stage-labels";
import { formatLogDate } from "@/lib/works/log-date";
import { getLang } from "@/lib/i18n/getLang";
import { t } from "@/lib/i18n/dict";
import type { DictKey } from "@/lib/i18n/dict";
import type { Lang } from "@/lib/i18n/config";

type PageProps = { params: Promise<{ id: string }> };

/** 单条日志：作品页时间轴之外，每条更新自己的落地页。草稿只对能编辑作品的人开放 */
const getLog = cache(async (id: string) =>
  prisma.projectLog.findUnique({
    where: { id },
    include: {
      project: {
        select: {
          id: true,
          slug: true,
          title: true,
          coverImage: true,
          submitterId: true,
          status: true,
        },
      },
      author: { select: { id: true, name: true, image: true } },
    },
  })
);

async function resolveAccess(id: string) {
  const [session, log] = await Promise.all([auth(), getLog(id)]);
  if (!log) return { log: null, canEdit: false, visible: false } as const;

  const viewer = session?.user;
  const canEdit = !!viewer
    ? canEditProject(viewer.role as any, viewer.id, log.project.submitterId) ||
      isAdmin(viewer.role as any)
    : false;

  const projectReadable =
    log.project.status === ProjectStatus.PUBLISHED || canEdit;
  const draftReadable = !!log.publishedAt || canEdit;

  return { log, canEdit, visible: projectReadable && draftReadable } as const;
}

/** 卡片图与正文首图共用一套回落：日志封面 → 第一张图 → 作品封面 */
function pickCover(log: {
  coverImage: string | null;
  images: string[];
  project: { coverImage: string | null };
}) {
  return log.coverImage ?? log.images[0] ?? log.project.coverImage ?? null;
}

export async function generateMetadata(
  { params }: PageProps
): Promise<Metadata> {
  const { id } = await params;
  const lang = await getLang();
  const { log, visible } = await resolveAccess(id);
  if (!log || !visible) return { title: t(lang, "works.log.notFound") };

  const heading =
    log.title?.trim() ||
    (log.kind === "STAGE" && log.stageTo
      ? `${t(lang, (TYPE_LABEL_KEYS[log.stageTo] ?? "works.log.title") as DictKey)}`
      : t(lang, "works.log.title"));
  const title = `${heading} · ${log.project.title}`;
  const description = (log.excerpt || log.bodyText).slice(0, 160);
  const cover = pickCover(log);

  return {
    title,
    description,
    openGraph: {
      type: "article",
      title,
      description,
      images: cover ? [cover] : [],
      publishedTime: (log.publishedAt ?? log.createdAt).toISOString(),
    },
  };
}

export default async function LogPage({ params }: PageProps) {
  const { id } = await params;
  const lang = await getLang();
  const { log, canEdit, visible } = await resolveAccess(id);
  if (!log || !visible) notFound();

  const isDraft = !log.publishedAt;
  const cover = pickCover(log);

  return (
    <div className="container mx-auto px-4 py-10 animate-fade-in">
      <article className="mx-auto max-w-3xl">
        {/* 面包屑：只有一条，不做多层 */}
        <Link
          href={`/works/${log.project.slug}`}
          className="inline-flex items-center gap-1 text-sm text-brand-text-muted transition-colors hover:text-brand-blue"
        >
          <span aria-hidden>←</span>
          {log.project.title}
        </Link>

        {/* 眉标：日期 + 类型 + 状态，都压成一行小字 */}
        <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-brand-text-muted">
          <time dateTime={(log.publishedAt ?? log.createdAt).toISOString()} className="tabular-nums">
            {formatLogDate(log.publishedAt ?? log.createdAt)}
          </time>
          {log.kind === "STAGE" && <span>{t(lang, "works.log.stageBadge")}</span>}
          {log.isPinned && <span className="text-brand-orange">{t(lang, "works.log.pinned")}</span>}
          {isDraft && (
            <span className="rounded-full bg-brand-surface px-1.5 py-px text-[11px] text-brand-orange">
              {t(lang, "works.log.draft")}
            </span>
          )}
        </div>

        <LogHeading log={log} lang={lang} />

        {isDraft && (
          <p className="mt-4 border-l-2 border-brand-orange pl-3 text-sm text-brand-text-muted">
            {t(lang, "works.log.draftHint")}
          </p>
        )}

        {log.bodyText.trim() && (
          <div className="mt-5 break-words text-[15px] leading-7 text-brand-text-body">
            <RichContent text={log.bodyText} />
          </div>
        )}

        {log.bvId && (
          <div className="mt-6 aspect-video w-full overflow-hidden rounded-lg bg-black">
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

        {/* 详情页的图按原始比例铺满内容列，不再裁成 16:9——列表里才裁 */}
        {log.images.length > 0 && (
          <div className="mt-6 space-y-3">
            {log.images.map((url, i) => (
              <a
                key={`${url}-${i}`}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="block overflow-hidden rounded-lg"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={log.title ?? ""}
                  className="h-auto w-full transition-opacity hover:opacity-95"
                />
              </a>
            ))}
          </div>
        )}

        {log.linkUrl && (
          <a
            href={log.linkUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-6 inline-flex items-center gap-1 text-sm text-brand-blue hover:underline"
          >
            {log.linkLabel || log.linkUrl}
            <span aria-hidden>↗</span>
          </a>
        )}

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-brand-border-subtle pt-4 text-xs text-brand-text-muted">
          <span>{log.author.name ?? t(lang, "works.log.anonymous")}</span>
          {canEdit && (
            <ProjectLogActions
              mode="edit"
              projectId={log.project.id}
              log={{
                id: log.id,
                title: log.title,
                bodyText: log.bodyText,
                images: log.images,
                coverImage: log.coverImage,
                bvId: log.bvId,
                linkUrl: log.linkUrl,
                linkLabel: log.linkLabel,
                isPinned: log.isPinned,
                isDraft,
              }}
            />
          )}
        </div>
      </article>
    </div>
  );
}

/** 标题区：普通日志是标题，阶段变更是「旧 → 新」，都没标题时用作品名兜底 */
function LogHeading({
  log,
  lang,
}: {
  log: {
    kind: "POST" | "STAGE" | "MILESTONE";
    title: string | null;
    stageFrom: string | null;
    stageTo: string | null;
  };
  lang: Lang;
}) {
  const headlineClass = "text-2xl font-semibold leading-snug text-brand-navy";

  if (log.kind === "STAGE") {
    const fromKey = log.stageFrom ? TYPE_LABEL_KEYS[log.stageFrom] : null;
    const toKey = log.stageTo ? TYPE_LABEL_KEYS[log.stageTo] : null;
    return (
      <h1 className="mt-3 flex flex-wrap items-baseline gap-x-2">
        {fromKey && (
          <>
            <span className="text-base text-brand-text-muted">{t(lang, fromKey as DictKey)}</span>
            <span className="text-base text-brand-orange" aria-hidden>
              →
            </span>
          </>
        )}
        <span className={headlineClass}>
          {toKey ? t(lang, toKey as DictKey) : log.stageTo}
        </span>
      </h1>
    );
  }

  if (!log.title) return null;
  return <h1 className={`mt-3 ${headlineClass}`}>{log.title}</h1>;
}
