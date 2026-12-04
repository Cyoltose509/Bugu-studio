"use client";

import { useState } from "react";
import ProjectStageStepper from "@/components/projects/ProjectStageStepper";
import ShelvedPigeon from "@/components/projects/ShelvedPigeon";
import Robot from "@/components/icons/fluent/robot";
import TrophyIcon from "@/components/icons/TrophyIcon";

function fadeToGray(hex: string, ratio = 0.5, gray = "#A9A79F") {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = rgb(hex);
  const b = rgb(gray);
  const mixed = a.map((v, i) => Math.round(v * (1 - ratio) + b[i] * ratio));
  return `#${mixed.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const STAGES = [
  { type: "IN_DEVELOPMENT", label: "开发中", color: "#C4661F" },
  { type: "TRIAL_DEMO", label: "提供试玩", color: "#2A7396" },
  { type: "OFFICIAL_RELEASE", label: "正式上架", color: "#5E8C1C" },
] as const;

const CARD_DEMOS = [
  {
    label: "开发中",
    color: STAGES[0].color,
    shelved: true,
    others: false,
    title: "末班突围",
    note: "已鸽，右上角只有鸽子",
    bg: "linear-gradient(135deg,#3A2B2B,#7A4A3A)",
  },
  {
    label: "提供试玩",
    color: STAGES[1].color,
    shelved: true,
    others: true,
    title: "别花",
    note: "已鸽 + 有 AI 与奖杯，鸽子另起一行",
    bg: "linear-gradient(135deg,#5A6B7A,#9AA6B2)",
  },
  {
    label: "正式上架",
    color: STAGES[2].color,
    shelved: false,
    others: true,
    title: "布谷",
    note: "未鸽，对照",
    bg: "linear-gradient(135deg,#4A5A48,#8FA07C)",
  },
] as const;

export default function StageStepperPlayground() {
  const [stage, setStage] = useState("IN_DEVELOPMENT");
  const [shelved, setShelved] = useState(false);

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <section className="rounded-xl border border-brand-border-subtle bg-card px-5 pt-4 pb-3">
        <p className="mb-3 text-xs text-brand-text-muted">可交互（表单里的样子）</p>
        <ProjectStageStepper
          value={stage}
          shelved={shelved}
          onChange={(v) => setStage(v)}
        />
        <label className="mt-4 flex w-fit cursor-pointer items-center gap-2 text-xs text-brand-text-muted">
          <input
            type="checkbox"
            checked={shelved}
            onChange={(e) => setShelved(e.target.checked)}
            className="accent-brand-blue"
          />
          标记为已鸽
        </label>
      </section>

      <section>
        <p className="mb-2 text-xs text-brand-text-muted">只读 · 三档各一</p>
        <div className="space-y-6 rounded-xl border border-brand-border-subtle bg-card px-5 py-4">
          <ProjectStageStepper value="IN_DEVELOPMENT" />
          <ProjectStageStepper value="TRIAL_DEMO" />
          <ProjectStageStepper value="OFFICIAL_RELEASE" />
        </div>
      </section>

      <section>
        <p className="mb-2 text-xs text-brand-text-muted">只读 · 已鸽（鸽子停在当前档的节点上）</p>
        <div className="space-y-6 rounded-xl border border-brand-border-subtle bg-card px-5 py-4">
          <ProjectStageStepper value="IN_DEVELOPMENT" shelved />
          <ProjectStageStepper value="TRIAL_DEMO" shelved />
          <ProjectStageStepper value="OFFICIAL_RELEASE" shelved />
        </div>
      </section>

      <section>
        <p className="mb-2 text-xs text-brand-text-muted">卡片角标（左上书签 + 右上鸽子）</p>
        <div className="flex flex-wrap gap-4">
          {CARD_DEMOS.map((c) => (
            <div
              key={c.title}
              className="relative w-44 overflow-hidden rounded-xl border border-brand-border-subtle bg-card"
            >
              <div className="relative h-28" style={{ background: c.bg }}>
                <div className="absolute left-0 top-0 z-10 flex">
                  <span
                    className="rounded-br-lg px-2 py-1 text-[10px] font-medium text-white"
                    style={{
                      backgroundColor: c.shelved ? fadeToGray(c.color) : c.color,
                    }}
                  >
                    {c.label}
                  </span>
                </div>
                <div className="absolute right-2 top-2 z-10 flex flex-col items-end gap-1">
                  {c.others && (
                    <div className="flex gap-0.5 text-lg">
                      <Robot size={20} />
                      <TrophyIcon size={20} />
                    </div>
                  )}
                  {c.shelved && <ShelvedPigeon size={22} className="drop-shadow-md" />}
                </div>
              </div>
              <div className="p-3">
                <p className="text-sm font-medium text-brand-text-heading">{c.title}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-brand-text-muted">{c.note}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
