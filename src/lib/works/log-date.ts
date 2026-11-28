const TZ = "Asia/Shanghai";

/**
 * 日志日期：本年只写 MM/DD，跨年补年份。
 * 固定按上海时区算，否则服务端 UTC 渲染会比国内用户早一天。
 */
export function formatLogDate(value: Date | string, now: Date = new Date()): string {
  const dt = typeof value === "string" ? new Date(value) : value;
  const yearOf = (d: Date) =>
    Number(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric" }).format(d));
  const sameYear = yearOf(dt) === yearOf(now);
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: TZ,
    ...(sameYear ? {} : { year: "numeric" }),
    month: "2-digit",
    day: "2-digit",
  }).format(dt);
}
