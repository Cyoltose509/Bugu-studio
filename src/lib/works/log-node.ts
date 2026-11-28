/**
 * 日志时间轴的节点样式。
 * 普通日志=蓝、阶段变更=橙、里程碑=绿，与活动议程时间轴的蓝/橙语义一致。
 * 作品页时间轴与 /updates 聚合页共用这一份，避免两处配色各自漂移。
 */
export type ProjectLogKind = "POST" | "STAGE" | "MILESTONE";

/** 已发布：实心点 */
export const LOG_NODE_SOLID: Record<ProjectLogKind, string> = {
  POST: "bg-brand-blue",
  STAGE: "bg-brand-orange",
  MILESTONE: "bg-brand-green",
};

/** 草稿：只有描边，和实心点在时间轴上一眼可分 */
export const LOG_NODE_OUTLINE: Record<ProjectLogKind, string> = {
  POST: "border-brand-blue",
  STAGE: "border-brand-orange",
  MILESTONE: "border-brand-green",
};
