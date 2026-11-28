"use client";

import Link from "next/link";
import { useLang } from "@/lib/i18n/LangProvider";
import { t } from "@/lib/i18n/dict";
import Pencil from "@/components/icons/fluent/pencil";

/**
 * 「编辑作品」入口。
 * 权限由服务端算好传进来——这里原先用 useSession() 自己判断，
 * 一旦 SSR 重渲染时 Provider 上下文缺失就会抛错把整页带崩。
 */
export default function EditButton({ slug, editable }: { slug: string; editable: boolean }) {
  const { lang } = useLang();
  if (!editable) return null;

  return (
    <div className="flex gap-2">
      <Link
        href={`/works/${slug}/edit`}
        className="inline-flex items-center gap-1.5 text-sm px-4 py-2 rounded-lg font-medium transition-colors bg-brand-navy text-white"
      >
        <Pencil size={14} /> {t(lang, "works.edit.title")}
      </Link>
    </div>
  );
}
