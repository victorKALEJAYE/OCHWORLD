"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { BedDouble, Compass, Gavel, House, KeyRound, Landmark, Store } from "lucide-react";
import { navSection, type NavSection } from "@/frontend/components/layout/nav-section";
import { mainNav } from "@/shared/config/site";
import { cn } from "@/shared/utils";

/** Icon and section for each `mainNav` item, in the same order (also used by the phone menu). */
export const NAV_META: { section: NavSection; icon: typeof House }[] = [
  { section: "rent", icon: KeyRound },
  { section: "buy", icon: House },
  { section: "shortlet", icon: BedDouble },
  { section: "commercial", icon: Store },
  { section: "legal", icon: Gavel },
  { section: "mortgage", icon: Landmark },
  { section: "explore", icon: Compass },
];

/**
 * Laptop menu row under the header: Buy Property … Explore Abuja, the current
 * section as a black pill. Phones use the bottom bar instead.
 */
export function CategoryNav() {
  const active = navSection(usePathname() ?? "/", useSearchParams());
  return (
    <nav aria-label="Main" className="hidden border-t bg-card lg:block">
      <ul className="mx-auto flex h-14 max-w-content items-center justify-between gap-1 px-6">
        {mainNav.map((item, i) => {
          const { section, icon: Icon } = NAV_META[i];
          const current = active === section;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition-colors",
                  current ? "bg-black text-brand-gold" : "text-foreground hover:bg-muted"
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Server-rendered stand-in while the search params load (keeps the row's height). */
export function CategoryNavFallback() {
  return <div aria-hidden="true" className="hidden h-14 border-t bg-card lg:block" />;
}
