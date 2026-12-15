"use server";

import { prisma } from "@/lib/db/prisma";
import { requireAdmin } from "@/lib/auth/adminGuard";
import { invalidateCache } from "@/lib/db/cache";
import { createNotification } from "@/lib/services/notification";
import { POSITION_LABEL } from "@/lib/position";
import { revalidatePath } from "next/cache";

export async function deleteMember(id: string) {
  await requireAdmin();
  await prisma.clubMember.delete({ where: { id } });
  await invalidateMemberCaches(id);
  revalidatePath("/admin/members");
  revalidatePath("/members");
}

export async function updateMemberDetails(id: string, formData: FormData) {
  await requireAdmin();

  const gradeRaw = formData.get("grade") as string;
  const grade = gradeRaw ? parseInt(gradeRaw, 10) : null;
  const joinYearRaw = formData.get("joinYear") as string;
  const joinYear = joinYearRaw ? parseInt(joinYearRaw, 10) : null;
  const position = formData.get("position") as string;

  const isValidPosition = ["MEMBER", "PRESIDENT", "VICE_PRESIDENT", "PAST_PRESIDENT", "PAST_VICE_PRESIDENT", "FOUNDER", "NON_STUDENT"].includes(position);

  // 先查当前成员信息，用于通知
  const current = await prisma.clubMember.findUnique({
    where: { id },
    select: { userId: true, displayName: true, position: true },
  });

  await prisma.clubMember.update({
    where: { id },
    data: {
      ...(grade !== null && { grade }),
      ...(joinYear !== null && { joinYear }),
      ...(isValidPosition && { position }),
    },
  });

  // ── 通知成员身份变更 ──
  if (current && isValidPosition) {
    if (current.position !== position) {
      await createNotification({
        userId: current.userId,
        type: "ROLE_CHANGE",
        title: "社团身份已变更",
        content: `你的身份已变更为「${POSITION_LABEL[position] || position}」`,
        relatedId: id,
        relatedType: "User",
      });
    }
  }

  await invalidateMemberCaches(id);
  revalidatePath("/admin/members");
  revalidatePath("/members");
  revalidatePath(`/members/${id}`);
  revalidatePath("/profile");
}

/** 管理员调整指定成员的博士帽贴纸位置（相对默认位置的像素偏移） */
export async function updateMemberCapPosition(memberId: string, x: number, y: number) {
  const session = await requireAdmin();

  const clamp = (n: number) =>
    Number.isFinite(n) ? Math.max(-40, Math.min(40, Math.round(n))) : 0;
  const capOffsetX = clamp(x);
  const capOffsetY = clamp(y);

  const member = await prisma.clubMember.findUnique({
    where: { id: memberId },
    select: { userId: true, displayName: true },
  });
  if (!member) throw new Error("成员不存在");

  await prisma.clubMember.update({
    where: { id: memberId },
    data: { capOffsetX, capOffsetY },
  });

  await prisma.auditLog.create({
    data: {
      action: "ADMIN_ACTION",
      userId: session.user.id,
      targetType: "ClubMember",
      targetId: memberId,
      metadata: { capOffsetX, capOffsetY },
      ipAddress: "server-action",
    },
  }).catch((err) => console.error("[AuditLog] 博士帽位置调整写入失败:", err));

  // 缓存失效是异步的，必须等它清完再返回；否则 router.refresh() 会读到旧缓存，
  // 管理员刚保存的偏移看不到变化，像是「改不动」
  await Promise.all([
    invalidateMemberCaches(memberId),
    invalidateCache("api:members:"),
    invalidateCache("admin:members:page"),
  ]);
  revalidatePath("/admin/members");
  revalidatePath("/members");
  revalidatePath(`/members/${memberId}`);
  revalidatePath("/profile");

  return { success: true, capOffsetX, capOffsetY };
}

/** 清除与指定成员相关的所有查询缓存 */
async function invalidateMemberCaches(memberId: string) {
  await Promise.all([
    invalidateCache(`member:detail:${memberId}`),
    invalidateCache(`member:meta:${memberId}`),
    invalidateCache("members:all"),
    invalidateCache("admin:memberCount"),
  ]);
  // admin:members:page* 的 TTL 只有 15s，超时自动失效
}
