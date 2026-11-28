/**
 * 前台 - 活动首页
 * 卡片网格布局，类似 /works 风格
 */
import { Metadata } from "next";
import Link from "next/link";
import Image from "@/components/ui/SiteImage";
import { prisma } from "@/lib/db/prisma";
import { cachedQuery } from "@/lib/db/cache";
import { ActivityType, ActivityStatus } from "@prisma/client";
import { isMockDataEnabled, mockActivitiesBuckets } from "@/lib/mock/frontend-data";
import { DEFAULT_ACTIVITY_COVER } from "@/lib/activities/constants";
import ActivityTypeCorner from "@/components/activities/ActivityTypeCorner";
import ActivityCard from "@/components/activities/ActivityCard";
import ActivityCalendar, { BAR_TONE } from "@/components/activities/ActivityCalendar";
import ActivitiesHeroSection, { HeroCard, RecoCard } from "@/components/activities/ActivitiesHeroSection";
import SnapSections from "@/components/activities/SnapSections";
import Countdown from "@/components/activities/Countdown";
import AgendaTimeline, { type AgendaTimelineItem } from "@/components/activities/meeting/AgendaTimeline";
import { AgendaTypeTag, AgendaSpeaker, agendaTypeLabel } from "@/components/activities/meeting/AgendaRow";
import PlusIcon from "@/components/ui/PlusIcon";
import { getLang } from "@/lib/i18n/getLang";
import { t } from "@/lib/i18n/dict";
import type { Lang } from "@/lib/i18n/config";
import { auth } from "@/lib/auth/auth";
import { activitySoonestFirstOrder, activityCalendar, formatActivityDay } from "@/lib/activities/datetime";
import { redactCourseMeetingLinks } from "@/lib/activities/course-meeting-visibility";
import { orderRecoByTime } from "@/lib/activities/reco-order";
import { localizeActivityTitle } from "@/lib/activities/title";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: t(lang, "page.activities.title") };
}
export const dynamic = "force-dynamic";

const DEFAULT_COVER = DEFAULT_ACTIVITY_COVER;

// 右侧栏议程条目（只取展示所需字段）
type SidebarSpeakerRow = {
  name: string;
  userId: string | null;
  user: { id: string; image: string | null; member: { id: string; displayName: string } | null } | null;
};
type SidebarTalk = {
  id: string;
  title: string;
  talkType: string;
  speaker: string;
  description: string | null;
  imageUrl: string | null;
  bvId: string | null;
  speakers: SidebarSpeakerRow[];
  user: SidebarSpeakerRow["user"];
};

// ── 右侧栏议程：主推活动没有别的活动占位时，用它填这块空白 ──────────
const AGENDA_PREVIEW_MAX = 6;

/** 讲者展示信息（与详情页 speakerMeta 同规则：有成员页链成员页，否则链个人资料） */
function sidebarSpeakerList(talk: SidebarTalk, lang: Lang) {
  const meta = (name: string, userId: string | null, user: SidebarSpeakerRow["user"], index: number) => {
    const memberId = user?.member?.id;
    const uid = userId ?? user?.id ?? null;
    return {
      name: name || t(lang, "activityDetail.speakerFallback"),
      href: memberId ? `/members/${memberId}` : uid ? `/profile?id=${uid}` : null,
      image: user?.image ?? null,
      byLabel: index === 0 ? t(lang, "meeting.by") : "&",
    };
  };

  if (talk.speakers?.length) return talk.speakers.map((s, index) => meta(s.name, s.userId, s.user, index));

  // 没有讲者表记录时退回 speaker 字段，按分隔符拆成多个名字
  const names = (talk.speaker || "").split(/[、,，/]/).map((n) => n.trim()).filter(Boolean);
  return names.map((name, index) => meta(name, null, names.length === 1 && index === 0 ? talk.user : null, index));
}

function SidebarAgenda({ items, lang, activityId }: {
  items: SidebarTalk[]; lang: Lang; activityId: string;
}) {
  const shown = items.slice(0, AGENDA_PREVIEW_MAX);
  const rest = items.length - shown.length;
  const href = `/activities/${activityId}#meeting-agenda`;

  const timelineItems: AgendaTimelineItem[] = shown.map((talk) => {
    const type = talk.talkType === "SHOWCASE" ? "SHOWCASE" : "SHARE";
    const speakers = sidebarSpeakerList(talk, lang);
    return {
      key: talk.id,
      type,
      typeLabel: agendaTypeLabel(type, t(lang, "activityDetail.proposalShare"), t(lang, "activityDetail.proposalShowcase")),
      title: talk.title,
      description: talk.description || "",
      imageUrl: talk.imageUrl || "",
      bvId: talk.bvId || "",
      href,
      speakers,
    };
  });

  return (
    <div id="sidebar-agenda" className="flex max-h-[22rem] min-h-0 flex-col lg:max-h-none lg:flex-1">
      <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-brand-navy">
          <Link href={href} className="hover:text-brand-blue transition-colors">
            {t(lang, "activityDetail.agenda")}
          </Link>
        </h3>
        <span className="shrink-0 text-xs tabular-nums text-brand-text-muted">
          {t(lang, "activities.agendaItems", { n: items.length })}
        </span>
      </div>
      {/* 采用与活动详细页完全一致的时间线样式：细线贯穿 + 实心节点（蓝/橙） + hover 展开 */}
      <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <AgendaTimeline items={timelineItems} activityId={activityId} />
      </div>
      {rest > 0 && (
        <Link href={href} className="mt-2 shrink-0 text-xs font-medium text-brand-blue hover:underline">
          +{rest} · {t(lang, "activityDetail.viewAll")}
        </Link>
      )}
    </div>
  );
}

/** 右侧栏的第二张活动卡：紧凑横排，底边与左侧主活动对齐 */
function SidebarActivityItem({ a, lang }: { a: any; lang: Lang }) {
  const displayTitle = localizeActivityTitle(a.title, lang);
  return (
    <Link href={`/activities/${a.id}`} className="group flex items-center gap-3 rounded-xl border border-brand-border-subtle bg-card p-2.5 shadow-sm transition-shadow hover:shadow-md">
      <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-brand-surface">
        <Image
          src={a.coverImage || DEFAULT_COVER}
          alt={displayTitle}
          fill
          className="object-cover transition-transform duration-300 group-hover:scale-105"
          sizes="96px"
        />
      </div>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-1 text-sm font-medium text-brand-text-heading group-hover:text-brand-blue">{displayTitle}</p>
        <p className="mt-0.5 line-clamp-1 text-xs text-brand-text-muted">
          {a.timePending || !a.startTime ? (lang === "en" ? "TBD" : "待定") : formatActivityDay(a.startTime, lang)}
          {a.location ? ` · ${a.location}` : ""}
        </p>
        {!a.timePending && a.startTime && (
          <div className="mt-1"><Countdown startTime={a.startTime} lang={lang} /></div>
        )}
      </div>
    </Link>
  );
}

// ── 区间标题 ──────────────────────────────────────────────
function SectionTitle({ emoji, title }: { emoji: string; title: string }) {
  return (
    <h2 className="text-xl font-semibold mb-4 flex items-center gap-2 text-brand-navy">
      {emoji ? <span>{emoji}</span> : null} {title}
    </h2>
  );
}

export default async function ActivitiesPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; month?: string }>;
}) {
  const { view, month: monthParam } = await searchParams;
  const isCalendar = view === "calendar";
  const now = new Date();
  const lang = await getLang();
  const session = await auth();
  const isAdmin = session?.user?.role === "ADMIN";

  // 月历月份：?month=YYYY-MM，非法或缺省时取北京时间当前月
  const nowCn = activityCalendar(now);
  let calYear = nowCn.year;
  let calMonth = nowCn.month;
  const monthMatch = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthParam ?? "");
  if (monthMatch) {
    calYear = Number(monthMatch[1]);
    calMonth = Number(monthMatch[2]);
  }

  const raw = isMockDataEnabled()
    ? mockActivitiesBuckets()
    : await cachedQuery(
    "activities:list:v6",
    () =>
      Promise.all([
        // 进行中，开始时间从新到旧（活动推荐不进常规桶）
        prisma.activity.findMany({
          where:  { status: ActivityStatus.PUBLISHED, type: { not: ActivityType.RECOMMENDATION }, timePending: false, startTime: { lte: now }, endTime: { gte: now } },
          orderBy: { startTime: "desc" },
          take: 6,
        }),
        // 即将开始：谁先开谁在前，待定垫底（用「最近发生的在前」会把最远的一场顶到主推位）
        prisma.activity.findMany({
          where:  {
            status: ActivityStatus.PUBLISHED,
            type: { not: ActivityType.RECOMMENDATION },
            OR: [{ timePending: true }, { startTime: { gt: now } }],
          },
          orderBy: activitySoonestFirstOrder,
          take: 6,
        }),
        // 已结束 / 归档（最近 12 条，从新到旧；推荐类活动过期即隐，不进档案）
        prisma.activity.findMany({
          where: {
            type: { not: ActivityType.RECOMMENDATION },
            OR: [
              { status: ActivityStatus.PUBLISHED, timePending: false, endTime: { lt: now } },
              { status: ActivityStatus.ARCHIVED },
            ],
          },
          orderBy: { endTime: "desc" },
          take: 12,
        }),
        // 活动推荐：过期的也留着（不撤下），按活动自身开始时间由近及远；
        // 过期条目由渲染层统一排到末尾并变灰，用来把右栏那一列填满
        prisma.activity.findMany({
          where: {
            status: ActivityStatus.PUBLISHED,
            type: ActivityType.RECOMMENDATION,
          },
          orderBy: activitySoonestFirstOrder,
          take: 20,
        }),
      ]),
    60,
  ).catch(() => mockActivitiesBuckets());
  const [ongoing, upcoming, past, recommendations] = Array.isArray(raw) ? raw : [[], [], [], []];
  // 每个子元素也做守卫，防止缓存返回异常数据
  const stripCourseUrl = (activity: any) => redactCourseMeetingLinks(activity, false);
  const safeOngoing  = Array.isArray(ongoing)  ? ongoing.map(stripCourseUrl)  : [];
  const safeUpcoming = Array.isArray(upcoming) ? upcoming.map(stripCourseUrl) : [];
  const safePast     = Array.isArray(past)     ? past.map(stripCourseUrl)     : [];
  const safeReco     = Array.isArray(recommendations) ? orderRecoByTime(recommendations.map(stripCourseUrl), now.getTime()) : [];
  const hero =
      safeOngoing[0] ??
      safeUpcoming[0] ??
      safePast[0] ??
      null;

  // 判断 hero 的状态
  const heroStatus: "ongoing" | "upcoming" | "past" =
    safeOngoing[0]?.id === hero?.id ? "ongoing"
    : safeUpcoming[0]?.id === hero?.id ? "upcoming"
    : "past";

  const upcomingList =
      hero && safeUpcoming[0]?.id === hero.id
          ? safeUpcoming.slice(1)
          : safeUpcoming;
  const hasAny = !!(hero || safePast.length || safeOngoing.length || safeUpcoming.length || safeReco.length);
  const otherOngoing =
      hero && heroStatus === "ongoing"
          ? safeOngoing.filter((a) => a.id !== hero.id)
          : safeOngoing;

  // 主推活动的议程：右侧栏空着时用它填内容（只有例会才有逐条议程）
  const heroTalks: SidebarTalk[] = !isCalendar && hero
    ? isMockDataEnabled()
      ? []
      : await cachedQuery(
          `activity:sidebar-talks:v2:${hero.id}`,
          () =>
            prisma.meetingTalk.findMany({
              where: { activityId: hero.id },
              orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
              select: {
                id: true,
                title: true,
                talkType: true,
                speaker: true,
                description: true,
                imageUrl: true,
                bvId: true,
                user: { select: { id: true, image: true, member: { select: { id: true, displayName: true } } } },
                speakers: {
                  orderBy: { sortOrder: "asc" },
                  select: {
                    name: true,
                    userId: true,
                    user: { select: { id: true, image: true, member: { select: { id: true, displayName: true } } } },
                  },
                },
              },
            }),
          60,
        ).catch(() => [] as SidebarTalk[])
    : [];

  // 右侧栏只在主推活动真有议程时才成立：没议程就不该空占一列，也不该把下一场活动
  // 压成右侧的缩略条——那样主活动被挤窄、右栏上半截空着，看着像排版错位
  const hasHeroAgenda = heroTalks.length > 0;
  const sidebarActivity = hasHeroAgenda && hero ? upcomingList[0] ?? null : null;
  const restUpcoming = upcomingList.slice(sidebarActivity ? 1 : 0);
  // 主活动没有议程时，「即将开始」和「活动推荐」交给 ActivitiesHeroSection 摆布
  // （能进右栏就进右栏，塞不下再整行铺开），这里就不重复渲染了
  const heroOwnsSidebarFeed = !!hero && !hasHeroAgenda;

  // 月历视图：全部已发布/归档活动（含推荐类），取排期与悬浮卡片所需字段，按开始时间升序
  const calendarAllRaw: any[] = isCalendar
    ? isMockDataEnabled()
      ? (mockActivitiesBuckets().flat() as any[])
      : await cachedQuery(
          "activities:calendar:v2",
          () =>
            prisma.activity.findMany({
              where: { status: { in: [ActivityStatus.PUBLISHED, ActivityStatus.ARCHIVED] } },
              select: {
                id: true,
                title: true,
                summary: true,
                type: true,
                status: true,
                location: true,
                meetingUrl: true,
                coverImage: true,
                recoTag: true,
                startTime: true,
                endTime: true,
                timePending: true,
                courseHasClock: true,
              },
              orderBy: { startTime: "asc" },
              take: 500,
            }),
          60,
        ).catch(() => [] as any[])
    : [];
  const calendarAll = calendarAllRaw.map(stripCourseUrl);
  const calendarActivities = calendarAll.filter((a) => !a.timePending && a.startTime);
  const calendarPending = calendarAll.filter((a) => a.timePending || !a.startTime);

  return (
      <div
        data-calendar-page={isCalendar ? "true" : undefined}
        className={
          isCalendar
            ? "flex-1 flex flex-col max-w-[1720px] w-full mx-auto px-3 sm:px-5 pt-2 pb-2 sm:pt-3 sm:pb-3 min-h-0"
            : "container mx-auto px-4 py-10 animate-fade-in"
        }
      >

        {/* 非日历视图才开「三段」轻吸附（日历是一屏定高视图，不参与） */}
        {!isCalendar && <SnapSections />}

        {/* 页面头：非日历视图（网格档案）保留顶栏大标题
            标题与按钮同一行（竖屏也如此），简介另起一行，窄屏时缩小字号 */}
        {!isCalendar && (
          <div className="mb-8 shrink-0 sm:mb-10">
            <div className="flex items-center justify-between gap-3 sm:gap-4">
              <h1 className="min-w-0 text-2xl font-bold leading-tight text-brand-navy sm:text-3xl">
                {t(lang, "page.activities.title")}
              </h1>

              <div className="flex shrink-0 items-center gap-2">
                <Link
                  href="/activities?view=calendar"
                  className="w-11 h-11 rounded-xl border border-brand-border-subtle bg-card text-brand-text-secondary hover:border-brand-blue/40 hover:text-brand-blue transition-colors flex items-center justify-center shrink-0"
                  title={t(lang, "activities.calendarView")}
                  aria-label={t(lang, "activities.calendarView")}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="17" rx="2.5" />
                    <path d="M3 9h18" />
                    <path d="M8 2v4M16 2v4" />
                  </svg>
                </Link>
                {isAdmin && (
                  <Link
                    href="/admin/activities/create"
                    className="btn-primary brand-add-control shrink-0"
                    title={t(lang, "activities.create")}
                    aria-label={t(lang, "activities.create")}
                  >
                    <PlusIcon size={24} />
                  </Link>
                )}
              </div>
            </div>

            <p className="mt-2 text-sm text-brand-text-secondary sm:text-base">{t(lang, "activities.intro")}</p>
          </div>
        )}

        {isCalendar ? (
          <ActivityCalendar
            activities={calendarActivities}
            pending={calendarPending}
            year={calYear}
            month={calMonth}
            lang={lang}
            isAdmin={isAdmin}
          />
        ) : (
        <>
        {!hasAny && (
          <div className="rounded-xl border border-brand-border-subtle bg-card px-6 py-16 text-center">
            <p className="text-lg font-medium text-brand-navy">{t(lang, "activities.emptyTitle")}</p>
            <p className="mt-2 text-sm text-brand-text-secondary">
              {t(lang, "activities.emptyDesc")}
            </p>
          </div>
        )}

        {hero && (
            <section className="mb-12 snap-block">
              {hasHeroAgenda ? (
              <div className="grid lg:grid-cols-5 gap-6 lg:gap-8">
                <div className="min-w-0 lg:col-span-3">
                  <HeroCard a={hero} lang={lang} status={heroStatus} />
                </div>
                {/* 右侧栏：上方议程弹性占位，下方活动卡贴住主活动底边 */}
                <div className="min-w-0 lg:col-span-2 lg:flex lg:h-full lg:flex-col lg:gap-4">
                  <SidebarAgenda items={heroTalks} lang={lang} activityId={hero.id} />
                  {sidebarActivity && (
                    <div className="mt-4 shrink-0 lg:mt-auto">
                      <SidebarActivityItem a={sidebarActivity} lang={lang} />
                    </div>
                  )}
                </div>
              </div>
              ) : (
                /* 没有议程时右栏会空着，改放「即将开始」和「活动推荐」；
                   能塞多少由主活动高度决定，塞不下的由组件自己落回下方整行 */
                <ActivitiesHeroSection
                  hero={hero}
                  upcoming={upcomingList}
                  reco={safeReco}
                  lang={lang}
                  status={heroStatus}
                  nowMs={now.getTime()}
                />
              )}
            </section>
        )}

        {/* 段二：活动列表（即将开始 / 进行中 / 活动推荐） */}
        <div className="snap-block">
        {/* 主活动没有议程时这两段归 ActivitiesHeroSection 管，避免同一条活动渲染两遍 */}
        {!heroOwnsSidebarFeed && restUpcoming.length > 0 && (
          <section className="mb-12">
            <SectionTitle emoji="" title={t(lang, "activity.upcoming")} />
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 items-stretch">
              {restUpcoming.map((a) => (
                <ActivityCard key={a.id} a={a} lang={lang} badge="upcoming" />
              ))}
            </div>
          </section>
        )}

        {otherOngoing.length > 0 && (
          <section className="mb-12">
            <SectionTitle emoji="" title={t(lang, "activity.ongoing")} />
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 items-stretch">
              {otherOngoing.map((a) => (
                <ActivityCard key={a.id} a={a} lang={lang} badge="ongoing" />
              ))}
            </div>
          </section>
        )}

        {!heroOwnsSidebarFeed && safeReco.length > 0 && (
          <section className="mb-12">
            <SectionTitle emoji="" title={t(lang, "activities.recommendations")} />
            {/* 一排横排卡片，超出横向滚动；负边距让滚动条贴齐容器 */}
            <div className="reco-scroll -mx-4 px-4 overflow-x-auto overscroll-x-contain pb-2">
              <div className="flex w-max snap-x snap-mandatory gap-4">
                {safeReco.map((a) => (
                  <RecoCard key={a.id} a={a} lang={lang} />
                ))}
              </div>
            </div>
          </section>
        )}

        </div>

        {/* 段三：活动档案 */}
        <div className="snap-block">
        {safePast.length > 0 && (
            <section>
              <SectionTitle
                  emoji=""
                  title={t(lang, "activities.archive")}
              />

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 items-stretch">
                {safePast.map(a => (
                    <ActivityCard key={a.id} a={a} lang={lang} />
                ))}
              </div>
            </section>
        )}
        </div>
        </>
        )}

      </div>  );
}
