"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { saveToolsData } from "@/app/tools/actions";
import {
  moveToolSection,
  moveToolSite,
  type ToolSection,
  type ToolSite,
  type ToolSiteDropTarget,
  type ToolsData,
} from "@/lib/tools/shared";
import { useLang } from "@/lib/i18n/LangProvider";
import { ImageDropZone } from "@/components/ui/ImageDropZone";
import { ACCEPT_ATTR, uploadImage } from "@/lib/utils/clientUpload";
import PlusIcon from "@/components/ui/PlusIcon";

function PencilIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 20h9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 拖拽把手（六点） */
function GripIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <circle cx="9" cy="6" r="1.6" />
      <circle cx="15" cy="6" r="1.6" />
      <circle cx="9" cy="12" r="1.6" />
      <circle cx="15" cy="12" r="1.6" />
      <circle cx="9" cy="18" r="1.6" />
      <circle cx="15" cy="18" r="1.6" />
    </svg>
  );
}

/**
 * 左侧类别导航：桌面端固定悬浮的目录，点击平滑滚动到对应分栏，滚动时高亮当前分类。
 * 小屏隐藏——窄屏下分栏标题本身就是目录，再挤一列只会压缩条目宽度。
 */
function CategoryNav({
  sections,
  counts,
}: {
  sections: ToolSection[];
  counts: Record<string, number>;
}) {
  const [active, setActive] = useState<string | null>(null);
  // visibleSections 每次渲染都是新数组，用 id 串当依赖避免 effect 反复重挂
  const sig = sections.map((s) => s.id).join(",");

  useEffect(() => {
    const ids = sig ? sig.split(",") : [];
    if (ids.length === 0) return;
    const compute = () => {
      let current = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (!el) continue;
        // 140px ≈ 站点头部高度 + 余量：越过这条线即算进入该栏
        if (el.getBoundingClientRect().top <= 140) current = id;
      }
      setActive(current);
    };
    compute();
    window.addEventListener("scroll", compute, { passive: true });
    window.addEventListener("resize", compute);
    return () => {
      window.removeEventListener("scroll", compute);
      window.removeEventListener("resize", compute);
    };
  }, [sig]);

  return (
    <nav aria-label="分类导航" className="hidden w-40 shrink-0 lg:block">
      <div className="sticky top-24">
        <p className="mb-2 pl-3 text-[10px] font-bold uppercase tracking-widest text-brand-text-muted/70">
          分类
        </p>
        <ul className="border-l border-brand-border-subtle">
          {sections.map((s) => {
            const on = active === s.id;
            return (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  onClick={(e) => {
                    const el = document.getElementById(s.id);
                    if (!el) return;
                    e.preventDefault();
                    el.scrollIntoView({ behavior: "smooth", block: "start" });
                    history.replaceState(null, "", `#${s.id}`);
                  }}
                  aria-current={on ? "true" : undefined}
                  className={`-ml-px flex items-center justify-between gap-2 border-l-2 py-1.5 pl-3 pr-2 text-xs transition-colors ${
                    on
                      ? "border-brand-blue font-medium text-brand-blue"
                      : "border-transparent text-brand-text-secondary hover:border-brand-border-subtle hover:text-brand-navy"
                  }`}
                >
                  <span className="truncate">{s.name}</span>
                  <span className="shrink-0 text-[10px] tabular-nums text-brand-text-muted/50">
                    {counts[s.id] || ""}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}

/** 图标块：favicon / 上传图像优先（撑满行高），失败链式回退，字标兜底。
 *  抓取链：iconUrl → 目标站 /favicon.ico → 品牌色字标。
 *  字标只在候选全部失败后才出现——加载期间留白，否则 66 张图各 0.5～1s 的加载窗口里
 *  整屏都是首字母，看起来像图标全丢了。 */
function IconBlock({ tool }: { tool: Pick<ToolSite, "url" | "iconUrl" | "color" | "letter" | "name"> }) {
  const candidates: string[] = [];
  if (tool.iconUrl) candidates.push(tool.iconUrl);
  try {
    const direct = `https://${new URL(tool.url).hostname}/favicon.ico`;
    if (!candidates.includes(direct)) candidates.push(direct);
  } catch { /* 非法 url 时不追加候选 */ }
  const [idx, setIdx] = useState(0);
  const imgRef = useRef<HTMLImageElement>(null);
  // 图片若在 hydration 之前就失败，React 的 onError 接不住，这里补一刀。
  // 等一拍再查：还在下载的图 complete 为 false，不会误判成失败。
  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    const timer = setTimeout(() => {
      if (img.complete && img.naturalWidth <= 2) setIdx((i) => i + 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [idx]);
  const showImg = idx < candidates.length;
  return (
    <span
      aria-hidden
      className="relative flex w-16 shrink-0 items-center justify-center overflow-hidden select-none"
    >
      {!showImg && (
        <span className="text-2xl font-bold text-brand-navy dark:text-white">
          {tool.letter}
        </span>
      )}
      {showImg && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          key={candidates[idx]}
          src={candidates[idx]}
          alt=""
          width={44}
          height={44}
          decoding="async"
          onError={() => setIdx((i) => i + 1)}
          onLoad={(e) => {
            // 极小的占位图（s2 对无 favicon 站点返回 1×1）视为失败
            const img = e.currentTarget;
            if (img.naturalWidth <= 2) setIdx((i) => i + 1);
          }}
          className="absolute inset-0 h-full w-full object-contain p-2.5"
          referrerPolicy="no-referrer"
          draggable={false}
        />
      )}
    </span>
  );
}

/** 编辑态输入基样：仅描边提示可编辑，字号/字重随展示态字段另配 */
const editBase =
  "rounded border border-brand-border-subtle bg-card px-1.5 py-0.5 focus:outline-none focus:ring-2 focus:ring-brand-blue/30 placeholder:font-normal placeholder:tracking-normal placeholder:text-brand-text-muted/60";

/**
 * 行内编辑表单 —— 版式镜像展示态行：左侧图标列（可上传/重新获取 favicon）、
 * 中间 名称+分栏 / 网址 / 简介 与展示态同位同字号，右侧 保存/取消 取代展示态的 →。
 * `sectionEmphasis` 用于「新增工具」独立表单：分栏选择是这条横幅里唯一需要先决定的东西，
 * 弱化它就会重演「看着像往第一栏加」的老问题。
 */
function ToolRowEditor({
  sections,
  initial,
  defaultSectionId,
  sectionEmphasis = false,
  onSave,
  onCancel,
}: {
  sections: ToolSection[];
  initial: ToolSite | null;
  defaultSectionId?: string;
  sectionEmphasis?: boolean;
  onSave: (next: ToolSite) => void;
  onCancel: () => void;
}) {
  const { t } = useLang();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [iconErr, setIconErr] = useState("");
  const [draft, setDraft] = useState<ToolSite>(
    initial ?? {
      id: "",
      name: "",
      url: "https://",
      iconUrl: "",
      color: "#25547A",
      letter: "?",
      category: "",
      description: "",
    },
  );
  const sectionOptions = sections.length ? sections : [{ id: "__default", name: t("tools.section.default") }];
  const [sectionId, setSectionId] = useState(
    initial
      ? (sections.find((s) => s.name === initial.category)?.id ?? sectionOptions[0].id)
      : (defaultSectionId ?? sectionOptions[0].id),
  );
  const valid = draft.name.trim() && /^https?:\/\/.+\..+/.test(draft.url.trim());

  /** 图标统一由保存时的服务端现抓并转存 R2；前端不再预填 s2 热链（访客网络常不可达，会出破图） */
  function onUrlChange(url: string) {
    // 历史数据里若还留着 s2 热链，编辑时顺手清掉
    const iconUrl = draft.iconUrl.includes("google.com/s2/favicons") ? "" : draft.iconUrl;
    setDraft({ ...draft, url, iconUrl });
  }

  /** 上传自定义图标（复用站内通用图片上传接口） */
  async function onPickIcon(file: File | undefined) {
    if (!file) return;
    setIconErr("");
    setUploading(true);
    try {
      const result = await uploadImage(file, { endpoint: "/api/upload", type: "screenshot" });
      setDraft((d) => ({ ...d, iconUrl: result.url }));
    } catch (e) {
      setIconErr(e instanceof Error && e.message ? e.message : t("tools.errUpload"));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <ImageDropZone className="flex items-stretch rounded-none border-b border-brand-border-subtle bg-brand-surface/30" hint={t("upload.dropToUpload")} disabled={uploading} onFile={onPickIcon} onInvalid={setIconErr}>
      {/* 左：图标列（与展示态同宽），上传 / 重新获取 favicon */}
      <div className="flex w-16 shrink-0 flex-col items-center py-3.5">
        <IconBlock key={draft.iconUrl} tool={{ ...draft, letter: (draft.name.trim()[0] || "?").toUpperCase() }} />
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPT_ATTR}
          className="hidden"
          onChange={(e) => onPickIcon(e.target.files?.[0])}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
          className="mt-1.5 rounded-md border border-brand-blue/30 bg-brand-blue/5 px-1.5 py-1 text-[10px] font-semibold leading-4 text-brand-blue transition-colors hover:border-brand-blue/60 hover:bg-brand-blue/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 disabled:opacity-50"
        >
          {uploading ? t("tools.icon.uploading") : t("tools.icon.upload")}
        </button>
        <button
          type="button"
          onClick={() => setDraft({ ...draft, iconUrl: "" })}
          title={t("tools.icon.refetch")}
          aria-label={t("tools.icon.refetch")}
          className="mt-0.5 rounded-md px-1.5 py-0.5 text-xs leading-4 text-brand-text-muted transition-colors hover:bg-brand-blue/5 hover:text-brand-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40"
        >
          ⟳
        </button>
      </div>

      {/* 中：镜像展示态排版（名称+分栏 / 网址 / 简介） */}
      <div className="min-w-0 flex-1 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <input
            autoFocus
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            placeholder={t("tools.form.name")}
            aria-label={t("tools.form.name")}
            className={`${editBase} min-w-0 flex-1 text-sm font-semibold text-brand-text-heading`}
          />
          <select
            value={sectionId}
            onChange={(e) => setSectionId(e.target.value)}
            aria-label={t("tools.form.section")}
            className={`shrink-0 cursor-pointer rounded border px-1.5 py-0.5 text-[11px] focus:outline-none focus:ring-2 focus:ring-brand-blue/30 ${
              sectionEmphasis
                ? "border-brand-blue/40 bg-brand-blue/5 font-semibold text-brand-navy"
                : "border-brand-border-subtle bg-card text-brand-text-muted"
            }`}
          >
            {sectionOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <input
          value={draft.url}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder={t("tools.form.url")}
          aria-label={t("tools.form.url")}
          className={`${editBase} mt-1.5 w-full text-[11px] text-brand-text-muted ${draft.url && !/^https?:\/\/.+\..+/.test(draft.url.trim()) ? "border-red-400" : ""}`}
        />
        <textarea
          rows={2}
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          placeholder={t("tools.form.description")}
          aria-label={t("tools.form.description")}
          className={`${editBase} mt-1.5 w-full resize-y text-xs leading-5 text-brand-text-secondary`}
        />
        {iconErr ? <p className="mt-1 text-[11px] text-red-600">{iconErr}</p> : null}
      </div>

      {/* 右：保存 / 取消（占据展示态 → 箭头列的位置） */}
      <div className="flex shrink-0 flex-col items-center justify-center gap-1.5 px-3">
        <button
          type="button"
          disabled={!valid}
          onClick={() =>
            onSave({
              ...draft,
              id: draft.id || `tool-${Date.now().toString(36)}`,
              name: draft.name.trim(),
              url: draft.url.trim(),
              category: sectionOptions.find((s) => s.id === sectionId)?.name ?? t("tools.section.default"),
              description: draft.description.trim(),
              letter: (draft.name.trim()[0] || "?").toUpperCase(),
            })
          }
          className="btn-primary rounded-lg px-2.5 py-1 text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {t("tools.save")}
        </button>
        <button type="button" onClick={onCancel} className="text-xs text-brand-text-muted hover:text-brand-navy">
          {t("tools.cancel")}
        </button>
      </div>
    </ImageDropZone>
  );
}

/** 分栏名原位编辑：Enter/失焦确认，Esc/空值取消；样式贴近分栏标题本身 */
function SectionNameInput({
  initial,
  onCommit,
  onCancel,
}: {
  initial: string;
  onCommit: (name: string) => void;
  onCancel: () => void;
}) {
  const { t } = useLang();
  const [name, setName] = useState(initial);
  return (
    <input
      autoFocus
      value={name}
      onChange={(e) => setName(e.target.value)}
      onBlur={() => (name.trim() ? onCommit(name.trim()) : onCancel())}
      onKeyDown={(e) => {
        if (e.key === "Enter") name.trim() ? onCommit(name.trim()) : onCancel();
        if (e.key === "Escape") onCancel();
      }}
      placeholder={t("tools.section.name")}
      aria-label={t("tools.section.name")}
      className="w-44 rounded border-b-2 border-brand-blue bg-transparent px-0.5 text-xs font-bold uppercase tracking-widest text-brand-text-heading placeholder:font-normal placeholder:tracking-normal placeholder:text-brand-text-muted/60 focus:outline-none"
    />
  );
}

export default function ToolsClient({ initialData, isAdmin }: { initialData: ToolsData; isAdmin: boolean }) {
  const { t } = useLang();
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const [manageOpen, setManageOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ sectionId: string } | null>(null);
  const [addingGlobal, setAddingGlobal] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [addingSection, setAddingSection] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  // 拖拽排序状态：条目拖动与分栏拖动互斥，各自维护落点用于画插入线
  const [dragSiteId, setDragSiteId] = useState<string | null>(null);
  const [dragSectionId, setDragSectionId] = useState<string | null>(null);
  const [siteDrop, setSiteDrop] = useState<ToolSiteDropTarget | null>(null);
  const [sectionDrop, setSectionDrop] = useState<{ beforeId: string | null } | null>(null);

  const manageLabel = manageOpen ? t("tools.manageExit") : t("tools.manage");

  function persist(next: ToolsData) {
    const previous = data;
    setData(next);
    setError("");
    startTransition(async () => {
      try {
        const result = await saveToolsData(next);
        if (result?.error) {
          setData(previous); // 保存失败回滚本地乐观状态，避免界面与库不一致
          setError(result.error);
          return;
        }
        router.refresh();
      } catch {
        setData(previous);
        setError(t("tools.errSave"));
      }
    });
  }

  function clearDrag() {
    setDragSiteId(null);
    setDragSectionId(null);
    setSiteDrop(null);
    setSectionDrop(null);
  }

  function renameSection(section: ToolSection, name: string) {
    if (name === section.name) return;
    if (data.sections.some((s) => s.id !== section.id && s.name === name)) {
      setError(t("tools.section.duplicate"));
      return;
    }
    persist({
      sections: data.sections.map((s) => (s.id === section.id ? { ...s, name } : s)),
      // 分栏改名后，栏内条目同步归属新名
      sites: data.sites.map((site) => (site.category === section.name ? { ...site, category: name } : site)),
    });
  }

  function addSection(name: string) {
    if (data.sections.some((s) => s.name === name)) {
      setError(t("tools.section.duplicate"));
      return;
    }
    persist({
      sections: [...data.sections, { id: `sec-${Date.now().toString(36)}`, name }],
      sites: data.sites,
    });
  }

  function deleteSection(id: string) {
    persist({ sections: data.sections.filter((s) => s.id !== id), sites: data.sites });
  }

  /** 分栏上/下移一格（触屏上拖拽不可用时的等价操作） */
  function shiftSection(id: string, dir: -1 | 1) {
    const i = data.sections.findIndex((s) => s.id === id);
    if (i < 0) return;
    const j = i + dir;
    if (j < 0 || j >= data.sections.length) return;
    const next = [...data.sections];
    [next[i], next[j]] = [next[j], next[i]];
    persist({ ...data, sections: next });
  }

  const sitesOf = (section: ToolSection) => data.sites.filter((site) => site.category === section.name);
  // 展示态不渲染空分栏；管理模式下全部可见（含空栏，便于向其中添加 / 拖入）
  const visibleSections = isAdmin && manageOpen ? data.sections : data.sections.filter((s) => sitesOf(s).length > 0);
  const dragActive = isAdmin && manageOpen;
  const globalSectionId = data.sections[0]?.id ?? "__default";

  /** 提交条目落点：先比对顺序，没变就不打接口 */
  function commitSiteDrop() {
    const target = siteDrop;
    const id = dragSiteId;
    clearDrag();
    if (!target || !id) return;
    const next = moveToolSite(data, id, target);
    const unchanged =
      next.sites.length === data.sites.length &&
      next.sites.every((s, i) => s.id === data.sites[i].id && s.category === data.sites[i].category);
    if (!unchanged) persist(next);
  }

  /** 提交分栏落点 */
  function commitSectionDrop() {
    const target = sectionDrop;
    const id = dragSectionId;
    clearDrag();
    if (!target || !id) return;
    const next = moveToolSection(data, id, target.beforeId);
    const unchanged = next.sections.every((s, i) => s.id === data.sections[i].id);
    if (!unchanged) persist(next);
  }

  function siteDragStart(e: React.DragEvent, toolId: string) {
    setDragSiteId(toolId);
    setDragSectionId(null);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", toolId);
    // 用整行做拖动影像，光标抓的是把手、飞的是整行
    const row = (e.currentTarget as HTMLElement).closest("[data-tool-row]");
    if (row) e.dataTransfer.setDragImage(row, 28, 26);
  }

  /** 行级落点：光标在行的上半区 → 插到这一行之前；下半区 → 插到下一行之前（= 这一行之后） */
  function siteDragOver(e: React.DragEvent, section: ToolSection, selfId: string, nextId: string | null) {
    if (!dragSiteId) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const after = e.clientY - rect.top > rect.height / 2;
    setSiteDrop({ sectionName: section.name, beforeId: after ? nextId : selfId });
  }

  function sectionDragOver(e: React.DragEvent, section: ToolSection, nextSectionId: string | null) {
    if (!dragSiteId && !dragSectionId) return;
    e.preventDefault();
    e.stopPropagation();
    if (dragSiteId) {
      // 拖条目压到分栏标题上 = 放进该分栏末尾
      setSiteDrop({ sectionName: section.name, beforeId: null });
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const after = e.clientY - rect.top > rect.height / 2;
    setSectionDrop({ beforeId: after ? nextSectionId : section.id });
  }

  return (
    <div className="container mx-auto px-4 py-6 lg:py-10 animate-fade-in">
      <div className="mb-6 flex items-center justify-between gap-3 lg:mb-8">
        <div>
          <h1 className="text-3xl font-bold text-brand-navy">{t("page.tools.title")}</h1>
          <p className="mt-2 text-sm text-brand-text-secondary">{t("page.tools.description")}</p>
        </div>
        {isAdmin && (
          <span className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setRenamingId(null);
                setAdding(null);
                setAddingGlobal((v) => !v);
              }}
              title={t("tools.add")}
              aria-label={t("tools.add")}
              aria-expanded={addingGlobal}
              className={`btn-primary brand-add-control transition-colors focus-visible:ring-2 focus-visible:ring-brand-orange/40 focus-visible:ring-offset-2 ${
                addingGlobal ? "ring-2 ring-brand-orange/40 ring-offset-2" : ""
              }`}
            >
              <PlusIcon size={22} />
            </button>
            <button
              type="button"
              onClick={() => {
                setManageOpen((v) => !v);
                setEditingId(null);
                setAdding(null);
                setAddingGlobal(false);
                setRenamingId(null);
                setAddingSection(false);
                clearDrag();
              }}
              title={manageLabel}
              aria-label={manageLabel}
              aria-pressed={manageOpen}
              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 focus-visible:ring-offset-2 ${
                manageOpen
                  ? "border-brand-blue/40 bg-brand-blue/10 text-brand-blue"
                  : "border-brand-border-subtle bg-card text-brand-text-secondary hover:border-brand-blue/40 hover:text-brand-blue"
              }`}
            >
              <PencilIcon size={20} />
            </button>
          </span>
        )}
      </div>

      {/* 本站小工具：站内路由，不走 SiteSetting 外链数据 */}
      <section className="mx-auto mb-8 max-w-[60rem]">
        <h2 className="mb-2 pl-1 text-[10px] font-bold uppercase tracking-widest text-brand-text-muted/70">
          {t("tools.inhouse")}
        </h2>
        <Link
          href="/tools/draw"
          className="group flex items-center gap-4 rounded-xl border border-brand-border-subtle bg-card px-4 py-3.5 transition-colors hover:border-brand-blue/40 hover:bg-brand-surface/50"
        >
          <span
            aria-hidden
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#F2E7A4] text-[#3B3530] ring-1 ring-black/5"
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 20l4-1 11-11a2.1 2.1 0 0 0-3-3L5 16l-1 4Z" />
              <path d="M13.5 6.5l3 3" />
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold text-brand-text-heading transition-colors group-hover:text-[#3388BB]">
                {t("tools.inhouse.draw")}
              </span>
              <span className="shrink-0 rounded-full bg-brand-orange/10 px-1.5 py-0.5 text-[10px] font-medium text-brand-orange">
                {t("tools.inhouse.open")}
              </span>
            </span>
            <span className="mt-0.5 block text-xs leading-5 text-brand-text-secondary">
              {t("tools.inhouse.drawDesc")}
            </span>
          </span>
          <span
            aria-hidden
            className="shrink-0 text-2xl leading-none text-brand-text-muted/50 transition-all group-hover:translate-x-1 group-hover:text-[#3388BB]"
          >
            →
          </span>
        </Link>
      </section>

      {/* 60rem = 10rem 导航 + 2rem 间距 + 48rem 内容，加导航后条目宽度与改动前一致 */}
      <div className="mx-auto flex max-w-[60rem] gap-8">
        <CategoryNav
          sections={visibleSections}
          counts={Object.fromEntries(visibleSections.map((s) => [s.id, sitesOf(s).length]))}
        />
        <div className="min-w-0 flex-1">
        {visibleSections.map((section, sIdx) => {
          const items = sitesOf(section);
          const nextSectionId = visibleSections[sIdx + 1]?.id ?? null;
          // 落点高亮：条目落点=该栏末尾（且没有更具体的行级插入线时）；分栏落点=该栏标题上方插入线
          const appendTarget =
            !!dragSiteId && siteDrop?.sectionName === section.name && siteDrop.beforeId === null;
          const sectionDropTarget = !!dragSectionId && sectionDrop?.beforeId === section.id;
          return (
            <section key={section.id} id={section.id} className="mt-7 scroll-mt-24 first:mt-0">
              {/* 分栏标题：管理模式可拖拽排序 / 原位改名 / 添加条目 / 删除空栏 */}
              <div
                onDragOver={(e) => sectionDragOver(e, section, nextSectionId)}
                onDrop={(e) => {
                  if (!dragSiteId && !dragSectionId) return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (dragSiteId) commitSiteDrop();
                  else commitSectionDrop();
                }}
                className={`mb-1 flex h-7 items-center gap-2 rounded px-1 transition-colors ${
                  sectionDropTarget ? "border-t-2 border-brand-blue" : ""
                }`}
              >
                {isAdmin && manageOpen && (
                  <span
                    draggable
                    onDragStart={(e) => {
                      setDragSectionId(section.id);
                      setDragSiteId(null);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", section.id);
                    }}
                    onDragEnd={clearDrag}
                    title={t("tools.dragSection")}
                    aria-label={t("tools.dragSection")}
                    className="hidden cursor-grab text-brand-text-muted/60 transition-colors hover:text-brand-navy active:cursor-grabbing sm:inline-flex"
                  >
                    <GripIcon size={12} />
                  </span>
                )}
                {renamingId === section.id ? (
                  <SectionNameInput
                    initial={section.name}
                    onCommit={(name) => {
                      setRenamingId(null);
                      renameSection(section, name);
                    }}
                    onCancel={() => setRenamingId(null)}
                  />
                ) : (
                  <h2 className="text-xs font-bold uppercase tracking-widest text-brand-text-muted">{section.name}</h2>
                )}
                <span className="text-[10px] tabular-nums text-brand-text-muted/50">{items.length || ""}</span>
                {isAdmin && manageOpen && renamingId !== section.id && (
                  <span className="flex items-center gap-0.5">
                    {/* 触屏无 HTML5 拖拽，给一组上下移兜底 */}
                    <button
                      type="button"
                      disabled={sIdx === 0 || pending}
                      onClick={() => shiftSection(section.id, -1)}
                      title={t("tools.section.moveUp")}
                      aria-label={t("tools.section.moveUp")}
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-brand-text-muted transition-colors hover:bg-brand-blue/10 hover:text-brand-navy disabled:opacity-30 disabled:hover:bg-transparent sm:hidden"
                    >
                      <span aria-hidden className="text-xs leading-none">
                        ↑
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={sIdx === visibleSections.length - 1 || pending}
                      onClick={() => shiftSection(section.id, 1)}
                      title={t("tools.section.moveDown")}
                      aria-label={t("tools.section.moveDown")}
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-brand-text-muted transition-colors hover:bg-brand-blue/10 hover:text-brand-navy disabled:opacity-30 disabled:hover:bg-transparent sm:hidden"
                    >
                      <span aria-hidden className="text-xs leading-none">
                        ↓
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingId(section.id)}
                      title={t("tools.section.rename")}
                      aria-label={t("tools.section.rename")}
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-brand-text-muted transition-colors hover:bg-brand-blue/10 hover:text-brand-navy"
                    >
                      <PencilIcon size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setAddingGlobal(false);
                        setAdding({ sectionId: section.id });
                      }}
                      title={t("tools.add")}
                      aria-label={`${t("tools.add")}：${section.name}`}
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-brand-text-muted transition-colors hover:bg-brand-blue/10 hover:text-brand-navy"
                    >
                      <PlusIcon size={12} />
                    </button>
                    <button
                      type="button"
                      disabled={items.length > 0 || pending}
                      onClick={() => deleteSection(section.id)}
                      title={items.length > 0 ? t("tools.section.deleteBlocked") : t("tools.section.delete")}
                      aria-label={t("tools.section.delete")}
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-brand-text-muted transition-colors hover:bg-red-500/10 hover:text-red-600 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-brand-text-muted"
                    >
                      <span aria-hidden className="text-sm leading-none">
                        ×
                      </span>
                    </button>
                  </span>
                )}
              </div>

              <div
                onDragOver={(e) => {
                  if (!dragSiteId) return;
                  e.preventDefault();
                  setSiteDrop({ sectionName: section.name, beforeId: null });
                }}
                onDrop={(e) => {
                  if (!dragSiteId) return;
                  e.preventDefault();
                  commitSiteDrop();
                }}
                className={`border-t border-brand-border-subtle transition-colors ${
                  appendTarget ? "bg-brand-blue/[0.04] ring-1 ring-brand-blue/40" : ""
                }`}
              >
                {items.map((tool, i) => {
                  const nextItemId = items[i + 1]?.id ?? null;
                  const dropLine = !!dragSiteId && siteDrop?.beforeId === tool.id;
                  return editingId === tool.id ? (
                    <ToolRowEditor
                      key={tool.id}
                      sections={data.sections}
                      initial={tool}
                      onSave={(next) => {
                        setEditingId(null);
                        persist({ ...data, sites: data.sites.map((s) => (s.id === tool.id ? next : s)) });
                      }}
                      onCancel={() => setEditingId(null)}
                    />
                  ) : (
                    <div
                      key={tool.id}
                      data-tool-row
                      className={`group/row relative ${dragSiteId === tool.id ? "opacity-40" : ""}`}
                    >
                      {dropLine && (
                        <span aria-hidden className="pointer-events-none absolute inset-x-0 -top-px z-10 h-0.5 bg-brand-blue" />
                      )}
                      <a
                        href={tool.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onDragOver={(e) => siteDragOver(e, section, tool.id, nextItemId)}
                        onDrop={(e) => {
                          if (!dragSiteId) return;
                          e.preventDefault();
                          e.stopPropagation();
                          commitSiteDrop();
                        }}
                        className="flex items-stretch border-b border-brand-border-subtle cursor-pointer transition-colors hover:bg-brand-surface/50"
                      >
                        {dragActive && (
                          <span
                            draggable
                            onDragStart={(e) => siteDragStart(e, tool.id)}
                            onDragEnd={clearDrag}
                            onClick={(e) => {
                              // 把手不是链接，别顺手跳走
                              e.preventDefault();
                              e.stopPropagation();
                            }}
                            title={t("tools.dragSite")}
                            aria-label={t("tools.dragSite")}
                            className="flex w-6 shrink-0 cursor-grab items-center justify-center text-brand-text-muted/50 transition-colors hover:text-brand-navy active:cursor-grabbing"
                          >
                            <GripIcon />
                          </span>
                        )}
                        <IconBlock tool={tool} />
                        <span className="flex min-w-0 flex-1 items-center gap-4 px-4 py-3.5">
                          <span className="min-w-0 flex-1">
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="min-w-0 truncate text-sm font-semibold text-brand-text-heading transition-colors group-hover/row:text-[#3388BB]">
                                {tool.name}
                              </span>
                              <span className="min-w-0 truncate text-[11px] text-brand-text-muted">
                                {tool.url.replace(/^https?:\/\//, "")}
                              </span>
                            </span>
                            {tool.description && (
                              <span className="mt-0.5 block text-xs leading-5 text-brand-text-secondary break-words">
                                {tool.description}
                              </span>
                            )}
                          </span>
                          <span
                            aria-hidden
                            className="shrink-0 self-center text-2xl leading-none text-brand-text-muted/50 transition-all group-hover/row:translate-x-1 group-hover/row:text-[#3388BB]"
                          >
                            →
                          </span>
                        </span>
                      </a>
                      {isAdmin && manageOpen && (
                        <div className="-mt-px flex justify-end gap-1 border-b border-brand-border-subtle bg-brand-surface/40 px-3 py-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setAdding(null);
                              setAddingGlobal(false);
                              setEditingId(tool.id);
                            }}
                            className="rounded-lg px-2.5 py-1 text-xs text-brand-blue transition-colors hover:bg-brand-blue/10"
                          >
                            {t("tools.edit")}
                          </button>
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => persist({ ...data, sites: data.sites.filter((s) => s.id !== tool.id) })}
                            className="rounded-lg px-2.5 py-1 text-xs text-red-600 transition-colors hover:bg-red-500/10 disabled:opacity-50"
                          >
                            {t("tools.remove")}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {adding?.sectionId === section.id && isAdmin && (
                  <ToolRowEditor
                    sections={data.sections}
                    initial={null}
                    defaultSectionId={section.id}
                    onSave={(next) => {
                      setAdding(null);
                      persist({ ...data, sites: [...data.sites, next] });
                    }}
                    onCancel={() => setAdding(null)}
                  />
                )}

                {items.length === 0 && adding?.sectionId !== section.id && isAdmin && manageOpen && (
                  <p className="border-b border-brand-border-subtle px-4 py-3 text-xs text-brand-text-muted">
                    {t("tools.section.empty")}
                  </p>
                )}
              </div>
            </section>
          );
        })}

        {/* 顶部 + 的落地位置：独立横幅，不属于任何一栏，分栏由下拉显式指定 */}
        {addingGlobal && isAdmin && (
          <section className="mt-7 first:mt-0">
            <div className="mb-1 flex h-6 items-center gap-2 px-1">
              <h2 className="text-xs font-bold uppercase tracking-widest text-brand-navy">{t("tools.addTitle")}</h2>
            </div>
            <p className="mb-1.5 px-1 text-[11px] text-brand-text-muted">{t("tools.addHint")}</p>
            <div className="border-t border-brand-border-subtle">
              <ToolRowEditor
                sections={data.sections}
                initial={null}
                defaultSectionId={globalSectionId}
                sectionEmphasis
                onSave={(next) => {
                  setAddingGlobal(false);
                  persist({ ...data, sites: [...data.sites, next] });
                }}
                onCancel={() => setAddingGlobal(false)}
              />
            </div>
          </section>
        )}

        {/* 兜底：目标分栏当前未渲染（如空栏且非管理模式）时，新增表单落在列表末尾 */}
        {adding && isAdmin && !visibleSections.some((s) => s.id === adding.sectionId) && (
          <section className="mt-7 first:mt-0">
            <div className="border-t border-brand-border-subtle">
              <ToolRowEditor
                sections={data.sections}
                initial={null}
                defaultSectionId={adding.sectionId}
                onSave={(next) => {
                  setAdding(null);
                  persist({ ...data, sites: [...data.sites, next] });
                }}
                onCancel={() => setAdding(null)}
              />
            </div>
          </section>
        )}

        {/* 新增分栏（管理模式） */}
        {isAdmin && manageOpen && (
          addingSection ? (
            <div className="mt-7 px-1">
              <SectionNameInput
                initial=""
                onCommit={(name) => {
                  setAddingSection(false);
                  addSection(name);
                }}
                onCancel={() => setAddingSection(false)}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setAdding(null);
                setAddingGlobal(false);
                setAddingSection(true);
              }}
              className="mt-7 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-brand-border-subtle py-2.5 text-xs text-brand-text-muted transition-colors hover:border-brand-blue/50 hover:text-brand-navy"
            >
              <PlusIcon size={13} />
              {t("tools.section.add")}
            </button>
          )
        )}
        </div>
      </div>

      {error ? <p className="mt-4 text-center text-sm text-red-600">{error}</p> : null}
      {pending ? <p className="mt-4 text-center text-xs text-brand-text-muted">{t("common.processing")}</p> : null}
    </div>
  );
}
