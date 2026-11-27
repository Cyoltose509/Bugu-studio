"use client";

import Link from "next/link";
import { useLang } from "@/lib/i18n/LangProvider";
import DizzyFace from "@/components/icons/fluent/dizzy-face";

/**
 * 作品详情页错误边界
 */
export default function WorkDetailError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useLang();
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4">
      <div className="text-center">
        <div className="mb-4 flex justify-center"><DizzyFace size={36} /></div>
        <h2 className="text-xl font-bold mb-2 text-brand-navy">
          {t("error.loadFailed")}
        </h2>
        <p className="mb-6 text-brand-text-secondary">
          {t("error.workDetailDesc")}
        </p>
        <div className="flex gap-3 justify-center">
          <button
            onClick={reset}
            className="px-4 py-2 rounded-lg text-sm font-medium transition-colors bg-brand-navy text-white"
          >
            {t("error.retry")}
          </button>
          <Link
            href="/works"
            className="px-4 py-2 rounded-lg text-sm font-medium transition-colors bg-brand-surface-page text-brand-navy"
          >
            {t("error.backWorks")}
          </Link>
        </div>
      </div>
    </div>
  );
}
