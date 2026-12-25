/**
 * 活动时间选择（ActivityTimeChoice + ClockPicker + 起止日历）—— jsdom。
 * 覆盖：日期框右侧时钟按钮的时/分面板、hidden 提交完整时分、
 * 例会「自动推算」填入 14:30–17:30 并锁定、日期区间两次点击选择、
 * 指定日期/待定开关切换。
 *
 * @vitest-environment happy-dom
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";

import ActivityTimeChoice, { type AutoScheduleRange } from "@/components/activities/ActivityTimeChoice";

function Harness({
  initialStart = "2026-11-27",
  initialEnd = "2026-11-27",
  initialPending = false,
  onAutoSchedule,
}: {
  initialStart?: string;
  initialEnd?: string;
  initialPending?: boolean;
  onAutoSchedule?: () => Promise<AutoScheduleRange | null>;
}) {
  const [start, setStart] = React.useState(initialStart);
  const [end, setEnd] = React.useState(initialEnd);
  const [pending, setPending] = React.useState(initialPending);
  return (
    <>
      <ActivityTimeChoice
        pending={pending}
        onPendingChange={setPending}
        start={start}
        end={end}
        onStartChange={setStart}
        onEndChange={setEnd}
        fieldClass="field"
        labelClass="label"
        onAutoSchedule={onAutoSchedule}
      />
      <span data-testid="start">{start}</span>
      <span data-testid="end">{end}</span>
      <span data-testid="pending">{String(pending)}</span>
    </>
  );
}

function hiddenValue(name: string) {
  return (document.querySelector(`input[type="hidden"][name="${name}"]`) as HTMLInputElement | null)?.value;
}

describe("ActivityTimeChoice", () => {
  it("点时钟按钮弹出时/分面板，选中后完整时分写入 hidden", () => {
    render(React.createElement(Harness));

    expect(screen.queryByText("完成")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /设置开始时间/ }));
    expect(screen.getByText("完成")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "09" }));
    expect(screen.getByTestId("start").textContent).toBe("2026-11-27T09:30");

    fireEvent.click(screen.getByRole("button", { name: "45" }));
    expect(screen.getByTestId("start").textContent).toBe("2026-11-27T09:45");

    // hidden 带时分给后端，日期按钮只显示日期
    expect(hiddenValue("startTime")).toBe("2026-11-27T09:45");
    expect(screen.getByRole("button", { name: "开始日期 2026/11/27" })).toBeTruthy();
  });

  it("清除时间后回到纯日期", () => {
    render(React.createElement(Harness, { initialStart: "2026-11-27T09:45" }));
    fireEvent.click(screen.getByRole("button", { name: /设置开始时间/ }));
    fireEvent.click(screen.getByText("清除"));
    expect(screen.getByTestId("start").textContent).toBe("2026-11-27");
  });

  it("日历两次点击分别定开始、结束日期，第二次早于第一次会交换", () => {
    render(React.createElement(Harness, { initialStart: "2026-11-27", initialEnd: "2026-11-27" }));
    fireEvent.click(screen.getByRole("button", { name: "开始日期 2026/11/27" }));
    expect(screen.getByRole("dialog", { name: "选择起止日期" })).toBeTruthy();

    // 第一次点击：定新开始日期并清空结束日期
    fireEvent.click(screen.getByRole("button", { name: "2026-11-20" }));
    expect(screen.getByTestId("start").textContent).toBe("2026-11-20");
    expect(screen.getByTestId("end").textContent).toBe("");
    expect(screen.getByText(/再点一次选择结束日期/)).toBeTruthy();

    // 第二次点击更早的日期：自动交换，区间完成并关闭
    fireEvent.click(screen.getByRole("button", { name: "2026-11-10" }));
    expect(screen.getByTestId("start").textContent).toBe("2026-11-10");
    expect(screen.getByTestId("end").textContent).toBe("2026-11-20");
    expect(screen.queryByRole("dialog", { name: "选择起止日期" })).toBeNull();
  });

  it("区间重选时保留原有的起止时分", () => {
    render(
      React.createElement(Harness, { initialStart: "2026-11-27T09:45", initialEnd: "2026-11-28T17:00" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "开始日期 2026/11/27" }));
    fireEvent.click(screen.getByRole("button", { name: "2026-11-10" }));
    fireEvent.click(screen.getByRole("button", { name: "2026-11-20" }));
    expect(screen.getByTestId("start").textContent).toBe("2026-11-10T09:45");
    expect(screen.getByTestId("end").textContent).toBe("2026-11-20T17:00");
  });

  it("只点一次后点完成：按单日处理（结束日期留空）", () => {
    render(React.createElement(Harness, { initialStart: "2026-11-27", initialEnd: "2026-11-27" }));
    fireEvent.click(screen.getByRole("button", { name: "开始日期 2026/11/27" }));
    fireEvent.click(screen.getByRole("button", { name: "2026-11-10" }));
    fireEvent.click(screen.getByRole("button", { name: "完成" }));
    expect(screen.getByTestId("start").textContent).toBe("2026-11-10");
    expect(screen.getByTestId("end").textContent).toBe("");
    expect(hiddenValue("endTime")).toBe("");
  });

  it("待定开关：切到待定收起日期区并提交 timePending，切回保留日期", () => {
    render(React.createElement(Harness));
    const specified = screen.getByRole("button", { name: "指定日期" });
    const pending = screen.getByRole("button", { name: "待定" });
    expect(specified.getAttribute("aria-pressed")).toBe("true");
    expect(pending.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(pending);
    expect(screen.getByTestId("pending").textContent).toBe("true");
    expect(pending.getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText("时间待定")).toBeNull();
    expect(hiddenValue("timePending")).toBe("on");
    expect(screen.queryByRole("button", { name: "开始日期 2026/11/27" })).toBeNull();

    fireEvent.click(specified);
    expect(screen.getByTestId("pending").textContent).toBe("false");
    expect(hiddenValue("timePending")).toBeUndefined();
    expect(screen.getByRole("button", { name: "开始日期 2026/11/27" })).toBeTruthy();
    expect(screen.getByTestId("start").textContent).toBe("2026-11-27");
  });

  it("开始日期留空时提交按待定提示，且日期框保持可点", () => {
    render(React.createElement(Harness, { initialStart: "", initialEnd: "" }));
    expect(screen.getByText(/未选择开始日期时，提交将按「待定」保存/)).toBeTruthy();
    const startTrigger = document.getElementById("startTime") as HTMLButtonElement;
    expect(startTrigger.disabled).toBe(false);
    fireEvent.click(startTrigger);
    expect(screen.getByRole("dialog", { name: "选择起止日期" })).toBeTruthy();
  });

  it("例会「自动推算」填入两周后的 14:30–17:30 并锁定，点日期框解除并打开日历", async () => {
    const onAutoSchedule = vi.fn(async () => ({
      start: "2026-12-11T14:30",
      end: "2026-12-11T17:30",
    }));
    render(React.createElement(Harness, { onAutoSchedule }));

    const autoBtn = screen.getByRole("button", { name: "自动推算" });
    fireEvent.click(autoBtn);

    await screen.findByText(/按上一场例会 \+ 2 周推算/);
    expect(onAutoSchedule).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("start").textContent).toBe("2026-12-11T14:30");
    expect(screen.getByTestId("end").textContent).toBe("2026-12-11T17:30");
    expect(autoBtn.getAttribute("aria-pressed")).toBe("true");

    // 锁定态：时钟按钮禁用
    expect((screen.getByRole("button", { name: /设置开始时间/ }) as HTMLButtonElement).disabled).toBe(true);

    // 点日期框 → 解除锁定、保留已填值并打开日历
    fireEvent.click(screen.getByRole("button", { name: "开始日期 2026/12/11" }));
    expect(autoBtn.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByTestId("start").textContent).toBe("2026-12-11T14:30");
    expect(screen.getByRole("dialog", { name: "选择起止日期" })).toBeTruthy();
  });

  it("没有历史例会时提示手动指定，不切换模式", async () => {
    render(React.createElement(Harness, { onAutoSchedule: async () => null }));
    const autoBtn = screen.getByRole("button", { name: "自动推算" });
    fireEvent.click(autoBtn);
    await screen.findByText("还没有可参考的例会，请手动指定日期");
    expect(autoBtn.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByTestId("start").textContent).toBe("2026-11-27");
  });

  it("不传 onAutoSchedule 时不出现「自动推算」（编辑页等其他场景）", () => {
    render(React.createElement(Harness));
    expect(screen.queryByRole("button", { name: "自动推算" })).toBeNull();
    expect(screen.getByRole("button", { name: "指定日期" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "待定" })).toBeTruthy();
  });
});
