"use client";

import { useEffect, useMemo, useState } from "react";

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];
const pad = (n: number) => String(n).padStart(2, "0");

/** Date → YYYY-MM-DD（本地日历日，和表单里存的日期串一致） */
export function toDateKey(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseDateKey(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

function monthStartOf(key: string, fallback: Date) {
  const parsed = parseDateKey(key);
  const base = parsed ?? fallback;
  return new Date(base.getFullYear(), base.getMonth(), 1);
}

function formatShort(key: string) {
  const parsed = parseDateKey(key);
  if (!parsed) return key;
  return `${parsed.getFullYear()}年${parsed.getMonth() + 1}月${parsed.getDate()}日`;
}

function daySpan(start: string, end: string) {
  const a = parseDateKey(start);
  const b = parseDateKey(end);
  if (!a || !b) return 1;
  return Math.round(Math.abs(b.getTime() - a.getTime()) / 86400000) + 1;
}

/**
 * 起止日期日历弹层（类似时光序的区间选择）：
 * 第一次点击定开始日期，第二次点击定结束日期；第二次早于第一次时自动交换。
 * 选区完成后关闭弹层；只点一次后收起则按单日处理（结束日期留空＝同开始日）。
 */
export default function DateRangeCalendarPopover({
  start,
  end,
  onChange,
  onClose,
}: {
  /** 日期部分 YYYY-MM-DD，空串表示还没选 */
  start: string;
  end: string;
  onChange: (nextStart: string, nextEnd: string) => void;
  onClose: () => void;
}) {
  const todayKey = toDateKey(new Date());
  const [viewMonth, setViewMonth] = useState(() => monthStartOf(start || end, new Date()));
  const [picking, setPicking] = useState(false);
  const [hover, setHover] = useState("");

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const year = viewMonth.getFullYear();
  const month = viewMonth.getMonth();
  const days = useMemo(() => {
    const first = new Date(year, month, 1);
    const offset = (first.getDay() + 6) % 7; // 周一=0
    return Array.from({ length: 42 }, (_, i) => new Date(year, month, i - offset + 1));
  }, [year, month]);

  // 选择中：悬停日期作为临时结束日，实时预览区间
  let rangeStart = start;
  let rangeEnd = end;
  if (picking && start) {
    if (hover) {
      rangeStart = hover < start ? hover : start;
      rangeEnd = hover < start ? start : hover;
    } else {
      rangeEnd = "";
    }
  }
  const hasBand = Boolean(rangeStart && rangeEnd && rangeStart !== rangeEnd);

  function pick(key: string) {
    if (!picking) {
      onChange(key, "");
      setPicking(true);
      setHover("");
      return;
    }
    if (key < start) onChange(key, start);
    else onChange(start, key);
    setPicking(false);
    setHover("");
    onClose();
  }

  function pickToday() {
    const today = toDateKey(new Date());
    setViewMonth(monthStartOf(today, new Date()));
    if (!picking) {
      onChange(today, "");
      setPicking(true);
      return;
    }
    if (today < start) onChange(today, start);
    else onChange(start, today);
    setPicking(false);
    setHover("");
    onClose();
  }

  function clearAll() {
    onChange("", "");
    setPicking(false);
    setHover("");
  }

  const summary = !start
    ? "先点开始日期，再点结束日期"
    : picking
      ? `开始：${formatShort(start)} · 再点一次选择结束日期`
      : end && end !== start
        ? `${formatShort(start)} – ${formatShort(end)} · 共 ${daySpan(start, end)} 天`
        : `${formatShort(start)} · 单日（可重新点选区间）`;

  const navBtn =
    "flex h-8 w-8 items-center justify-center rounded-lg text-brand-blue transition hover:bg-brand-blue/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30";

  return (
    <div
      role="dialog"
      aria-label="选择起止日期"
      className="absolute left-0 top-full z-50 mt-2 w-[18rem] max-w-[calc(100vw-2rem)] rounded-2xl border border-brand-blue/20 bg-card p-3 shadow-xl shadow-brand-blue/10 animate-fade-in"
    >
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          aria-label="上个月"
          onClick={() => setViewMonth(new Date(year, month - 1, 1))}
          className={navBtn}
        >
          ‹
        </button>
        <span className="text-sm font-semibold text-brand-navy">
          {year} 年 {month + 1} 月
        </span>
        <button
          type="button"
          aria-label="下个月"
          onClick={() => setViewMonth(new Date(year, month + 1, 1))}
          className={navBtn}
        >
          ›
        </button>
      </div>

      <div className="grid grid-cols-7 text-center text-xs">
        {WEEKDAYS.map((day) => (
          <span key={day} className="py-1 text-brand-text-muted">
            {day}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7">
        {days.map((day) => {
          const key = toDateKey(day);
          const isStart = key === start;
          const isEnd = key === end;
          const isEndpoint = isStart || isEnd;
          const inRange = Boolean(rangeStart && rangeEnd && key >= rangeStart && key <= rangeEnd);
          const outside = day.getMonth() !== month;
          const bandLeft = hasBand && inRange && key === rangeStart;
          const bandRight = hasBand && inRange && key === rangeEnd;
          return (
            <div
              key={key}
              className={`flex h-9 items-center justify-center ${
                hasBand && inRange ? "bg-brand-blue/10" : ""
              } ${bandLeft ? "rounded-l-full" : ""} ${bandRight ? "rounded-r-full" : ""}`}
            >
              <button
                type="button"
                aria-label={key}
                aria-pressed={isEndpoint}
                onClick={() => pick(key)}
                onMouseEnter={() => setHover(key)}
                onFocus={() => setHover(key)}
                className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 ${
                  isEndpoint
                    ? "bg-brand-blue font-semibold text-white shadow-sm"
                    : inRange
                      ? "font-medium text-brand-blue hover:bg-brand-blue/15"
                      : outside
                        ? "text-brand-text-muted opacity-45 hover:bg-brand-blue/10"
                        : "text-brand-text-body hover:bg-brand-blue/10 hover:text-brand-blue"
                } ${key === todayKey && !isEndpoint ? "ring-1 ring-inset ring-brand-blue/40" : ""}`}
              >
                {day.getDate()}
              </button>
            </div>
          );
        })}
      </div>

      <div className="mt-2 space-y-2 border-t border-brand-border-subtle pt-2">
        <p className="min-h-[1rem] text-xs text-brand-text-muted">{summary}</p>
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={pickToday}
            className="rounded-lg px-2.5 py-1 text-xs font-medium text-brand-blue transition hover:bg-brand-blue/10"
          >
            今天
          </button>
          <div className="flex items-center gap-1">
            {(start || end) && (
              <button
                type="button"
                onClick={clearAll}
                className="rounded-lg px-2.5 py-1 text-xs text-brand-text-muted transition hover:bg-brand-blue/5"
              >
                清空
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-brand-blue/10 px-3 py-1 text-xs font-medium text-brand-blue transition hover:bg-brand-blue/15"
            >
              完成
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
