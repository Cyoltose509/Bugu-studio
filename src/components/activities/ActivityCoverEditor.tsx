"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import CoverUploadInput from "@/components/activities/CoverUploadInput";
import { updateActivityCover } from "@/app/admin/activities/actions";
import { DEFAULT_ACTIVITY_COVER } from "@/lib/activities/constants";
import type { Lang } from "@/lib/i18n/config";

type Props = {
  activityId: string;
  /** 当前封面（可能为空，空时按默认封面展示） */
  coverImage?: string | null;
  /** 议程图片候选（正式议程 + 已通过报名的配图），可直接选用为封面 */
  agendaImages?: string[];
  lang: Lang;
  /** 触发按钮定位类；默认盖在封面容器右上角，父容器需带 group 才会 hover 显现 */
  triggerClassName?: string;
  /** 保存成功回调（父级可先用本地状态切到新封面，不等服务端刷新） */
  onSaved?: (url: string) => void;
};

/**
 * 活动详情页的管理员换封面入口：封面右上角「更换封面」→ 弹窗里选品牌预设 /
 * 议程图片 / 上传 / 涂鸦画板，选好立即落库（server action），成功后关闭并出 banner。
 * 非管理员不渲染本组件（后台仍可在活动编辑页换封面）。
 */
export default function ActivityCoverEditor({
  activityId,
  coverImage,
  agendaImages = [],
  lang,
  triggerClassName,
  onSaved,
}: Props) {
  const en = lang === "en";
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [banner, setBanner] = useState(false);
  const [current, setCurrent] = useState(coverImage || DEFAULT_ACTIVITY_COVER);
  const savedRef = useRef(coverImage || DEFAULT_ACTIVITY_COVER);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setMounted(true);
    return () => {
      if (bannerTimer.current) clearTimeout(bannerTimer.current);
    };
  }, []);

  // 服务端刷新后（router.refresh / 他处修改）同步最新封面
  useEffect(() => {
    const next = coverImage || DEFAULT_ACTIVITY_COVER;
    setCurrent(next);
    savedRef.current = next;
  }, [coverImage]);

  // 打开时锁滚动 + Esc 关闭
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) setOpen(false);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, saving]);

  const save = useCallback(async (url: string) => {
    const next = (url || "").trim();
    if (!next) return;
    // 选中的就是当前封面：直接收起弹窗，不重复写库
    if (next === savedRef.current) {
      setOpen(false);
      return;
    }
    setError("");
    setSaving(true);
    try {
      const result = await updateActivityCover(activityId, next);
      if (result && "error" in result && result.error) {
        setError(result.error);
        return;
      }
      savedRef.current = next;
      setCurrent(next);
      setOpen(false);
      setBanner(true);
      if (bannerTimer.current) clearTimeout(bannerTimer.current);
      bannerTimer.current = setTimeout(() => setBanner(false), 4000);
      onSaved?.(next);
      router.refresh();
    } catch {
      setError(en ? "Could not save the cover. Please try again." : "封面保存失败，请重试");
    } finally {
      setSaving(false);
    }
  }, [activityId, en, router, onSaved]);

  const trigger = (
    <button
      type="button"
      onClick={() => {
        setError("");
        setOpen(true);
      }}
      aria-label={en ? "Change activity cover" : "更换活动封面"}
      className={triggerClassName ?? "absolute right-3 top-3 z-10 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"}
    >
      <span className="inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5 text-xs font-medium text-white shadow-sm backdrop-blur-sm transition-colors hover:bg-black/75 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
        {en ? "Change cover" : "更换封面"}
      </span>
    </button>
  );

  return (
    <>
      {trigger}

      {mounted && open && createPortal(
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={en ? "Change activity cover" : "更换活动封面"}
            className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-2xl border border-brand-border-subtle bg-card p-4 shadow-2xl sm:p-5"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-brand-navy">{en ? "Change activity cover" : "更换活动封面"}</h2>
              <button
                type="button"
                disabled={saving}
                onClick={() => setOpen(false)}
                aria-label={en ? "Close" : "关闭"}
                className="flex h-8 w-8 items-center justify-center rounded-full text-brand-text-secondary transition-colors hover:bg-brand-surface hover:text-brand-navy disabled:opacity-50"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>

            <CoverUploadInput
              defaultValue={current}
              previewClassName="max-w-none"
              presetImages={agendaImages}
              allowDraw
              onChange={(url) => void save(url)}
            />

            {saving && (
              <p role="status" className="mt-2 text-xs text-brand-text-muted">
                {en ? "Saving cover…" : "正在保存封面…"}
              </p>
            )}
            {error && (
              <p role="alert" className="mt-2 text-xs text-red-500">
                {error}
              </p>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-brand-text-muted">
              {en
                ? "Pick a brand preset, an agenda image, upload a file, or draw one — the cover is saved as soon as you choose."
                : "可选品牌预设封面、议程图片、上传文件或用涂鸦画板手绘，选好即自动保存并生效。"}
            </p>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => setOpen(false)}
                className="rounded-lg border border-brand-border-subtle px-4 py-2 text-sm text-brand-text-secondary transition-colors hover:border-brand-blue/50 hover:text-brand-blue disabled:opacity-50"
              >
                {en ? "Close" : "关闭"}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {mounted && banner && createPortal(
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-[95] flex -translate-x-1/2 items-center gap-2 rounded-full bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-lg"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m5 12 4 4L19 6" />
          </svg>
          {en ? "Cover updated" : "封面已更新"}
        </div>,
        document.body,
      )}
    </>
  );
}
