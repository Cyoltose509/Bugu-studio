import { describe, expect, it } from "vitest";
import {
  projectLogCreateSchema,
  projectLogUpdateSchema,
} from "@/lib/validations";
import { formatLogDate } from "@/lib/works/log-date";

describe("projectLogCreateSchema", () => {
  it("普通日志必须带正文", () => {
    const r = projectLogCreateSchema.safeParse({ kind: "POST", bodyText: "   " });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.some((i) => i.path[0] === "bodyText")).toBe(true);
    }
  });

  it("普通日志带正文就过，默认不置顶、图集为空", () => {
    const r = projectLogCreateSchema.safeParse({ bodyText: "换了存档结构" });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.kind).toBe("POST");
      expect(r.data.isPinned).toBe(false);
      expect(r.data.images).toEqual([]);
    }
  });

  it("阶段变更可以不写正文，但必须说明变到哪一档", () => {
    const missing = projectLogCreateSchema.safeParse({ kind: "STAGE" });
    expect(missing.success).toBe(false);

    const ok = projectLogCreateSchema.safeParse({
      kind: "STAGE",
      stageFrom: "IN_DEVELOPMENT",
      stageTo: "TRIAL_DEMO",
    });
    expect(ok.success).toBe(true);
  });

  it("非阶段变更不许带 stage 字段（与库里的 CHECK 约束一致）", () => {
    const r = projectLogCreateSchema.safeParse({
      kind: "POST",
      bodyText: "随手写一条",
      stageTo: "TRIAL_DEMO",
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.some((i) => i.path[0] === "kind")).toBe(true);
    }
  });

  it("BV 号按 BV + 10 位校验", () => {
    const bad = projectLogCreateSchema.safeParse({
      bodyText: "看这个视频",
      bvId: "BV1xx",
    });
    expect(bad.success).toBe(false);

    const good = projectLogCreateSchema.safeParse({
      bodyText: "看这个视频",
      bvId: "BV1xx411c7mD",
    });
    expect(good.success).toBe(true);
  });

  it("图集上限 12 张", () => {
    const urls = Array.from({ length: 13 }, (_, i) => `https://cdn.example.com/${i}.png`);
    const r = projectLogCreateSchema.safeParse({ bodyText: "一堆图", images: urls });
    expect(r.success).toBe(false);
  });

  it("外链必须是合法 URL", () => {
    const r = projectLogCreateSchema.safeParse({
      bodyText: "下载",
      linkUrl: "这不是链接",
    });
    expect(r.success).toBe(false);
  });
});

describe("projectLogCreateSchema · 草稿", () => {
  it("草稿可以没有正文", () => {
    const r = projectLogCreateSchema.safeParse({ bodyText: "", isDraft: true, title: "想起来再写" });
    expect(r.success).toBe(true);
  });

  it("草稿也不能全空", () => {
    const r = projectLogCreateSchema.safeParse({ bodyText: "   ", isDraft: true, title: "" });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.some((i) => i.path[0] === "bodyText")).toBe(true);
    }
  });

  it("默认不是草稿", () => {
    const r = projectLogCreateSchema.safeParse({ bodyText: "正文" });
    expect(r.success && r.data.isDraft).toBe(false);
  });
});

describe("projectLogUpdateSchema", () => {
  it("正文允许空字符串（草稿半成品），发布时由接口兜底", () => {
    expect(projectLogUpdateSchema.safeParse({ bodyText: "   " }).success).toBe(true);
    expect(projectLogUpdateSchema.safeParse({ bodyText: "改了句错字" }).success).toBe(true);
  });

  it("isDraft 是可选布尔，不传表示不动发布状态", () => {
    const parsed = projectLogUpdateSchema.parse({ bodyText: "正文" });
    expect("isDraft" in parsed).toBe(false);
    expect(projectLogUpdateSchema.safeParse({ isDraft: false }).success).toBe(true);
  });

  it("允许把可选字段清成 null", () => {
    const r = projectLogUpdateSchema.safeParse({
      bvId: null,
      linkUrl: null,
      linkLabel: null,
      coverImage: null,
    });
    expect(r.success).toBe(true);
  });

  it("不允许改 kind 与阶段字段（创建后固定）", () => {
    const parsed = projectLogUpdateSchema.parse({
      bodyText: "改正文",
      kind: "STAGE",
    } as Record<string, unknown>);
    expect("kind" in parsed).toBe(false);
  });
});

describe("formatLogDate", () => {
  const now = new Date("2026-11-26T10:00:00+08:00");

  it("本年只写月日", () => {
    expect(formatLogDate(new Date("2026-11-18T09:00:00+08:00"), now)).toBe("11/18");
  });

  it("跨年补年份", () => {
    expect(formatLogDate(new Date("2025-12-31T09:00:00+08:00"), now)).toBe("2025/12/31");
  });

  it("按上海时区算，UTC 晚间不会掉到前一天", () => {
    // UTC 2026-11-17 23:30 = 上海 11-18 07:30
    expect(formatLogDate("2026-11-17T23:30:00Z", now)).toBe("11/18");
  });
});
