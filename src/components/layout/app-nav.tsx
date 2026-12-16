"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { BedDouble, Compass, Gavel, House, KeyRound, Home } from "lucide-react";
import { navSection } from "@/components/layout/nav-section";
import { cn } from "@/shared/utils";

const ITEMS = [
  { section: "home", href: "/", label: "Home", icon: Home },
  { section: "buy", href: "/properties?listing=sale", label: "Buy", icon: House },
  { section: "rent", href: "/properties?listing=rent", label: "Rent", icon: KeyRound },
  { section: "shortlet", href: "/properties?listing=rent&period=day", label: "Shortlet", icon: BedDouble },
  { section: "explore", href: "/areas/map", label: "Explore", icon: Compass },
  { section: "legal", href: "/legal-services", label: "Legal", icon: Gavel },
] as const;

/**
 * Phone and tablet bottom bar from the owner's mockups: Home, Buy, Rent,
 * Shortlet, Explore (SnapMap, added 15 Dec 2026), Legal. The current section is gold. Laptops use the menu row
 * under the header instead. Hidden on property pages on phones, where the
 * contact bar takes the bottom of the screen.
 */
export function AppNav() {
  const pathname = usePathname() ?? "/";
  const active = navSection(pathname, useSearchParams());
  const onPropertyPage = /^\/properties\/[^/]+$/.test(pathname);

  return (
    <nav
      aria-label="App"
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 glass border-t pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,0.06)] lg:hidden",
        onPropertyPage && "hidden"
      )}
    >
      <ul className="mx-auto flex h-16 max-w-md items-stretch justify-around">
        {ITEMS.map(({ section, href, label, icon: Icon }) => {
          const current = active === section;
          return (
            <li key={label} className="flex-1">
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex h-full flex-col items-center justify-center gap-1 text-[0.68rem] font-semibold transition-colors min-[400px]:text-[0.72rem]",
                  current ? "text-primary" : "text-foreground/80 hover:text-foreground"
                )}
              >
                <Icon className="size-5" aria-hidden="true" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
