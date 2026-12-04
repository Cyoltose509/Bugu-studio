import type { KeyboardEventHandler, PointerEventHandler } from "react";
import Image from "@/components/ui/SiteImage";

/** 贴纸相对默认位置的偏移上限（像素） */
export const CAP_OFFSET_LIMIT = 40;

/** 把数据库里的任意值收敛到合法范围，避免脏数据把贴纸甩出卡片 */
export function clampCapOffset(value: number | null | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(-CAP_OFFSET_LIMIT, Math.min(CAP_OFFSET_LIMIT, Math.round(value)));
}

interface Props {
  offsetX?: number | null;
  offsetY?: number | null;
  /** 不同头像尺寸下贴纸距顶部的默认距离 */
  topClassName?: string;
  /** 弹窗大舞台里整体放大贴纸；x/y 偏移仍按成员墙的 1:1 像素计 */
  scale?: number;
  className?: string;
  /** 编辑模式下接管指针事件，允许拖动贴纸 */
  onPointerDown?: PointerEventHandler<HTMLSpanElement>;
  onPointerMove?: PointerEventHandler<HTMLSpanElement>;
  onPointerUp?: PointerEventHandler<HTMLSpanElement>;
  onKeyDown?: KeyboardEventHandler<HTMLSpanElement>;
}

/**
 * 已毕业成员的博士帽贴纸。默认压在头像顶部，叠加成员本人/管理员保存的偏移。
 * 用内联 transform 覆盖 Tailwind 的 translate，避免两个 transform 互相打架。
 */
export default function GraduationCapSticker({
  offsetX = 0,
  offsetY = 0,
  topClassName = "-top-[22px]",
  scale = 1,
  className = "",
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onKeyDown,
}: Props) {
  const x = clampCapOffset(offsetX);
  const y = clampCapOffset(offsetY);
  const interactive = Boolean(onPointerDown);
  /** 键盘接管交给外层舞台，避免缩放后的焦点环变成一个粗框 */
  const keyboard = Boolean(onKeyDown);
  const scaled = scale !== 1;

  return (
    <span
      className={`absolute left-1/2 z-10 block w-20 h-[59px] drop-shadow-md ${scaled ? "" : topClassName} ${
        interactive ? "cursor-move touch-none" : "pointer-events-none"
      } ${keyboard ? "rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2" : ""} ${className}`}
      style={{
        ...(scaled ? { top: -22 * scale } : {}),
        transform: `translate(calc(-50% + ${x}px), ${y}px)${scaled ? ` scale(${scale})` : ""}`,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onKeyDown={onKeyDown}
      aria-hidden={!keyboard}
      role={keyboard ? "button" : undefined}
      aria-label={keyboard ? "拖动博士帽贴纸调整位置，也可聚焦后用方向键微调，按住 Shift 加大步长" : undefined}
      tabIndex={keyboard ? 0 : undefined}
    >
      <Image
        src="/images/graduation-cap.png"
        alt=""
        width={80}
        height={59}
        className="w-full h-full object-contain select-none"
      />
    </span>
  );
}
