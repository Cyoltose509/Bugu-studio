/**
 * 首页「最新更新」时间轴的本地预览（仅 development）。
 * 库里还没有已发布日志，首页那段不渲染，所以用 mock 数据单独看版式。
 */

import { notFound } from "next/navigation";
import HomeUpdateItem, { type HomeUpdateLog } from "@/components/home/HomeUpdateItem";
import { getCoverTint } from "@/lib/images/cover-tint";
import { t } from "@/lib/i18n/dict";

export const metadata = { title: "首页更新时间轴预览", robots: { index: false, follow: false } };

const COVERS = [
  "https://cdn.bugoostudio.com/covers/09ffc743d58df4c8a55b1b6d019fd740.png",
  "https://cdn.bugoostudio.com/covers/d1348bd4f7284e42d825516f8326cfda.png",
  "https://cdn.bugoostudio.com/covers/c47e80c4be95743d3c95bc609dace026.jpg",
  "https://cdn.bugoostudio.com/covers/5731c769895b9c1a8770a73ed5d7a85f.png",
];

const base = {
  author: { id: "cmq6m85op0000sjefailoeinq", name: "枸杞", image: null },
  images: [] as string[],
};

const LOGS: HomeUpdateLog[] = [
  {
    ...base,
    author: { id: "u1", name: "枸杞", image: "https://cdn.bugoostudio.com/avatars/d652e3f106526f51d5f190762a9810a6.png" },
    id: "demo-1",
    kind: "POST",
    title: "把裁缝铺的顾客行为树拆成三层",
    excerpt:
      "原来一个顾客从进门到离店写了 40 多个状态判断，改成分层后每层只管自己的事，加新客人只要写行为树不动主循环。",
    coverImage: COVERS[0],
    stageFrom: null,
    stageTo: null,
    publishedAt: new Date("2026-12-02T10:20:00+08:00"),
    createdAt: new Date("2026-12-02T10:20:00+08:00"),
    project: { slug: "weave-and-wander", title: "针脚与远方", coverImage: COVERS[0] },
  },
  {
    ...base,
    author: { id: "u2", name: "吃药图书", image: "https://cdn.bugoostudio.com/avatars/6500af99f464cd1bb53f709c5971b199.png" },
    id: "demo-2",
    kind: "STAGE",
    title: null,
    excerpt: null,
    coverImage: null,
    stageFrom: "IN_DEVELOPMENT",
    stageTo: "TRIAL_DEMO",
    publishedAt: new Date("2026-11-29T21:05:00+08:00"),
    createdAt: new Date("2026-11-29T21:05:00+08:00"),
    project: { slug: "deadwood", title: "Saga Of Deadwood", coverImage: COVERS[1] },
  },
  {
    ...base,
    author: { id: "u3", name: "guzi", image: null },
    id: "demo-3",
    kind: "POST",
    title: "封面重画了第三版，这次不再堆细节",
    excerpt:
      "前两版都在往上加重色块，缩到 240 宽整张图就糊成一团。第三版只留三个明度层次，缩略图反而认得出是什么。",
    coverImage: null,
    images: [],
    stageFrom: null,
    stageTo: null,
    publishedAt: new Date("2026-11-26T15:40:00+08:00"),
    createdAt: new Date("2026-11-26T15:40:00+08:00"),
    project: { slug: "prefab-dream", title: "预制菜梦工坊", coverImage: null },
  },
  {
    ...base,
    author: { id: "u4", name: "fiofio", image: "https://cdn.bugoostudio.com/avatars/df09423226efba3bdd75f206c83089a9.png" },
    id: "demo-4",
    kind: "MILESTONE",
    title: "第一轮外部试玩收了 37 份反馈",
    excerpt: "",
    coverImage: COVERS[3],
    stageFrom: null,
    stageTo: null,
    publishedAt: new Date("2026-11-20T09:15:00+08:00"),
    createdAt: new Date("2026-11-20T09:15:00+08:00"),
    project: { slug: "cosmic-web", title: "宇宙之网", coverImage: COVERS[3] },
  },
  {
    ...base,
    author: { id: "u5", name: "枸杞", image: null },
    id: "demo-5",
    kind: "POST",
    title: null,
    excerpt:
      "这周主要在修碰撞检测的边界情况，斜着贴墙走的时候会卡进缝隙里，原因是两次采样之间位移超过碰撞体厚度。",
    coverImage: null,
    images: [COVERS[1], COVERS[2]],
    stageFrom: null,
    stageTo: null,
    publishedAt: new Date("2026-11-12T18:00:00+08:00"),
    createdAt: new Date("2026-11-12T18:00:00+08:00"),
    project: { slug: "click-physics", title: "点击物理", coverImage: null },
  },
];

export default async function HomeUpdatesPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();

  const tints = await Promise.all(
    LOGS.map((log) =>
      getCoverTint(log.coverImage || log.images?.[0] || log.project.coverImage || null),
    ),
  );

  return (
    <main className="min-h-screen bg-brand-surface-page">
      <div className="mx-auto max-w-6xl px-4 pt-8 text-xs text-brand-text-muted">
        <p>预览：首页「最新更新」时间轴（mock 5 条，含无图 / 阶段变更 / 无标题 / 图集兜底）</p>
      </div>

      <section className="py-16 container mx-auto px-4">
        <div className="mx-auto max-w-3xl">
          <div className="mb-7 flex items-center justify-between">
            <h2 className="text-2xl font-bold text-brand-navy">{t("cn", "home.recentUpdates")}</h2>
            <span className="text-sm text-brand-blue">{t("cn", "home.viewAll")} →</span>
          </div>

          <ol className="relative list-none">
            <span
              aria-hidden
              className="absolute bottom-3 left-[40px] top-3 w-px rounded bg-brand-border-subtle sm:left-[76px]"
            />
            {LOGS.map((log, i) => (
              <HomeUpdateItem key={log.id} log={log} lang="cn" tint={tints[i]} />
            ))}
          </ol>
        </div>
      </section>
    </main>
  );
}
