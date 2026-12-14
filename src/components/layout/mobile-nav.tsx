"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Menu, MessageCircle, Phone, X } from "lucide-react";
import { NAV_META } from "@/components/layout/category-nav";
import { navSection } from "@/components/layout/nav-section";
import { Button } from "@/components/ui/button";
import { siteConfig, type NavItem } from "@/config/site";
import { cn } from "@/shared/utils";

/**
 * Collapsible menu for small screens. Closes on navigation and on Escape.
 * Signed-in users reach their account links through the avatar beside it.
 */
export function MobileNav({
  items,
  className,
  signedIn = false,
  listHref = "/list-property",
}: {
  items: NavItem[];
  className?: string;
  signedIn?: boolean;
  listHref?: string;
}) {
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
        className="glass absolute inset-x-0 top-full border-b px-4 pb-6 pt-2 shadow-elevated"
      >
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
