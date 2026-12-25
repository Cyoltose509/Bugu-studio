"use client";

import { useEffect, useRef, useState } from "react";
import ClockPicker from "./ClockPicker";
import DateRangeCalendarPopover from "./DateRangeCalendarPopover";

export interface AutoScheduleRange {
  /** YYYY-MM-DDTHH:mm */
  start: string;
  /** YYYY-MM-DDTHH:mm */
  end: string;
}

/** 日期部分（YYYY-MM-DD） */
function datePart(value: string) {
  return value.slice(0, 10);
}

/** 时间部分 HH:mm，没设则为空 */
function clockPart(value: string) {
  return value.length >= 16 ? value.slice(11, 16) : "";
}

function formatDateLabel(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  if (!year || !month || !day) return key;
  return `${year}/${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}`;
}

function formatRange(range: AutoScheduleRange) {
  const [y, m, d] = range.start.slice(0, 10).split("-").map(Number);
  return `${y}年${m}月${d}日 ${range.start.slice(11, 16)}–${range.end.slice(11, 16)}`;
}

/**
 * 活动时间：指定日期 / 待定 两种模式（胶囊开关切换），例会有「自动推算」快捷按键。
 *
 * - 指定日期：点击开始/结束日期框打开起止日历，两次点击分别定开始、结束日期；
 *   日期框右侧带方形时钟按钮，可选到时分；完整值（含时分）走同名 hidden input。
 * - 待定：不填具体日期，起止日期区域收起；切回指定日期会保留之前填的日期。
 * - 自动推算（仅传了 onAutoSchedule 时出现）：作为日期区的快捷按键，填入上一场例会
 *   +2 周的 14:30–17:30 并锁定；点日期框解除锁定并打开日历。
 */
export default function ActivityTimeChoice({
  pending,
  onPendingChange,
  start,
  end,
  onStartChange,
  onEndChange,
  fieldClass,
  labelClass,
  onAutoSchedule,
}: {
  pending: boolean;
  onPendingChange: (next: boolean) => void;
  start: string;
  end: string;
  onStartChange: (value: string) => void;
  onEndChange: (value: string) => void;
  fieldClass: string;
  labelClass: string;
  /** 传入时显示「自动推算」；返回 null 表示没有可参考的例会 */
  onAutoSchedule?: () => Promise<AutoScheduleRange | null>;
}) {
  const [auto, setAuto] = useState(false);
  const [autoRange, setAutoRange] = useState<AutoScheduleRange | null>(null);
  const [autoLoading, setAutoLoading] = useState(false);
  const [autoError, setAutoError] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const rangeRef = useRef<HTMLDivElement>(null);
  // 日历选新区间时会先清掉结束日期，用它暂存原来的结束时分，第二次点击时还原
  const endClockRef = useRef("");
  const pendingRef = useRef(pending);

  // 切换活动类型后不再提供自动推算，退回手动指定
  useEffect(() => {
    if (!onAutoSchedule) {
      setAuto(false);
      setAutoError("");
    }
  }, [onAutoSchedule]);

  useEffect(() => {
    pendingRef.current = pending;
    if (pending) setCalendarOpen(false);
  }, [pending]);

  useEffect(() => {
    if (datePart(end)) endClockRef.current = clockPart(end);
  }, [end]);

  // 点日历面板外面收起
  useEffect(() => {
    if (!calendarOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (!rangeRef.current?.contains(e.target as Node)) setCalendarOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [calendarOpen]);

  const startDate = datePart(start);
  const endDate = datePart(end);

  function switchMode(nextPending: boolean) {
    if (nextPending) {
      setAuto(false);
      setAutoError("");
      setCalendarOpen(false);
    }
    onPendingChange(nextPending);
  }

  async function chooseAuto() {
    if (!onAutoSchedule || autoLoading) return;
    setAutoLoading(true);
    setAutoError("");
    try {
      const range = await onAutoSchedule();
      if (pendingRef.current) return;
      if (!range) {
        setAutoError("还没有可参考的例会，请手动指定日期");
        return;
      }
      setAutoRange(range);
      setAuto(true);
      setCalendarOpen(false);
      onStartChange(range.start);
      onEndChange(range.end);
    } catch {
      setAutoError("自动推算失败，请手动指定日期");
    } finally {
      setAutoLoading(false);
    }
  }

  function toggleCalendar() {
    if (auto) setAuto(false);
    setCalendarOpen((open) => !open);
  }

  function handleClock(next: string, current: string, onChange: (v: string) => void) {
    const date = datePart(current);
    if (!date) return;
    onChange(next ? `${date}T${next}` : date);
  }

  function handleRangeChange(nextStartDate: string, nextEndDate: string) {
    if (!nextStartDate && !nextEndDate) endClockRef.current = "";
    const startClock = clockPart(start);
    onStartChange(nextStartDate ? (startClock ? `${nextStartDate}T${startClock}` : nextStartDate) : "");
    const endClock = clockPart(end) || endClockRef.current;
    onEndChange(nextEndDate ? (endClock ? `${nextEndDate}T${endClock}` : nextEndDate) : "");
  }

  const calendarGlyph = (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0 opacity-70"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M7 3v4m10-4v4M3 11h18" />
    </svg>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-brand-text-body">时间</p>
        <div
          role="group"
          aria-label="活动时间方式"
          className="relative inline-flex rounded-full border border-brand-border-subtle bg-brand-surface p-1"
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-full bg-brand-blue shadow-sm transition-transform duration-300 ease-out ${
              pending ? "translate-x-full" : "translate-x-0"
            }`}
          />
          <button
            type="button"
            aria-pressed={!pending}
            onClick={() => switchMode(false)}
            className={`relative z-10 w-[4.25rem] rounded-full px-2 py-1 text-xs font-medium transition-colors duration-200 ${
              !pending ? "text-white" : "text-brand-text-secondary hover:text-brand-blue"
            }`}
          >
            指定日期
          </button>
          <button
            type="button"
            aria-pressed={pending}
            onClick={() => switchMode(true)}
            className={`relative z-10 w-[4.25rem] rounded-full px-2 py-1 text-xs font-medium transition-colors duration-200 ${
              pending ? "text-white" : "text-brand-text-secondary hover:text-brand-blue"
            }`}
          >
            待定
          </button>
        </div>
      </div>

      {pending ? (
        <input key="pending" type="hidden" name="timePending" value="on" />
      ) : (
        <div key="dated" ref={rangeRef} className="relative animate-fade-in space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-brand-text-muted">起止日期</span>
            {onAutoSchedule && (
              <button
                type="button"
                onClick={chooseAuto}
                disabled={autoLoading}
                aria-pressed={auto}
                title="按上一场例会 + 2 周填好起止日期"
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all ${
                  auto
                    ? "border-brand-blue bg-brand-blue text-white shadow-sm"
                    : "border-brand-blue/25 bg-brand-blue/5 text-brand-blue hover:bg-brand-blue/10"
                } disabled:opacity-60`}
              >
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12L13 2Z" />
                </svg>
                {autoLoading ? "推算中…" : "自动推算"}
              </button>
            )}
          </div>

          <div className="relative">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
              <div>
                <label className={labelClass} htmlFor="startTime">
                  开始日期
                  {clockPart(start) && (
                    <span className="ml-1.5 font-normal text-brand-blue">{clockPart(start)}</span>
                  )}
                </label>
                <div className="flex items-stretch">
                  <button
                    id="startTime"
                    type="button"
                    onClick={toggleCalendar}
                    aria-haspopup="dialog"
                    aria-expanded={calendarOpen}
                    aria-label={startDate ? `开始日期 ${formatDateLabel(startDate)}` : "选择开始日期"}
                    className={`${fieldClass} rounded-r-none flex-1 min-w-0 flex items-center justify-between gap-2 text-left`}
                  >
                    <span
                      className={`truncate ${
                        startDate && !auto ? "text-brand-text-heading" : "text-brand-text-muted"
                      }`}
                    >
                      {startDate ? formatDateLabel(startDate) : "选择开始日期"}
                    </span>
                    {calendarGlyph}
                  </button>
                  <ClockPicker
                    value={clockPart(start)}
                    onChange={(next) => handleClock(next, start, onStartChange)}
                    disabled={auto || !startDate}
                    label="设置开始时间"
                  />
                </div>
                {/* 完整值（可能带时分）走 hidden */}
                <input type="hidden" name="startTime" value={start} />
              </div>

              <div>
                <label className={labelClass} htmlFor="endTime" title={startDate ? "留空则按开始日期当天（至 23:59）" : undefined}>
                  结束日期<span className="ml-1 font-normal text-brand-text-muted">（可选）</span>
                  {clockPart(end) && (
                    <span className="ml-1.5 font-normal text-brand-blue">{clockPart(end)}</span>
                  )}
                </label>
                <div className="flex items-stretch">
                  <button
                    id="endTime"
                    type="button"
                    onClick={toggleCalendar}
                    aria-haspopup="dialog"
                    aria-expanded={calendarOpen}
                    aria-label={endDate ? `结束日期 ${formatDateLabel(endDate)}` : "选择结束日期"}
                    className={`${fieldClass} rounded-r-none flex-1 min-w-0 flex items-center justify-between gap-2 text-left`}
                  >
                    <span
                      className={`truncate ${
                        endDate && !auto ? "text-brand-text-heading" : "text-brand-text-muted"
                      }`}
                    >
                      {endDate ? formatDateLabel(endDate) : "选择结束日期"}
                    </span>
                    {calendarGlyph}
                  </button>
                  <ClockPicker
                    value={clockPart(end)}
                    onChange={(next) => handleClock(next, end, onEndChange)}
                    disabled={auto || !endDate}
                    label="设置结束时间"
                  />
                </div>
                <input type="hidden" name="endTime" value={end} />
              </div>
            </div>

            {calendarOpen && (
              <DateRangeCalendarPopover
                start={startDate}
                end={endDate}
                onChange={handleRangeChange}
                onClose={() => setCalendarOpen(false)}
              />
            )}
          </div>

          {auto && autoRange && (
            <p className="text-xs text-brand-blue">
              按上一场例会 + 2 周推算：{formatRange(autoRange)}。点日期框可改为手动指定。
            </p>
          )}
          {autoError && <p className="text-xs text-[var(--ui-text-red)]">{autoError}</p>}
          {!auto && !startDate && (
            <p className="text-xs text-brand-text-muted">
              未选择开始日期时，提交将按「待定」保存{endDate ? "（结束日期不生效）" : ""}。
            </p>
          )}
        </div>
      )}
    </div>
  );
}
