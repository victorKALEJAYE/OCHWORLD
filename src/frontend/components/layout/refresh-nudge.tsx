"use client";

import { useEffect, useReducer } from "react";

/**
 * Works round a React fault in Next.js 15.5 (vercel/next.js issue 86055, fixed
 * in 16.3): after a server action or `router.refresh()`, React sometimes waits
 * for a signal that never comes, so the page keeps showing the old state (a
 * cancelled booking still said "Confirmed") until it is reloaded. Any update
 * makes React look again, so this makes an empty one shortly after each reply
 * from our server. Remove it after upgrading to Next.js 16.3 or later.
 */
export function RefreshNudge() {
  const [, nudge] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (typeof PerformanceObserver === "undefined") return;
    const timers = new Set<number>();
    const later = (ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        nudge();
      }, ms);
      timers.add(id);
    };
    const watch = new PerformanceObserver((list) => {
      const ours = list.getEntries().some((e) => (e as PerformanceResourceTiming).initiatorType === "fetch" && e.name.startsWith(window.location.origin));
      if (ours) [50, 400, 1500].forEach(later);
    });
    watch.observe({ type: "resource" });
    return () => {
      watch.disconnect();
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);
  return null;
}
