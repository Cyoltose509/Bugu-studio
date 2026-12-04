/**
 * 单个作品详情 API
 * GET    /api/projects/[id] - 获取作品详情
 * PATCH  /api/projects/[id] - 更新作品（提交者/Admin）
 * DELETE /api/projects/[id] - 删除作品（Admin）
 */

import {NextRequest} from "next/server";
import {revalidatePath} from "next/cache";
import {auth} from "@/lib/auth/auth";
import {prisma} from "@/lib/db/prisma";
import {projectUpdateSchema, reviewSchema} from "@/lib/validations";
import {canEditProject, isAdmin} from "@/lib/auth/rbac";
import {createAuditLog, extractRequestInfo} from "@/lib/utils/audit";
import {apiResponse, apiError, generateSlug} from "@/lib/utils";
import {invalidateCache} from "@/lib/db/cache";
import {notifyNewProject, notifyProjectPublished, notifyProjectEdit, notifyProjectReviewResult, notifyMentions} from "@/lib/services/notification";
import {cachedQuery} from "@/lib/db/cache";
import {ProjectStatus, ProjectType} from "@prisma/client";
import { deleteFromR2, deleteManyFromR2 } from "@/lib/utils/upload";
import { withoutCourseMediaReferences } from "@/lib/activities/course-media";
import { courseActivityIdsForProject, invalidateCourseActivities } from "@/lib/activities/course-showcase-cache";
import { getLang } from "@/lib/i18n/getLang";
import { t } from "@/lib/i18n/dict";

type RouteParams = { params: Promise<{ id: string }> };

// GET /api/projects/[id]
export async function GET(request: NextRequest, {params}: RouteParams) {
    const lang = await getLang();
    const {id} = await params;
    const session = await auth();

    const isAdminUser = isAdmin(session?.user?.role as any);

    const project = await cachedQuery(`api:project:${id}`, () =>
        prisma.project.findFirst({
            where: {
                OR: [{id}, {slug: id}],
                // 非管理员只能看已发布的
                ...(!isAdminUser && {status: ProjectStatus.PUBLISHED}),
            },
            include: {
                images: {orderBy: {sortOrder: "asc"}},
                tags: {include: {tag: true}},
                members: {
                    orderBy: {sortOrder: "asc"},
                    include: {
                        member: {
                            select: {
                                id: true,
                                displayName: true,
                                avatar: true,
                                grade: true,
                                userId: true,
                            },
                        },
                    },
                },
                submitter: {select: {id: true, name: true}},
                reviews: {
                    orderBy: {createdAt: "desc"},
                    take: 1,
                    include: {reviewer: {select: {name: true}}},
                },
            },
        }), 60);

    if (!project) return apiError(t(lang, "works.edit.notFound"), 404);

    return apiResponse(project);
}

// PATCH /api/projects/[id]
export async function PATCH(request: NextRequest, {params}: RouteParams) {
    const lang = await getLang();
    const {id} = await params;
    const session = await auth();
    if (!session?.user) return apiError(t(lang, "profile.edit.loginFirst"), 401);

    const project = await prisma.project.findUnique({
      where: {id},
      include: { images: { select: { url: true } } }
    });
    if (!project) return apiError(t(lang, "works.edit.notFound"), 404);

    if (
        !canEditProject(
            session.user.role as any,
            session.user.id,
            project.submitterId
        )
    ) {
        return apiError(t(lang, "works.edit.forbidden"), 403);
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return apiError(t(lang, "submit.bodyError"), 400);
    }

    // 检查是否是审核操作（管理员专用）
    const reviewParsed = reviewSchema.safeParse(body);
    if (reviewParsed.success && isAdmin(session.user.role as any)) {
        const {approved, note} = reviewParsed.data;
        const updated = await prisma.$transaction([
            prisma.project.update({
                where: {id},
                data: {
                    status: approved ? ProjectStatus.PUBLISHED : ProjectStatus.REJECTED,
                    publishedAt: approved ? new Date() : null,
                    reviewNote: note,
                },
            }),
            prisma.review.create({
                data: {
                    projectId: id,
                    reviewerId: session.user.id,
                    approved,
                    note,
                },
            }),
        ]);

        // ── 通知提交者审核结果 ──
        const projectForNotif = await prisma.project.findUnique({
            where: {id},
            select: {title: true, submitterId: true},
        });
        if (projectForNotif) {
            await notifyProjectReviewResult({
                projectId: id,
                projectTitle: projectForNotif.title,
                submitterId: projectForNotif.submitterId,
                approved,
                note,
                reviewerId: session.user.id,
            });

            // ── 通过时只通知关注上新的成员，不再给管理员发"待审核" ──
            if (approved) {
                const submitter = await prisma.user.findUnique({
                    where: {id: projectForNotif.submitterId},
                    select: {name: true},
                });
                await notifyProjectPublished(id, projectForNotif.title, submitter?.name || "未知用户", {
                    excludeUserIds: [projectForNotif.submitterId, session.user.id],
                });
            }
        }

        const {ipAddress, userAgent} = extractRequestInfo(request);
        await createAuditLog({
            action: approved ? "PROJECT_APPROVE" : "PROJECT_REJECT",
            userId: session.user.id,
            targetType: "Project",
            targetId: id,
            ipAddress,
            userAgent,
            statusCode: 200,
        });

        // ── 清除缓存 & 触发页面刷新 ──
        const affectedMembers = await prisma.projectMember.findMany({
            where: {projectId: id},
            select: {memberId: true},
        });
        await Promise.all([
            invalidateCache("members:all"),
            invalidateCache("api:projects:"),
            invalidateCache("api:project:"),
            invalidateCache("works:sidebar:tags"),
            invalidateCache("works:count:"),
            invalidateCache("admin:projects:"),
            invalidateCache("admin:projectCount"),
            invalidateCache(`project:detail:${project.slug}`),
            ...affectedMembers.map(m => invalidateCache(`member:detail:${m.memberId}`)),
        ]);
        revalidatePath("/members");
        revalidatePath("/works");
        revalidatePath(`/works/${project.slug}`);
        revalidatePath("/admin/projects");

        return apiResponse(updated[0]);
    }

    // 普通更新
    const parsed = projectUpdateSchema.safeParse(body);
    if (!parsed.success) {
        return apiError(t(lang, "works.edit.validationFail"), 422, parsed.error.flatten());
    }

    // ── REJECTED 项目被提交者编辑 → 自动改为 PENDING（重新提交） ──
    const isResubmit = project.status === ProjectStatus.REJECTED
        && project.submitterId === session.user.id
        && !isAdmin(session.user.role as any); // 管理员编辑时不触发

    // ── PUBLISHED 项目被提交者编辑 → 自动改为 PENDING（回到待审核） ──
    const isReEdit = project.status === ProjectStatus.PUBLISHED
        && project.submitterId === session.user.id
        && !isAdmin(session.user.role as any); // 管理员编辑时不触发

    const {tagIds, memberRoles, links, customTags, images, shelved, shelvedReason, ...projectData} = parsed.data;

    // 解析 userId → memberId（如果是社团成员则关联 memberId，否则保留 userId）
    if (parsed.data.memberRoles) {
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
    }

    // 处理自定义标签：upsert 新标签并合并到 tagIds
    let finalTagIds = tagIds;
    if (customTags !== undefined) {
        const customTagIds: string[] = [];
        for (const name of customTags) {
            try {
                const tagSlug = generateSlug(name + "-" + Math.random().toString(36).slice(2, 8));
                const tag = await prisma.tag.upsert({
                    where: {name},
                    update: {},
                    create: {name, slug: tagSlug, color: "#88C232"},
                    select: {id: true},
                });
                customTagIds.push(tag.id);
            } catch (e: any) {
                return apiError(t(lang, "form.customTagFail", { name, msg: e.message || "未知错误" }), 422);
            }
        }
        // 合并已有标签和自定义标签（去重）
        finalTagIds = [...(tagIds || []), ...customTagIds.filter((id) => !(tagIds || []).includes(id))];
    }

    const updated = await prisma.project.update({
        where: {id},
        data: {
            ...projectData,
            // 已鸽 → 打上时间戳（已有则保留原值）；取消勾选 = 重启，清空标记并顶回最新更新流
            ...(shelved !== undefined && {
                shelvedAt: shelved ? (project.shelvedAt ?? new Date()) : null,
                shelvedReason: shelved ? (shelvedReason ?? project.shelvedReason ?? null) : null,
                ...(shelved ? {} : {bumpAt: new Date()}),
            }),
            ...((isResubmit || isReEdit) && {status: ProjectStatus.PENDING}),
            ...(finalTagIds !== undefined && {
                tags: {
                    deleteMany: {},
                    create: finalTagIds.map((tagId) => ({tagId})),
                },
            }),
            ...(memberRoles !== undefined && {
                members: {
                    deleteMany: {},
                    create: memberRoles.map(({memberId, externalName, roles, userId}, idx) => ({
                        memberId: memberId || null,
                        userId: userId || null,
                        externalName: (memberId || userId) ? null : (externalName || null),
                        roles,
                        sortOrder: idx,
                    })),
                },
            }),
            ...(links !== undefined && {
                links: {
                    deleteMany: {},
                    create: links.map((l, i) => ({
                        label: l.label,
                        url: l.url,
                        sortOrder: i,
                    })),
                },
            }),
            ...(images !== undefined && {
                images: {
                    deleteMany: {},
                    create: images.map((img, i) => ({
                        url: img.url,
                        altText: img.altText,
                        sortOrder: i,
                    })),
                },
            }),
        },
    });

    const {ipAddress, userAgent} = extractRequestInfo(request);
    await createAuditLog({
        action: "PROJECT_UPDATE",
        userId: session.user.id,
        targetType: "Project",
        targetId: id,
        ipAddress,
        userAgent,
        statusCode: 200,
    });

    // ── 阶段变更自动落一条 STAGE 日志 ──
    // 手填阶段容易和作品真实状态对不上（改了作品却忘了发日志，或发了日志没改作品），
    // 所以阶段日志只由这里生成。作者要补充说明，编辑那一条即可。
    const nextType = (projectData as { type?: string }).type;
    if (
        nextType &&
        nextType !== project.type &&
        updated.status === ProjectStatus.PUBLISHED
    ) {
        try {
            const now = new Date();
            await prisma.projectLog.create({
                data: {
                    projectId: id,
                    authorId: session.user.id,
                    kind: "STAGE",
                    bodyText: "",
                    stageFrom: project.type,
                    stageTo: nextType as ProjectType,
                    publishedAt: now,
                },
            });
            if (!updated.shelvedAt) {
                await prisma.project.update({ where: { id }, data: { bumpAt: now } });
            }
        } catch (e) {
            // 日志是附带产物，失败了不能把作品编辑一起回滚
            console.error("[ProjectPATCH] auto STAGE log failed:", e);
        }
    }

    // ── 重新提交时通知管理员 ──
    if (isResubmit) {
        await notifyNewProject({
            projectId: id,
            projectTitle: project.title,
            submitterId: project.submitterId,
            submitterName: session.user.name || "未知用户",
            actorId: session.user.id,
            actorName: session.user.name || "未知用户",
        });
    }

    // ── 已发布作品编辑后通知提交者和管理员 ──
    if (isReEdit) {
        await notifyProjectEdit({
            projectId: id,
            projectTitle: updated.title,
            submitterId: project.submitterId,
            submitterName: session.user.name || "未知用户",
            actorId: session.user.id,
            actorName: session.user.name || "未知用户",
        });
    }

    // ── @mention 通知 ──
    if (projectData.description) {
        await notifyMentions(projectData.description, session.user.name || "未知用户", session.user.id, {
            type: "Project",
            id: updated.slug, // 使用 slug 方便前端跳转
            title: updated.title,
        });
    }

    // ── 清除缓存（使用更新后的 slug，防止修改 slug 后缓存未命中）──
    await Promise.all([
        invalidateCache("members:all"),
        invalidateCache("api:projects:"),
        invalidateCache("api:project:"),
        invalidateCache("works:sidebar:tags"),
        invalidateCache("works:count:"),
        invalidateCache("admin:projects:"),
        invalidateCache("admin:projectCount"),
        invalidateCache(`project:detail:${updated.slug}`),
    ]);
    revalidatePath("/members");
    revalidatePath("/works");
    revalidatePath(`/works/${updated.slug}`);
    revalidatePath("/updates");
    revalidatePath("/admin/projects");
    await invalidateCourseActivities(await courseActivityIdsForProject(id));

    // ── 清理 R2 旧文件（best-effort）──
    // 只删「真正被替换掉」的文件；保留下来的 URL 绝不能删，否则库里还有记录、CDN 已 404
    const oldCover = project.coverImage;
    const newCover = projectData.coverImage;
    if (oldCover && newCover !== undefined && oldCover !== newCover) {
      const disposable = await withoutCourseMediaReferences([oldCover]);
      if (disposable.length) deleteFromR2(oldCover).catch(() => {});
    }
    if (images !== undefined && project.images.length > 0) {
      const keep = new Set(
        (images as { url?: string }[])
          .map((img) => img?.url)
          .filter((u): u is string => !!u),
      );
      const removedUrls = project.images
        .map((img) => img.url)
        .filter((url): url is string => !!url && !keep.has(url));
      if (removedUrls.length > 0) {
        const disposable = await withoutCourseMediaReferences(removedUrls);
        if (disposable.length) deleteManyFromR2(disposable).catch(() => {});
      }
    }

    return apiResponse(updated);
}

// DELETE /api/projects/[id]
export async function DELETE(request: NextRequest, {params}: RouteParams) {
    const lang = await getLang();
    const {id} = await params;
    const session = await auth();
    if (!session?.user) return apiError(t(lang, "profile.edit.loginFirst"), 401);
    if (!isAdmin(session.user.role as any)) return apiError(t(lang, "works.edit.forbidden"), 403);

    const project = await prisma.project.findUnique({
      where: {id},
      include: { images: { select: { url: true } } }
    });
    if (!project) return apiError(t(lang, "works.edit.notFound"), 404);

    // ── 收集要清理的 R2 文件 ──
    const filesToCleanup: (string | null)[] = [project.coverImage];
    project.images.forEach((img) => filesToCleanup.push(img.url));
    const courseActivityIds = await courseActivityIdsForProject(id);

    await prisma.project.delete({where: {id}});

    const {ipAddress, userAgent} = extractRequestInfo(request);
    await createAuditLog({
        action: "PROJECT_DELETE",
        userId: session.user.id,
        targetType: "Project",
        targetId: id,
        metadata: {title: project.title},
        ipAddress,
        userAgent,
        statusCode: 200,
    });

    // ── 清除缓存 ──
    await Promise.all([
        invalidateCache("members:all"),
        invalidateCache("api:projects:"),
        invalidateCache("api:project:"),
        invalidateCache("works:sidebar:tags"),
        invalidateCache("works:count:"),
        invalidateCache("admin:projects:"),
        invalidateCache("admin:projectCount"),
        invalidateCache(`project:detail:${project.slug}`),
    ]);
    revalidatePath("/members");
    revalidatePath("/works");
    revalidatePath(`/works/${project.slug}`);
    revalidatePath("/admin/projects");
    await invalidateCourseActivities(courseActivityIds);

    // ── 清理 R2 文件（best-effort，不阻塞响应）──
    const disposable = await withoutCourseMediaReferences(filesToCleanup);
    if (disposable.length) deleteManyFromR2(disposable).catch(() => {});

    return apiResponse({deleted: true});
}
