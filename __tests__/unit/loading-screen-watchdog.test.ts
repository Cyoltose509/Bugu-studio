import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { recovery } = vi.hoisted(() => ({ recovery: vi.fn<() => boolean>() }));

vi.mock("@/lib/utils/transient-error", () => ({
  attemptTransientRecovery: recovery,
}));

type LoadingScreenApi = typeof import("@/components/ui/loading-screen");
let api: LoadingScreenApi;

const dispatched: string[] = [];

/** node 环境没有 CustomEvent，用最小实现记录广播出去的事件 */
class FakeCustomEvent {
  type: string;
  constructor(type: string) {
    this.type = type;
  }
}

beforeEach(async () => {
  vi.useFakeTimers();
  dispatched.length = 0;
  recovery.mockReset();
  recovery.mockReturnValue(false);
  vi.stubGlobal("CustomEvent", FakeCustomEvent);
  vi.stubGlobal("window", {
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms) as unknown as number,
    clearTimeout: (id: number) => clearTimeout(id),
    dispatchEvent: (e: { type: string }) => {
      dispatched.push(e.type);
      return true;
    },
  });
  // 模块内 retains / timer 是单例，每个用例重新加载以隔离状态
  vi.resetModules();
  api = await import("@/components/ui/loading-screen");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const WATCHDOG_MS = 12_000;

describe("全屏加载层超时看门狗", () => {
  it("超过阈值且刷新不可用时强制归零计数并广播超时事件", () => {
    api.retainLoadingScreen("mascot");
    expect(api.getActiveLoadingScreen()).toBe("mascot");

    vi.advanceTimersByTime(WATCHDOG_MS - 1);
    expect(recovery).not.toHaveBeenCalled();
    expect(api.getActiveLoadingScreen()).toBe("mascot");

    vi.advanceTimersByTime(1);
    expect(recovery).toHaveBeenCalledTimes(1);
    expect(api.getActiveLoadingScreen()).toBeNull();
    expect(dispatched).toContain(api.LOADING_SCREEN_TIMEOUT_EVENT);
  });

  it("超时优先整页刷新；刷新已触发时不强行收层", () => {
    recovery.mockReturnValue(true);
    api.retainLoadingScreen("mascot");

    vi.advanceTimersByTime(WATCHDOG_MS);
    expect(recovery).toHaveBeenCalledTimes(1);
    expect(api.getActiveLoadingScreen()).toBe("mascot");
    expect(dispatched).not.toContain(api.LOADING_SCREEN_TIMEOUT_EVENT);
  });

  it("刷新未真正导航时，下一轮超时强制收层", () => {
    recovery.mockReturnValueOnce(true).mockReturnValue(false);
    api.retainLoadingScreen("mascot");

    vi.advanceTimersByTime(WATCHDOG_MS);
    expect(api.getActiveLoadingScreen()).toBe("mascot");

    vi.advanceTimersByTime(WATCHDOG_MS);
    expect(recovery).toHaveBeenCalledTimes(2);
    expect(api.getActiveLoadingScreen()).toBeNull();
    expect(dispatched).toContain(api.LOADING_SCREEN_TIMEOUT_EVENT);
  });

  it("正常 release 会清掉看门狗，不误触发刷新", () => {
    api.retainLoadingScreen("mascot");
    vi.advanceTimersByTime(3_000);
    api.releaseLoadingScreen("mascot");

    vi.advanceTimersByTime(WATCHDOG_MS * 2);
    expect(recovery).not.toHaveBeenCalled();
    expect(dispatched).not.toContain(api.LOADING_SCREEN_TIMEOUT_EVENT);
    expect(api.getActiveLoadingScreen()).toBeNull();
  });

  it("加载期间的后续 retain 不重置计时，避免永久卡住", () => {
    api.retainLoadingScreen("mascot");
    vi.advanceTimersByTime(6_000);
    api.retainLoadingScreen("logo");
    vi.advanceTimersByTime(6_000);

    expect(recovery).toHaveBeenCalledTimes(1);
    expect(api.getActiveLoadingScreen()).toBeNull();
  });

  it("计数归零后再次 retain 重新计时", () => {
    api.retainLoadingScreen("mascot");
    vi.advanceTimersByTime(6_000);
    api.releaseLoadingScreen("mascot");
    api.retainLoadingScreen("logo");

    vi.advanceTimersByTime(6_000);
    expect(recovery).not.toHaveBeenCalled();

    vi.advanceTimersByTime(6_000);
    expect(recovery).toHaveBeenCalledTimes(1);
  });
});
