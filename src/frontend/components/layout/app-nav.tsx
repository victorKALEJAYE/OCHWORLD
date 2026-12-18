"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { BedDouble, Compass, Gavel, House, KeyRound, Home } from "lucide-react";
import { navSection } from "@/frontend/components/layout/nav-section";
import { cn } from "@/shared/utils";

const ITEMS = [
  { section: "home", href: "/", label: "Home", icon: Home },
  { section: "rent", href: "/properties?listing=rent", label: "Rent", icon: KeyRound },
  { section: "buy", href: "/properties?listing=sale", label: "Buy", icon: House },
  { section: "shortlet", href: "/properties?listing=rent&period=day", label: "Shortlet", icon: BedDouble },
  { section: "explore", href: "/areas", label: "Explore", icon: Compass },
  { section: "legal", href: "/legal-services", label: "Legal", icon: Gavel },
] as const;

/**
 * Phone and tablet bottom bar from the owner's mockups: Home, Rent, Buy (Rent first, owner 16 Dec 2026),
 * Shortlet, Explore (SnapMap, added 15 Dec 2026), Legal. Since the 15 Dec
 * designs it is a dark pill floating just above the screen edge. The current section is gold. Laptops use the menu row
 * under the header instead. Hidden on property pages on phones, where the
 * contact bar takes the bottom of the screen.
 */
export function AppNav() {
  const pathname = usePathname() ?? "/";
  const active = navSection(pathname, useSearchParams());
  // Property pages have their own contact bar; booking has its own bottom sheet.
  const onPropertyPage = /^\/properties\/[^/]+(\/inspect)?$/.test(pathname);

  return (
    <nav
      aria-label="App"
      className={cn(
        "fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 lg:hidden",
        onPropertyPage && "hidden"
      )}
    >
      <ul className="mx-auto flex h-14 max-w-sm items-stretch justify-around rounded-full border border-white/10 bg-black/90 px-1.5 shadow-elevated backdrop-blur-md supports-[backdrop-filter]:bg-black/80">
        {ITEMS.map(({ section, href, label, icon: Icon }) => {
          const current = active === section;
          return (
            <li key={label} className="flex-1">
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex h-full flex-col items-center justify-center gap-0.5 text-[0.62rem] font-semibold transition-colors min-[400px]:text-[0.66rem]",
                  current ? "text-brand-gold" : "text-white/75 hover:text-white"
                )}
              >
                <Icon className="size-[1.1rem]" aria-hidden="true" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
