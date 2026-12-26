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
 * Phone and tablet bottom bar. Owner, 19 Dec 2026: the six buttons are back
 * (Home, Rent, Buy, Shortlet, Explore, Legal; Rent always before Buy) in a
 * smaller pill than before, replacing the 18 Dec "More" sheet. Saved
 * homes and account links are in the ☰ menu and the account button; Mortgage
 * is on the Legal page and Commercial is a search filter. The current item is gold with a dot. Floats above the screen edge
 * (safe-area aware); hidden on laptops (menu row) and on property and booking
 * pages, where the contact bar takes the bottom of the screen.
 */
export function AppNav() {
  const pathname = usePathname() ?? "/";
  const active = navSection(pathname, useSearchParams());
  const onPropertyPage = /^\/properties\/[^/]+(\/inspect)?$/.test(pathname);

  return (
    <nav
      aria-label="App"
      className={cn("fixed inset-x-3 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-40 lg:hidden", onPropertyPage && "hidden")}
    >
      <ul className="mx-auto flex h-12 max-w-[22rem] items-stretch justify-around rounded-full border border-white/10 bg-black/90 px-1 shadow-elevated backdrop-blur-md supports-[backdrop-filter]:bg-black/80">
        {ITEMS.map(({ section, href, label, icon: Icon }) => {
          const current = active === section;
          return (
            <li key={label} className="flex-1">
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "relative flex h-full flex-col items-center justify-center gap-0.5 rounded-full text-[0.6rem] font-semibold transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold",
                  current ? "text-brand-gold" : "text-white/75 hover:text-white"
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
                {current && <span aria-hidden="true" className="absolute bottom-1 size-1 rounded-full bg-brand-gold" />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
