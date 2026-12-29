"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/utils";

export type DashboardNavItem = { href: string; label: string; badge?: number };

/** Tabs under the dashboard header. Scrolls sideways on small phones. */
export function DashboardNav({ items }: { items: DashboardNavItem[] }) {
  const pathname = usePathname();
  // The closest match only, so "Ads review" doesn't also light up "Operations".
  const matches = items.filter(({ href }) => (href === "/dashboard" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)));
  const current = matches.sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const isActive = (href: string) => href === current;

  // On phones, bring the current tab into sight. Only the row moves, never the page.
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const tab = row.current?.querySelector<HTMLElement>("[aria-current=page]");
    if (tab && row.current) row.current.scrollLeft += tab.getBoundingClientRect().left - row.current.getBoundingClientRect().left - 48;
  }, [current]);

  return (
    <nav ref={row} aria-label="Dashboard" className="-mb-px flex gap-6 overflow-x-auto [scrollbar-width:none]">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={isActive(item.href) ? "page" : undefined}
          className={cn(
            "flex shrink-0 items-center gap-2 border-b-2 border-transparent py-3 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground",
            "aria-[current=page]:border-primary aria-[current=page]:text-primary"
          )}
        >
          {item.label}
          {item.badge ? (
            <span className="rounded-full bg-primary px-1.5 text-[11px] font-bold leading-5 text-primary-foreground">
              {item.badge}
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
