/**
 * 图标来源：Microsoft Fluent Emoji（Flat 风格），MIT License。
 * https://github.com/microsoft/fluentui-emoji
 *
 * 只搬了 path 数据，包成 32×32 的 React 组件；原图的色块与高光都在这组 path 里，
 * 不依赖外部图片或字体，所以离线、SSR、打印都不会掉图。
 */
import type { ReactElement } from "react";

export type EmojiProps = {
  /** 像素尺寸，默认 16。也可以传 className 用 w-5 h-5 之类覆盖。 */
  size?: number;
  className?: string;
  /** 覆盖 aria-label，默认用组件登记的中文名。 */
  title?: string;
};

type PathData = readonly [d: string, fill: string, fillRule?: "evenodd"];

/**
 * 把一组 path 包成与微软 Fluent Emoji Flat 原图一致的 SVG。
 *
 * 原生图是 32×32 网格、图形画在 2~30 区间，所以 size=16 时视觉上约 14px，
 * 与同尺寸的文字 emoji 相比会显小一点点，需要精确对齐时按实际观感给 size。
 * 颜色写在 path 上而不是 currentColor —— emoji 是彩色图标，不该跟着文字色走。
 */
export function defineEmoji(label: string, paths: readonly PathData[]) {
  function Emoji({ size = 16, className = "", title }: EmojiProps): ReactElement {
    return (
      <svg
        viewBox="0 0 32 32"
        width={size}
        height={size}
        fill="none"
        role="img"
        aria-label={title ?? label}
        className={className}
        style={{ display: "inline-block", verticalAlign: "-0.125em", flexShrink: 0 }}
      >
        {paths.map(([d, fill, rule], i) => (
          <path key={i} d={d} fill={fill} fillRule={rule} />
        ))}
      </svg>
    );
  }
  Emoji.displayName = `FluentEmoji(${label})`;
  return Emoji;
}
