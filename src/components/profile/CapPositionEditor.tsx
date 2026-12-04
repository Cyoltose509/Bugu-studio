"use client";

import { useEffect, useRef, useState } from "react";
import type {
  ReactNode,
  PointerEvent as ReactPointerEvent,
  KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import UserAvatar from "@/components/ui/UserAvatar";
import GraduationCapSticker, { clampCapOffset } from "@/components/members/GraduationCapSticker";

export type CapPosition = { x: number; y: number };

/** 弹窗舞台里的预览相对成员墙的放大倍数，方便看清微调 */
const STAGE_SCALE = 2.5;

interface Props {
  avatarSrc: string | null;
  displayName: string;
  value: CapPosition;
  /** 点「确定」后提交；返回 Promise 时弹窗会等待并展示保存态 */
  onConfirm: (value: CapPosition) => void | Promise<void>;
  disabled?: boolean;
  /** 自定义触发入口（后台成员列表用一行文字链接） */
  trigger?: (open: () => void) => ReactNode;
  confirmLabel?: string;
}

/**
 * 博士帽贴纸位置：点开弹窗，直接在大预览上拖帽子，方向键可隐式微调。
 * 确认才生效，取消丢弃，界面不摆坐标、不写操作说明。
 */
export default function CapPositionEditor({
  avatarSrc,
  displayName,
  value,
  onConfirm,
  disabled = false,
  trigger,
  confirmLabel = "确定",
}: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CapPosition>(value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseX: number;
    baseY: number;
  } | null>(null);

  function openModal() {
    if (disabled) return;
    setDraft(value);
    setError("");
    setOpen(true);
  }

  function close() {
    if (!busy) setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) setOpen(false);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, busy]);

  function update(x: number, y: number) {
    setDraft({ x: clampCapOffset(x), y: clampCapOffset(y) });
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLSpanElement>) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseX: draft.x,
      baseY: draft.y,
    };
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLSpanElement>) {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    update(d.baseX + e.clientX - d.startX, d.baseY + e.clientY - d.startY);
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLSpanElement>) {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }

  function handleKeyDown(e: ReactKeyboardEvent<HTMLElement>) {
    const step = e.shiftKey ? 5 : 1;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = delta[e.key];
    if (!move) return;
    e.preventDefault();
    update(draft.x + move[0], draft.y + move[1]);
  }

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      await onConfirm(draft);
      setOpen(false);
    } catch (err: any) {
      setError(err?.message || "保存失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {trigger ? (
        trigger(openModal)
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={openModal}
          className="flex w-full items-center gap-4 rounded-xl border border-brand-border-subtle bg-brand-surface-page p-3 text-left transition-colors hover:border-brand-blue/50 disabled:opacity-50"
        >
          <span className="relative h-16 w-16 shrink-0">
            <UserAvatar src={avatarSrc} name={displayName} size={64} />
            <GraduationCapSticker offsetX={value.x} offsetY={value.y} />
          </span>
          <span className="text-sm font-medium text-brand-text-heading">博士帽贴纸位置</span>
          <span className="ml-auto shrink-0 text-xs text-brand-blue">调整位置 →</span>
        </button>
      )}

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[999] flex items-center justify-center bg-black/60 p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) close();
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="调整博士帽位置"
              className="w-full max-w-md overflow-hidden rounded-2xl bg-card shadow-2xl"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-brand-border-subtle px-4 py-3">
                <h3 className="text-sm font-semibold text-brand-navy">调整博士帽位置</h3>
                <button
                  type="button"
                  onClick={close}
                  disabled={busy}
                  className="rounded px-2 py-0.5 text-sm text-brand-text-muted hover:bg-brand-surface-page disabled:opacity-50"
                  aria-label="关闭"
                >
                  ✕
                </button>
              </div>

              <div
                data-cap-stage
                tabIndex={0}
                role="group"
                aria-label="拖动博士帽贴纸调整位置，可用方向键微调，按住 Shift 加大步长"
                onPointerDown={(e) => e.currentTarget.focus()}
                onKeyDown={busy ? undefined : handleKeyDown}
                className="flex h-72 items-center justify-center bg-gray-100 outline-none focus-visible:outline-none"
                style={{ outline: "none" }}
              >
                <div className="relative h-40 w-40">
                  <UserAvatar src={avatarSrc} name={displayName} size={160} />
                  <GraduationCapSticker
                    offsetX={draft.x}
                    offsetY={draft.y}
                    scale={STAGE_SCALE}
                    onPointerDown={busy ? undefined : handlePointerDown}
                    onPointerMove={busy ? undefined : handlePointerMove}
                    onPointerUp={busy ? undefined : handlePointerUp}
                  />
                </div>
              </div>

              {error && (
                <p role="alert" className="px-4 pt-3 text-sm text-brand-orange">
                  {error}
                </p>
              )}
              <div className="flex justify-end gap-3 p-4">
                <button
                  type="button"
                  onClick={close}
                  disabled={busy}
                  className="rounded-lg border border-brand-border-subtle px-4 py-2 text-sm text-brand-text-body transition-colors hover:bg-brand-surface-page disabled:opacity-50"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => void confirm()}
                  disabled={busy}
                  className="rounded-lg bg-brand-blue px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {busy ? "保存中…" : confirmLabel}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
