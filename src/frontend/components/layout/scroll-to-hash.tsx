"use client";

import { useEffect } from "react";

/**
 * Jumps to the part of the page named in the address (/privacy#section-8). The
 * browser looks for it while the loading screen is still up, finds nothing and
 * stays at the top, so we look again once the page is there. If the visitor
 * has already scrolled, we leave them where they are.
 */
export function ScrollToHash() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    let moved = false;
    const stop = () => {
      moved = true;
    };
    const events = ["wheel", "touchstart", "keydown"] as const;
    events.forEach((e) => window.addEventListener(e, stop, { passive: true }));
    // After Next.js has done its own scroll to the top.
    const timer = window.setTimeout(() => {
      if (!moved) document.getElementById(id)?.scrollIntoView();
    }, 100);
    return () => {
      window.clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, stop));
    };
  }, []);
  return null;
}
