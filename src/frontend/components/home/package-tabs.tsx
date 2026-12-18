"use client";

import * as React from "react";
import { cn } from "@/shared/utils";

/**
 * "Under ₦2M / ₦5M / ₦10M" switcher for the Affordable Homes packages. Every
 * panel is rendered on the server; this only shows one at a time. Follows the
 * WAI-ARIA tabs pattern (arrow keys move between tabs).
 */
export function PackageTabs({
  header,
  tabs,
  className,
  tone = "dark",
}: {
  /** Title block shown on the black strip, beside the tabs. */
  header: React.ReactNode;
  tabs: { label: string; panel: React.ReactNode }[];
  className?: string;
  /** "dark": pills on the black header strip. */
  tone?: "dark" | "light";
}) {
  const [active, setActive] = React.useState(0);
  const id = React.useId();
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);

  const onKey = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (active + step + tabs.length) % tabs.length;
    setActive(next);
    refs.current[next]?.focus();
  };

  return (
    <div className={cn("overflow-hidden rounded-2xl border bg-card shadow-card", className)}>
      <div className="flex flex-col gap-3 bg-black px-4 py-3 text-white sm:flex-row sm:items-center sm:justify-between sm:px-5">
        {header}
      <div
        role="tablist"
        aria-label="Price packages"
        onKeyDown={onKey}
        className={cn("inline-flex w-full rounded-full p-1 sm:w-auto", tone === "dark" ? "bg-white/10" : "bg-muted")}
      >
        {tabs.map((t, i) => (
          <button
            key={t.label}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            type="button"
            id={`${id}-tab-${i}`}
            aria-selected={active === i}
            aria-controls={`${id}-panel-${i}`}
            tabIndex={active === i ? 0 : -1}
            onClick={() => setActive(i)}
            className={cn(
              "flex-1 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold transition-colors sm:flex-none sm:px-4 sm:text-sm",
              active === i
                ? tone === "dark"
                  ? "bg-white text-black"
                  : "bg-black text-white"
                : tone === "dark"
                  ? "text-white hover:bg-white/10"
                  : "text-foreground hover:bg-card"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      </div>
      <div className="p-3 sm:p-5">
      {tabs.map((t, i) => (
        <div
          key={t.label}
          role="tabpanel"
          id={`${id}-panel-${i}`}
          aria-labelledby={`${id}-tab-${i}`}
          hidden={active !== i}
          data-package-panel
        >
          {t.panel}
        </div>
      ))}
      </div>
    </div>
  );
}
