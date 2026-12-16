"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Heart, LogOut, Menu, MessageCircle, Phone, X } from "lucide-react";
import { AccountAvatar, accountMenuGroups } from "@/frontend/components/layout/account-menu";
import { NAV_META } from "@/frontend/components/layout/category-nav";
import { navSection } from "@/frontend/components/layout/nav-section";
import { Button } from "@/frontend/components/ui/button";
import { siteConfig, type NavItem } from "@/shared/config/site";
import type { HeaderAccount } from "@/backend/auth/account";
import { cn } from "@/shared/utils";

/**
 * The phone ☰ menu (owner, 16 Dec 2026: keep the phone header to the logo,
 * the bell and this button). Holds the account links (or Sign in), saved
 * homes, the site sections, "List a property" and the phone/WhatsApp line.
 * Closes on navigation and on Escape.
 */
export function MobileNav({
  items,
  className,
  account,
  listHref = "/list-property",
}: {
  items: NavItem[];
  className?: string;
  account?: HeaderAccount | null;
  listHref?: string;
}) {
  const signedIn = Boolean(account);
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();
  const active = navSection(pathname ?? "/", useSearchParams());
  const panelId = React.useId();

  React.useEffect(() => setOpen(false), [pathname]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className={className}>
      <Button
        variant="ghost"
        size="icon"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X /> : <Menu />}
      </Button>

      <div
        id={panelId}
        hidden={!open}
        className="absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-16rem)] overflow-y-auto border-b bg-background px-4 pb-6 pt-2 shadow-elevated"
      >
        {account ? (
          <div className="mb-3 border-b pb-3">
            <div className="flex items-center gap-3 px-2 py-2">
              <AccountAvatar initials={account.initials} className="size-10" />
              <span className="min-w-0">
                <span className="block truncate font-bold">{account.name}</span>
                {account.email && <span className="block truncate text-sm text-muted-foreground">{account.email}</span>}
              </span>
            </div>
            <ul className="flex flex-col gap-0.5">
              {accountMenuGroups(account).flatMap((group) => group.links).map(({ href, label, icon: Icon }) => (
                <li key={href + label}>
                  <Link href={href} onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg px-2 py-2 text-[0.95rem] font-semibold hover:bg-muted">
                    <Icon className="size-[1.1rem] text-primary-ink" aria-hidden="true" />
                    {label}
                  </Link>
                </li>
              ))}
              <li>
                <form action="/auth/sign-out" method="post">
                  <button type="submit" className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-[0.95rem] font-semibold hover:bg-muted">
                    <LogOut className="size-[1.1rem] text-primary-ink" aria-hidden="true" />
                    Sign out
                  </button>
                </form>
              </li>
            </ul>
          </div>
        ) : (
          <Link
            href="/sign-in?next=%2Fdashboard"
            className="mb-3 flex items-center gap-3 rounded-lg border-b px-2 pb-3 pt-2 text-[0.95rem] font-semibold"
          >
            <span className="grid size-9 place-items-center rounded-lg bg-muted text-primary-ink">
              <Heart className="size-[1.1rem]" aria-hidden="true" />
            </span>
            Saved homes (sign in)
          </Link>
        )}
        <nav aria-label="Mobile">
          <ul className="flex flex-col gap-0.5">
            {items.map((item, i) => {
              const meta = NAV_META[i];
              const Icon = meta?.icon;
              const current = meta && active === meta.section;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-2 py-2.5 text-[0.95rem] font-semibold text-foreground transition-colors",
                      current ? "bg-black text-brand-gold" : "hover:bg-muted"
                    )}
                  >
                    {Icon && (
                      <span className={cn("grid size-9 place-items-center rounded-lg", current ? "text-brand-gold" : "bg-muted text-primary-ink")}>
                        <Icon className="size-[1.1rem]" aria-hidden="true" />
                      </span>
                    )}
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className={cn("mt-5 grid gap-3", signedIn ? "grid-cols-1" : "grid-cols-2")}>
          {!signedIn && (
            <Button asChild variant="outline">
              <Link href="/sign-in">Sign in</Link>
            </Button>
          )}
          <Button asChild variant="primary">
            <Link href={listHref}>{listHref === "/list-property" ? "List a property" : "Add a listing"}</Link>
          </Button>
        </div>
        <div className="mt-5 flex items-center justify-between gap-3 border-t pt-4 text-sm">
          <a href={`tel:${siteConfig.phone}`} className="inline-flex items-center gap-2 font-semibold">
            <Phone className="size-4 text-primary-ink" aria-hidden="true" /> {siteConfig.phoneDisplay}
          </a>
          <a href={`https://wa.me/${siteConfig.whatsapp}`} className="inline-flex items-center gap-2 font-semibold">
            <MessageCircle className="size-4 text-primary-ink" aria-hidden="true" /> WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}
