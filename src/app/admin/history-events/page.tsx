"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import MentionEditor from "@/components/ui/MentionEditor";
import { ImageDropZone } from "@/components/ui/ImageDropZone";
import { uploadImage, ACCEPT_ATTR, compressionNote } from "@/lib/utils/clientUpload";
import PlusIcon from "@/components/ui/PlusIcon";
import { AutosaveStatus, DraftNotice } from "@/components/ui/AutosaveStatus";
import { useAutosave } from "@/lib/hooks/use-autosave";
import { useFormDraft } from "@/lib/hooks/use-form-draft";
import FramedPicture from "@/components/icons/fluent/framed-picture";

interface EventImage {
  id?: string;
  url: string;
  altText?: string;
}

interface HistoryEvent {
  id: string;
  year: number;
  title: string;
  body?: string | null;
  eventDate?: string | null;
  eventEndDate?: string | null;
  sortOrder: number;
  images: EventImage[];
}

export default function AdminHistoryEventsPage() {
  const [events, setEvents] = useState<HistoryEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // 新建/编辑表单
  const [editing, setEditing] = useState<Partial<HistoryEvent> | null>(null);
  const [formTitle, setFormTitle] = useState("");
  const [formBody, setFormBody] = useState("");
  const [formDate, setFormDate] = useState("");
  const [formEndDate, setFormEndDate] = useState("");
  const [formImages, setFormImages] = useState<EventImage[]>([]);
  const [saving, setSaving] = useState(false);
  const [imgUploading, setImgUploading] = useState(false);
  const [imgNote, setImgNote] = useState("");
  const imgFileRef = useRef<HTMLInputElement>(null);
  // 弹窗容器：草稿 hook 靠它监听输入、读写非受控字段
  const [formEl, setFormEl] = useState<HTMLDivElement | null>(null);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/history-events");
      if (res.ok) {
        const json = await res.json();
        setEvents(json.data ?? []);
      }
      else setError("加载失败");
    } catch { setError("网络错误"); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchEvents(); }, [fetchEvents]);

  const editingId = editing?.id;

  // 新建的事件还没有数据库记录，只能先落在本地
  const draft = useFormDraft({
    key: "bugoo:draft:history-event:new:v1",
    container: formEl,
    watch: JSON.stringify([formTitle, formBody, formDate, formEndDate, formImages]),
    enabled: Boolean(editing && !editingId),
    getSnapshot: () => ({
      title: formTitle,
      body: formBody,
      date: formDate,
      endDate: formEndDate,
      images: formImages,
    }),
    applySnapshot: (s) => {
      setFormTitle(s.title ?? "");
      setFormBody(s.body ?? "");
      setFormDate(s.date ?? "");
      setFormEndDate(s.endDate ?? "");
      setFormImages(Array.isArray(s.images) ? s.images : []);
    },
  });

  // 已有的事件：停手 1.5s 就把标题/正文/日期写进库。
  // 图片不进自动保存——自动保存做到一半点「取消」时不该把 R2 上的图删掉，改图仍然走「保存」。
  const autosave = useAutosave({
    data: { title: formTitle, body: formBody, eventDate: formDate, eventEndDate: formEndDate },
    enabled: Boolean(editingId) && formTitle.trim().length > 0 && formDate.length > 0 && !saving,
    save: async (d) => {
      const res = await fetch(`/api/admin/history-events/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: d.title,
          body: d.body,
          eventDate: d.eventDate,
          eventEndDate: d.eventEndDate || null,
          autosave: true,
        }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(j?.error || "自动保存失败");
      }
    },
    onSaved: (d) => {
      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === editingId
            ? {
                ...ev,
                title: d.title,
                body: d.body || null,
                eventDate: d.eventDate || null,
                eventEndDate: d.eventEndDate || null,
                year: new Date(d.eventDate).getFullYear(),
              }
            : ev,
        ),
      );
    },
  });

  /** 关闭弹窗：把还在排队的那一次改动先写掉 */
  async function closeEditor() {
    await autosave.flush();
    setEditing(null);
  }

  function openEdit(ev?: HistoryEvent) {
    if (ev) {
      setEditing(ev);
      setFormTitle(ev.title);
      setFormBody(ev.body || "");
      setFormDate(ev.eventDate ? ev.eventDate.slice(0, 10) : "");
      setFormEndDate(ev.eventEndDate ? ev.eventEndDate.slice(0, 10) : "");
      setFormImages(ev.images || []);
    } else {
      setEditing({});
      setFormTitle("");
      setFormBody("");
      setFormDate("");
      setFormEndDate("");
      setFormImages([]);
    }
  }

  async function handleImageFile(file: File | undefined) {
    if (!file) return;
    if (formImages.length >= 5) return;
    setImgUploading(true);
    setImgNote("");
    try {
      const result = await uploadImage(file, { endpoint: "/api/upload", type: "screenshot" });
      setFormImages((prev) => [...prev, { url: result.url }].slice(0, 5));
      const note = compressionNote(result);
      if (note) setImgNote(note);
    } catch (err: any) {
      alert(err.message || "上传失败");
    } finally {
      setImgUploading(false);
      if (imgFileRef.current) imgFileRef.current.value = "";
    }
  }

  async function save() {
    if (!formTitle.trim() || !formDate) return alert("标题和日期为必填");
    setSaving(true);
    const year = new Date(formDate).getFullYear();
    try {
      const body = {
        title: formTitle,
        body: formBody || undefined,
        year,
        eventDate: formDate,
        eventEndDate: formEndDate || undefined,
        images: formImages.map((img) => ({ url: img.url, altText: img.altText })),
      };
      const method = editing?.id ? "PATCH" : "POST";
      const url = editing?.id ? `/api/admin/history-events/${editing.id}` : "/api/admin/history-events";
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) {
        const j = await res.json();
        throw new Error(j.error || "保存失败");
      }
      draft.clear();
      setEditing(null);
      fetchEvents();
    } catch (err: any) {
      alert(err.message || "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function deleteEvent(id: string) {
    if (!confirm("确定删除此事件？")) return;
    try {
      const res = await fetch(`/api/admin/history-events/${id}`, { method: "DELETE" });
      if (res.ok) fetchEvents();
      else alert("删除失败");
    } catch { alert("网络错误"); }
  }

  const inputClass = "w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#3388BB] focus:border-transparent border-brand-border-subtle text-brand-text-heading";
  const labelClass = "text-brand-text-body text-sm font-medium";

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-brand-navy">历史事件管理</h1>
        <button onClick={() => openEdit()} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-blue px-4 py-2 text-sm font-medium text-white">
          <PlusIcon size={16} />添加事件
        </button>
      </div>

      {error && <div className="p-3 rounded-lg text-sm bg-[var(--ui-bg-red-light)] text-red-700">{error}</div>}

      {/* 编辑弹窗 */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/50">
          <div ref={setFormEl} className="bg-card rounded-xl p-6 w-[95vw] max-w-lg max-h-[85vh] overflow-y-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex min-w-0 items-center gap-3">
              <h2 className="min-w-0 flex-1 text-lg font-semibold text-brand-navy">{editing.id ? "编辑事件" : "新建事件"}</h2>
              <AutosaveStatus status={autosave.status} lastSavedAt={autosave.lastSavedAt} error={autosave.error} />
            </div>
            {!editing.id && draft.draft && (
              <DraftNotice
                className="mb-4"
                at={draft.draft.at}
                onRestore={draft.restore}
                onDiscard={draft.discard}
              />
            )}
            <div className="space-y-4">
              <div>
                <label className={labelClass}>标题 *</label>
                <input value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="事件标题" className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>正文</label>
                <MentionEditor value={formBody} onChange={setFormBody} rows={4} placeholder="详细描述..." className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>起始日期 *</label>
                <input type="date" value={formDate} onChange={(e) => setFormDate(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>结束日期（可选，不填则仅显示起始日期）</label>
                <input type="date" value={formEndDate} onChange={(e) => setFormEndDate(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>图片 ({formImages.length}/5)</label>
                <input ref={imgFileRef} type="file" accept={ACCEPT_ATTR} className="hidden"
                  onChange={(e) => void handleImageFile(e.target.files?.[0])} />
                <ImageDropZone className="rounded-xl border-2 border-dashed border-brand-blue/25 bg-brand-blue/5 p-3 transition-colors hover:border-brand-blue/50" hint="松开以上传图片"
                  disabled={formImages.length >= 5 || imgUploading}
                  onFile={(file) => handleImageFile(file)}
                  onInvalid={(msg) => alert(msg)}>
                  {formImages.length > 0 && (
                    <div className="flex gap-2 mb-2 flex-wrap">
                      {formImages.map((img, i) => (
                        <div key={i} className="relative h-14 w-20 overflow-hidden rounded-lg border border-brand-border-subtle bg-card">
                          <img src={img.url} alt="" className="w-full h-full object-cover" />
                          <button type="button" aria-label={`移除第 ${i + 1} 张图片`} onClick={() => setFormImages((prev) => prev.filter((_, j) => j !== i))}
                            className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-sm text-white transition-colors hover:bg-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue">×</button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => imgFileRef.current?.click()} disabled={formImages.length >= 5 || imgUploading}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-brand-blue px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-blue/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 disabled:cursor-not-allowed disabled:opacity-50">
                      {imgUploading ? "上传中..." : <><PlusIcon size={14} />上传图片</>}
                    </button>
                    <span className="text-xs text-brand-text-muted">拖拽图片到此处，或聚焦后 Ctrl+V 粘贴</span>
                  </div>
                  {imgNote && <p className="text-xs mt-1 text-brand-text-muted">{imgNote}</p>}
                </ImageDropZone>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <p className="mr-auto text-xs leading-relaxed text-brand-text-muted">
                {editing.id ? "标题、正文、日期会自动保存" : "内容会定时存到本地，误关后可恢复"}
              </p>
              <button onClick={() => void closeEditor()} className="px-4 py-2 rounded-lg text-sm text-brand-text-secondary border border-brand-border-subtle">
                {editing.id ? "关闭" : "取消"}
              </button>
              <button onClick={save} disabled={saving} className="px-4 py-2 rounded-lg text-sm font-medium text-white disabled:opacity-50 bg-brand-blue">
                {saving ? "保存中..." : "保存"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 事件列表 */}
      {loading ? (
        <div className="text-center py-10 text-sm text-brand-text-muted">加载中...</div>
      ) : events.length === 0 ? (
        <div className="text-center py-10 text-sm text-brand-text-muted">暂无事件</div>
      ) : (
        <div className="bg-card rounded-xl border border-brand-border-subtle">
          {events.map((ev) => (
            <div key={ev.id} className="flex items-center justify-between p-4 border-b last:border-0 border-gray-200">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs px-2 py-0.5 rounded bg-brand-surface text-brand-navy">{ev.year}</span>
                  <span className="text-sm font-medium truncate text-brand-text-heading">{ev.title}</span>
                  {ev.eventDate && (
                    <span className="text-xs text-brand-text-muted">
                      {ev.eventEndDate && ev.eventEndDate !== ev.eventDate.slice(0, 10)
                        ? `${new Date(ev.eventDate).toLocaleDateString("zh-CN")} 至 ${new Date(ev.eventEndDate).toLocaleDateString("zh-CN")}`
                        : new Date(ev.eventDate).toLocaleDateString("zh-CN")}
                    </span>
                  )}
                </div>
                {ev.body && <div className="text-xs mt-1 line-clamp-1 text-brand-text-secondary">{ev.body}</div>}
              </div>
              <div className="flex items-center gap-2 ml-4 shrink-0">
                {ev.images.length > 0 && <span className="flex items-center gap-0.5 text-xs text-brand-text-muted"><FramedPicture size={12} />{ev.images.length}</span>}
                <button onClick={() => openEdit(ev)} className="text-xs px-2 py-1 rounded hover:bg-gray-100 text-brand-blue">编辑</button>
                <button onClick={() => deleteEvent(ev.id)} className="text-xs px-2 py-1 rounded hover:bg-red-50 text-red-700">删除</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
