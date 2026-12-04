/**
 * POST /api/projects/submit — 提交新作品 (JSON)
 * 替代 Server Action，供统一的 ProjectForm 组件使用
 */

import { NextRequest } from "next/server";
import { auth } from "@/lib/auth/auth";
import { prisma } from "@/lib/db/prisma";
import { isMemberOrAbove } from "@/lib/auth/rbac";
import { projectCreateSchema } from "@/lib/validations";
import { apiResponse, apiError, generateSlug } from "@/lib/utils";
import { revalidatePath } from "next/cache";
import { invalidateCache } from "@/lib/db/cache";
import { checkRateLimit, getClientIp } from "@/lib/utils/rate-limit";
import { withAuditContext } from "@/lib/db/audit-context";
import { notifyNewProject } from "@/lib/services/notification";
import { ProjectStatus } from "@prisma/client";
import { getLang } from "@/lib/i18n/getLang";
import { t } from "@/lib/i18n/dict";

export const POST = withAuditContext(async function (request: NextRequest) {
  const lang = await getLang();

  // 速率限制：每用户每小时 5 次提交
  const ip = getClientIp(request);
  const rl = checkRateLimit(ip, { windowSeconds: 3600, maxRequests: 5, prefix: "submit" });
  if (!rl.allowed) {
    return apiError(t(lang, "submit.rateLimited"), 429);
  }

  const session = await auth();
  if (!session?.user) return apiError(t(lang, "profile.edit.loginFirst"), 401);
  // 双重校验：role 为 MEMBER 及以上，或有关联的 ClubMember 记录
  if (!isMemberOrAbove(session.user.role as any)) {
    const hasClubMember = await prisma.clubMember.findUnique({ where: { userId: session.user.id }, select: { id: true } });
    if (!hasClubMember) {
      return apiError(t(lang, "submit.onlyMember"), 403);
    }
  }

  const body = await request.json().catch(() => null);
  if (!body) return apiError(t(lang, "submit.bodyError"), 400);

  const { title, subtitle, description, type, developYear, coverImage, tagIds, customTags, links, members, memberRoles, images, aiUsages, platforms, shelved, shelvedReason } = body;

  const data = {
    title: title || "",
    subtitle: subtitle || undefined,
    description: description || "",
    type: type || "",
    developYear: developYear || new Date().getFullYear(),
    coverImage: coverImage || undefined,
    links: (links || []).filter((l: any) => l.label && l.url),
    tagIds: (tagIds || []),
    customTags: (customTags || []).filter(Boolean),
    memberRoles: (memberRoles || members || []).filter((m: any) => m.memberId || m.userId || m.externalName).slice(0, 50),
    images: (images || []).slice(0, 3),
    aiUsages: (aiUsages || []).filter(Boolean),
    platforms: (platforms || []).filter(Boolean),
    shelved: typeof shelved === "boolean" ? shelved : undefined,
    shelvedReason: shelvedReason || undefined,
  };

  // Zod 校验
  const parsed = projectCreateSchema.safeParse(data);
  if (!parsed.success) {
    const msg = parsed.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join("; ");
    return apiError(msg, 422);
  }

  // 解析 userId → memberId（如果是社团成员则关联 memberId，否则保留 userId）
  const rolesWithUserId = parsed.data.memberRoles.filter((r: any) => r.userId && !r.memberId);
  if (rolesWithUserId.length > 0) {
    const userIds = [...new Set(rolesWithUserId.map((r: any) => r.userId as string))];
    const members = await prisma.clubMember.findMany({
      where: { userId: { in: userIds } },
      select: { id: true, userId: true },
    });
    const userToMember = new Map<string, string>(members.map((m: any) => [m.userId, m.id]));
    for (const r of parsed.data.memberRoles) {
      if (r.userId && !r.memberId) {
        const mid = userToMember.get(r.userId as string);
        if (mid) r.memberId = mid;
        // 找不到 ClubMember 说明是普通注册用户，保留 userId 直接关联
      }
    }
  }

  // 成员校验
  const memberIds = parsed.data.memberRoles
    .filter((m) => m.memberId)
    .map((m) => m.memberId as string);
  if (memberIds.length > 0) {
    const existingMembers = await prisma.clubMember.findMany({
      where: { id: { in: memberIds } },
      select: { id: true },
    });
    const existingIds = new Set(existingMembers.map((m) => m.id));
    const invalid = memberIds.filter((id) => !existingIds.has(id));
    if (invalid.length > 0) return apiError(t(lang, "submit.memberNotFound", { ids: invalid.join(", ") }), 400);
  }

  // 标签校验
  if (tagIds?.length > 0) {
    const existingTags = await prisma.tag.findMany({
      where: { id: { in: tagIds } },
      select: { id: true },
    });
    const existingTagIds = new Set(existingTags.map((t) => t.id));
    const invalid = tagIds.filter((id: string) => !existingTagIds.has(id));
    if (invalid.length > 0) return apiError(t(lang, "submit.tagNotFound", { ids: invalid.join(", ") }), 400);
  }

  // 生成 slug
  let slug = generateSlug(parsed.data.title);
  const existing = await prisma.project.findUnique({ where: { slug } });
  if (existing) slug = `${slug}-${Date.now()}`;

  // 自定义标签
  const customTagRecords: { id: string }[] = [];
  for (const name of parsed.data.customTags) {
    try {
      const tagSlug = generateSlug(name + "-" + Math.random().toString(36).slice(2, 8));
      const tag = await prisma.tag.upsert({
        where: { name },
        update: {},
        create: { name, slug: tagSlug, color: "#88C232" },
        select: { id: true },
      });
      customTagRecords.push(tag);
    } catch (e: any) {
      return apiError(t(lang, "form.customTagFail", { name, msg: e.message || "未知错误" }), 422);
    }
  }

  const allTagIds = [...(tagIds || []), ...customTagRecords.map((t) => t.id)];

  // 不再强制添加提交者本人——前端已默认填入，若用户主动删除则说明是代投
  const finalMemberRoles = [...parsed.data.memberRoles];

  // 管理员提交直接发布，成员提交需审核
  const isAdminUser = session.user.role === "ADMIN";
  const projectStatus = isAdminUser ? ProjectStatus.PUBLISHED : ProjectStatus.PENDING;
  const now = new Date();
  const publishedAt = isAdminUser ? now : null;

  // 写入
  const created = await prisma.project.create({
    data: {
      title: parsed.data.title,
      subtitle: parsed.data.subtitle || null,
      description: parsed.data.description,
      slug,
      type: parsed.data.type as any,
      developYear: parsed.data.developYear,
      coverImage: parsed.data.coverImage || null,
      aiUsages: parsed.data.aiUsages,
      platforms: parsed.data.platforms,
      status: projectStatus,
      publishedAt,
      shelvedAt: parsed.data.shelved ? now : null,
      shelvedReason: parsed.data.shelved ? (parsed.data.shelvedReason || null) : null,
      bumpAt: publishedAt ?? now,
      submitterId: session.user.id,
      submittedAt: now,
      links: {
        create: parsed.data.links.map((l, i) => ({
          label: l.label,
          url: l.url,
          sortOrder: i,
        })),
      },
      tags: { create: allTagIds.map((tagId) => ({ tagId })) },
      members: {
        create: finalMemberRoles.map((m) => ({
          memberId: m.memberId || null,
          userId: m.userId || null,
          externalName: (m.memberId || m.userId) ? null : (m.externalName || null),
          roles: m.roles,
        })),
      },
      images: parsed.data.images?.length
        ? { create: parsed.data.images.map((img: any, i: number) => ({ url: img.url, altText: img.altText, sortOrder: i })) }
        : undefined,
    },
  });

  // ── 成员提交后通知管理员审核 ──
  // 必须 await：Vercel 在响应返回后立刻冻结函数实例，浮空的 Promise 会被直接丢弃，
  // 表现为作品进了待审核队列但管理员收不到任何通知（2026-11 布谷/别花 就是这么丢的）。
  // notifyNewProject 内部已 try/catch，不会因通知失败中断提交。
  if (projectStatus === ProjectStatus.PENDING) {
    await notifyNewProject({
      projectId: created.id,
      projectTitle: parsed.data.title,
      submitterId: session.user.id,
      submitterName: session.user.name || "未知用户",
      actorId: session.user.id,
      actorName: session.user.name || "未知用户",
    });
  }

  await Promise.all([
    invalidateCache("members:all"),
    invalidateCache("api:projects:"),
    invalidateCache("works:sidebar:tags"),
    invalidateCache("works:count:"),
    invalidateCache("admin:projects:"),
    invalidateCache("admin:projectCount"),
    ...finalMemberRoles.filter(m => m.memberId).map(m => invalidateCache(`member:detail:${m.memberId}`)),
  ]);
  revalidatePath("/submit");
  revalidatePath("/works");
  revalidatePath("/members");

  // 回传状态：管理员直发时前端要显示「已发布」，不能再提示「等管理员审核」
  return apiResponse({ slug, status: projectStatus }, 201);
});
