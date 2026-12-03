/**
 * 首页 - 最新更新
 * 全站作品日志按发布时间合成一条时间轴，不按作品分栏：首页要回答的是
 * "整个工作室最近在动什么"，而不是"每个人都更新了没"。
 * 每条是 Steam 动态式的左图右文卡片，图取日志首图，没有就退到作品封面。
 * 日期在宽屏占轴线左侧一列，窄屏收进卡片元信息行，避免挤掉正文。
 */

import Link from "next/link";
import { ProjectStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { cachedQuery } from "@/lib/db/cache";
import HomeUpdateItem from "@/components/home/HomeUpdateItem";
import { getCoverTint } from "@/lib/images/cover-tint";
import { t } from "@/lib/i18n/dict";
import type { Lang } from "@/lib/i18n/config";

const TAKE = 5;

async function getRecentLogs() {
  try {
    return await cachedQuery(
      "home:updates:v3",
      async () => {
        const rows = await prisma.projectLog.findMany({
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
            coverImage: true,
            images: true,
            stageFrom: true,
            stageTo: true,
            publishedAt: true,
            createdAt: true,
            author: { select: { id: true, name: true, image: true } },
            project: { select: { slug: true, title: true, coverImage: true } },
          },
        });
        // 颜色随日志一起进缓存，避免每次渲染都去拉封面
        return Promise.all(
          rows.map(async (row) => ({
            ...row,
            tint: await getCoverTint(
              row.coverImage || row.images?.[0] || row.project.coverImage || null,
            ),
          })),
        );
      },
      120,
    );
  } catch {
    return [];
  }
}

export default async function HomeUpdates({ lang = "cn" }: { lang?: Lang }) {
  const logs = await getRecentLogs();
  if (logs.length === 0) return null;

  return (
    <section className="py-16 container mx-auto px-4">
      <div className="mx-auto max-w-3xl">
        <div className="mb-7 flex items-center justify-between">
          <h2 className="text-2xl font-bold text-brand-navy">{t(lang, "home.recentUpdates")}</h2>
          <Link href="/updates" className="text-sm hover:underline text-brand-blue">
            {t(lang, "home.viewAll")} →
          </Link>
        </div>

        <ol className="relative list-none">
          <span
            aria-hidden
            className="absolute bottom-3 left-[40px] top-3 w-px rounded bg-brand-border-subtle sm:left-[76px]"
          />
          {logs.map((log) => (
            <HomeUpdateItem key={log.id} log={log} lang={lang} tint={log.tint} />
          ))}
        </ol>
      </div>
    </section>
  );
}
