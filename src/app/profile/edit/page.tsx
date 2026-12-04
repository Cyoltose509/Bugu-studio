/**
 * 编辑个人资料 — 流式渲染，首字节 < 50ms
 */

import { Suspense } from "react";
import { auth } from "@/lib/auth/auth";
import { prisma } from "@/lib/db/prisma";
import { redirect } from "next/navigation";
import EditForm from "@/components/forms/EditForm";
import LogoLoading from "@/components/ui/LogoLoading";
import { getLang } from "@/lib/i18n/getLang";
import { t } from "@/lib/i18n/dict";

export const dynamic = "force-dynamic";

/* ── Shell（同步，立即渲染） ── */

export default async function EditProfilePage() {
  const lang = await getLang();
  return (
    <Suspense fallback={<LogoLoading text={t(lang, "loading.editProfile")} compact />}>
      <EditProfileContent />
    </Suspense>
  );
}

/* ── 异步数据组件 ── */

async function EditProfileContent() {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const isAdmin = session.user.role === "ADMIN";

  const [dbUser, member] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        name: true,
        bio: true,
        image: true,
        avatarChangedAt: true,
      },
    }),
    prisma.clubMember.findUnique({
      where: { userId: session.user.id },
      select: {
        id: true,
        displayName: true,
        bio: true,
        grade: true,
        skills: true,
        location: true,
        phone: true,
        wechat: true,
        qq: true,
        graduated: true,
        capOffsetX: true,
        capOffsetY: true,
        realName: true,
        joinYear: true,
        college: true,
        major: true,
        workLocation: true,
        workPosition: true,
        socialLinks: { orderBy: { sortOrder: "asc" } },
        workExperiences: { orderBy: { sortOrder: "asc" } },
      },
    }),
  ]);

  if (!dbUser) redirect("/auth/login");

  // 计算冷却倒计时
  const now = Date.now();
  const COOLDOWN_DAYS = 7;
  const COOLDOWN_MS = COOLDOWN_DAYS * 24 * 3600 * 1000;

  function getCooldown(from: Date | null): { canEdit: boolean; remainingDays: number } {
    if (!from) return { canEdit: true, remainingDays: 0 };
    const elapsed = now - from.getTime();
    if (elapsed >= COOLDOWN_MS) return { canEdit: true, remainingDays: 0 };
    const remaining = COOLDOWN_MS - elapsed;
    return { canEdit: false, remainingDays: Math.ceil(remaining / 86400000) };
  }

  const avatarCooldown = getCooldown(dbUser.avatarChangedAt);

  return (
    <div className="max-w-2xl mx-auto py-10 px-4 animate-fade-in">
      <h1 className="text-2xl font-bold mb-6 text-brand-navy">编辑个人资料</h1>
      <EditForm
        user={{ id: dbUser.id, name: dbUser.name, bio: dbUser.bio, image: dbUser.image }}
        member={member}
        isAdmin={isAdmin}
        avatarCooldown={avatarCooldown}
      />
    </div>
  );
}
