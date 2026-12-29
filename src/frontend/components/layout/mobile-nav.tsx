"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Heart, LogOut, Menu, MessageCircle, Phone, X } from "lucide-react";
import { AccountAvatar, accountMenuGroups } from "@/frontend/components/layout/account-menu";
import { Button } from "@/frontend/components/ui/button";
import { siteConfig } from "@/shared/config/site";
import type { HeaderAccount } from "@/backend/auth/account";
import { cn } from "@/shared/utils";

/**
 * The phone ☰ menu (owner, 16 Dec 2026: keep the phone header to the logo,
 * the bell and this button). Holds the account links (or Sign in), saved
 * homes, "List a property" and the phone/WhatsApp line. The site sections are
 * in the bottom bar only (owner, 26 Dec 2026: repeating them here was redundant).
 * Closes on navigation and on Escape.
 */
export function MobileNav({
  className,
  account,
  listHref = "/list-property",
}: {
  className?: string;
  account?: HeaderAccount | null;
  listHref?: string;
}) {
  const signedIn = Boolean(account);
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();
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
            <Link href="/dashboard" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted">
              <AccountAvatar initials={account.initials} className="size-10" />
              <span className="min-w-0 flex-1">
                <span className="sr-only">Your dashboard: </span>
                <span className="block truncate font-bold">{account.name}</span>
                {account.email && <span className="block truncate text-sm text-muted-foreground">{account.email}</span>}
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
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
            href="/sign-in?next=%2Fdashboard%23favourites"
            className="mb-3 flex items-center gap-3 rounded-lg border-b px-2 pb-3 pt-2 text-[0.95rem] font-semibold"
          >
            <span className="grid size-9 place-items-center rounded-lg bg-muted text-primary-ink">
              <Heart className="size-[1.1rem]" aria-hidden="true" />
            </span>
            Wishlist (sign in)
          </Link>
        )}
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
