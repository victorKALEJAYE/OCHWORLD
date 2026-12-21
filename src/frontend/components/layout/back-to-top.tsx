"use client";

import { ChevronUp } from "lucide-react";

/** Footer "Back to top" bar (owner, 21 Dec 2026). Jumps without animation for reduced motion. */
export function BackToTop() {
  return (
    <button
      type="button"
      onClick={() =>
        window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
      }
      className="flex w-full flex-col items-center gap-0.5 bg-white/10 py-3 text-xs font-semibold uppercase tracking-wide text-white transition-colors hover:bg-white/15 sm:text-sm"
    >
      <ChevronUp className="size-5" aria-hidden="true" />
      Back to top
    </button>
  );
}
