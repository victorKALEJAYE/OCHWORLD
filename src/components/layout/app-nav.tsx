"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, Home, Plus, Search, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

type AppNavProps = {
  signedIn: boolean;
  /** Where "List" goes: the listing form for members, the sign-up page for everyone else. */
  listHref: string;
};

/**
 * App-style navigation, as in the owner's mockup: Home, Explore, List (gold,
 * in the middle), Saved and Account.
 * - Phones and tablets: a bar fixed to the bottom of the screen.
 * - Laptops (lg and up): the same items as a slim rail on the left side.
 * Hidden on a property page on phones, where the "Contact agent" bar takes
 * the bottom of the screen instead.
 */
export function AppNav({ signedIn, listHref }: AppNavProps) {
  const pathname = usePathname() ?? "/";
  const onPropertyPage = /^\/properties\/[^/]+$/.test(pathname);

  const items = [
    { href: "/", label: "Home", icon: Home, active: pathname === "/" },
    {
      href: "/properties",
      label: "Explore",
      icon: Search,
      active: pathname.startsWith("/properties") || pathname.startsWith("/areas"),
    },
    { href: listHref, label: "List", icon: Plus, active: pathname === "/list-property", primary: true },
    {
      href: signedIn ? "/dashboard#favourites" : "/sign-in?next=%2Fdashboard",
      label: "Saved",
      icon: Heart,
      active: false,
    },
    {
      href: signedIn ? "/dashboard" : "/sign-in",
      label: "Account",
      icon: UserRound,
      active: pathname.startsWith("/dashboard") || pathname === "/sign-in",
    },
  ];

  return (
    <nav
      aria-label="App"
      className={cn(
        // Phones and tablets: bottom bar.
        "fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,0.06)] backdrop-blur",
        // Laptops: left rail under the header.
        "lg:sticky lg:inset-x-auto lg:bottom-auto lg:top-16 lg:h-[calc(100dvh-4rem)] lg:w-24 lg:shrink-0 lg:self-start lg:border-r lg:border-t-0 lg:pb-0 lg:shadow-none",
        onPropertyPage && "hidden lg:block"
      )}
    >
      <ul className="mx-auto flex h-16 max-w-md items-stretch justify-around lg:mx-0 lg:h-auto lg:flex-col lg:justify-start lg:gap-2 lg:pt-6">
        {items.map(({ href, label, icon: Icon, active, primary }) => (
          <li key={label} className="flex-1 lg:flex-none">
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group flex h-full flex-col items-center justify-center gap-1 text-[0.7rem] font-semibold transition-colors lg:py-3",
                active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {primary ? (
                <span className="grid size-10 place-items-center rounded-full bg-primary text-primary-foreground shadow-card transition-transform group-hover:scale-105">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
              ) : (
                <span
                  className={cn(
                    "grid h-8 w-12 place-items-center rounded-full transition-colors",
                    active ? "bg-primary/15 text-foreground" : "group-hover:bg-muted"
                  )}
                >
                  <Icon className={cn("size-5", active && "text-primary")} aria-hidden="true" />
                </span>
              )}
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
