import { NextRequest } from "next/server";
import { auth } from "@/lib/auth/auth";
import { prisma } from "@/lib/db/prisma";
import { cachedQuery, invalidateCache } from "@/lib/db/cache";
import { UserRole } from "@prisma/client";
import { apiResponse, apiError } from "@/lib/utils";
import { createNotification } from "@/lib/services/notification";
import { checkRateLimit, getClientIp } from "@/lib/utils/rate-limit";
import { withAuditContext } from "@/lib/db/audit-context";
import { getLang } from "@/lib/i18n/getLang";
import { t } from "@/lib/i18n/dict";

/** 递归收集某评论的所有子孙 ID */
async function collectAllChildIds(commentId: string): Promise<string[]> {
  const children = await prisma.comment.findMany({
    where: { parentId: commentId },
    select: { id: true },
  });
  const childIds = children.map((c) => c.id);
  const grandChildIds = await Promise.all(childIds.map((id) => collectAllChildIds(id)));
  return [...childIds, ...grandChildIds.flat()];
}

interface CommentUser {
  id: string;
  name: string | null;
  image: string | null;
}

interface CommentNode {
  id: string;
  content: string;
  createdAt: string;
  parentId: string | null;
  user: CommentUser;
  likeCount: number;
  hasLiked: boolean;
  replies: CommentNode[];
}

/** 扁平列表 → 树（回复按时间正序，顶层按时间倒序） */
function buildTree(flat: CommentNode[]): CommentNode[] {
  const map = new Map<string, CommentNode>();
  for (const c of flat) map.set(c.id, c);
  const roots: CommentNode[] = [];
  for (const c of flat) {
    const parent = c.parentId ? map.get(c.parentId) : undefined;
    if (parent) parent.replies.push(c);
    else roots.push(c);
  }
  return roots.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

// ── GET: 获取作品留言（任意深度嵌套 + 点赞信息）──
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await params;
  const { searchParams } = request.nextUrl;
  const limit = Math.min(parseInt(searchParams.get("limit") || "20"), 100);
  const session = await auth();
  const userId = session?.user?.id ?? "anon";

  // hasLiked 因人而异，缓存 key 带上用户 ID
  const comments = await cachedQuery(
    `comments:${projectId}:limit${limit}:u${userId}`,
    async () => {
      const flat = await prisma.comment.findMany({
        where: { projectId },
        orderBy: { createdAt: "asc" },
        take: 1000,
        select: {
          id: true,
          content: true,
          createdAt: true,
          parentId: true,
          user: { select: { id: true, name: true, image: true } },
        },
      });

      const ids = flat.map((c) => c.id);
      const [likeRows, myLikes] = await Promise.all([
        ids.length
          ? prisma.commentLike.groupBy({
              by: ["commentId"],
              where: { commentId: { in: ids } },
              _count: { _all: true },
            })
          : Promise.resolve([] as { commentId: string; _count: { _all: number } }[]),
        userId !== "anon" && ids.length
          ? prisma.commentLike.findMany({
              where: { commentId: { in: ids }, userId },
              select: { commentId: true },
            })
          : Promise.resolve([] as { commentId: string }[]),
      ]);

      const likeMap = new Map(likeRows.map((r) => [r.commentId, r._count._all]));
      const likedSet = new Set(myLikes.map((r) => r.commentId));

      const nodes: CommentNode[] = flat.map((c) => ({
        id: c.id,
        content: c.content,
        createdAt: c.createdAt.toISOString(),
        parentId: c.parentId,
        user: c.user,
        likeCount: likeMap.get(c.id) ?? 0,
        hasLiked: likedSet.has(c.id),
        replies: [],
      }));

      return buildTree(nodes).slice(0, limit);
    },
    30
  );

  return apiResponse(comments);
}

// ── POST: 创建留言/回复（USER+权限，300字限制）──
const _postComment = async (
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) => {
  const lang = await getLang();
  // 速率限制：每用户每分钟 10 条评论
  const ip = getClientIp(request);
  const rl = checkRateLimit(ip, { windowSeconds: 60, maxRequests: 10, prefix: "comment" });
  if (!rl.allowed) {
    return apiError(t(lang, "api.comments.rateLimited"), 429);
  }

  const session = await auth();
  if (!session?.user) return apiError(t(lang, "profile.pleaseLogin"), 401);
  if (session.user.role === UserRole.GUEST) return apiError(t(lang, "api.comments.noPermission"), 403);

  const { id: projectId } = await params;

  let body: { content?: string; parentId?: string };
  try { body = await request.json(); } catch { return apiError(t(lang, "api.comments.badRequest"), 400); }

  const content = body.content?.trim();
  if (!content) return apiError(t(lang, "api.comments.emptyContent"), 400);
  if (content.length > 300) return apiError(t(lang, "api.comments.tooLong", { n: content.length }), 400);

  // 验证项目存在
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, title: true, slug: true, submitterId: true },
  });
  if (!project) return apiError(t(lang, "api.comments.projectNotFound"), 404);

  // 如果是回复，验证父留言存在且属于同一项目
  if (body.parentId) {
    const parent = await prisma.comment.findUnique({
      where: { id: body.parentId },
      select: { id: true, projectId: true, userId: true },
    });
    if (!parent || parent.projectId !== projectId) {
      return apiError(t(lang, "api.comments.parentNotFound"), 404);
    }
  }

  const comment = await prisma.comment.create({
    data: {
      content,
      projectId,
      userId: session.user.id,
      parentId: body.parentId || null,
    },
    include: {
      user: { select: { id: true, name: true, image: true } },
    },
  });

  // ── 通知：回复他人时通知父留言作者 ──
  if (body.parentId) {
    const parentComment = await prisma.comment.findUnique({
      where: { id: body.parentId },
      select: { userId: true, content: true },
    });
    if (parentComment && parentComment.userId !== session.user.id) {
      await createNotification({
        userId: parentComment.userId,
        type: "COMMENT_REPLY",
        title: t(lang, "api.comments.notifReplyTitle"),
        content: t(lang, "api.comments.notifReplyBody", { name: session.user.name || t(lang, "api.comments.userFallback"), title: project.title }),
        relatedId: comment.id,
        relatedType: "Comment",
      });
    }
  }

  // ── 通知：顶层留言通知项目提交者 ──
  if (!body.parentId && project.submitterId !== session.user.id) {
    await createNotification({
      userId: project.submitterId,
      type: "COMMENT_REPLY",
      title: t(lang, "api.comments.notifCommentTitle"),
      content: t(lang, "api.comments.notifCommentBody", { name: session.user.name || t(lang, "api.comments.userFallback"), title: project.title }),
      relatedId: comment.id,
      relatedType: "Comment",
    });
  }

  // ── 清除评论缓存，确保下次 GET 返回新数据 ──
  await invalidateCache(`comments:${projectId}:`);

  return apiResponse({
    id: comment.id,
    content: comment.content,
    createdAt: comment.createdAt,
    user: { id: comment.user.id, name: comment.user.name, image: comment.user.image },
    likeCount: 0,
    hasLiked: false,
    replyCount: 0,
    replies: [],
  }, 201);
}

export const POST = withAuditContext(_postComment);

// ── PATCH: 点赞/取消点赞、编辑或删除留言 ──
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const lang = await getLang();
  const session = await auth();
  if (!session?.user) return apiError(t(lang, "profile.pleaseLogin"), 401);

  const { id: projectId } = await params;

  let body: { commentId?: string; action?: string; content?: string };
  try { body = await request.json(); } catch { return apiError(t(lang, "api.comments.badRequest"), 400); }

  if (!body.commentId) return apiError(t(lang, "api.comments.missingId"), 400);

  const comment = await prisma.comment.findUnique({
    where: { id: body.commentId },
    select: { id: true, userId: true, projectId: true },
  });
  if (!comment || comment.projectId !== projectId) return apiError(t(lang, "api.comments.notFound"), 404);

  // ── 点赞/取消点赞（无需是留言作者）──
  if (body.action === "like") {
    const ip = getClientIp(request);
    const rl = checkRateLimit(ip, { windowSeconds: 1, maxRequests: 3, prefix: "commentlike" });
    if (!rl.allowed) return apiError(t(lang, "api.comments.rateLimitedLike"), 429);
    if (session.user.role === UserRole.GUEST) return apiError(t(lang, "api.comments.noPermission"), 403);

    const userId = session.user.id;
    const deleted = await prisma.commentLike.deleteMany({
      where: { commentId: comment.id, userId },
    });

    let liked: boolean;
    if (deleted.count > 0) {
      liked = false;
    } else {
      await prisma.commentLike.create({ data: { commentId: comment.id, userId } });
      liked = true;
    }

    const likeCount = await prisma.commentLike.count({ where: { commentId: comment.id } });

    // 通知留言作者（fire-and-forget）
    if (liked && comment.userId !== userId) {
      try {
        await createNotification({
          userId: comment.userId,
          type: "COMMENT_LIKE",
          title: t(lang, "api.comments.notifLikeTitle"),
          content: t(lang, "api.comments.notifLikeBody", { name: session.user.name || t(lang, "api.comments.userFallback") }),
          relatedId: comment.id,
          relatedType: "Comment",
        });
      } catch {
        // 通知失败不影响主流程
      }
    }

    await invalidateCache(`comments:${projectId}:`);
    return apiResponse({ commentId: comment.id, liked, likeCount });
  }

  // 仅作者或管理员可编辑/删除
  const isAdmin = session.user.role === UserRole.ADMIN;
  if (comment.userId !== session.user.id && !isAdmin) {
    return apiError(t(lang, "api.comments.forbidden"), 403);
  }

  if (body.action === "delete") {
    // ── 递归收集所有子留言 ID（防止 onDelete: SetNull 导致子留言浮到顶层）──
    const allChildIds = await collectAllChildIds(body.commentId);
    const idsToDelete = [body.commentId, ...allChildIds];
    await prisma.comment.deleteMany({ where: { id: { in: idsToDelete } } });
    // 清除评论缓存，确保下次 GET 返回最新数据
    await invalidateCache(`comments:${projectId}:`);
    return apiResponse({ deleted: true, deletedCount: idsToDelete.length });
  }

  // 编辑
  const newContent = body.content?.trim();
  if (!newContent) return apiError(t(lang, "api.comments.emptyContent"), 400);
  if (newContent.length > 300) return apiError(t(lang, "api.comments.tooLong", { n: newContent.length }), 400);

  const updated = await prisma.comment.update({
    where: { id: body.commentId },
    data: { content: newContent },
  });

  // 清除评论缓存
  await invalidateCache(`comments:${projectId}:`);

  return apiResponse({ id: updated.id, content: updated.content, updatedAt: updated.updatedAt });
}
