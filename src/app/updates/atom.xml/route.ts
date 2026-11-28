import { ProjectStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { TYPE_LABEL_KEYS } from "@/lib/works/stage-labels";
import { t } from "@/lib/i18n/dict";
import type { DictKey } from "@/lib/i18n/dict";

/** 全站更新流（Atom）。草稿与未发布作品不进这里 */
export const dynamic = "force-dynamic";

const LIMIT = 30;

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET(request: Request) {
  const origin = (process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin).replace(/\/$/, "");

  const logs = await prisma.projectLog.findMany({
    where: {
      publishedAt: { not: null },
      project: { status: ProjectStatus.PUBLISHED },
    },
    orderBy: { publishedAt: "desc" },
    take: LIMIT,
    select: {
      id: true,
      kind: true,
      title: true,
      excerpt: true,
      bodyText: true,
      stageTo: true,
      publishedAt: true,
      createdAt: true,
      project: { select: { title: true } },
      author: { select: { name: true } },
    },
  });

  const updated = (logs[0]?.publishedAt ?? logs[0]?.createdAt ?? new Date()).toISOString();

  const entries = logs
    .map((log) => {
      const heading =
        log.title?.trim() ||
        (log.kind === "STAGE" && log.stageTo
          ? t("cn", (TYPE_LABEL_KEYS[log.stageTo] ?? "works.log.title") as DictKey)
          : t("cn", "works.log.title"));
      const summary = (log.excerpt || log.bodyText).slice(0, 300);
      const url = `${origin}/log/${log.id}`;
      const published = (log.publishedAt ?? log.createdAt).toISOString();
      return `  <entry>
    <title>${esc(`${heading} · ${log.project.title}`)}</title>
    <link href="${esc(url)}"/>
    <id>${esc(url)}</id>
    <updated>${published}</updated>
    <summary>${esc(summary)}</summary>
    <author><name>${esc(log.author.name ?? "Bugoo Studio")}</name></author>
  </entry>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Bugoo Studio · 全部更新</title>
  <subtitle>社团作品的最新进展</subtitle>
  <link href="${esc(`${origin}/updates`)}"/>
  <link rel="self" href="${esc(`${origin}/updates/atom.xml`)}"/>
  <id>${esc(`${origin}/updates`)}</id>
  <updated>${updated}</updated>
  <author><name>Bugoo Studio</name></author>
${entries}
</feed>
`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/atom+xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600",
    },
  });
}
