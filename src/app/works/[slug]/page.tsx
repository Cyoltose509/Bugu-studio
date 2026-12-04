/**
 * 作品详情页 — 流式渲染，首字节 < 50ms
 *
 * 架构：同步 Shell（立即发送 HTML）→ Suspense 包裹异步数据组件
 * 相邻作品按当前列表排序（时间 / 名称）在内存里定位，避免和列表顺序再次分叉
 */

import CdnImage from "@/components/ui/CdnImage";
import { cache } from "react";
import { Metadata, ResolvingMetadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import nextDynamic from "next/dynamic";
import { prisma } from "@/lib/db/prisma";
import { cachedQuery } from "@/lib/db/cache";
import { auth } from "@/lib/auth/auth";
import { ProjectStatus, UserRole } from "@prisma/client";
import EditButton from "@/components/works/EditButton";
import DeleteOwnProjectButton from "@/components/works/DeleteOwnProjectButton";
import ApproveButton from "@/components/works/ApproveButton";
import CommentSection from "@/components/projects/CommentSection";
import ProjectLogTimeline, { type ProjectLogView } from "@/components/projects/ProjectLogTimeline";
import { canEditProject } from "@/lib/auth/rbac";
import { TYPE_LABEL_KEYS } from "@/lib/works/stage-labels";
import ProjectLikeButton from "@/components/projects/ProjectLikeButton";
import { RichContent } from "@/components/ui/RichContent";
import LinkIcon from "@/components/icons/LinkIcon";
import TrophyIcon from "@/components/icons/TrophyIcon";
import HourglassNotDone from "@/components/icons/fluent/hourglass-not-done";
import ProjectQuickLinks from "@/components/works/ProjectQuickLinks";
import LogoLoading from "@/components/ui/LogoLoading";
import PrefetchNav from "@/components/works/PrefetchNav";
import { TagChipLink } from "@/components/tags/TagChip";
import { sortProjectTagsEngineFirst } from "@/lib/tags/engine-tags";
import { sortByNameAndSlice } from "@/lib/works/name-sort";
import { compareProjectsByDate } from "@/lib/works/date-sort";
import { getLang } from "@/lib/i18n/getLang";
import { t } from "@/lib/i18n/dict";
import type { DictKey } from "@/lib/i18n/dict";
import type { Lang } from "@/lib/i18n/config";
import { workDisplayNames } from "@/lib/i18n/work-title";
import ShelvedPigeon from "@/components/projects/ShelvedPigeon";
import {
  isMockDataEnabled,
  mockAdjacentProjects,
  mockProjectBySlug,
  getMockSnapshot,
} from "@/lib/mock/frontend-data";

const ImageGallery = nextDynamic(() => import("@/components/projects/ImageGallery"), {
  loading: () => (
    <div className="aspect-video rounded-xl animate-pulse bg-brand-surface" />
  ),
});

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ sort?: string }>;
}

/* ── 极轻量 metadata 查询（仅 select，无 join，不阻塞首字节） ── */

const getProjectMeta = cache(async (slug: string) => {
  if (isMockDataEnabled()) {
    const p = mockProjectBySlug(slug);
    if (!p) return null;
    return {
      title: p.title,
      description: p.description || "",
      coverImage: p.coverImage,
      status: p.status || ProjectStatus.PUBLISHED,
    };
  }
  return prisma.project.findUnique({
    where: { slug },
    select: { title: true, description: true, coverImage: true, status: true },
  });
});

export async function generateMetadata(
  { params }: PageProps,
  parent: ResolvingMetadata
): Promise<Metadata> {
  const { slug } = await params;
  const lang = await getLang();
  const project = await getProjectMeta(slug);
  if (!project || project.status !== ProjectStatus.PUBLISHED) return { title: t(lang, "works.detail.notFound") };
  return {
    title: project.title,
    description: project.description.slice(0, 160),
    openGraph: { images: project.coverImage ? [project.coverImage] : [] },
  };
}

/* ── 页面内容查询（React.cache + cachedQuery，含所有 join） ── */

const getProject = cache(async (slug: string) => {
  if (isMockDataEnabled()) {
    return mockProjectBySlug(slug);
  }
  return cachedQuery(`project:detail:${slug}`, () =>
    prisma.project.findUnique({
      where: { slug },
      include: {
        images: { orderBy: { sortOrder: "asc" } },
        links: { orderBy: { sortOrder: "asc" } },
        tags: { include: { tag: true } },
        members: {
          orderBy: { sortOrder: "asc" },
          include: {
            member: {
              select: {
                id: true, displayName: true, avatar: true, grade: true,
                user: { select: { image: true } },
              },
            },
            user: { select: { id: true, name: true, image: true, member: { select: { id: true } } } },
          },
        },
        _count: { select: { likes: true } },
        logs: {
          // 按发布时间排（不是创建时间）：草稿先写后发，两者会错位
          orderBy: [{ isPinned: "desc" }, { publishedAt: "desc" }, { createdAt: "desc" }],
          take: 50,
          include: { author: { select: { id: true, name: true, image: true } } },
        },
      },
    })
  , 120);
});

/* ── 高效的相邻作品查询（与 /api/works 排序完全一致） ── */

async function getAdjacentProjects(id: string, sort: string) {
  if (isMockDataEnabled()) {
    const current = getMockSnapshot().projects.find((p) => p.id === id);
    if (!current) return { prev: null, next: null };
    return mockAdjacentProjects(current.slug, sort);
  }
  if (sort === "likes") {
    // likes 排序是动态的（点赞数随时变），prev/next 无意义
    return { prev: null, next: null };
  }

  if (sort === "name") {
    // 与列表页一致：中文按拼音、英文按原名，同一个字母序里混排（见 lib/works/name-sort.ts）
    const rows = await cachedQuery(
      "works:adjacent:byname",
      () =>
        prisma.project.findMany({
          where: { status: ProjectStatus.PUBLISHED },
          select: { id: true, slug: true, title: true, subtitle: true },
        }),
      60,
    );
    const ordered = sortByNameAndSlice(rows, null, rows.length);
    const idx = ordered.findIndex((r) => r.id === id);
    if (idx === -1) return { prev: null, next: null };
    const pick = (i: number) =>
      i >= 0 && i < ordered.length
        ? { slug: ordered[i].slug, title: ordered[i].title }
        : null;
    return { prev: pick(idx - 1), next: pick(idx + 1) };
  }

  const rows = await cachedQuery(
    "works:adjacent:bydate:v1",
    () =>
      prisma.project.findMany({
        where: { status: ProjectStatus.PUBLISHED },
        select: { id: true, slug: true, title: true, publishedAt: true, createdAt: true },
      }),
    60,
  );
  const ordered = [...rows].sort(compareProjectsByDate);
  const idx = ordered.findIndex((r) => r.id === id);
  if (idx === -1) return { prev: null, next: null };
  const pick = (i: number) =>
    i >= 0 && i < ordered.length
      ? { slug: ordered[i].slug, title: ordered[i].title }
      : null;
  return { prev: pick(idx - 1), next: pick(idx + 1) };
}

/* ── Shell（同步，立即渲染） ── */

export default async function WorkDetailPage({ params, searchParams }: PageProps) {
  const lang = await getLang();
  return (
    <div className="container mx-auto px-4 py-10 animate-fade-in">
      <Suspense fallback={<LogoLoading text={t(lang, "works.detailLoading")} compact />}>
        <WorkDetailContent params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/* ── 异步数据组件 ── */

const STATUS_BADGE_CLASS: Record<string, string> = {
  DRAFT:    "bg-gray-100 text-brand-text-secondary",
  PENDING:  "bg-orange-50 text-orange-700",
  REJECTED: "bg-red-100 text-red-700",
  ARCHIVED: "bg-purple-100 text-purple-800",
};
const STATUS_LABEL_KEYS: Record<string, DictKey> = {
  DRAFT: "work.badge.DRAFT", PENDING: "work.badge.PENDING", REJECTED: "work.badge.REJECTED", ARCHIVED: "work.badge.ARCHIVED",
};

const AI_USAGE_LABEL_KEYS: Record<string, DictKey> = {
  AI_GENERATED: "aiUsage.AI_GENERATED",
  AI_ART: "aiUsage.AI_ART",
  AI_MUSIC: "aiUsage.AI_MUSIC",
};

const PLATFORM_LABELS: Record<string, string> = {
  WINDOWS: "Windows",
  MAC: "macOS",
  LINUX: "Linux",
  ANDROID: "Android",
  IOS: "iOS",
  WEB: "Web",
};

async function WorkDetailContent({ params, searchParams }: PageProps) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const sort = sp.sort || "date";
  const project = await getProject(slug);

  if (!project) notFound();

  const lang = await getLang();
  const display = workDisplayNames(project.title, project.subtitle, lang);

  // ── 非 PUBLISHED 作品：仅提交者 / ADMIN 可查看
  const session = project.status !== ProjectStatus.PUBLISHED ? await auth() : null;
  if (!session && project.status !== ProjectStatus.PUBLISHED) notFound();
  const viewerId = session?.user?.id;
  const viewerRole = session?.user?.role as string | undefined;
  const isSubmitter = !!viewerId && viewerId === project.submitterId;
  const isReviewer = viewerRole === "ADMIN";
  if (project.status !== ProjectStatus.PUBLISHED && !isSubmitter && !isReviewer) notFound();

  // 已发布作品上面没取 session（只有未发布才 auth），日志区要知道谁能写，单独补一次
  const logViewer = session ?? (await auth());
  const canEditLogs = canEditProject(
    logViewer?.user?.role as any,
    logViewer?.user?.id ?? "",
    project.submitterId
  );

  // 点赞态与点赞权限都在服务端算好传给按钮：按钮不再自己 useSession()，
  // 否则 SSR 重渲染时一旦 SessionProvider 上下文缺失，useSession 会抛错把整页带崩
  const likeViewerId = logViewer?.user?.id ?? null;
  const canLike = !!likeViewerId && logViewer?.user?.role !== "GUEST";

  // ── 并行：点赞状态 + 相邻导航 ──
  const [likeResult, navResult] = await Promise.all([
    likeViewerId && !isMockDataEnabled()
      ? prisma.projectLike.findUnique({
          where: { projectId_userId: { projectId: project.id, userId: likeViewerId } },
          select: { id: true },
        }).catch(() => null)
      : Promise.resolve(null),
    getAdjacentProjects(project.id, sort)
      .catch((err) => {
        console.error("[WorkDetail] getAdjacentProjects failed:", err);
        return { prev: null, next: null } as const;
      }),
  ]);

  const initialLiked = !!likeResult;
  const { prev, next } = navResult;

  const isPending = project.status !== ProjectStatus.PUBLISHED;
  const statusBadgeClass = STATUS_BADGE_CLASS[project.status];
  const statusLabelKey = STATUS_LABEL_KEYS[project.status];
  const statusLabel = statusLabelKey ? t(lang, statusLabelKey) : project.status;

  const PENDING_INFO: Record<string, { title: DictKey; desc: DictKey }> = {
    PENDING: { title: "work.badge.PENDING", desc: "works.detail.pendingDesc" },
    DRAFT: { title: "work.badge.DRAFT", desc: "works.detail.draftDesc" },
    REJECTED: { title: "work.badge.REJECTED", desc: "works.detail.rejectedDesc" },
  };
  const pendingInfo = PENDING_INFO[project.status];

  // 待审/驳回横幅的说明文字按「看的人是谁」切换：
  // 管理员本来就能通过，跟他说「仅你和审核人员可查看」等于自问自答。
  const bannerDescKey: DictKey | null = pendingInfo
    ? project.status === ProjectStatus.PENDING
      ? isReviewer && isSubmitter
        ? "works.detail.pendingDescOwnerAdmin"
        : isReviewer
          ? "works.detail.pendingDescReviewer"
          : "works.detail.pendingDesc"
      : project.status === ProjectStatus.REJECTED
        ? isReviewer && !isSubmitter
          ? "works.detail.rejectedDescReviewer"
          : "works.detail.rejectedDesc"
        : pendingInfo.desc
    : null;

  const externalLinks = [
    ...project.links.map((l: { label: string; url: string }) => ({
      label: l.label,
      url: l.url,
    })),
  ];

  return (
    <>
      <nav className="text-sm mb-6 text-brand-text-muted">
        <Link href="/" className="hover:underline text-brand-text-secondary">{t(lang, "common.home")}</Link>
        <span className="mx-2">/</span>
        <Link href="/works" className="hover:underline text-brand-text-secondary">{t(lang, "nav.works")}</Link>
        <span className="mx-2">/</span>
        <span className="text-brand-text-body">{display.main}</span>
      </nav>

      {/* ── 上一个 / 下一个导航 ── */}
      {sort === "likes" ? (
        <div className="text-xs text-brand-text-muted mb-6 text-center py-2 border rounded-lg border-brand-border-subtle">
          {t(lang, "works.detail.sortLikesNotice")}
        </div>
      ) : (
      <div className={`flex items-center ${prev && next ? "justify-between" : prev ? "justify-start" : "justify-end"} mb-6`}>
        <div>
          {prev ? (
            <Link href={`/works/${prev.slug}${sort !== "date" ? `?sort=${sort}` : ""}`} className="inline-flex items-center gap-1.5 text-sm px-3 py-2 rounded-lg border border-brand-border-subtle text-brand-text-body transition-colors hover:bg-brand-surface-page">
              <span className="text-xs">◀</span>
              <span className="max-w-[200px] truncate">{prev.title}</span>
            </Link>
          ) : <span className="text-sm px-3 py-2 text-gray-300">{t(lang, "works.detail.first")}</span>}
        </div>
        <div>
          {next ? (
            <Link href={`/works/${next.slug}${sort !== "date" ? `?sort=${sort}` : ""}`} className="inline-flex items-center gap-1.5 text-sm px-3 py-2 rounded-lg border border-brand-border-subtle text-brand-text-body transition-colors hover:bg-brand-surface-page">
              <span className="max-w-[200px] truncate">{next.title}</span>
              <span className="text-xs">▶</span>
            </Link>
          ) : <span className="text-sm px-3 py-2 text-gray-300">{t(lang, "works.detail.last")}</span>}
        </div>
      </div>
      )}

      {/* 后台预取相邻作品 → 切换时无需等待 */}
      <PrefetchNav prevSlug={prev?.slug} nextSlug={next?.slug} sort={sort} />

      {/* 待审核横幅 */}
      {isPending && (
        <div className="rounded-xl border p-4 mb-6 flex items-center gap-3 border-amber-200 bg-amber-50">
          <HourglassNotDone size={22} />
          <div>
            <div className="font-medium text-sm text-orange-700">
              {pendingInfo ? t(lang, pendingInfo.title) : project.status}
            </div>
            <div className="text-xs mt-0.5 text-orange-900">
              {bannerDescKey ? t(lang, bannerDescKey) : ""}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
        {/* 主内容区 */}
        <div className="lg:col-span-2">
          <ImageGallery
            coverImage={project.coverImage}
            coverAlt={project.title}
            screenshots={project.images}
          />

          <h1 className="text-3xl font-bold mb-2 text-brand-navy">
            {display.main}
            {statusBadgeClass && (
              <span className={`inline-block ml-3 text-xs px-2 py-0.5 rounded-full align-middle ${statusBadgeClass}`}>{statusLabel}</span>
            )}
          </h1>
          {display.sub && <p className="text-lg mb-4 text-brand-text-secondary">{display.sub}</p>}

          {/* 点赞 + 编辑 + 删除 + 审核 */}
          <div className="flex items-center gap-3 mb-4 flex-wrap">
            <ProjectLikeButton
              projectId={project.id}
              initialCount={(project as any)._count?.likes ?? 0}
              initialLiked={initialLiked}
              canLike={canLike}
            />
            <EditButton slug={project.slug} editable={canEditLogs} />
            <DeleteOwnProjectButton
              projectId={project.id}
              canDelete={isSubmitter || isReviewer}
            />
            {session?.user?.role === "ADMIN" && (project.status === "PENDING" || project.status === "REJECTED") && (
              <ApproveButton projectId={project.id} />
            )}
          </div>

          <div className="flex flex-wrap gap-2 mb-6">
            {sortProjectTagsEngineFirst(project.tags).map(({ tag }: { tag: { slug: string; name?: string; color?: string | null; group?: string | null } }) => (
              <TagChipLink
                key={tag.slug}
                tag={{ slug: tag.slug, name: tag.name || tag.slug, color: tag.color, group: tag.group }}
                href={`/works?tag=${tag.slug}`}
                className="text-sm px-2.5 py-1 rounded-full"
              />
            ))}
          </div>

      <div className="mb-8">
        <h2 className="text-xl font-semibold mb-3 text-brand-navy">{t(lang, "works.detail.intro")}</h2>
        <p className="whitespace-pre-wrap leading-relaxed text-brand-text-body">
          <RichContent text={project.description} />
        </p>
      </div>

          {/* ── 更新日志 ── */}
          <ProjectLogTimeline
            logs={((project.logs ?? []) as ProjectLogView[]).filter(
              // 草稿只有能编辑这个作品的人看得到
              (log) => !!log.publishedAt || canEditLogs
            )}
            projectId={project.id}
            projectSlug={project.slug}
            lang={lang}
            canEdit={canEditLogs}
            currentUserId={logViewer?.user?.id ?? null}
          />

          {/* ── 留言板 ── */}
          <Suspense fallback={<div className="text-xs text-brand-text-muted">{t(lang, "works.commentLoading")}</div>}>
            <CommentSection projectId={project.id} />
          </Suspense>
        </div>

        {/* 侧边栏 */}
        <aside className="space-y-6">
          {externalLinks.length > 0 && (
            <div className="rounded-xl p-5 border bg-brand-surface-page border-brand-border-subtle">
              <h3 className="font-semibold mb-3 text-brand-navy">{t(lang, "works.detail.getGame")}</h3>
              <ProjectQuickLinks links={externalLinks} />
            </div>
          )}

          <div className="rounded-xl p-5 border bg-brand-surface-page border-brand-border-subtle">
            <h3 className="font-semibold mb-3 text-brand-navy">{t(lang, "works.detail.projectInfo")}</h3>
            <dl className="space-y-2.5 text-sm">
              <InfoRow lang={lang} label={t(lang, "works.filter.type")} value={project.type} shelved={!!project.shelvedAt} />
              {project.shelvedAt && project.shelvedReason && (
                <div className="flex justify-between gap-6">
                  <dt className="shrink-0 text-brand-text-secondary">{t(lang, "works.detail.shelvedReason")}</dt>
                  <dd className="text-right text-brand-text-heading">{project.shelvedReason}</dd>
                </div>
              )}
              <InfoRow lang={lang} label={t(lang, "works.detail.devYear")} value={String(project.developYear)} />
              {project.techStack.length > 0 && (
                <div>
                  <dt className="mb-1 text-brand-text-secondary">{t(lang, "works.detail.techStack")}</dt>
                  <dd className="flex flex-wrap gap-1.5">
                    {project.techStack.map((tech: string) => (
                      <span key={tech} className="text-xs px-2 py-0.5 rounded bg-brand-surface text-brand-blue">{tech}</span>
                    ))}
                  </dd>
                </div>
              )}
              {project.awards && project.awards.length > 0 && (
                <div>
                  <dt className="mb-1 text-brand-text-secondary"><TrophyIcon size={14} className="mr-1 align-[-0.15em]" />{t(lang, "works.detail.awards")}</dt>
                  <dd className="space-y-1">
                    {project.awards.map((award: string, i: number) => (
                      <span key={i} className="text-xs px-2 py-0.5 rounded block bg-[#c4a86a]/[0.12] text-[#8B7355]">{award}</span>
                    ))}
                  </dd>
                </div>
              )}
              {project.aiUsages && project.aiUsages.length > 0 && (
                <div>
                  <dt className="mb-1 text-brand-text-secondary">{t(lang, "works.detail.aiUsage")}</dt>
                  <dd className="flex flex-wrap gap-1.5">
                    {project.aiUsages.map((u: string) => (
                      <span key={u} className="text-xs px-2 py-0.5 rounded bg-brand-purple/10 text-brand-purple">
                        {AI_USAGE_LABEL_KEYS[u] ? t(lang, AI_USAGE_LABEL_KEYS[u]) : u}
                      </span>
                    ))}
                  </dd>
                </div>
              )}
              {project.platforms && project.platforms.length > 0 && (
                <div>
                  <dt className="mb-1 text-brand-text-secondary">{t(lang, "works.detail.platforms")}</dt>
                  <dd className="flex flex-wrap gap-1.5">
                    {project.platforms.map((p: string) => (
                      <span key={p} className="text-xs px-2 py-0.5 rounded bg-brand-blue/10 text-brand-blue">
                        {PLATFORM_LABELS[p] || p}
                      </span>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </div>

      {project.members.length > 0 && (
            <div className="rounded-xl p-5 border bg-brand-surface-page border-brand-border-subtle">
              <h3 className="font-semibold mb-3 text-brand-navy">{t(lang, "works.detail.team")}</h3>
              <div className="space-y-3">
                {project.members.map((pm: any) => {
                  const isExternal = !pm.member && !pm.user;
                  const displayName = pm.member?.displayName || pm.externalName || (pm as any).user?.name || t(lang, "works.detail.unknown");
                  const avatarUrl =
                    pm.member ? (pm.member.user?.image || pm.member.avatar) :
                    (pm as any).user?.image || null;

                  const inner = (
                    <>
                      <div className={`
                        w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold text-white shrink-0 overflow-hidden
                        ${pm.member ? "bg-gradient-to-br from-brand-orange to-brand-orange-light" : (pm as any).userId ? "bg-brand-blue" : "bg-gray-500"}
                      `}>
                        {avatarUrl ? (
                          <CdnImage src={avatarUrl} alt={displayName} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        ) : displayName[0]}
                      </div>
                      <div>
                        <div className="text-sm font-medium text-brand-text-heading">{displayName}</div>
                        <div className="text-xs text-brand-text-muted">{pm.roles?.join(t(lang, "works.detail.rolesSep")) || ""}</div>
                      </div>
                    </>
                  );

                  if (isExternal) {
                    return (
                      <div key={pm.id} className="flex items-center gap-3 rounded-lg p-1.5 -mx-1.5">
                        {inner}
                      </div>
                    );
                  }
                  const href = pm.member ? `/members/${pm.member.id}` : pm.user?.member?.id ? `/members/${pm.user.member.id}` : undefined;
                  if (href) {
                    return (
                      <Link key={pm.id} href={href} className="flex items-center gap-3 rounded-lg p-1.5 -mx-1.5 transition-colors hover:bg-brand-surface">
                        {inner}
                      </Link>
                    );
                  }
                  return (
                    <div key={pm.id} className="flex items-center gap-3 rounded-lg p-1.5 -mx-1.5">
                      {inner}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

function InfoRow({
  lang,
  label,
  value,
  shelved = false,
}: {
  lang: Lang;
  label: string;
  value: string;
  /** 仅阶段这一行会传：已鸽时在文字后跟一只鸽子 */
  shelved?: boolean;
}) {
  return (
    <div className="flex justify-between">
      <dt className="text-brand-text-secondary">{label}</dt>
      <dd className="flex items-center gap-1.5 text-brand-text-heading">
        {TYPE_LABEL_KEYS[value] ? t(lang, TYPE_LABEL_KEYS[value]) : value}
        {shelved && <ShelvedPigeon size={17} />}
      </dd>
    </div>
  );
}
