"use client";

/**
 * 站内涂鸦画板。
 *
 * 两种承载：独立页（standalone）与全屏浮层（传 onClose）。
 * 画布三层叠放：纸张层 / 内容层 / 实时层。撤销只快照内容层，
 * 换纸、换纸纹都不会影响已画的笔迹。
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import localFont from "next/font/local";
import { useLang } from "@/lib/i18n/LangProvider";
import {
  BRUSH_MAX,
  BRUSH_MIN,
  INK_COLORS,
  PAPER_COLORS,
  getPaper,
  type PaperColorId,
} from "@/lib/draw/presets";
import {
  Stroke,
  composePng,
  drawTextBlock,
  floodFill,
  paintPaper,
  type BrushKind,
  type TipShape,
} from "@/lib/draw/engine";

const handFont = localFont({
  src: "../../fonts/draw/ZCOOLKuaiLe-subset.woff2",
  weight: "400",
  display: "swap",
  preload: false,
});

const DRAFT_KEY = "bugoo:draw:draft:v1";
const MAX_HISTORY = 10;
const SYSTEM_FONT = `"PingFang SC","Microsoft YaHei",system-ui,sans-serif`;
/** 手写抖动级别 0–4 → 实际抖动幅度（1 为默认手写感） */
const JITTER_LEVELS = [0, 0.7, 1.5, 2.6, 4] as const;

/** 按文本框宽度折行：西文按词、中文按字，显式换行保留 */
function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    if (!para) {
      out.push("");
      continue;
    }
    const tokens = para.match(/[A-Za-z0-9]+|\s+|./gu) ?? [para];
    let line = "";
    for (const tok of tokens) {
      const next = line + tok;
      if (line.trim() && ctx.measureText(next).width > maxW) {
        out.push(line.trimEnd());
        line = tok.trimStart();
      } else {
        line = next;
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}

/** 每支笔的出厂粗细：滑杆上有刻度，拖到附近会吸附，双击粗细标签可回到默认 */
const SIZE_DEFAULTS: Record<BrushKind, number> = {
  nib: 16,
  dippen: 12,
  fineline: 5,
  binary: 12,
  pencil: 8,
  crayon: 30,
  marker: 24,
  eraser: 36,
};
/** 吸附半径（滑杆单位，1–120 的刻度） */
const SIZE_SNAP = 4;
/**
 * 每支笔的出厂笔头：笔头形状现在是每支笔各自记住的，
 * 不给默认值的话全局默认的「圆头」会把鸭嘴笔的扁头、二值笔的方格全改掉。
 */
const TIP_DEFAULTS: Record<BrushKind, TipShape> = {
  pencil: "round",
  crayon: "round",
  marker: "round",
  dippen: "round",
  fineline: "round",
  eraser: "round",
  /** 鸭嘴笔本身就是扁头 */
  nib: "flat",
  /** 像素格天然是方的 */
  binary: "square",
};
/** 透明度对这几支蘸墨笔生效；橡皮、填色、文字不参与 */
const OPACITY_TOOLS: ReadonlySet<Tool> = new Set(["nib", "dippen", "fineline", "binary", "pencil", "crayon", "marker"]);

type Tool = BrushKind | "fill" | "text";

interface Draft {
  paper: PaperColorId;
  grain?: number;
  content: string;
  at: number;
}

/** 已提交的文字块，用于文字工具下再次点选编辑 */
interface TextBlock {
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  color: string;
  family: string;
  /** 抖动级别 0–4（JITTER_LEVELS 下标） */
  jitter: number;
  value: string;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export interface DrawBoardProps {
  title?: string;
  submitLabel?: string;
  standalone?: boolean;
  onClose?: () => void;
  /** 传入则显示「插入」按钮，把 PNG 交给调用方（上传/落库）；不传则只提供下载 */
  onSubmit?: (file: File) => void | Promise<void>;
}

const TOOL_ICONS: Record<Tool, React.ReactNode> = {
  pencil: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 20l4-1 11-11a2.1 2.1 0 0 0-3-3L5 16l-1 4Z" />
      <path d="M13.5 6.5l3 3" />
    </svg>
  ),
  crayon: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 3h6l2 5-2 11H9L7 8l2-5Z" />
      <path d="M7 8h10" />
    </svg>
  ),
  marker: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 21h8" />
      <path d="M10 17V9l2-5 2 5v8a2 2 0 0 1-2 2h0a2 2 0 0 1-2-2Z" />
    </svg>
  ),
  nib: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M13.5 2.8 20 9.3 8.8 20.5H4v-4.8L13.5 2.8Z" />
      <path d="M13.5 2.8 11 11l9-1.7" />
    </svg>
  ),
  dippen: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 2.4c3 0 5.2 2.3 5.2 5.3 0 1.1-.3 2.1-.9 3L12 21.6 7.7 10.7c-.6-.9-.9-1.9-.9-3 0-3 2.2-5.3 5.2-5.3Z" />
      <path d="M12 8.6v7.3" />
      <circle cx="12" cy="8.6" r="1" />
    </svg>
  ),
  fineline: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 2.5 14 15l-2 6.5L10 15l2-12.5Z" />
      <path d="M5 21h14" strokeWidth="1" strokeDasharray="1 1.8" />
    </svg>
  ),
  binary: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="none" aria-hidden>
      <path d="M4 4h4v4H4zM10 10h4v4h-4zM16 4h4v4h-4zM4 16h4v4H4zM16 16h4v4h-4z" />
    </svg>
  ),
  eraser: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 15l6-6 8 8-2 2H6l-2-2Z" />
      <path d="M10 9l4-4 6 6-4 4" />
      <path d="M9 20h11" />
    </svg>
  ),
  fill: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12l7-7 7 7-7 7-7-7Z" />
      <path d="M12 5l-4 12" />
      <path d="M20 16c0 1.5 1 2.5 1 2.5s1-1 1-2.5a1 1 0 0 0-2 0Z" />
    </svg>
  ),
  text: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 6V4h14v2" />
      <path d="M12 4v16" />
      <path d="M9 20h6" />
    </svg>
  ),
};

// 分组呼应 SAI 的笔刷习惯：墨水笔 / 手绘笔 / 工具
const TOOL_GROUPS: Tool[][] = [
  ["nib", "dippen", "fineline", "binary"],
  ["pencil", "crayon", "marker"],
  ["eraser", "fill", "text"],
];

const TIP_SHAPES: TipShape[] = ["round", "flat", "square"];

const TIP_ICONS: Record<TipShape, React.ReactNode> = {
  round: (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden>
      <circle cx="12" cy="12" r="6.5" fill="currentColor" />
    </svg>
  ),
  flat: (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden>
      <rect x="3.5" y="9.5" width="17" height="5" rx="0.5" fill="currentColor" transform="rotate(-24 12 12)" />
    </svg>
  ),
  square: (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden>
      <rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor" />
    </svg>
  ),
};

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="rounded-[3px] border border-brand-border-subtle bg-brand-surface/60 px-1 py-px font-sans text-[9px] leading-none text-brand-text-secondary">
      {children}
    </kbd>
  );
}

function MouseIcon({ pressed = false }: { pressed?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="12" height="15" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
      <rect x="6" y="2.5" width="12" height="19" rx="6" />
      <path d="M12 2.5v6" />
      {pressed && <path d="M6.6 8.2h4.8V3.2a5.4 5.4 0 0 0-4.8 5Z" fill="currentColor" stroke="none" />}
    </svg>
  );
}

export default function DrawBoard({
  title,
  submitLabel,
  standalone = false,
  onClose,
  onSubmit,
}: DrawBoardProps) {
  const { t } = useLang();
  const modal = Boolean(onClose) && !standalone;

  const paperRef = useRef<HTMLCanvasElement>(null);
  const contentRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const fitRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLSpanElement>(null);

  const undoRef = useRef<ImageData[]>([]);
  const redoRef = useRef<ImageData[]>([]);
  const strokeRef = useRef<Stroke | null>(null);
  const strokeOnLiveRef = useRef(true);
  const saveTimer = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const textBlocksRef = useRef<TextBlock[]>([]);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ dist: number; z: number } | null>(null);
  const zoomRef = useRef({ z: 1, tx: 0, ty: 0 });
  const copiedTimer = useRef<number | null>(null);
  /** 每支笔各自记住上次用的粗细与透明度，切笔时恢复 */
  const sizeByToolRef = useRef<Partial<Record<Tool, number>>>({ ...SIZE_DEFAULTS });
  const opacityByToolRef = useRef<Partial<Record<Tool, number>>>({});
  /** 笔头形状同样按笔记住：鸭嘴笔默认扁头、二值笔默认方头，切过去时不能被别支笔的设置覆盖 */
  const tipByToolRef = useRef<Partial<Record<Tool, TipShape>>>({ ...TIP_DEFAULTS });
  const sizeDraggingRef = useRef(false);

  const [mounted, setMounted] = useState(false);
  /** 全屏画布：挂载时按舞台可用区域定一次逻辑尺寸 */
  const [canvas, setCanvas] = useState({ w: 0, h: 0 });
  const [paperId, setPaperId] = useState<PaperColorId>("white");
  const [grain, setGrain] = useState(55);
  const [tool, setTool] = useState<Tool>("crayon");
  const [color, setColor] = useState<string>(INK_COLORS[0]);
  const [size, setSize] = useState(SIZE_DEFAULTS.crayon);
  const [opacity, setOpacity] = useState(100);
  const [tipShape, setTipShape] = useState<TipShape>(TIP_DEFAULTS.crayon);
  const [textSize, setTextSize] = useState(64);
  const [textJitter, setTextJitter] = useState(2);
  const [useHandFont, setUseHandFont] = useState(true);
  const [handFamily, setHandFamily] = useState("");
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [view, setView] = useState({ w: 0, h: 0 });
  const [editing, setEditing] = useState<{ x: number; y: number; value: string; block?: TextBlock } | null>(null);
  /** 文本框初始宽度（画布坐标，单位 px）：新文本给短一些，右下角可拖宽 */
  const [textEditW, setTextEditW] = useState(0);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [hasInk, setHasInk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState({ z: 1, tx: 0, ty: 0 });
  const [copied, setCopied] = useState(false);

  const cw = canvas.w;
  const ch = canvas.h;

  const contentCtx = useCallback(() => contentRef.current?.getContext("2d") ?? null, []);

  const applyZoom = useCallback((next: { z: number; tx: number; ty: number }) => {
    zoomRef.current = next;
    setZoom(next);
  }, []);

  /** 以视口坐标 (clientX, clientY) 下的画布点为锚点缩放视野；
   *  视野卡在画幅内：最小 100%（画幅铺满框），放大后纸边不会缩进画幅里 */
  const applyZoomAt = useCallback(
    (clientX: number, clientY: number, targetZ: number) => {
      const live = liveRef.current;
      if (!live) return;
      const rect = live.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cur = zoomRef.current;
      const z1 = clamp(targetZ, 1, 6);
      const w = rect.width / cur.z;
      const h = rect.height / cur.z;
      const cx = (clientX - rect.left) / rect.width;
      const cy = (clientY - rect.top) / rect.height;
      const left = rect.left - cur.tx;
      const top = rect.top - cur.ty;
      const tx = clamp(clientX - cx * w * z1 - left, w * (1 - z1), 0);
      const ty = clamp(clientY - cy * h * z1 - top, h * (1 - z1), 0);
      applyZoom({ z: z1, tx, ty });
    },
    [applyZoom],
  );

  const resetZoom = useCallback(() => applyZoom({ z: 1, tx: 0, ty: 0 }), [applyZoom]);

  const syncHistory = useCallback(() => {
    setUndoCount(undoRef.current.length);
    setRedoCount(redoRef.current.length);
  }, []);

  const pushUndo = useCallback(() => {
    const ctx = contentCtx();
    if (!ctx) return;
    undoRef.current.push(ctx.getImageData(0, 0, cw, ch));
    if (undoRef.current.length > MAX_HISTORY) undoRef.current.shift();
    redoRef.current = [];
    syncHistory();
  }, [contentCtx, cw, ch, syncHistory]);

  const dropUndo = useCallback(() => {
    undoRef.current.pop();
    syncHistory();
  }, [syncHistory]);

  /** 关浮层/插入前立即落盘，避免最后 900ms 的笔迹留在防抖窗口里丢掉 */
  const flushSave = useCallback(() => {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const content = contentRef.current;
    if (!content) return;
    try {
      const payload: Draft = {
        paper: paperId,
        grain,
        content: content.toDataURL("image/webp", 0.82),
        at: Date.now(),
      };
      localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
      setSavedAt(payload.at);
    } catch {
      /* 容量不足时放弃存档，不影响画画 */
    }
  }, [grain, paperId]);

  const scheduleSave = useCallback(() => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(flushSave, 900);
  }, [flushSave]);

  const handleClose = useCallback(() => {
    flushSave();
    onClose?.();
  }, [flushSave, onClose]);

  // 全屏画布：首次挂载按舞台可用区域定逻辑尺寸（之后只做等比缩放显示）
  // 浮层/全屏都经 portal 挂载，首次 effect 时 ref 还是空的，mounted 之后重跑一次
  useEffect(() => {
    if (!mounted || canvas.w > 0) return;
    const el = fitRef.current;
    if (!el) return;
    const w = Math.floor(el.clientWidth);
    const h = Math.floor(el.clientHeight);
    if (w < 40 || h < 40) return;
    setCanvas({ w, h });
  }, [canvas.w, mounted]);

  // 画布尺寸确定/变化：三层画布一起改尺寸（内容层被清空），历史记账清零
  useEffect(() => {
    if (!mounted || !cw || !ch) return;
    for (const c of [paperRef.current, contentRef.current, liveRef.current]) {
      if (!c) continue;
      c.width = cw;
      c.height = ch;
    }
    undoRef.current = [];
    redoRef.current = [];
    textBlocksRef.current = [];
    resetZoom();
    setUndoCount(0);
    setRedoCount(0);
    setHasInk(false);
  }, [ch, cw, mounted, resetZoom]);

  // 纸张与纸纹只影响纸张层
  useEffect(() => {
    if (!mounted || !cw || !ch) return;
    const paper = paperRef.current;
    if (!paper) return;
    paintPaper(paper, getPaper(paperId).hex, grain / 100);
  }, [ch, cw, grain, mounted, paperId]);

  // 画布显示尺寸：等比塞进舞台（窗口变化时按比例缩放显示，不改逻辑尺寸）
  useEffect(() => {
    if (!mounted || !cw || !ch) return;
    const el = fitRef.current;
    if (!el) return;
    const measure = () => {
      const availW = el.clientWidth;
      const availH = el.clientHeight;
      if (!availW || !availH) return;
      const scale = Math.min(availW / cw, availH / ch);
      setView({
        w: Math.max(120, Math.floor(cw * scale)),
        h: Math.max(120, Math.floor(ch * scale)),
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ch, cw, mounted]);

  // 滚轮：缩放视野（以指针为锚）；Ctrl/Cmd+滚轮：调画笔粗细或字号
  useEffect(() => {
    if (!mounted) return;
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const dir = e.deltaY > 0 ? -1 : 1;
        if (tool === "text") setTextSize((s) => clamp(s + dir * 4, 24, 180));
        else
          setSize((s) => {
            const v = clamp(s + dir * 2, BRUSH_MIN, BRUSH_MAX);
            sizeByToolRef.current[tool] = v;
            return v;
          });
        return;
      }
      applyZoomAt(e.clientX, e.clientY, zoomRef.current.z * Math.exp(-e.deltaY * 0.0015));
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [applyZoomAt, mounted, tool]);

  useEffect(() => {
    setMounted(true);
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Draft;
        if (parsed?.content) {
          if (typeof parsed.grain === "number") setGrain(parsed.grain);
          setDraft(parsed);
        }
      }
    } catch {
      /* 解析失败当作没有草稿 */
    }
  }, []);

  // 手写体只在选中文字工具时才挂载，避免每次打开画板都下载 800KB 字体
  useEffect(() => {
    if (tool !== "text") return;
    const el = probeRef.current;
    if (!el) return;
    const fam = getComputedStyle(el).fontFamily;
    if (fam) setHandFamily(fam);
  }, [tool]);

  useEffect(() => {
    if (!modal && !standalone) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [modal, standalone]);

  const undo = useCallback(() => {
    const ctx = contentCtx();
    const stack = undoRef.current;
    if (!ctx || stack.length === 0) return;
    redoRef.current.push(ctx.getImageData(0, 0, cw, ch));
    const snapshot = stack.pop();
    if (snapshot) ctx.putImageData(snapshot, 0, 0);
    textBlocksRef.current = [];
    syncHistory();
    scheduleSave();
  }, [contentCtx, cw, ch, scheduleSave, syncHistory]);

  const redo = useCallback(() => {
    const ctx = contentCtx();
    const stack = redoRef.current;
    if (!ctx || stack.length === 0) return;
    undoRef.current.push(ctx.getImageData(0, 0, cw, ch));
    const snapshot = stack.pop();
    if (snapshot) ctx.putImageData(snapshot, 0, 0);
    textBlocksRef.current = [];
    syncHistory();
    scheduleSave();
  }, [contentCtx, cw, ch, scheduleSave, syncHistory]);

  const doClear = useCallback(() => {
    const ctx = contentCtx();
    if (!ctx) return;
    pushUndo();
    ctx.clearRect(0, 0, cw, ch);
    textBlocksRef.current = [];
    setHasInk(false);
    scheduleSave();
  }, [contentCtx, cw, ch, pushUndo, scheduleSave]);

  const clearAll = useCallback(() => {
    if (!contentCtx()) return;
    if (hasInk) {
      setConfirmingClear(true);
      return;
    }
    doClear();
  }, [contentCtx, hasInk, doClear]);

  const restoreDraft = useCallback(() => {
    if (!draft || !cw || !ch) return;
    setPaperId(draft.paper);
    if (typeof draft.grain === "number") setGrain(draft.grain);
    const img = new Image();
    img.onload = () => {
      const content = contentRef.current;
      const ctx = content?.getContext("2d");
      if (!content || !ctx) return;
      // 旧草稿可能来自其他画幅，等比放进当前全屏画布中央
      const s = Math.min(content.width / img.width, content.height / img.height, 1);
      const dw = Math.round(img.width * s);
      const dh = Math.round(img.height * s);
      ctx.drawImage(img, Math.round((content.width - dw) / 2), Math.round((content.height - dh) / 2), dw, dh);
      textBlocksRef.current = [];
      setHasInk(true);
    };
    img.src = draft.content;
    setDraft(null);
  }, [ch, cw, draft]);

  const discardDraft = useCallback(() => {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
    setDraft(null);
  }, []);

  const ensureHandFont = useCallback(async () => {
    if (!handFamily) return;
    try {
      await document.fonts.load(`64px ${handFamily}`, "手绘");
    } catch {
      /* 字体加载失败就用回退字体画 */
    }
  }, [handFamily]);

  const commitText = useCallback(async () => {
    const ed = editing;
    if (!ed) return;
    const text = ed.value.replace(/\s+$/, "");
    if (!text.trim()) {
      setEditing(null);
      return;
    }
    const ctx = contentCtx();
    if (!ctx) return;
    const family = useHandFont && handFamily ? handFamily : SYSTEM_FONT;
    if (useHandFont) await ensureHandFont();
    // 按文本框实际宽度折行（用户拖窄了就折行，拖宽了就少折）
    const sc = view.w > 0 && cw > 0 ? view.w / cw : 1;
    const el = textAreaRef.current;
    const boxW =
      el && el.clientWidth > 0
        ? Math.max(textSize * 0.8, (el.clientWidth - 8) / sc)
        : textEditW || textSize * 8;
    ctx.save();
    ctx.font = `${textSize}px ${family}`;
    const lines = wrapText(ctx, text, boxW);
    ctx.restore();
    const wrapped = lines.join("\n");
    pushUndo();
    if (ed.block) {
      const pad = ed.block.size * 0.35;
      ctx.clearRect(ed.block.x - pad, ed.block.y - pad, ed.block.w + pad * 2, ed.block.h + pad * 2);
    }
    drawTextBlock(ctx, {
      text: wrapped,
      x: ed.x,
      y: ed.y,
      size: textSize,
      color,
      family,
      jitter: JITTER_LEVELS[textJitter] ?? 1.5,
    });
    ctx.save();
    ctx.font = `${textSize}px ${family}`;
    let width = 0;
    for (const line of lines) width = Math.max(width, ctx.measureText(line).width);
    ctx.restore();
    const block: TextBlock = {
      x: ed.x,
      y: ed.y,
      w: Math.max(width, textSize * 0.5),
      h: (lines.length - 1) * textSize * 1.32 + textSize * 1.12,
      size: textSize,
      color,
      family,
      jitter: textJitter,
      value: wrapped,
    };
    textBlocksRef.current = [...textBlocksRef.current.filter((b) => b !== ed.block), block];
    setEditing(null);
    setHasInk(true);
    scheduleSave();
  }, [
    color,
    contentCtx,
    editing,
    ensureHandFont,
    handFamily,
    pushUndo,
    scheduleSave,
    textJitter,
    textSize,
    textEditW,
    useHandFont,
    cw,
    view,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing) return;
      if (confirmingClear) {
        if (e.key === "Escape") {
          e.preventDefault();
          setConfirmingClear(false);
        }
        return;
      }
      const meta = e.ctrlKey || e.metaKey;
      if (meta && !e.altKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (meta && !e.altKey && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (e.key === "Escape" && onClose) handleClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmingClear, editing, handleClose, onClose, redo, undo]);

  // 文本框高度随内容长高，宽度交给右下角的拖拽柄
  useLayoutEffect(() => {
    const el = textAreaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [editing]);

  function toLocalXY(clientX: number, clientY: number) {
    const canvas = liveRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * cw,
      y: ((clientY - rect.top) / rect.height) * ch,
    };
  }

  function toLocal(e: React.PointerEvent<HTMLCanvasElement>) {
    return toLocalXY(e.clientX, e.clientY);
  }

  /** 双指落下：放弃正在进行的这一笔（已在 live 层的笔迹丢弃并退回快照） */
  function abortStroke() {
    const stroke = strokeRef.current;
    if (!stroke) return;
    stroke.finish();
    strokeRef.current = null;
    liveRef.current?.getContext("2d")?.clearRect(0, 0, cw, ch);
    if (strokeOnLiveRef.current) dropUndo();
  }

  function findTextBlock(x: number, y: number): TextBlock | null {
    const blocks = textBlocksRef.current;
    for (let i = blocks.length - 1; i >= 0; i--) {
      const b = blocks[i];
      const pad = b.size * 0.3;
      if (x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad) return b;
    }
    return null;
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (busy) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      abortStroke();
      const pts = Array.from(pointersRef.current.values());
      pinchRef.current = {
        dist: Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)),
        z: zoomRef.current.z,
      };
      return;
    }
    if (pointersRef.current.size > 2) return;
    if (editing) {
      void commitText();
      return;
    }
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const pt = toLocal(e);

    if (tool === "text") {
      const hit = findTextBlock(pt.x, pt.y);
      if (hit) {
        setColor(hit.color);
        setTextSize(hit.size);
        setTextJitter(hit.jitter);
        setUseHandFont(hit.family !== SYSTEM_FONT);
        setTextEditW(Math.max(hit.w + hit.size * 0.2, hit.size * 2));
        setEditing({ x: hit.x, y: hit.y, value: hit.value, block: hit });
      } else {
        setTextEditW(textSize * 6);
        setEditing({ x: pt.x, y: pt.y, value: "" });
      }
      return;
    }

    const ctx = contentCtx();
    const live = liveRef.current;
    if (!ctx || !live) return;

    pushUndo();

    if (tool === "fill") {
      const ok = floodFill(paperRef.current!, contentRef.current!, Math.floor(pt.x), Math.floor(pt.y), color);
      if (ok) {
        setHasInk(true);
        scheduleSave();
      } else {
        dropUndo();
      }
      return;
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 个别触控设备不允许捕获时会话仍可用 */
    }
    strokeOnLiveRef.current = tool !== "eraser";
    const strokeCtx = (tool === "eraser" ? ctx : live.getContext("2d")!) ?? ctx;
    strokeRef.current = new Stroke(strokeCtx, {
      kind: tool,
      color,
      size,
      seed: Math.floor(Math.random() * 1e9),
      tip: tipShape,
      opacity: opacity / 100,
    });
    strokeRef.current.begin(pt.x, pt.y, e.pressure || 0.5);
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    const pinch = pinchRef.current;
    if (pinch && pointersRef.current.size >= 2) {
      const [a, b] = Array.from(pointersRef.current.values());
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      applyZoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, pinch.z * (dist / pinch.dist));
      return;
    }
    const stroke = strokeRef.current;
    if (!stroke) return;
    // 触屏/数位笔高频事件会被合并上报，逐点补画才不留折角
    const native = e.nativeEvent;
    const coalesced = typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [];
    if (coalesced.length > 1) {
      for (const ev of coalesced) {
        const p = toLocalXY(ev.clientX, ev.clientY);
        stroke.move(p.x, p.y, ev.pressure || e.pressure || 0.5);
      }
      return;
    }
    const pt = toLocal(e);
    stroke.move(pt.x, pt.y, e.pressure || 0.5);
  }

  function finishStroke(e: React.PointerEvent<HTMLCanvasElement>) {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    const stroke = strokeRef.current;
    if (!stroke) return;
    stroke.finish();
    strokeRef.current = null;
    const ctx = contentCtx();
    const live = liveRef.current;
    if (ctx && live) {
      if (strokeOnLiveRef.current) ctx.drawImage(live, 0, 0);
      live.getContext("2d")?.clearRect(0, 0, cw, ch);
    }
    setHasInk(true);
    scheduleSave();
  }

  async function exportPng(): Promise<Blob> {
    const paper = paperRef.current;
    const content = contentRef.current;
    if (!paper || !content) throw new Error("画布未就绪");
    return composePng(paper, content);
  }

  async function handleDownload() {
    try {
      setBusy(true);
      setError("");
      const blob = await exportPng();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `doodle-${new Date().toISOString().slice(0, 10)}.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("draw.errExport"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    try {
      setBusy(true);
      setError("");
      const blob = await exportPng();
      if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
        throw new Error(t("draw.errCopy"));
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setCopied(true);
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1600);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("draw.errCopy"));
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit() {
    if (!onSubmit) {
      void handleDownload();
      return;
    }
    try {
      setBusy(true);
      setError("");
      const blob = await exportPng();
      const file = new File([blob], `doodle-${Date.now()}.png`, { type: "image/png" });
      await onSubmit(file);
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("draw.errUpload"));
    } finally {
      setBusy(false);
    }
  }

  function rememberSize(v: number) {
    setSize(v);
    if (tool !== "text") sizeByToolRef.current[tool] = v;
  }

  function rememberOpacity(v: number) {
    setOpacity(v);
    if (OPACITY_TOOLS.has(tool)) opacityByToolRef.current[tool] = v;
  }

  function rememberTip(v: TipShape) {
    setTipShape(v);
    if (tool !== "fill" && tool !== "text") tipByToolRef.current[tool] = v;
  }

  function selectTool(next: Tool) {
    if (editing) void commitText();
    if (tool !== "text") sizeByToolRef.current[tool] = size;
    if (OPACITY_TOOLS.has(tool)) opacityByToolRef.current[tool] = opacity;
    if (tool !== "fill" && tool !== "text") tipByToolRef.current[tool] = tipShape;
    if (next !== tool) {
      if (next !== "text") {
        const rememberedSize = sizeByToolRef.current[next];
        if (rememberedSize != null) setSize(rememberedSize);
      }
      setOpacity(opacityByToolRef.current[next] ?? 100);
      if (next !== "fill" && next !== "text") {
        setTipShape(tipByToolRef.current[next] ?? TIP_DEFAULTS[next]);
      }
    }
    setTool(next);
  }

  const scale = view.w > 0 && cw > 0 ? view.w / cw : 1;
  const activeSize = tool === "text" ? textSize : size;
  const sizeDefault = tool === "text" || tool === "fill" ? null : SIZE_DEFAULTS[tool];
  const showOpacity = OPACITY_TOOLS.has(tool);

  const panel = (
    <div
      onDragStart={(e) => e.preventDefault()}
      className={`relative select-none overscroll-none bg-brand-surface-page [-webkit-touch-callout:none] ${
        modal
          ? "flex h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-brand-border-subtle shadow-2xl"
          : standalone
            ? "flex h-full w-full flex-col overflow-hidden"
            : "flex h-[min(78vh,52rem)] min-h-[26rem] flex-col overflow-hidden rounded-2xl border border-brand-border-subtle shadow-sm"
      }`}
    >
      {/* 标题栏：菜单顶框 */}
      <div className="relative z-10 flex items-center justify-between gap-3 border-b border-brand-border-subtle bg-brand-surface-page px-4 py-2.5">
        <div className="flex items-baseline gap-2">
          <h2 className="text-sm font-semibold text-brand-blue">{title ?? t("draw.title")}</h2>
          {savedAt && <span className="text-[11px] text-brand-text-muted">{t("draw.draft.autoSaved")}</span>}
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={handleClose}
            disabled={busy}
            className="rounded-lg px-3 py-2 text-sm text-brand-text-muted transition-colors hover:text-brand-text-body disabled:opacity-40 md:px-2 md:py-1"
            aria-label={t("draw.close")}
          >
            ✕
          </button>
        ) : standalone ? (
          <Link
            href="/tools"
            className="rounded-lg border border-brand-border-subtle bg-card px-3.5 py-2 text-xs text-brand-text-secondary transition-colors hover:border-[#8FC1DF] hover:text-brand-blue md:px-3 md:py-1.5"
          >
            ← {t("draw.exit")}
          </Link>
        ) : null}
      </div>

      {/* 工具栏：笔刷 / 颜色 / 粗细 / 不透明度 / 抖动（文字工具时换成字号与字体）
          手机上一行横滑的笔刷颜色条 + 一行参数；桌面端 md:contents 恢复成整行换排 */}
      <div className="relative z-10 flex flex-wrap items-center gap-x-1.5 gap-y-2 border-b border-brand-border-subtle bg-brand-surface-page px-2 py-2">
        <div className="flex w-full min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:contents">
          <div className="flex shrink-0 flex-nowrap items-center gap-1 md:flex-wrap">
            {TOOL_GROUPS.map((group) => (
              <div key={group[0]} className="flex shrink-0 items-center gap-0.5 rounded-lg border border-brand-border-subtle bg-card p-0.5">
                {group.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectTool(id)}
                    aria-pressed={tool === id}
                    aria-label={t(`draw.tool.${id}` as const)}
                    title={t(`draw.tool.${id}` as const)}
                    className={`flex items-center gap-1 rounded-md px-[7px] py-2 text-xs transition-colors md:px-1 md:py-1.5 ${
                      tool === id
                        ? "bg-brand-surface text-brand-blue shadow-sm"
                        : "text-brand-text-muted hover:text-brand-blue"
                    }`}
                  >
                    {TOOL_ICONS[id]}
                    <span className="hidden md:inline">{t(`draw.tool.${id}` as const)}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>

          <div
            role="group"
            aria-label={t("draw.tip")}
            className="flex shrink-0 items-center gap-0.5 rounded-lg border border-brand-border-subtle bg-card p-0.5"
          >
          {TIP_SHAPES.map((shape) => (
            <button
              key={shape}
              type="button"
              onClick={() => rememberTip(shape)}
              aria-pressed={tipShape === shape}
              aria-label={t(`draw.tip.${shape}` as const)}
              title={t(`draw.tip.${shape}` as const)}
              className={`grid h-9 w-9 place-items-center rounded-md transition-colors md:h-7 md:w-7 ${
                tipShape === shape
                  ? "bg-brand-surface text-brand-blue shadow-sm"
                  : "text-brand-text-muted hover:text-brand-blue"
              }`}
            >
              {TIP_ICONS[shape]}
            </button>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-brand-border-subtle bg-card px-1.5 py-1">
          {INK_COLORS.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => setColor(hex)}
              aria-label={hex}
              aria-pressed={color.toLowerCase() === hex.toLowerCase()}
              style={{ background: hex }}
              className={`h-[22px] w-[22px] rounded-full ring-1 ring-black/15 transition-transform md:h-5 md:w-5 ${
                color.toLowerCase() === hex.toLowerCase() ? "scale-110 ring-2 ring-[#8FC1DF]" : ""
              }`}
            />
          ))}
          <label
            className="relative h-[22px] w-[22px] cursor-pointer overflow-hidden rounded-full ring-1 ring-black/15 md:h-5 md:w-5"
            style={{ background: color }}
            title={t("draw.color")}
          >
            <span className="pointer-events-none absolute inset-0 grid place-items-center text-[9px] text-white/80">+</span>
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
              aria-label={t("draw.color")}
            />
          </label>
        </div>

        <div className="mt-1.5 flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 md:mt-0 md:contents">
        <label
          className="flex items-center gap-1.5 text-[11px] text-brand-text-muted"
          title={sizeDefault != null ? `${sizeDefault} · ${t("draw.sizeReset")}` : undefined}
          onDoubleClick={() => {
            if (sizeDefault != null) rememberSize(sizeDefault);
          }}
        >
          {tool === "text" ? t("draw.text.size") : t("draw.size")}
          <span className="relative inline-flex items-center">
            <input
              type="range"
              min={tool === "text" ? 24 : BRUSH_MIN}
              max={tool === "text" ? 180 : BRUSH_MAX}
              value={activeSize}
              onPointerDown={() => {
                sizeDraggingRef.current = true;
              }}
              onPointerUp={() => {
                sizeDraggingRef.current = false;
              }}
              onPointerCancel={() => {
                sizeDraggingRef.current = false;
              }}
              onLostPointerCapture={() => {
                sizeDraggingRef.current = false;
              }}
              onChange={(e) => {
                const raw = Number(e.target.value);
                if (tool === "text") {
                  setTextSize(raw);
                  return;
                }
                // 拖动时吸附到这支笔的默认位，像 Procreate 一样有落点感
                const def = tool === "fill" ? null : SIZE_DEFAULTS[tool];
                const v =
                  def != null && sizeDraggingRef.current && Math.abs(raw - def) <= SIZE_SNAP ? def : raw;
                rememberSize(v);
              }}
              className="draw-range w-24"
            />
            {sizeDefault != null && (
              <span
                aria-hidden
                className="pointer-events-none absolute bottom-0 h-[4px] w-[2px] -translate-x-1/2 rounded-full bg-brand-text-body/45"
                style={{ left: `${((sizeDefault - BRUSH_MIN) / (BRUSH_MAX - BRUSH_MIN)) * 100}%` }}
              />
            )}
          </span>
          <span className="w-6 tabular-nums">{activeSize}</span>
        </label>

        {showOpacity && (
          <label className="flex items-center gap-1.5 text-[11px] text-brand-text-muted">
            {t("draw.opacity")}
            <input
              type="range"
              min={5}
              max={100}
              step={5}
              value={opacity}
              onChange={(e) => rememberOpacity(Number(e.target.value))}
              className="draw-range w-14"
              aria-label={t("draw.opacity")}
            />
            <span className="w-8 tabular-nums">{opacity}%</span>
          </label>
        )}

        {tool === "text" && (
          <label className="flex items-center gap-1.5 text-[11px] text-brand-text-muted">
            {t("draw.text.jitter")}
            <input
              type="range"
              min={0}
              max={4}
              step={1}
              value={textJitter}
              onChange={(e) => setTextJitter(Number(e.target.value))}
              className="draw-range w-16"
              aria-label={t("draw.text.jitter")}
            />
            <span className="w-3 tabular-nums">{textJitter}</span>
          </label>
        )}

        {tool === "text" && (
          <>
            <label className="flex items-center gap-1.5 rounded-lg border border-brand-border-subtle bg-card px-1.5 py-1">
              <span className="text-[13px] font-semibold leading-none text-brand-text-secondary" aria-hidden>
                T
              </span>
              <select
                value={useHandFont ? "hand" : "system"}
                onChange={(e) => {
                  setUseHandFont(e.target.value === "hand");
                  if (e.target.value === "hand") void ensureHandFont();
                }}
                className="cursor-pointer bg-transparent text-[11px] text-brand-text-secondary outline-none"
                aria-label={t("draw.text.font")}
              >
                <option value="hand">{t("draw.text.hand")}</option>
                <option value="system">{t("draw.text.system")}</option>
              </select>
            </label>
          </>
        )}
        </div>
      </div>

      {/* 画布舞台：除画幅外都是菜单面，画纸白色带一圈细边框 */}
      <div ref={stageRef} className="relative min-h-0 flex-1 touch-none overflow-hidden overscroll-none bg-brand-surface-page">
        <div ref={fitRef} className="absolute inset-2 flex items-center justify-center sm:inset-3">
          <div
            className="relative origin-top-left overflow-hidden rounded-[3px] shadow-[0_2px_14px_rgba(37,84,122,0.12)] ring-1 ring-[#B9D2E0] will-change-transform"
            style={{
              width: view.w || 1,
              height: view.h || 1,
              transform: `translate(${zoom.tx}px, ${zoom.ty}px) scale(${zoom.z})`,
              imageRendering: zoom.z > 1.4 ? "pixelated" : "auto",
            }}
          >
            <canvas ref={paperRef} className="absolute inset-0 block h-full w-full" aria-hidden />
            <canvas ref={contentRef} className="absolute inset-0 block h-full w-full" aria-hidden />
            <canvas
              ref={liveRef}
              className={`absolute inset-0 block h-full w-full touch-none ${
                tool === "text" ? "cursor-text" : "cursor-crosshair"
              }`}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={finishStroke}
              onPointerCancel={finishStroke}
              // 阻止 mousedown 的默认聚焦，否则刚打开的文本框会立刻被抢走焦点
              onMouseDown={(e) => e.preventDefault()}
              // 移动端长按不弹系统菜单
              onContextMenu={(e) => e.preventDefault()}
              aria-label={t("draw.canvasLabel")}
            />

            {editing && (
              <div
                className="absolute z-10"
                style={{ left: editing.x * scale, top: editing.y * scale }}
              >
                <textarea
                  ref={textAreaRef}
                  autoFocus
                  value={editing.value}
                  onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      setEditing(null);
                    }
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      void commitText();
                    }
                  }}
                  placeholder={t("draw.text.placeholder")}
                  spellCheck={false}
                  className="block resize-x select-text overflow-hidden rounded-md border border-dashed border-[#B9D4E2] bg-white/60 p-1 leading-[1.32] outline-none placeholder:text-brand-text-muted/60"
                  style={{
                    fontFamily: useHandFont && handFamily ? handFamily : SYSTEM_FONT,
                    fontSize: textSize * scale,
                    color,
                    width: textEditW * scale,
                    minWidth: Math.max(120, textSize * 2) * scale,
                    maxWidth: Math.max(120, (cw - editing.x) * scale),
                    minHeight: textSize * 1.4 * scale,
                  }}
                  rows={1}
                />
                <div className="mt-1 flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => void commitText()}
                    className="rounded-md bg-[#D6EAF6] px-3 py-1.5 font-medium text-[#1E4A63] md:px-2 md:py-0.5"
                  >
                    {t("draw.text.done")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="px-1 py-1.5 text-brand-text-muted hover:text-brand-text-body"
                  >
                    {t("draw.cancel")}
                  </button>
                  <span className="hidden text-brand-text-muted/70 sm:inline">{t("draw.text.hint")}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {draft && !hasInk && (
          <div className="absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-brand-border-subtle bg-card/95 px-3 py-1.5 text-[11px] text-brand-text-secondary shadow-md">
            <span>{t("draw.draft.found")}</span>
            <button type="button" onClick={restoreDraft} className="py-1 font-medium text-[#4C7A96] hover:underline">
              {t("draw.draft.restore")}
            </button>
            <button type="button" onClick={discardDraft} className="py-1 text-brand-text-muted hover:text-brand-text-body">
              {t("draw.draft.discard")}
            </button>
          </div>
        )}

        {/* 快捷键提示：随当前工具切换，键帽/鼠标小图标样式 */}
        <div className="pointer-events-none absolute bottom-3 left-3 z-20 hidden items-center gap-1.5 rounded-full border border-brand-border-subtle bg-card/90 px-2.5 py-1 text-[10px] leading-none text-brand-text-secondary backdrop-blur-[2px] sm:flex">
          {tool === "fill" ? (
            <>
              <MouseIcon pressed />
              <span>{t("draw.hint.fill")}</span>
            </>
          ) : tool === "text" ? (
            <>
              <MouseIcon />
              <span>{t("draw.hint.text")}</span>
            </>
          ) : (
            <>
              <Kbd>{t("draw.key.wheel")}</Kbd>
              <span>{t("draw.hint.zoom")}</span>
              <span className="mx-0.5 text-brand-text-muted/40">·</span>
              <Kbd>Ctrl</Kbd>
              <span>+</span>
              <Kbd>{t("draw.key.wheel")}</Kbd>
              <span>{t("draw.hint.brush")}</span>
              <span className="mx-0.5 text-brand-text-muted/40">·</span>
              <Kbd>Ctrl</Kbd>
              <span>+</span>
              <Kbd>Z</Kbd>
              <span>{t("draw.hint.undo")}</span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={resetZoom}
          title={t("draw.zoomReset")}
          className="absolute bottom-3 right-3 z-20 rounded-full border border-brand-border-subtle bg-card/90 px-3 py-1.5 text-[10px] font-medium leading-none text-brand-text-secondary backdrop-blur-[2px] transition-colors hover:text-brand-blue md:px-2 md:py-1"
        >
          {Math.round(zoom.z * 100)}%
        </button>
      </div>

      {/* 底栏：纸张 / 历史 / 导出 */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-brand-border-subtle bg-brand-surface-page px-3 py-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-brand-text-muted">
          <div className="flex items-center gap-1">
            <span>{t("draw.paper")}</span>
            {PAPER_COLORS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPaperId(p.id)}
                aria-label={t(`draw.paper.${p.id}` as const)}
                aria-pressed={paperId === p.id}
                style={{ background: p.hex }}
                className={`h-6 w-6 rounded-full ring-1 ring-black/15 md:h-4 md:w-4 ${
                  paperId === p.id ? "ring-2 ring-[#8FC1DF]" : ""
                }`}
              />
            ))}
            <label className="ml-1 flex items-center gap-1.5">
              {t("draw.grain")}
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={grain}
                onChange={(e) => setGrain(Number(e.target.value))}
                className="draw-range w-16"
                aria-label={t("draw.grain")}
              />
            </label>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={undo}
            disabled={undoCount === 0 || busy}
            title={t("draw.undo")}
            aria-label={t("draw.undo")}
            className="grid h-9 w-9 place-items-center rounded-lg border border-brand-border-subtle bg-card text-[#4C7A96] transition-colors hover:bg-brand-surface disabled:opacity-30 md:h-7 md:w-7"
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={redoCount === 0 || busy}
            title={t("draw.redo")}
            aria-label={t("draw.redo")}
            className="grid h-9 w-9 place-items-center rounded-lg border border-brand-border-subtle bg-card text-[#4C7A96] transition-colors hover:bg-brand-surface disabled:opacity-30 md:h-7 md:w-7"
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M21 12a9 9 0 1 1-9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
          </button>
          <button
            type="button"
            onClick={clearAll}
            disabled={!hasInk || busy}
            className="rounded-lg px-3 py-2 text-xs text-brand-text-muted transition-colors hover:bg-red-500/10 hover:text-red-600 disabled:opacity-35 md:px-2 md:py-1"
          >
            {t("draw.clear")}
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            disabled={!hasInk || busy}
            title={copied ? t("draw.copied") : t("draw.copy")}
            aria-label={copied ? t("draw.copied") : t("draw.copy")}
            className="flex items-center gap-1 rounded-lg border border-brand-border-subtle bg-card px-2.5 py-2 text-xs text-brand-text-secondary transition-colors hover:border-[#8FC1DF] hover:text-brand-blue disabled:opacity-35 md:px-2 md:py-1"
          >
            {copied ? (
              <>
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4.5 12.5l5 5 10-11" />
                </svg>
                {t("draw.copied")}
              </>
            ) : (
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="9" y="9" width="11" height="11" rx="2" />
                <path d="M5 15V6a2 2 0 0 1 2-2h9" />
              </svg>
            )}
          </button>
          {!onSubmit && (
            <button
              type="button"
              onClick={() => void handleDownload()}
              disabled={!hasInk || busy}
              className="btn-primary rounded-lg px-4 py-2 text-xs md:px-3 md:py-1.5"
            >
              {busy ? t("draw.working") : t("draw.export")}
            </button>
          )}
          {onSubmit && (
            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={!hasInk || busy}
              className="btn-primary rounded-lg px-4 py-2 text-xs md:px-3.5 md:py-1.5"
            >
              {busy ? t("draw.working") : submitLabel ?? t("draw.insert")}
            </button>
          )}
        </div>
      </div>

      {confirmingClear && (
        <div
          className="absolute inset-0 z-40 grid place-items-center bg-[#1B2B36]/30 p-4 backdrop-blur-[2px]"
          onClick={() => setConfirmingClear(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="draw-clear-title"
            className="w-[min(21rem,92%)] rounded-2xl border border-brand-border-subtle bg-card p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p id="draw-clear-title" className="text-sm font-semibold text-brand-blue">
              {t("draw.clearConfirm")}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-brand-text-muted">
              {t("draw.clearConfirmBody")}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmingClear(false)}
                className="rounded-full px-4 py-1.5 text-xs text-brand-text-secondary transition-colors hover:bg-brand-surface/70"
              >
                {t("draw.cancel")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmingClear(false);
                  doClear();
                }}
                className="rounded-full bg-[#8FC1DF] px-4 py-1.5 text-xs font-medium text-[#1E4A63] transition-opacity hover:opacity-90"
              >
                {t("draw.clear")}
              </button>
            </div>
          </div>
        </div>
      )}

      {error && <p className="border-t border-red-200 bg-red-50 px-4 py-1.5 text-xs text-red-600">{error}</p>}
    </div>
  );

  return (
    <>
      <span
        ref={probeRef}
        className={tool === "text" ? handFont.className : undefined}
        aria-hidden
        style={{ position: "absolute", left: -9999, top: 0, visibility: "hidden", pointerEvents: "none" }}
      >
        手绘
      </span>
      {modal ? (
        mounted
          ? createPortal(
              <div
                className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-2 backdrop-blur-[2px] sm:p-4"
                onClick={(e) => {
                  if (e.target === e.currentTarget && !busy) handleClose();
                }}
              >
                {panel}
              </div>,
              document.body,
            )
          : null
      ) : standalone ? (
        // 独立页直接铺满视口，挂到 body 上以脱离站点主栏的层叠上下文
        mounted ? createPortal(<div className="fixed inset-0 z-[80] h-[100dvh] bg-card">{panel}</div>, document.body) : null
      ) : (
        panel
      )}
    </>
  );
}