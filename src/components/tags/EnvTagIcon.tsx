/**
 * 环境标签图标：Windows 四格窗 / macOS 苹果 / Web 云朵
 *
 * 三个都只用 currentColor，跟着所在胶囊或文字的颜色走，
 * 暗色模式不用另做一套。viewBox 统一 24×24，与 EngineTagIcon 同规格。
 */
import type { ReactNode } from "react";
import type { EnvSlug } from "@/lib/tags/env-tags";

const sizeClass = "w-3 h-3 shrink-0";

/** 四格窗：四块等大方块，一眼读作 Windows 徽标的分块结构。
 *  每块留 1.8 的空隙、外边距放到 3.3：同样的方块在 14px 上不至于糊成一块深色块。 */
function WindowsGlyph({ className = sizeClass }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <rect x="3.3" y="3.3" width="7.9" height="7.9" rx="0.9" />
      <rect x="12.8" y="3.3" width="7.9" height="7.9" rx="0.9" />
      <rect x="3.3" y="12.8" width="7.9" height="7.9" rx="0.9" />
      <rect x="12.8" y="12.8" width="7.9" height="7.9" rx="0.9" />
    </svg>
  );
}

/**
 * 苹果：Simple Icons 收录的 Apple 官方 logo 路径（单一 path，含右上的叶片）。
 * 满格画到 0~22.9 会比旁边的四格窗高出一截，所以缩到 0.78 再对回中心，
 * 三个图标的视觉高度才齐。
 */
function MacGlyph({ className = sizeClass }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <g transform="translate(2.4 3.1) scale(0.78)">
        <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
      </g>
    </svg>
  );
}

/**
 * 云朵：线性描边，左边一个大圆、右边一个小圆、底部一条平线。
 * 实心的云在 12px 会糊成一块圆顶色块（两个凸起之间的凹口被填死），
 * 描边把凹口留出来才立得住；线宽 2.2 是补描边比实心轻的那一档。
 */
function CloudGlyph({ className = sizeClass }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
    </svg>
  );
}

const ICONS: Record<EnvSlug, (p: { className?: string }) => ReactNode> = {
  "env-windows": (p) => <WindowsGlyph {...p} />,
  "env-macos": (p) => <MacGlyph {...p} />,
  "env-web": (p) => <CloudGlyph {...p} />,
};

export default function EnvTagIcon({
  slug,
  className = sizeClass,
}: {
  slug: string;
  className?: string;
}) {
  const render = ICONS[slug as EnvSlug];
  if (!render) return null;
  return <>{render({ className })}</>;
}
