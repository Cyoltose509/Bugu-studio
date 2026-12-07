/** 画板内置预设：纸张、墨色。画布尺寸跟随全屏工作区，不再固定画幅。 */

export const PAPER_COLORS = [
  { id: "white", hex: "#FFFFFF" },
  { id: "cream", hex: "#FAF6EC" },
  { id: "butter", hex: "#F2E7A4" },
  { id: "mint", hex: "#E5F0E8" },
] as const;

export type PaperColorId = (typeof PAPER_COLORS)[number]["id"];

/** 取自手册感海报的墨色：深墨、砖红、芥黄、橄榄、灰蓝、紫、沙色、白 */
export const INK_COLORS = [
  "#3B3530",
  "#C4553B",
  "#D99B3D",
  "#6F7F45",
  "#55738A",
  "#8B6C9E",
  "#C9B27C",
  "#FDFDFB",
] as const;

export const BRUSH_MIN = 1;
export const BRUSH_MAX = 120;

export function getPaper(id: PaperColorId) {
  return PAPER_COLORS.find((p) => p.id === id) ?? PAPER_COLORS[0];
}