import Link from "next/link";
import { RichContent } from "@/components/ui/RichContent";
import PosterGallery from "./PosterGallery";
import PlayableCatalogue from "./PlayableCatalogue";
import { getShowcaseProjects } from "@/lib/activities/showcase-data";
import { BAITUAN_SLUG, type ActivityShowcase } from "@/lib/activities/showcase";
import { t } from "@/lib/i18n/dict";
import { getLang } from "@/lib/i18n/getLang";
import type { Lang } from "@/lib/i18n/config";
import ShareButton from "@/components/share/ShareButton";
import ActivityCoverImage from "@/components/activities/ActivityCoverImage";
import { activityShareData } from "@/lib/share";
import { activityPhase, formatActivitySchedule } from "@/lib/activities/datetime";

interface Props {
  activity: { id: string; slug: string; title: string; summary: string | null; description: string | null;
    startTime: Date | null; endTime: Date | null; timePending?: boolean; location: string | null; status: string; coverImage?: string | null;
    talkSubmissionOpen?: boolean; talks?: { title: string; speaker: string; imageUrl?: string | null }[];
    proposals?: { title: string; imageUrl?: string | null; user?: { name?: string | null; member?: { displayName?: string | null } | null } | null }[] };
  config: ActivityShowcase;
  isAdmin: boolean;
}

export default async function ActivityShowcasePage({ activity, config, isAdmin }: Props) {
  const lang: Lang = await getLang();
  const projects = await getShowcaseProjects(config.projectIds);
  const now = new Date();
  const phase = activityPhase(activity, now);
  const status = phase === "upcoming"
    ? t(lang, "showcase.status.upcoming")
    : phase === "ongoing"
      ? t(lang, "showcase.status.ongoing")
      : t(lang, "showcase.status.ended");
  const date = formatActivitySchedule(activity.startTime, activity.endTime, lang, activity.timePending);
  const isBaituan = activity.slug === BAITUAN_SLUG;
  // 管理员换封面时可选的议程图片（去重并排除当前封面）
  const coverAgendaImages = Array.from(new Set(
    [...(activity.talks || []), ...(activity.proposals || [])]
      .map((item) => String(item.imageUrl || "").trim())
      .filter((url) => /^https?:\/\/|^\/(?!\/)/.test(url)),
  )).filter((url) => url !== activity.coverImage);

  return <div className="bg-[#f6f7f8] dark:bg-[#141a22]">
  <div className="max-w-6xl mx-auto px-4 py-6 sm:py-10 animate-fade-in">
    <div className="flex flex-wrap items-center justify-between gap-3 mb-6 text-sm">
      <Link href="/activities" className="text-brand-text-secondary hover:text-brand-blue">{t(lang, "showcase.allActivities")}</Link>
      <div className="flex items-center gap-3">
        {activity.status !== "DRAFT" && <ShareButton data={activityShareData({ ...activity, relatedImages: config.posters }, lang)} />}
        {isAdmin && <Link href={`/admin/activities/${activity.id}/edit`} className="text-brand-blue underline">{t(lang, "showcase.manage")}</Link>}
      </div>
    </div>
    {activity.status === "DRAFT" && <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{t(lang, "showcase.draftNotice")}</p>}

    {/* ── 封面（后台「封面」字段；特供页此前完全没渲染它）── */}
    {(activity.coverImage || isAdmin) ? (
      <div className="mb-6 overflow-hidden rounded-2xl border border-brand-border-subtle bg-card">
        <div className="group relative aspect-[21/9]">
          <ActivityCoverImage
            activityId={activity.id}
            coverImage={activity.coverImage}
            agendaImages={coverAgendaImages}
            lang={lang}
            isAdmin={isAdmin}
            alt={t(lang, "showcase.coverAlt", { title: activity.title })}
            sizes="(max-width: 768px) 100vw, 1152px"
            priority
            useDefaultCover
          />
        </div>
      </div>
    ) : null}

    <section className="relative overflow-hidden rounded-[2rem] border border-brand-border-subtle bg-card p-6 sm:p-10">
      <div className="relative grid gap-10 md:grid-cols-[1.15fr_0.85fr] md:items-center">
        <div>
          <p className="mb-6 text-xs font-bold tracking-[0.18em] text-brand-blue">BUGOO STUDIO / {isBaituan ? "2026 CAMPUS RECRUITMENT" : "PLAY TOGETHER"}</p>
          <div className="mb-5 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-brand-blue/10 px-3 py-1 text-brand-blue">{status}</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-black leading-tight text-brand-text-heading">{activity.title}</h1>
          <p className="my-6 text-base sm:text-lg leading-relaxed text-brand-text-body">{activity.summary || t(lang, "showcase.summaryFallback")}</p>
          <div className="grid grid-cols-2 gap-3 rounded-2xl bg-brand-surface p-5">
            <div className="col-span-2"><p className="mb-1 text-xs text-brand-text-muted">{t(lang, "showcase.dateLabel")}</p><p className="text-lg font-bold text-brand-text-heading">{date}</p></div>
            <div className="col-span-2 border-t border-brand-border-subtle pt-3"><p className="mb-1 text-xs text-brand-text-muted">{t(lang, "showcase.locationLabel")}</p><p className="font-bold text-brand-blue">{activity.location || t(lang, "showcase.locationTbd")}</p></div>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href="#playable-games" className="btn-primary rounded-xl px-5 py-3 text-sm font-semibold">{t(lang, "showcase.seeGames")}</a>
            <Link href="/join" className="btn-secondary rounded-xl px-5 py-3 text-sm font-semibold">{t(lang, "showcase.howToJoin")}</Link>
          </div>
          <p className="mt-5 text-sm text-brand-text-muted">{t(lang, "showcase.heroFootnote")}</p>
        </div>
        <PosterGallery posters={config.posters.slice(0, 1)} featured />
      </div>
    </section>

    <PlayableCatalogue projects={projects} lang={lang} />

    {config.posters.length > 1 && <section className="border-t border-brand-border-subtle py-10">
      <h2 className="mb-6 text-2xl font-bold text-brand-text-heading">{t(lang, "showcase.morePosters")}</h2>
      <PosterGallery posters={config.posters.slice(1)} />
    </section>}
    {activity.description && <section className="rounded-2xl border border-brand-border-subtle bg-card p-6 text-brand-text-body"><RichContent text={activity.description} /></section>}
    <div className="mt-8 rounded-2xl bg-brand-blue/10 px-6 py-8 sm:px-10 flex flex-wrap items-center justify-between gap-5">
      <div><h2 className="text-xl font-bold text-brand-text-heading">{t(lang, "showcase.footerTitle")}</h2><p className="mt-2 text-sm text-brand-text-secondary">{t(lang, "showcase.footerDesc")}</p></div>
      <Link href="/join" className="btn-primary rounded-xl px-5 py-3 text-sm font-semibold">{t(lang, "showcase.joinStudio")}</Link>
    </div>
  </div></div>;
}
