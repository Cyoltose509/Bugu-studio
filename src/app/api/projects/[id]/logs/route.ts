/**
 * 作品更新日志
 * GET  /api/projects/[id]/logs - 日志列表（公开作品所有人可见；未发布仅作者与管理员）
 * POST /api/projects/[id]/logs - 发一条日志（提交者/管理员）
 *
 * 设计约定：
 * - 发布（publishedAt 有值）的日志都会把作品顶到列表最前（bumpAt = now），没有「大更新」门槛。
 * - 唯一例外是已鸽作品（shelvedAt 有值）：停更了就别再冒泡。
 * - 草稿（publishedAt = null）只有能编辑作品的人看得到，不冒泡、不进 /updates 与 RSS。
 */

import { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth/auth";
import { prisma } from "@/lib/db/prisma";
import { canEditProject, isAdmin } from "@/lib/auth/rbac";
import { projectLogCreateSchema } from "@/lib/validations";
import { apiResponse, apiError } from "@/lib/utils";
import { invalidateCache } from "@/lib/db/cache";
import { createAuditLog, extractRequestInfo } from "@/lib/utils/audit";
import { toPlainCardText } from "@/lib/rich-content";
import { ProjectStatus } from "@prisma/client";
import { getLang } from "@/lib/i18n/getLang";
import { t } from "@/lib/i18n/dict";

type RouteParams = { params: Promise<{ id: string }> };

const EXCERPT_MAX = 140;

export async function GET(request: NextRequest, { params }: RouteParams) {
  const lang = await getLang();
  const { id } = await params;
  const session = await auth();

  const project = await prisma.project.findFirst({
    where: { OR: [{ id }, { slug: id }] },
    select: { id: true, status: true, submitterId: true },
  });
  if (!project) return apiError(t(lang, "works.edit.notFound"), 404);

  const canReadUnpublished =
    !!session?.user &&
    (isAdmin(session.user.role as any) ||
      canEditProject(session.user.role as any, session.user.id, project.submitterId));

  if (project.status !== ProjectStatus.PUBLISHED && !canReadUnpublished) {
    return apiError(t(lang, "works.edit.notFound"), 404);
  }

  const logs = await prisma.projectLog.findMany({
    // 读者只看得到已发布的；能编辑作品的人额外看到草稿
    where: { projectId: project.id, ...(canReadUnpublished ? {} : { publishedAt: { not: null } }) },
    orderBy: [{ isPinned: "desc" }, { publishedAt: "desc" }, { createdAt: "desc" }],
    take: 100,
    include: { author: { select: { id: true, name: true, image: true } } },
  });

  return apiResponse({ projectId: project.id, logs });
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  const lang = await getLang();
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return apiError(t(lang, "profile.edit.loginFirst"), 401);

  const project = await prisma.project.findFirst({
    where: { OR: [{ id }, { slug: id }] },
    select: {
      id: true,
      slug: true,
      title: true,
      status: true,
      submitterId: true,
      shelvedAt: true,
    },
  });
  if (!project) return apiError(t(lang, "works.edit.notFound"), 404);

  if (
    !canEditProject(session.user.role as any, session.user.id, project.submitterId)
  ) {
    return apiError(t(lang, "works.edit.forbidden"), 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(t(lang, "submit.bodyError"), 400);
  }

  const parsed = projectLogCreateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      t(lang, "works.edit.validationFail"),
      422,
      parsed.error.flatten()
    );
  }

  const data = parsed.data;
  const bodyText = data.bodyText.trim();
  const excerpt = toPlainCardText(bodyText).slice(0, EXCERPT_MAX) || null;

  const now = new Date();
  const isDraft = data.isDraft;
  const log = await prisma.$transaction(async (tx) => {
    // 单条置顶：新置顶顶掉旧的，避免两条并列
    if (data.isPinned) {
      await tx.projectLog.updateMany({
        where: { projectId: project.id, isPinned: true },
        data: { isPinned: false },
      });
    }

    const created = await tx.projectLog.create({
      data: {
        projectId: project.id,
        authorId: session.user.id,
        kind: data.kind,
        title: data.title?.trim() || null,
        bodyText,
        excerpt,
        coverImage: data.coverImage ?? null,
        images: data.images,
        bvId: data.bvId ?? null,
        linkUrl: data.linkUrl ?? null,
        linkLabel: data.linkLabel ?? null,
        stageFrom: data.kind === "STAGE" ? data.stageFrom ?? null : null,
        stageTo: data.kind === "STAGE" ? data.stageTo ?? null : null,
        isPinned: data.isPinned,
        publishedAt: isDraft ? null : now,
        createdAt: now,
      },
    });

    // 草稿不算更新，不冒泡；已鸽作品也不再冒泡
    if (!isDraft && !project.shelvedAt) {
      await tx.project.update({
        where: { id: project.id },
        data: { bumpAt: now },
      });
    }

    return created;
  });

  const { ipAddress, userAgent } = extractRequestInfo(request);
  await createAuditLog({
    action: "CREATE",
    userId: session.user.id,
    targetType: "ProjectLog",
    targetId: log.id,
    metadata: { projectId: project.id, kind: data.kind },
    ipAddress,
    userAgent,
    statusCode: 201,
  });

  await Promise.all([
    invalidateCache(`project:detail:${project.slug}`),
    invalidateCache("api:project:"),
    invalidateCache("api:projects:"),
    invalidateCache("members:all"),
  ]);
  revalidatePath(`/works/${project.slug}`);
  revalidatePath("/works");
  revalidatePath("/updates");

  return apiResponse(log, 201);
}
