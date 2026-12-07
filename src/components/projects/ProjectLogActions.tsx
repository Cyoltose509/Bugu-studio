"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import MentionEditor from "@/components/ui/MentionEditor";
import DrawBoard from "@/components/draw/DrawBoard";
import { uploadImage, ACCEPT_ATTR } from "@/lib/utils/clientUpload";
import { useLang } from "@/lib/i18n/LangProvider";
import { t } from "@/lib/i18n/dict";

export type ProjectLogDraft = {
  id: string;
  title: string | null;
  bodyText: string;
  images: string[];
  coverImage?: string | null;
  bvId: string | null;
  linkUrl: string | null;
  linkLabel: string | null;
  isPinned: boolean;
  /** 当前是不是草稿（没有 publishedAt） */
  isDraft?: boolean;
};

interface Props {
  mode: "create" | "edit";
  projectId: string;
  log?: ProjectLogDraft;
}

const MAX_IMAGES = 12;

/**
 * 日志的入口按钮 + 编辑器。
 * 创建态是标题栏右上的「写一条」，编辑态是每条日志右下角的文字按钮。
 */
export default function ProjectLogActions({ mode, projectId, log }: Props) {
  const { lang } = useLang();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(log?.title ?? "");
  const [body, setBody] = useState(log?.bodyText ?? "");
  const [images, setImages] = useState<string[]>(log?.images ?? []);
  const [bvId, setBvId] = useState(log?.bvId ?? "");
  const [linkUrl, setLinkUrl] = useState(log?.linkUrl ?? "");
  const [linkLabel, setLinkLabel] = useState(log?.linkLabel ?? "");
  const [pinned, setPinned] = useState(log?.isPinned ?? false);
  const [uploading, setUploading] = useState(false);
  const [drawOpen, setDrawOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = useCallback(() => {
    if (saving) return;
    setOpen(false);
    setError(null);
  }, [saving]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // 画板浮层开着自己处理 Esc，别把整张日志一起关掉
      if (e.key === "Escape" && !drawOpen) close();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, close, drawOpen]);

  const onPickImages = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = MAX_IMAGES - images.length;
    if (room <= 0) {
      setError(t(lang, "works.log.tooMany"));
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const urls: string[] = [];
      for (const file of Array.from(files).slice(0, room)) {
        const result = await uploadImage(file, {
          endpoint: "/api/upload",
          type: "screenshot",
          lang,
        });
        urls.push(result.url);
      }
      setImages((prev) => [...prev, ...urls]);
    } catch (e) {
      setError(e instanceof Error ? e.message : t(lang, "works.log.uploadFail"));
    } finally {
      setUploading(false);
    }
  };

  const submit = async (asDraft: boolean) => {
    if (!body.trim() && !(asDraft && title.trim())) {
      setError(
        asDraft ? t(lang, "works.log.errDraftEmpty") : t(lang, "works.log.errEmpty")
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const isCreate = mode === "create";
      const payload = {
        title: title.trim() || (isCreate ? undefined : null),
        bodyText: body.trim(),
        images,
        bvId: bvId.trim() || (isCreate ? undefined : null),
        linkUrl: linkUrl.trim() || (isCreate ? undefined : null),
        linkLabel: linkLabel.trim() || (isCreate ? undefined : null),
        isPinned: pinned,
        isDraft: asDraft,
      };
      const res = await fetch(
        isCreate
          ? `/api/projects/${projectId}/logs`
          : `/api/projects/${projectId}/logs/${log?.id}`,
        {
          method: isCreate ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || t(lang, "works.log.uploadFail"));
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : t(lang, "works.log.uploadFail"));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!log) return;
    if (!window.confirm(t(lang, "works.log.deleteConfirm"))) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/logs/${log.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        throw new Error(json?.error || t(lang, "works.log.uploadFail"));
      }
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : t(lang, "works.log.uploadFail"));
    } finally {
      setSaving(false);
    }
  };

  const trigger =
    mode === "create" ? (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn-primary rounded-lg px-3.5 py-1.5 text-sm"
      >
        {t(lang, "works.log.write")}
      </button>
    ) : (
      <div className="mt-3 flex items-center gap-3 text-xs text-brand-text-muted">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="transition-colors hover:text-brand-blue"
        >
          {t(lang, "works.log.edit")}
        </button>
        <button
          type="button"
          onClick={remove}
          disabled={saving}
          className="transition-colors hover:text-red-500 disabled:opacity-50"
        >
          {t(lang, "works.log.delete")}
        </button>
      </div>
    );

  const modal = open
    ? createPortal(
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/55 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t(lang, "works.log.title")}
            className="my-8 w-full max-w-2xl rounded-xl border bg-card p-6 shadow-lg border-brand-border-subtle"
          >
            <div className="mb-4 flex items-baseline justify-between">
              <h3 className="text-base font-medium text-brand-navy">
                {t(lang, mode === "create" ? "works.log.write" : "works.log.edit")}
              </h3>
              <button
                type="button"
                onClick={close}
                className="text-sm text-brand-text-muted hover:text-brand-text-body"
                aria-label={t(lang, "works.log.cancel")}
              >
                ✕
              </button>
            </div>

            {mode === "edit" && log?.isDraft && (
              <p className="-mt-2 mb-4 text-xs text-brand-text-muted">
                {t(lang, "works.log.draftHint")}
              </p>
            )}

            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs text-brand-text-muted">
                  {t(lang, "works.log.field.title")}
                </label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t(lang, "works.log.field.titlePh")}
                  maxLength={120}
                  className="w-full rounded-lg border px-3 py-2 text-sm border-brand-border-subtle bg-white text-brand-text-heading outline-none focus:border-brand-blue"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-brand-text-muted">
                  {t(lang, "works.log.field.body")}
                </label>
                <MentionEditor
                  value={body}
                  onChange={setBody}
                  placeholder={t(lang, "works.log.field.bodyPh")}
                  rows={8}
                  richPreview
                  className="w-full text-sm text-brand-text-heading"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-brand-text-muted">
                  {t(lang, "works.log.field.images")}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {images.map((url) => (
                    <div key={url} className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={url}
                        alt=""
                        className="h-16 w-24 rounded-lg object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setImages((prev) => prev.filter((u) => u !== url))
                        }
                        className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-black/70 text-[11px] text-white"
                        aria-label={t(lang, "works.log.delete")}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  {images.length < MAX_IMAGES && (
                    <>
                      <button
                        type="button"
                        onClick={() => setDrawOpen(true)}
                        disabled={uploading}
                        className="grid h-16 w-24 place-items-center rounded-lg border border-dashed border-brand-border-subtle text-xs text-brand-text-muted transition-colors hover:border-brand-blue hover:text-brand-blue disabled:opacity-50"
                      >
                        {t(lang, "draw.entry")}
                      </button>
                      <label className="grid h-16 w-24 cursor-pointer place-items-center rounded-lg border border-dashed text-xs text-brand-text-muted border-brand-border-subtle hover:border-brand-blue hover:text-brand-blue">
                        {uploading ? t(lang, "works.log.saving") : t(lang, "works.log.field.addImage")}
                        <input
                          type="file"
                          accept={ACCEPT_ATTR}
                          multiple
                          hidden
                          disabled={uploading}
                          onChange={(e) => {
                            onPickImages(e.target.files);
                            e.currentTarget.value = "";
                          }}
                        />
                      </label>
                    </>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs text-brand-text-muted">
                    {t(lang, "works.log.field.video")}
                  </label>
                  <input
                    value={bvId}
                    onChange={(e) => setBvId(e.target.value)}
                    placeholder={t(lang, "works.log.field.videoPh")}
                    className="w-full rounded-lg border px-3 py-2 text-sm border-brand-border-subtle bg-white text-brand-text-heading outline-none focus:border-brand-blue"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-brand-text-muted">
                    {t(lang, "works.log.field.linkLabelPh")}
                  </label>
                  <input
                    value={linkLabel}
                    onChange={(e) => setLinkLabel(e.target.value)}
                    maxLength={20}
                    className="w-full rounded-lg border px-3 py-2 text-sm border-brand-border-subtle bg-white text-brand-text-heading outline-none focus:border-brand-blue"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-brand-text-muted">
                  {t(lang, "works.log.field.link")}
                </label>
                <input
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://"
                  className="w-full rounded-lg border px-3 py-2 text-sm border-brand-border-subtle bg-white text-brand-text-heading outline-none focus:border-brand-blue"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-sm text-brand-text-body">
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={(e) => setPinned(e.target.checked)}
                  className="h-4 w-4 accent-[#E38043]"
                />
                {t(lang, "works.log.field.pin")}
              </label>

              {error && <p className="text-sm text-red-500">{error}</p>}

              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={close}
                  disabled={saving}
                  className="rounded-lg px-3 py-1.5 text-sm text-brand-text-secondary hover:text-brand-text-heading"
                >
                  {t(lang, "works.log.cancel")}
                </button>
                {/* 已发布的日志不给「存草稿」——点它等于把公开的更新撤回去，不能顺手就发生 */}
                {(mode === "create" || log?.isDraft) && (
                  <button
                    type="button"
                    onClick={() => submit(true)}
                    disabled={saving || uploading}
                    className="rounded-lg px-3 py-1.5 text-sm text-brand-text-secondary hover:text-brand-text-heading disabled:opacity-60"
                  >
                    {t(lang, "works.log.saveDraft")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => submit(false)}
                  disabled={saving || uploading}
                  className="btn-primary rounded-lg px-4 py-1.5 text-sm disabled:opacity-60"
                >
                  {saving
                    ? t(lang, "works.log.saving")
                    : mode === "create" || log?.isDraft
                      ? t(lang, "works.log.publishNow")
                      : t(lang, "works.log.save")}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <>
      {trigger}
      {modal}
      {drawOpen && (
        <DrawBoard
          title={t(lang, "draw.title")}
          submitLabel={t(lang, "draw.submitImage")}
          onClose={() => setDrawOpen(false)}
          onSubmit={async (file) => {
            const result = await uploadImage(file, {
              endpoint: "/api/upload",
              type: "screenshot",
              lang,
            });
            setImages((prev) => [...prev, result.url]);
          }}
        />
      )}
    </>
  );
}
