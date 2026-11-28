/**
 * 单条作品日志
 * PATCH  /api/projects/[id]/logs/[logId] - 编辑（日志作者 / 作品提交者 / 管理员）
 * DELETE /api/projects/[id]/logs/[logId] - 删除（同上）
 *
 * kind 与 stageFrom/stageTo 在创建后固定：改阶段应该走作品表单，不该偷偷改历史。
 */

import { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth/auth";
import { prisma } from "@/lib/db/prisma";
import { canEditProject, isAdmin } from "@/lib/auth/rbac";
import { projectLogUpdateSchema } from "@/lib/validations";
import { apiResponse, apiError } from "@/lib/utils";
import { invalidateCache } from "@/lib/db/cache";
import { createAuditLog, extractRequestInfo } from "@/lib/utils/audit";
import { toPlainCardText } from "@/lib/rich-content";
import { deleteManyFromR2 } from "@/lib/utils/upload";
import { getLang } from "@/lib/i18n/getLang";
import { t } from "@/lib/i18n/dict";

type RouteParams = { params: Promise<{ id: string; logId: string }> };

const EXCERPT_MAX = 140;

/** bumpAt = max(作品发布时间, 最近一条「已发布」日志, 作品创建时间)，删/撤回日志后要回退，否则作品虚高 */
async function recomputeBumpAt(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  projectId: string
) {
  const project = await tx.project.findUnique({
    where: { id: projectId },
    select: { publishedAt: true, createdAt: true, shelvedAt: true },
  });
  if (!project || project.shelvedAt) return;

  const latest = await tx.projectLog.findFirst({
    where: { projectId, publishedAt: { not: null } },
    orderBy: { publishedAt: "desc" },
    select: { publishedAt: true },
  });

  const candidates = [project.publishedAt, project.createdAt, latest?.publishedAt].filter(
    (d): d is Date => !!d
  );
  const bumpAt = candidates.reduce((a, b) => (a > b ? a : b));

  await tx.project.update({ where: { id: projectId }, data: { bumpAt } });
}

async function loadLog(idParam: string, logId: string) {
  const project = await prisma.project.findFirst({
    where: { OR: [{ id: idParam }, { slug: idParam }] },
    select: {
      id: true,
      slug: true,
      submitterId: true,
      coverImage: true,
      images: { select: { url: true } },
    },
  });
  if (!project) return { project: null, log: null };

  const log = await prisma.projectLog.findFirst({
    where: { id: logId, projectId: project.id },
  });
  return { project, log };
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const lang = await getLang();
  const { id, logId } = await params;
  const session = await auth();
  if (!session?.user) return apiError(t(lang, "profile.edit.loginFirst"), 401);

  const { project, log } = await loadLog(id, logId);
  if (!project) return apiError(t(lang, "works.edit.notFound"), 404);
  if (!log) return apiError(t(lang, "works.log.notFound"), 404);

  const allowed =
    log.authorId === session.user.id ||
    canEditProject(session.user.role as any, session.user.id, project.submitterId);
  if (!allowed) return apiError(t(lang, "works.edit.forbidden"), 403);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(t(lang, "submit.bodyError"), 400);
  }

  const parsed = projectLogUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      t(lang, "works.edit.validationFail"),
      422,
      parsed.error.flatten()
    );
  }

  const data = parsed.data;
  const patch: Record<string, unknown> = {};

  if (data.title !== undefined) patch.title = data.title.trim() || null;
  if (data.bodyText !== undefined) {
    patch.bodyText = data.bodyText.trim();
    patch.excerpt =
      toPlainCardText(data.bodyText).slice(0, EXCERPT_MAX) || null;
  }
  if (data.coverImage !== undefined) patch.coverImage = data.coverImage;
  if (data.images !== undefined) patch.images = data.images;
  if (data.bvId !== undefined) patch.bvId = data.bvId;
  if (data.linkUrl !== undefined) patch.linkUrl = data.linkUrl;
  if (data.linkLabel !== undefined) patch.linkLabel = data.linkLabel;
  if (data.isPinned !== undefined) patch.isPinned = data.isPinned;

  // ── 发布状态：草稿 ↔ 已发布 ──
  // publishedAt 只在这里被写入：首次发布时打当前时间，撤回时清空。
  // 编辑已发布的日志不刷新它，否则改个错别字就会重新冒泡。
  const wasPublished = !!log.publishedAt;
  const nextPublishedAt =
    data.isDraft === true ? null : data.isDraft === false ? log.publishedAt ?? new Date() : log.publishedAt;

  const willPublish = !wasPublished && !!nextPublishedAt;
  const willUnpublish = wasPublished && !nextPublishedAt;

  // 发布态必须有正文，草稿可以空着
  const nextBody = (data.bodyText ?? log.bodyText).trim();
  if (nextPublishedAt && !nextBody) {
    return apiError(t(lang, "works.log.errEmpty"), 422);
  }

  if (data.isDraft !== undefined) patch.publishedAt = nextPublishedAt;

  const updated = await prisma.$transaction(async (tx) => {
    if (data.isPinned) {
      await tx.projectLog.updateMany({
        where: { projectId: project.id, isPinned: true, id: { not: log.id } },
        data: { isPinned: false },
      });
    }
    const row = await tx.projectLog.update({ where: { id: log.id }, data: patch });

    // 首次发布 → 冒泡；撤回 → 把排序键退回真实水平
    if (willPublish) {
      const projectRow = await tx.project.findUnique({
        where: { id: project.id },
        select: { shelvedAt: true },
      });
      if (!projectRow?.shelvedAt && nextPublishedAt) {
        await tx.project.update({ where: { id: project.id }, data: { bumpAt: nextPublishedAt } });
      }
    } else if (willUnpublish) {
      await recomputeBumpAt(tx, project.id);
    }

    return row;
  });

  const { ipAddress, userAgent } = extractRequestInfo(request);
  await createAuditLog({
    action: "UPDATE",
    userId: session.user.id,
    targetType: "ProjectLog",
    targetId: log.id,
    metadata: { projectId: project.id, fields: Object.keys(patch) },
    ipAddress,
    userAgent,
    statusCode: 200,
  });

  await invalidateCache(`project:detail:${project.slug}`);
  await invalidateCache("api:project:");
  revalidatePath(`/works/${project.slug}`);
  revalidatePath("/works");
  revalidatePath("/updates");
  revalidatePath(`/log/${log.id}`);

  return apiResponse(updated);
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const lang = await getLang();
  const { id, logId } = await params;
  const session = await auth();
  if (!session?.user) return apiError(t(lang, "profile.edit.loginFirst"), 401);

  const { project, log } = await loadLog(id, logId);
  if (!project) return apiError(t(lang, "works.edit.notFound"), 404);
  if (!log) return apiError(t(lang, "works.log.notFound"), 404);

  const allowed =
    log.authorId === session.user.id ||
    isAdmin(session.user.role as any) ||
    canEditProject(session.user.role as any, session.user.id, project.submitterId);
  if (!allowed) return apiError(t(lang, "works.edit.forbidden"), 403);

  // 日志用到的图可能和作品封面/截图是同一张，别把还在用的删了
  const stillUsed = new Set(
    [project.coverImage, ...project.images.map((i) => i.url)].filter(
      (u): u is string => !!u
    )
  );
  const orphanCandidates = [log.coverImage, ...log.images].filter(
    (u): u is string => !!u && !stillUsed.has(u)
  );

  await prisma.$transaction(async (tx) => {
    await tx.projectLog.delete({ where: { id: log.id } });
    await recomputeBumpAt(tx, project.id);
  });

  const { ipAddress, userAgent } = extractRequestInfo(request);
  await createAuditLog({
    action: "DELETE",
    userId: session.user.id,
    targetType: "ProjectLog",
    targetId: log.id,
    metadata: { projectId: project.id },
    ipAddress,
    userAgent,
    statusCode: 200,
  });

  if (orphanCandidates.length > 0) {
    deleteManyFromR2(orphanCandidates).catch(() => {});
  }

  await invalidateCache(`project:detail:${project.slug}`);
  await invalidateCache("api:project:");
  revalidatePath(`/works/${project.slug}`);
  revalidatePath("/works");
  revalidatePath("/updates");
  revalidatePath(`/log/${log.id}`);

  return apiResponse({ deleted: true });
}
