"use client";

/**
 * 活动首页主推区：左侧主活动 + 右侧栏（即将开始 / 活动推荐）。
 *
 * 右栏拆成两栏，每栏一列卡片，跟下方整行那批用的是同一个组件（窄栏版本去掉简介行）：
 * - 「即将开始」在左栏、「活动推荐」在右栏，各自按剩余高度排，一栏最多两张；
 * - 排不下的点小标题最右侧的 ▾ 展开，右栏改回文档流往下长；
 * - 某个栏目一张都排不下时，整块落到主活动下方单独成行（横排卡片 / 网格卡片）；
 * - 推荐里过期的卡不撤下，压暗后排到有效卡之后，用来把这一列填住。
 * 张数计算在 useLayoutEffect 里做，绘制前完成，不会出现先溢出再回弹。
 */
import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import SiteImage from "@/components/ui/SiteImage";
import ActivityCard, { ACTIVITY_STATUS_LABEL, activityTypeLabel } from "@/components/activities/ActivityCard";
import ActivityTypeCorner from "@/components/activities/ActivityTypeCorner";
import Countdown from "@/components/activities/Countdown";
import { t } from "@/lib/i18n/dict";
import type { Lang } from "@/lib/i18n/config";
import { DEFAULT_ACTIVITY_COVER } from "@/lib/activities/constants";
import { formatActivityDay } from "@/lib/activities/datetime";
import { localizeActivityTitle } from "@/lib/activities/title";
import { isActivityExpired as isExpired, orderRecoByTime } from "@/lib/activities/reco-order";

const STATUS_LABEL = ACTIVITY_STATUS_LABEL;
const CARD_GAP = 12;
/** 右栏比主活动高出这么点不算超：两栏顶对齐，底部差二十来像素看不出来，
    但换来的是每栏能多排一张卡。 */
const HEIGHT_SLACK = 24;

// ── 主推活动卡 ──────────────────────────────────────────────
export function HeroCard({
  a,
  lang,
  status,
}: {
  a: any;
  lang: Lang;
  status: "ongoing" | "upcoming" | "past";
}) {
  const coverSrc = a.coverImage || DEFAULT_ACTIVITY_COVER;
  const displayTitle = localizeActivityTitle(a.title, lang);
  const statusBadge =
    status === "ongoing"
      ? { label: STATUS_LABEL.ongoing[lang], cls: "bg-green-500/80" }
      : status === "upcoming"
        ? { label: STATUS_LABEL.upcoming[lang], cls: "bg-orange-400/80" }
        : { label: STATUS_LABEL.past[lang], cls: "bg-gray-400/80" };
  return (
    <Link href={`/activities/${a.id}`} className="group block">
      <div className="overflow-hidden rounded-2xl border border-brand-border-subtle bg-card">
        <div className="relative aspect-[16/9] overflow-hidden">
          <SiteImage
            src={coverSrc}
            alt={displayTitle}
            fill
            className="object-cover group-hover:scale-[1.02] transition-transform duration-300"
            sizes="(max-width: 768px) 100vw, 896px"
            priority
          />

          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />

          <ActivityTypeCorner type={a.type} label={activityTypeLabel(lang, a.type)} />
          <div className="absolute top-4 right-4">
            <span className={`text-xs px-3 py-1 rounded-full text-white backdrop-blur-sm ${statusBadge.cls}`}>
              {statusBadge.label}
            </span>
          </div>

          <div className="absolute bottom-0 left-0 right-0 p-6 text-white">
            <h2 className="text-2xl font-bold mb-2">{displayTitle}</h2>

            <p className="text-sm opacity-90">
              {a.timePending || !a.startTime
                ? lang === "en"
                  ? "TBD"
                  : "待定"
                : formatActivityDay(a.startTime, lang)}
              {a.location ? ` · ${a.location}` : ""}
            </p>

            {a.summary && <p className="mt-3 text-sm opacity-90 line-clamp-2">{a.summary}</p>}
          </div>
        </div>
      </div>
    </Link>
  );
}

// ── 栏目标题：最右侧是数量，超出一屏时换成 ▾ ────────────────
function BlockHeader({
  title,
  total,
  expandable,
  expanded,
  onToggle,
}: {
  title: string;
  total: number;
  expandable?: boolean;
  expanded?: boolean;
  onToggle?: () => void;
}) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <h3 className="text-sm font-semibold text-brand-navy">{title}</h3>
      {expandable ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="flex shrink-0 items-center gap-1 rounded px-1 py-0.5 text-xs text-brand-text-muted transition-colors hover:text-brand-blue"
        >
          <span className="tabular-nums">{total}</span>
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
            className={`transition-transform duration-200 ${expanded ? "rotate-180" : ""}`}
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
      ) : (
        <span className="shrink-0 text-xs tabular-nums text-brand-text-muted">{total}</span>
      )}
    </div>
  );
}

// ── 推荐卡：外形与 ActivityCard 同一套，差别只在角标换倒计时、宽度可自适应、过期压暗 ──
export function RecoCard({
  a,
  lang,
  fluid,
  compact,
  nowMs,
}: {
  a: any;
  lang: Lang;
  fluid?: boolean;
  compact?: boolean;
  nowMs?: number;
}) {
  const now = nowMs ?? Date.now();
  const expired = isExpired(a, now);
  const isLive =
    !a.timePending && a.startTime && a.endTime &&
    new Date(a.startTime).getTime() <= now && new Date(a.endTime).getTime() >= now;
  const countdown =
    !isLive && !expired && !a.timePending && a.startTime
      ? <Countdown startTime={new Date(a.startTime)} lang={lang} />
      : undefined;
  const badge = isLive ? "ongoing" : expired ? "past" : undefined;
  return (
    <div className={`h-full ${fluid ? "w-full" : "w-[300px] shrink-0 snap-start"} ${expired ? "opacity-60" : ""}`}>
      <ActivityCard a={a} lang={lang} badge={badge} countdown={countdown} compact={compact} />
    </div>
  );
}

function SectionTitle({ title }: { title: string }) {
  return <h2 className="mb-4 text-xl font-semibold text-brand-navy">{title}</h2>;
}

// ── 主推区 ──────────────────────────────────────────────────
export default function ActivitiesHeroSection({
  hero,
  upcoming,
  reco,
  lang,
  status,
  nowMs,
}: {
  hero: any;
  upcoming: any[];
  reco: any[];
  lang: Lang;
  status: "ongoing" | "upcoming" | "past";
  nowMs: number;
}) {
  const [expanded, setExpanded] = useState<"up" | "reco" | null>(null);
  // 先按 1 张渲染（跟服务端一致），useLayoutEffect 在绘制前修正
  const [fit, setFit] = useState({ up: 1, reco: 1 });
  // 右栏只在 lg 以上出现；窄屏两栏太挤，全部落回下方整行
  const [wide, setWide] = useState(true);
  const heroRef = useRef<HTMLDivElement>(null);
  const cardProbeRef = useRef<HTMLDivElement>(null);
  const upHeaderProbeRef = useRef<HTMLDivElement>(null);
  const recoHeaderProbeRef = useRef<HTMLDivElement>(null);

  const list = useMemo(() => orderRecoByTime(reco, nowMs), [reco, nowMs]);
  // 栏目标题右侧的角标只报有效条数，过期的留在列表里填充，但不计数
  const recoActive = useMemo(
    () => list.filter((a) => !isExpired(a, nowMs)).length,
    [list, nowMs],
  );
  const upTitle = t(lang, "activity.upcoming");
  const recoTitle = t(lang, "activities.recommendations");

  useLayoutEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useLayoutEffect(() => {
    const heroEl = heroRef.current;
    if (!heroEl) return;

    const decide = () => {
      // 量的是主活动卡片本身，不是外层的格子：格子会被右栏撑高
      const heroH = heroEl.offsetHeight;
      const cardH = cardProbeRef.current?.offsetHeight ?? 0;
      if (!heroH || !cardH) return;
      const step = cardH + CARD_GAP;
      const headerH =
        recoHeaderProbeRef.current?.offsetHeight ?? upHeaderProbeRef.current?.offsetHeight ?? 0;

      // 两栏各自独立排，高度预算一样：主活动高 + 允许的溢出 − 栏目标题
      const room = heroH + HEIGHT_SLACK - headerH;
      const perColumn = Math.max(0, Math.floor((room + CARD_GAP) / step));

      setFit({
        up: Math.min(upcoming.length, perColumn),
        reco: Math.min(list.length, perColumn),
      });
    };

    decide();
    // 只盯主活动：它的宽度变了高度才会变，探针高度不受状态影响
    const ro = new ResizeObserver(decide);
    ro.observe(heroEl);
    return () => ro.disconnect();
  }, [upcoming.length, list.length]);

  const showUp = wide && upcoming.length > 0 && fit.up > 0;
  const showReco = wide && list.length > 0 && fit.reco > 0;
  const belowUp = upcoming.length > 0 && (fit.up === 0 || !wide);
  const belowReco = list.length > 0 && (fit.reco === 0 || !wide);

  const upVisible = expanded === "up" ? upcoming : upcoming.slice(0, fit.up);
  const recoVisible = expanded === "reco" ? list : list.slice(0, fit.reco);

  const upBlock = (
    <div>
      <BlockHeader
        title={upTitle}
        total={upcoming.length}
        expandable={upcoming.length > fit.up}
        expanded={expanded === "up"}
        onToggle={() => setExpanded((v) => (v === "up" ? null : "up"))}
      />
      <div className="flex flex-col gap-3">
        {upVisible.map((a) => (
          <ActivityCard key={a.id} a={a} lang={lang} badge="upcoming" compact />
        ))}
      </div>
    </div>
  );

  const recoBlock = (
    <div>
      <BlockHeader
        title={recoTitle}
        total={recoActive}
        expandable={list.length > fit.reco}
        expanded={expanded === "reco"}
        onToggle={() => setExpanded((v) => (v === "reco" ? null : "reco"))}
      />
      <div className="flex flex-col gap-3">
        {recoVisible.map((a) => (
          <RecoCard key={a.id} a={a} lang={lang} fluid compact nowMs={nowMs} />
        ))}
      </div>
    </div>
  );

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-5 lg:gap-8">
        <div className="min-w-0 lg:col-span-3">
          {/* 量的是卡片本身的高度，不能量这个格子：格子会被右侧栏撑高（展开时尤其明显），
              一旦拿格子当基准，判定阈值会跟着涨，永远判成「放得下」 */}
          <div ref={heroRef}>
            <HeroCard a={hero} lang={lang} status={status} />
          </div>
        </div>

        {/* 未展开时右栏不参与行高（内部绝对定位贴满主活动那一行），
            否则卡片一多就把行高顶上去，判定阈值跟着水涨船高；展开后回到文档流往下长 */}
        <div className="relative min-w-0 lg:col-span-2">
          {/* 探针：排成两栏，好让卡片量到的是「栏宽」而不是整块右栏的宽度 */}
          <div aria-hidden className="invisible pointer-events-none absolute inset-x-0 top-0 -z-10">
            <div className="grid grid-cols-2 gap-3">
              {upcoming.length > 0 && (
                <div ref={upHeaderProbeRef}>
                  <BlockHeader title={upTitle} total={upcoming.length} expandable expanded={false} />
                </div>
              )}
              {list.length > 0 && (
                <div ref={recoHeaderProbeRef}>
                  <BlockHeader title={recoTitle} total={recoActive} expandable expanded={false} />
                </div>
              )}
              {(list[0] || upcoming[0]) && (
                <div ref={cardProbeRef}>
                  <RecoCard a={list[0] || upcoming[0]} lang={lang} fluid compact nowMs={nowMs} />
                </div>
              )}
            </div>
          </div>

          {(showUp || showReco) && (
            <div
              className={`grid grid-cols-2 items-start gap-3 ${
                expanded ? "" : "lg:absolute lg:inset-0 lg:content-start"
              }`}
            >
              {showUp && upBlock}
              {showReco && recoBlock}
            </div>
          )}
        </div>
      </div>

      {belowUp && (
        <section className="mt-12">
          <SectionTitle title={upTitle} />
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 items-stretch">
            {upcoming.map((a) => (
              <ActivityCard key={a.id} a={a} lang={lang} badge="upcoming" />
            ))}
          </div>
        </section>
      )}

      {belowReco && (
        <section className="mt-12">
          <SectionTitle title={recoTitle} />
          <div className="reco-scroll -mx-4 px-4 overflow-x-auto overscroll-x-contain pb-2">
            <div className="flex w-max snap-x snap-mandatory gap-4">
              {list.map((a) => (
                <RecoCard key={a.id} a={a} lang={lang} nowMs={nowMs} />
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
