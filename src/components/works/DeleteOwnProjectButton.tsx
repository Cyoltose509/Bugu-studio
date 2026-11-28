"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteOwnProject } from "@/app/works/actions";
import { useLang } from "@/lib/i18n/LangProvider";
import { t } from "@/lib/i18n/dict";
import Wastebasket from "@/components/icons/fluent/wastebasket";

/** 权限由服务端判定后传入，组件不再 useSession()（SSR 重渲染会因为没有 Provider 上下文崩掉整页） */
export default function DeleteOwnProjectButton({
  projectId,
  canDelete,
}: {
  projectId: string;
  canDelete: boolean;
}) {
  const router = useRouter();
  const { lang } = useLang();
  const [deleting, setDeleting] = useState(false);

  if (!canDelete) return null;

  async function handleDelete() {
    if (!confirm(t(lang, "works.delete.confirm"))) return;

    setDeleting(true);
    try {
      await deleteOwnProject(projectId);
      router.push("/works");
      router.refresh();
    } catch (err: any) {
      alert(err.message || t(lang, "works.delete.failed"));
      setDeleting(false);
    }
  }

  return (
    <button
      onClick={handleDelete}
      disabled={deleting}
      className="inline-flex items-center gap-1.5 text-sm px-4 py-2 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed bg-[var(--ui-text-red)] text-white"
    >
      {deleting ? t(lang, "works.delete.deleting") : (
        <>
          <Wastebasket size={14} /> {t(lang, "works.delete.button")}
        </>
      )}
    </button>
  );
}
