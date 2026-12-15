/**
 * 全屏加载层互斥：布谷娘优先于 Logo，同时只显示一种
 *
 * 另带超时看门狗：RSC 流中断 / 导航请求悬挂时，loading.tsx 的 fallback 可能永不卸载，
 * 挂在 body 上的加载层（z-index 10000）就会永久盖住页面，表现为「卡在加载页、进不去网站」。
 * 持续活跃超过阈值时先带频率上限地整页刷新一次；刷新不可用时强制收走所有加载层。
 */
import { attemptTransientRecovery } from "@/lib/utils/transient-error";

export type LoadingScreenKind = "mascot" | "logo";

/** 加载层最长存活时间；正常导航远低于此值 */
const WATCHDOG_MS = 12_000;
/** 超时且无法自动刷新时广播给两个组件，各自销毁 DOM */
export const LOADING_SCREEN_TIMEOUT_EVENT = "bugoo-loading-screen-timeout";

const listeners = new Set<() => void>();

let mascotRetainers = 0;
let logoRetainers = 0;
let watchdogTimer: number | null = null;

function activeRetainers() {
  return mascotRetainers + logoRetainers;
}

function clearWatchdog() {
  if (watchdogTimer !== null) {
    clearTimeout(watchdogTimer);
    watchdogTimer = null;
  }
}

/** 只在「无加载层 → 有加载层」时启动一次，期间任何 retain/release 都不重置计时 */
function armWatchdog() {
  if (typeof window === "undefined") return;
  clearWatchdog();
  watchdogTimer = window.setTimeout(() => {
    watchdogTimer = null;
    if (activeRetainers() <= 0) return;
    // 优先整页刷新自愈（内部已有 20s 冷却、10 分钟 3 次上限、离线判断）
    if (attemptTransientRecovery()) {
      // 二次兜底：若 reload 未真正导航，下一轮超时会走到强制收层而不是永久残留
      armWatchdog();
      return;
    }
    // 冷却期 / 次数用尽 / 离线：强制收走加载层，至少让用户能操作下面的页面
    forceReleaseAllLoadingScreens();
  }, WATCHDOG_MS);
}

/** 强制收走所有加载层（含各组件自己的 DOM 与计数） */
export function forceReleaseAllLoadingScreens() {
  clearWatchdog();
  // 先让组件销毁 DOM 并清掉各自的 retainers，再归零全局计数并广播状态变化
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(LOADING_SCREEN_TIMEOUT_EVENT));
  }
  mascotRetainers = 0;
  logoRetainers = 0;
  notifyLoadingScreenChange();
}

export function getActiveLoadingScreen(): LoadingScreenKind | null {
  if (mascotRetainers > 0) return "mascot";
  if (logoRetainers > 0) return "logo";
  return null;
}

export function isMascotLoadingActive() {
  return mascotRetainers > 0;
}

export function notifyLoadingScreenChange() {
  listeners.forEach((fn) => fn());
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("bugoo-loading-screen"));
  }
}

export function retainLoadingScreen(kind: LoadingScreenKind) {
  const wasIdle = activeRetainers() === 0;
  if (kind === "mascot") mascotRetainers += 1;
  else logoRetainers += 1;
  if (wasIdle) armWatchdog();
  notifyLoadingScreenChange();
}

export function releaseLoadingScreen(kind: LoadingScreenKind) {
  if (kind === "mascot") mascotRetainers = Math.max(0, mascotRetainers - 1);
  else logoRetainers = Math.max(0, logoRetainers - 1);
  if (activeRetainers() === 0) clearWatchdog();
  notifyLoadingScreenChange();
}

export function subscribeLoadingScreen(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** 全屏居中遮罩 class（CSS 里定义）；布谷娘 z 高于 Logo */
export const LOADING_SCREEN_CLASS = "loading-screen-overlay";
export const LOADING_SCREEN_Z_LOGO = 9998;
export const LOADING_SCREEN_Z_MASCOT = 10000;
export const LOADING_SCREEN_Z = LOADING_SCREEN_Z_MASCOT;
