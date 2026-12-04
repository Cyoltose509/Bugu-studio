"use client";

import { useLang } from "@/lib/i18n/LangProvider";
import type { DictKey } from "@/lib/i18n/dict";
import ShelvedPigeon from "./ShelvedPigeon";

/**
 * 作品进度步进条 —— 三档阶梯的可视化选择器。
 *
 * 视觉是时间轴进度条：已走过的一段实线蓝色，当前节点带光晕，未来节点空心。
 * 但它**不是状态机**：允许点任意节点直接跳档，回退也允许。进度条只表达
 * 「现在走到哪一档」，不做合法性约束。
 *
 * 已鸽不占第四档：轨道与节点保持原色（走到哪一档是客观事实，不该因为停更就
 * 抹掉），只在当前节点上停一只鸽子，读作「鸟不飞了」。
 */
export const PROJECT_STAGES = ["IN_DEVELOPMENT", "TRIAL_DEMO", "OFFICIAL_RELEASE"] as const;
export type ProjectStage = (typeof PROJECT_STAGES)[number];

const STAGE_LABEL_KEYS: Record<ProjectStage, DictKey> = {
  IN_DEVELOPMENT: "work.status.IN_DEVELOPMENT",
  TRIAL_DEMO: "work.status.TRIAL_DEMO",
  OFFICIAL_RELEASE: "work.status.OFFICIAL_RELEASE",
};

const TRACK_LENGTH_PCT = (100 / PROJECT_STAGES.length) * (PROJECT_STAGES.length - 1);
const PIGEON_SIZE = 22;

export default function ProjectStageStepper({
  value,
  onChange,
  shelved = false,
  className = "",
}: {
  value: string;
  /** 传入即可点击跳档；不传则只读（详情页用） */
  onChange?: (stage: ProjectStage) => void;
  shelved?: boolean;
  className?: string;
}) {
  const { t } = useLang();
  const found = PROJECT_STAGES.indexOf(value as ProjectStage);
  const activeIndex = found < 0 ? 0 : found;
  const interactive = typeof onChange === "function";

  return (
    <div className={`relative ${shelved ? "pt-4" : ""} ${className}`}>
      <div className="relative pt-0.5">
        {/* 轨道底色 */}
        <div
          aria-hidden="true"
          className="absolute top-[9px] h-0.5 bg-brand-border-subtle"
          style={{ left: "16.667%", right: "16.667%" }}
        />
        {/* 已走过的段 */}
        <div
          aria-hidden="true"
          className="absolute top-[9px] h-0.5 bg-brand-blue transition-[width] duration-300"
          style={{
            left: "16.667%",
            width: `${(activeIndex / (PROJECT_STAGES.length - 1)) * TRACK_LENGTH_PCT}%`,
          }}
        />

        <div className="relative grid grid-cols-3">
          {PROJECT_STAGES.map((stage, i) => {
            const state = i < activeIndex ? "past" : i === activeIndex ? "current" : "future";
            const isCurrent = state === "current";
            const dot = (
              <span className="relative flex h-4 items-center justify-center">
                {isCurrent && (
                  <span
                    aria-hidden="true"
                    className="absolute h-4 w-4 rounded-full bg-brand-blue/20"
                  />
                )}
                <span
                  className={
                    state === "future"
                      ? "relative h-2.5 w-2.5 rounded-full border-2 border-brand-border-subtle bg-card"
                      : `relative rounded-full bg-brand-blue ${isCurrent ? "h-3 w-3" : "h-2.5 w-2.5"}`
                  }
                />
                {/* 鸽子停在当前节点上：底边略高于圆点顶点，看起来正踩住 */}
                {isCurrent && shelved && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-1/2 -translate-x-1/2"
                    style={{ bottom: "calc(50% + 3px)" }}
                  >
                    <ShelvedPigeon size={PIGEON_SIZE} />
                  </span>
                )}
              </span>
            );

            const label = (
              <span
                className={`mt-2 flex items-center justify-center text-[11px] leading-none ${
                  isCurrent ? "font-medium text-brand-blue" : "text-brand-text-muted"
                }`}
              >
                {t(STAGE_LABEL_KEYS[stage])}
                {isCurrent && shelved && <span className="sr-only">已鸽</span>}
              </span>
            );

            if (!interactive) {
              return (
                <div
                  key={stage}
                  className="flex flex-col items-center"
                  aria-current={isCurrent ? "step" : undefined}
                >
                  {dot}
                  {label}
                </div>
              );
            }

            return (
              <button
                key={stage}
                type="button"
                onClick={() => onChange?.(stage)}
                aria-current={isCurrent ? "step" : undefined}
                aria-label={t(STAGE_LABEL_KEYS[stage])}
                className="group flex cursor-pointer flex-col items-center rounded-lg outline-none transition-colors hover:bg-brand-blue/5 focus-visible:ring-2 focus-visible:ring-brand-blue/40"
              >
                {dot}
                {label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
