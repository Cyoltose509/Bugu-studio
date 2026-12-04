import {Metadata} from "next";
import {Suspense} from "react";
import {prisma} from "@/lib/db/prisma";
import {cachedQuery} from "@/lib/db/cache";
import {ensureDefaultTags} from "@/lib/db/tags";
import {auth} from "@/lib/auth/auth";
import {ProjectStatus} from "@prisma/client";
import LogoLoading from "@/components/ui/LogoLoading";
import FilterSidebarClient from "@/components/works/FilterSidebarClient";
import FilterNavLink from "@/components/works/FilterNavLink";
import WorksToolbar from "@/components/works/WorksToolbar";
import WorksInfiniteGrid from "@/components/works/WorksInfiniteGrid";
import { sortTagsEngineFirst } from "@/lib/tags/engine-tags";
import { isEventPresetSlug } from "@/lib/tags/event-tags";
import FilterLink from "@/components/works/FilterLink";
import FilterSection from "@/components/works/FilterSection";
import TagFilterChips from "@/components/works/TagFilterChips";
import { PROJECT_SELECT } from "@/lib/works/project-select";
import { sortByNameAndSlice } from "@/lib/works/name-sort";
import { PROJECT_DATE_ORDER_BY } from "@/lib/works/date-sort";
import { getLang } from "@/lib/i18n/getLang";
import { t } from "@/lib/i18n/dict";
import type { Lang } from "@/lib/i18n/config";
import { typeLabel, TYPE_OPTIONS, buildUrl } from "@/lib/works/filters";
import { normalizeWorksParams, parseProjectTypes, isProjectType } from "@/lib/works/query-params";
import { tagDisplayName, DEFAULT_TAG_GROUP_ORDER } from "@/lib/tags/tag-names";
import { isEnvTagSlug } from "@/lib/tags/env-tags";
import {
    isMockDataEnabled,
    mockListProjects,
    mockSidebarTags,
    mockSidebarYears,
} from "@/lib/mock/frontend-data";

export async function generateMetadata(): Promise<Metadata> {
    const lang = await getLang();
    return { title: t(lang, "page.works.title"), description: t(lang, "page.works.description") };
}
export const dynamic = "force-dynamic"; // cachedQuery 提供缓存，避免构建时连接池耗尽

const PAGE_SIZE = 16; // 4x4

interface PageProps {
    searchParams: Promise<{ q?: string; types?: string; tag?: string; year?: string; sort?: string }>;
}

/**
 * 作品库页面 — 流式渲染
 *
 * 架构要点：
 * 1. 主组件仅 resolve searchParams（~0ms），立即返回页面骨架
 * 2. 侧栏数据和作品网格各自在 Suspense 中流式加载
 * 3. 避免 force-dynamic 页面因 DB 查询阻塞首字节（TTFB）
 *
 * 导航体验：点击"作品库" → 页面骨架瞬间出现 → 数据逐步填充
 */
export default async function WorksPage({searchParams}: PageProps) {
    // 仅解析 URL 参数 — 无 DB 操作，瞬间完成
    // 顺手洗一遍：枚举外的类型、非法年份在这里就被丢掉，后面谁都不用再防
    const params = normalizeWorksParams(await searchParams);
    const lang = await getLang();

    return (
        <div className="container mx-auto px-4 py-6 lg:py-10 animate-fade-in">
            <div className="mb-6 lg:mb-8">
                <h1 className="text-3xl font-bold text-brand-navy">{t(lang, "page.works.title")}</h1>
            </div>
            <div className="flex flex-col gap-0 lg:flex-row lg:gap-8">
                {/* ── 侧栏：流式加载（tags/total/years 数据）── */}
                <Suspense fallback={<LogoLoading text={t(lang, "works.filter.loading")} compact />}>
                    <WorksSidebarData params={params} lang={lang} />
                </Suspense>

                {/* ── 主区域：工具栏（含桌面已选胶囊）+ 作品网格── */}
                {/* pb-16：给移动端右下角浮动筛选按钮留出位置，别压住最后一行卡片 */}
                <div className="flex-1 min-w-0 pb-16 lg:pb-0">
                    <Suspense fallback={<WorksToolbar />}>
                        <WorksToolbarData params={params} lang={lang} />
                    </Suspense>

                    <Suspense fallback={<LogoLoading text={t(lang, "works.grid.loading")} compact />}>
                        <WorksFirstPage params={params} />
                    </Suspense>
                </div>
            </div>
        </div>
    );
}

/** 主区工具栏 — 解析标签名后渲染桌面端已选胶囊 */
async function WorksToolbarData({ params, lang }: { params: Record<string, any>; lang: Lang }) {
    const tags = isMockDataEnabled()
        ? mockSidebarTags()
        : await cachedQuery(
        "works:sidebar:tags:v4",
        () =>
            prisma.tag.findMany({
                orderBy: { sortOrder: "asc" },
                include: {
                    _count: {
                        select: {
                            projects: { where: { project: { status: "PUBLISHED" } } },
                        },
                    },
                },
            }),
        120,
    );
    // 胶囊与高亮都由客户端按 URL 实时算（筛选不再触发 RSC 导航）
    const tagNames = Object.fromEntries(
        tags.map((t: any) => [t.slug, tagDisplayName(t.slug, t.name, lang)]),
    );

    return <WorksToolbar tagNames={tagNames} />;
}

/* ═══════════════════════════════════════════════════════════════════
   侧栏数据 — 异步组件（Suspense 包裹，流式加载）
   ═══════════════════════════════════════════════════════════════════ */

async function WorksSidebarData({ params, lang }: { params: Record<string, any>; lang: Lang }) {
    const [tags, years] = isMockDataEnabled()
        ? [mockSidebarTags(), mockSidebarYears()]
        : await (async () => {
            await ensureDefaultTags();
            return Promise.all([
                cachedQuery('works:sidebar:tags:v4', () =>
                        prisma.tag.findMany({
                            orderBy: {sortOrder: "asc"},
                            include: {_count: {select: {projects: {where: {project: {status: "PUBLISHED"}}}}}}
                        })
                    , 120),
                cachedQuery('works:sidebar:years', () =>
                        prisma.project.groupBy({by: ["developYear"], where: {status: ProjectStatus.PUBLISHED}, orderBy: {developYear: "desc"}})
                    , 120),
            ]);
        })();

    // 按 group 分组
    const tagGroups = tags.reduce<Record<string, typeof tags>>((acc, tag) => {
        const key = (tag as any).group || "其他";
        (acc[key] ??= []).push(tag);
        return acc;
    }, {});
    const groupOrder = DEFAULT_TAG_GROUP_ORDER;
    const sortedGroups = Object.keys(tagGroups).sort((a, b) => {
        const ia = groupOrder.indexOf(a as any);
        const ib = groupOrder.indexOf(b as any);
        if (ia === -1 && ib === -1) return a.localeCompare(b);
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
    });

    // 只渲染数据库枚举里真有的类型：常量里若残留已废弃的选项（如 MINI_GAME），
    // 也不会再生成一条点了就 500 的死链接
    const typeOptions = TYPE_OPTIONS.filter((o) => isProjectType(o.value));

    // 分组与排序在服务端算好，剩下的高亮/href 交给客户端按 URL 实时判定
    const tagGroupsForUi = sortedGroups
        .map((group) => ({
            group,
            tags: sortTagsEngineFirst(
                (tagGroups[group] || []).filter(
                    (tag: any) =>
                        tag._count.projects > 0 ||
                        isEventPresetSlug(tag.slug) ||
                        // 环境三项常驻：一件 macOS 都没有时也不能少这一格，
                        // 否则看起来像这个环境不受支持
                        isEnvTagSlug(tag.slug),
                ),
            ).map((tag: any) => ({
                slug: tag.slug,
                name: tagDisplayName(tag.slug, tag.name, lang),
                color: tag.color,
                count: tag._count.projects,
            })),
        }))
        .filter((g) => g.tags.length > 0);

    const filterContent = (
        <div className="space-y-5">
            <FilterSection title={t(lang, "works.filter.type")} activeParam="types">
                <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
                    <FilterLink href={buildUrl(params, {types: void 0})} activeKeys={["types"]} label={t(lang, "works.filter.allTypes")}/>
                    {typeOptions.map(t => (
                        <FilterLink key={t.value}
                                    href={buildUrl(params, {types: t.value})}
                                    activeKeys={["types"]}
                                    label={typeLabel(t.value, lang)}/>
                    ))}
                </div>
            </FilterSection>
            {years.length > 0 && (
                <FilterSection title={t(lang, "works.filter.year")} defaultOpen={false} activeParam="year">
                    <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
                        <FilterLink href={buildUrl(params, {year: void 0})} activeKeys={["year"]} label={t(lang, "works.filter.allYears")}/>
                        {years.map(y => <FilterLink key={y.developYear}
                                                    href={buildUrl(params, {year: String(y.developYear)})}
                                                    activeKeys={["year"]}
                                                    label={String(y.developYear)}/>)}
                    </div>
                </FilterSection>
            )}
            <FilterSection title={t(lang, "works.filter.tags")} activeParam="tag">
                {/* 0 件不展示；活动&赛事预设例外，保证栏目可见 */}
                <TagFilterChips groups={tagGroupsForUi} />
            </FilterSection>
        </div>
    );

    const tagNames = Object.fromEntries(
        tags.map((t: any) => [t.slug, tagDisplayName(t.slug, t.name, lang)]),
    );

    return (
        <FilterSidebarClient tagNames={tagNames}>
            {filterContent}
        </FilterSidebarClient>
    );
}

/* ═══════════════════════════════════════════════════════════════════
   作品首屏数据 — 异步组件（Suspense 包裹，流式加载）
   ═══════════════════════════════════════════════════════════════════ */

async function WorksFirstPage({ params }: { params: Record<string, any> }) {
    const sort = params.sort || "date";

    if (isMockDataEnabled()) {
        const result = mockListProjects({
            types: params.types,
            year: params.year,
            tag: params.tag,
            q: params.q,
            sort,
            take: PAGE_SIZE,
        });
        const initialItems = result.items.map((p: any) => ({ ...p, liked: false }));
        return (
            <WorksInfiniteGrid
                initialItems={initialItems}
                initialNextCursor={result.nextCursor}
                initialHasMore={result.hasMore}
                filters={{
                    types: params.types,
                    year: params.year,
                    tag: params.tag,
                    q: params.q,
                    sort: params.sort,
                }}
                total={result.total}
            />
        );
    }

    // 与 /api/works 保持一致：喜欢排序用 id 保底，分页更稳
    // 名称排序例外：Postgres 排不出拼音序，取全量后在内存排（见 lib/works/name-sort.ts）
    const orderBy: any = sort === "likes"
        ? [{likes: {_count: "desc"}}, {id: "desc"}]
        : PROJECT_DATE_ORDER_BY;

    const where = buildWhere(params);
    const scopeKey = `${params.types || ''}:${params.year || ''}:${params.tag || ''}:${params.q || ''}`;

    // 并行获取作品列表 + 总数
    const [projects, total] = await Promise.all([
        sort === "name"
            ? cachedQuery(
                  `works:byname:${scopeKey}`,
                  () => prisma.project.findMany({where, select: PROJECT_SELECT}),
                  60,
              ).then((rows: any[]) => sortByNameAndSlice(rows, null, PAGE_SIZE + 1))
            : cachedQuery(
                `works:infinite:first:v3:${scopeKey}:${sort}`,
                () =>
                    prisma.project.findMany({
                        where,
                        take: PAGE_SIZE + 1,
                        orderBy,
                        select: PROJECT_SELECT,
                    }),
                60,
            ),
        cachedQuery(
            `works:total:${scopeKey}`,
            () => prisma.project.count({where}),
            60,
        ),
    ]);

    const hasMore = projects.length > PAGE_SIZE;
    const items = hasMore ? projects.slice(0, PAGE_SIZE) : projects;
    const nextCursor = hasMore ? items[items.length - 1].id : null;

    // 查点赞
    const session = await auth().catch(() => null);
    let likedSet = new Set<string>();
    if (session?.user?.id && items.length > 0) {
        const liked = await cachedQuery(`works:likes:${session.user.id}`, () =>
                prisma.projectLike.findMany({
                    where: {userId: session.user.id},
                    select: {projectId: true},
                })
            , 60);
        likedSet = new Set(liked.map((l) => l.projectId));
    }

    const initialItems = items.map((p: any) => ({...p, liked: likedSet.has(p.id)}));

    // 稳定挂载：排序/筛选改 URL 后由客户端拉 API，避免 key 重挂载 + refresh 双重迟滞
    return (
        <WorksInfiniteGrid
            initialItems={initialItems}
            initialNextCursor={nextCursor}
            initialHasMore={hasMore}
            filters={{
                types: params.types,
                year: params.year,
                tag: params.tag,
                q: params.q,
                sort: params.sort,
            }}
            total={total}
        />
    );
}

/* ═══════════════════════════════════════════════════════════════════
   工具函数
   ═══════════════════════════════════════════════════════════════════ */

function buildWhere(params: Record<string, any>) {
    const where: any = {status: ProjectStatus.PUBLISHED};
    // 只放行枚举内的类型；认不得的直接当没传（Postgres 收到枚举外的值会整页 500）
    const typeList = parseProjectTypes(params.types);
    if (typeList.length > 0) where.type = { in: typeList };
    if (params.year) {
        const year = parseInt(params.year, 10);
        if (Number.isInteger(year)) where.developYear = year;
    }
    if (params.q) where.OR = [{title: {contains: params.q, mode: "insensitive"}}, {description: {contains: params.q, mode: "insensitive"}}];
    if (params.tag) {
        const tagSlug = params.tag === "project" ? "touhou" : params.tag;
        where.tags = {some: {tag: {slug: tagSlug}}};
    }
    return where;
}

