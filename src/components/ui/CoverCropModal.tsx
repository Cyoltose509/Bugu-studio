"use client";

/**
 * 封面裁剪弹窗
 *
 * 为什么需要：卡片封面区是 16:9 + object-fit: cover，而作者上传的封面常是
 * 「窗口截图」或「竖版画面贴黑底」。图里自带的白/黑边是像素，不是留白，
 * cover 只会按比例裁，裁不掉它们，于是卡片上就露出一条边。
 *
 * 交互按需求做成传统裁剪器，而不是固定比例取景框：
 *   - 裁剪框四角各有一个锚点，拖任意一角以对角为基准改变选区（可越过对角翻转）
 *   - 框内可整体拖动
 *   - 缩放滑块改变图片在舞台里的大小，裁剪框保持在屏幕原位，
 *     因此放大 = 重新取景，输出会跟着变
 *   - 不锁比例：黑边在左右两侧的图，锁 16:9 永远框不干净
 *
 * 坐标系：裁剪框存「相对舞台的屏幕像素」，图片显示矩形存 geom。
 * 输出时把二者求交，再反算回原图像素交给 getCroppedImg，
 * 所以缩放、舞台大小、原图分辨率都不会影响取景的准确性。
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Area } from "react-easy-crop";
import { getCroppedImg } from "@/lib/utils/imageCrop";
import { useLang } from "@/lib/i18n/LangProvider";
import { t } from "@/lib/i18n/dict";

type Corner = "nw" | "ne" | "sw" | "se" | "move";
type Box = { x: number; y: number; w: number; h: number };
type Geom = { left: number; top: number; dispW: number; dispH: number };

/** 裁剪输出最长边：卡片封面区最宽约 320px，1600 足够 2~4 倍图且体积可控 */
const OUTPUT_WIDTH = 1600;
const OUTPUT_QUALITY = 0.9;
/** 裁剪框最小边长（舞台像素），防止拖成一个点 */
const MIN_BOX = 24;

const CORNERS: { key: Exclude<Corner, "move">; dx: number; dy: number; borders: string }[] = [
  { key: "nw", dx: 0, dy: 0, borders: "border-l-[3px] border-t-[3px] rounded-tl-sm" },
  { key: "ne", dx: 1, dy: 0, borders: "border-r-[3px] border-t-[3px] rounded-tr-sm" },
  { key: "sw", dx: 0, dy: 1, borders: "border-l-[3px] border-b-[3px] rounded-bl-sm" },
  { key: "se", dx: 1, dy: 1, borders: "border-r-[3px] border-b-[3px] rounded-br-sm" },
];

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

/** 以 box 的对角为固定点，把被拖的角移动到 (px, py) */
function applyCorner(box: Box, corner: Exclude<Corner, "move">, px: number, py: number, stageW: number, stageH: number): Box {
  const fixed = {
    x: corner === "nw" || corner === "sw" ? box.x + box.w : box.x,
    y: corner === "nw" || corner === "ne" ? box.y + box.h : box.y,
  };
  const mx = clamp(px, 0, stageW);
  const my = clamp(py, 0, stageH);
  const x = Math.min(fixed.x, mx);
  const y = Math.min(fixed.y, my);
  return {
    x,
    y,
    w: clamp(Math.abs(fixed.x - mx), MIN_BOX, Math.max(MIN_BOX, stageW - x)),
    h: clamp(Math.abs(fixed.y - my), MIN_BOX, Math.max(MIN_BOX, stageH - y)),
  };
}

export default function CoverCropModal({
  src,
  onCancel,
  onDone,
}: {
  src: string;
  onCancel: () => void;
  onDone: (blob: Blob) => Promise<void> | void;
}) {
  const { lang } = useLang();
  const stageRef = useRef<HTMLDivElement>(null);
  const geomRef = useRef<Geom | null>(null);
  const dragRef = useRef<{
    kind: Corner;
    startClientX: number;
    startClientY: number;
    startBox: Box;
  } | null>(null);

  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [geom, setGeom] = useState<Geom | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // 舞台尺寸随窗口变化
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      setStage({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 原图尺寸 + 舞台尺寸 + 缩放 → 图片在舞台中的显示矩形
  useEffect(() => {
    if (!nat || !stage.w || !stage.h) return;
    const base = Math.min(stage.w / nat.w, stage.h / nat.h);
    const dispW = nat.w * base * zoom;
    const dispH = nat.h * base * zoom;
    setGeom({ dispW, dispH, left: (stage.w - dispW) / 2, top: (stage.h - dispH) / 2 });
  }, [nat, stage, zoom]);

  // 首次拿到几何时，裁剪框默认框住整张图；重置时置 null 也会走这里
  useEffect(() => {
    if (!geom) return;
    setBox((prev) => prev ?? { x: geom.left, y: geom.top, w: geom.dispW, h: geom.dispH });
  }, [geom, box]);

  useLayoutEffect(() => {
    geomRef.current = geom;
  }, [geom]);

  // Esc 关闭 + 锁滚动
  useEffect(() => {
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onCancel();
    }
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", dismiss);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", dismiss);
    };
  }, [busy, onCancel]);

  // 拖拽：用 window 监听，pointer 跑出锚点也不会丢
  useEffect(() => {
    function onMove(e: PointerEvent) {
      const d = dragRef.current;
      const r = stageRef.current?.getBoundingClientRect();
      if (!d || !r) return;
      if (d.kind === "move") {
        setBox({
          ...d.startBox,
          x: clamp(d.startBox.x + (e.clientX - d.startClientX), 0, Math.max(0, r.width - d.startBox.w)),
          y: clamp(d.startBox.y + (e.clientY - d.startClientY), 0, Math.max(0, r.height - d.startBox.h)),
        });
        return;
      }
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      setBox(applyCorner(d.startBox, d.kind, px, py, r.width, r.height));
    }
    function onUp() {
      dragRef.current = null;
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, []);

  const startDrag = useCallback(
    (kind: Corner) => (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (!box) return;
      dragRef.current = {
        kind,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startBox: box,
      };
    },
    [box],
  );

  /** 键盘微调：方向键移动对应角，Shift 加大步长，保证不用鼠标也能操作 */
  const onCornerKeyDown = useCallback(
    (corner: Exclude<Corner, "move">) => (e: React.KeyboardEvent) => {
      const deltas: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
      };
      const d = deltas[e.key];
      const r = stageRef.current?.getBoundingClientRect();
      if (!d || !box || !r) return;
      e.preventDefault();
      const step = e.shiftKey ? 10 : 2;
      const cur = {
        x: corner === "nw" || corner === "sw" ? box.x : box.x + box.w,
        y: corner === "nw" || corner === "ne" ? box.y : box.y + box.h,
      };
      setBox(applyCorner(box, corner, cur.x + d[0] * step, cur.y + d[1] * step, r.width, r.height));
    },
    [box],
  );

  const confirm = useCallback(async () => {
    if (!box || !geom || !nat) return;
    // 裁剪框可能与图片显示矩形不完全重合（缩放后图片会溢出舞台），求交后再反算
    const ix = Math.max(box.x, geom.left);
    const iy = Math.max(box.y, geom.top);
    const ir = Math.min(box.x + box.w, geom.left + geom.dispW);
    const ib = Math.min(box.y + box.h, geom.top + geom.dispH);
    if (ir - ix < 2 || ib - iy < 2) {
      setError(t(lang, "form.cropFailed"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const area: Area = {
        x: ((ix - geom.left) / geom.dispW) * nat.w,
        y: ((iy - geom.top) / geom.dispH) * nat.h,
        width: ((ir - ix) / geom.dispW) * nat.w,
        height: ((ib - iy) / geom.dispH) * nat.h,
      };
      const { blob, url } = await getCroppedImg(src, area, OUTPUT_WIDTH, OUTPUT_QUALITY);
      URL.revokeObjectURL(url);
      await onDone(blob);
    } catch {
      setError(t(lang, "form.cropFailed"));
    } finally {
      setBusy(false);
    }
  }, [box, geom, nat, src, onDone, lang]);

  const reset = useCallback(() => {
    setZoom(1);
    setBox(null);
  }, []);

  // 挂到 body：祖先若有 transform / overflow / 层叠上下文，fixed 会被困在里面，
  // 页面 footer 之类的兄弟节点就会盖住弹窗按钮（本项目 AgendaManagePanel 踩过同款坑）。
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center bg-black/70 p-4"
      onClick={() => !busy && onCancel()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t(lang, "form.cropCover")}
        className="w-full max-w-2xl overflow-hidden rounded-xl bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          ref={stageRef}
          className="relative h-[min(58vh,460px)] w-full touch-none select-none overflow-hidden bg-black"
        >
          {geom && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt=""
              draggable={false}
              onLoad={(e) => {
                const im = e.currentTarget;
                if (!nat) setNat({ w: im.naturalWidth, h: im.naturalHeight });
              }}
              className="pointer-events-none absolute max-w-none select-none"
              style={{ left: geom.left, top: geom.top, width: geom.dispW, height: geom.dispH }}
            />
          )}
          {/* 探测原图尺寸用：几何算出来之前先加载一次 */}
          {!geom && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt=""
              className="absolute h-px w-px opacity-0"
              onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            />
          )}

          {box && (
            <>
              {/* 选区外的暗遮罩 + 三分线（都是纯视觉，不吃事件） */}
              <div
                className="pointer-events-none absolute border border-white/90"
                style={{ left: box.x, top: box.y, width: box.w, height: box.h, boxShadow: "0 0 0 9999px rgba(0,0,0,0.55)" }}
              >
                <div className="absolute inset-y-0 left-1/3 w-px bg-white/30" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-white/30" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-white/30" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-white/30" />
              </div>

              {/* 框内整体拖动 */}
              <div
                className="absolute z-10 cursor-move"
                style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
                onPointerDown={startDrag("move")}
              />

              {/* 四角锚点 */}
              {CORNERS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  aria-label={t(lang, "form.cropHandle")}
                  title={t(lang, "form.cropHandle")}
                  className={`absolute z-20 h-6 w-6 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize border-white bg-white/10 shadow-[0_1px_4px_rgba(0,0,0,.6)] outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${c.borders} ${c.key === "ne" || c.key === "sw" ? "cursor-nesw-resize" : ""}`}
                  style={{ left: box.x + c.dx * box.w, top: box.y + c.dy * box.h }}
                  onPointerDown={startDrag(c.key)}
                  onKeyDown={onCornerKeyDown(c.key)}
                />
              ))}
            </>
          )}
        </div>

        {error && <p role="alert" className="px-3 pt-3 text-sm text-brand-orange">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-brand-border-subtle p-3">
          <span className="mr-auto text-xs text-brand-text-muted">{t(lang, "form.cropHint")}</span>
          <label className="flex min-w-0 flex-1 basis-40 items-center gap-2 text-xs text-brand-text-muted">
            {t(lang, "form.cropZoom")}
            <input
              aria-label={t(lang, "form.cropZoom")}
              type="range"
              min={1}
              max={4}
              step={0.02}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="min-w-0 flex-1 accent-brand-blue"
            />
          </label>
          <button type="button" disabled={busy} onClick={reset} className="btn-secondary rounded-lg px-3 py-2 text-sm">
            {t(lang, "form.cropReset")}
          </button>
          <button type="button" disabled={busy} onClick={onCancel} className="btn-secondary rounded-lg px-3 py-2 text-sm">
            {t(lang, "common.cancel")}
          </button>
          <button
            type="button"
            disabled={busy || !box}
            onClick={() => void confirm()}
            className="btn-primary rounded-lg px-4 py-2 text-sm disabled:opacity-50"
          >
            {busy ? t(lang, "form.cropWorking") : t(lang, "form.cropApply")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
