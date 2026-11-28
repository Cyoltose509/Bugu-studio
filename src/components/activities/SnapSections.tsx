"use client";

/**
 * 活动页「三段」的磁铁式吸附：滚动停下时，如果离某一段的顶边已经不远，
 * 就轻轻吸过去（导航栏高度已扣掉）。
 *
 * 没用 CSS scroll-snap：最后一段吸住之后会拽着页面回弹，页脚最后一百多像素永远滚不到底；
 * 这里加「到底就不吸」的判定，并把磁铁半径收到 140px，只吸附真正快到位的情形。
 */
import { useEffect } from "react";

const NAV_OFFSET = 80;
const MAGNET_RADIUS = 140;
const IDLE_MS = 140;

export default function SnapSections() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let idleTimer = 0;
    let lockedUntil = 0;

    const onScroll = () => {
      if (Date.now() < lockedUntil) return;
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        const y = window.scrollY;
        const maxY = document.documentElement.scrollHeight - window.innerHeight;
        // 已经到底了就别再拽——否则页脚尾巴永远看不到
        if (y >= maxY - 4) return;

        let target: number | null = null;
        let best = MAGNET_RADIUS;
        for (const el of document.querySelectorAll<HTMLElement>(".snap-block")) {
          if (!el.offsetHeight) continue;
          const top = el.getBoundingClientRect().top + y - NAV_OFFSET;
          const dist = Math.abs(top - y);
          if (dist < best) {
            best = dist;
            target = top;
          }
        }
        if (target === null) return;
        const to = Math.max(0, Math.min(target, maxY));
        if (Math.abs(to - y) < 2) return;

        lockedUntil = Date.now() + 600;
        window.scrollTo({ top: to, behavior: "smooth" });
      }, IDLE_MS);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(idleTimer);
    };
  }, []);

  return null;
}
