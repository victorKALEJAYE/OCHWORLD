"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Building2, CalendarCheck, ChevronRight, Heart, HelpCircle, Inbox, LogOut, MessageSquare, Plus, Scale, Settings, UserCog } from "lucide-react";
import type { HeaderAccount } from "@/backend/auth/account";
import { cn } from "@/shared/utils";

type MenuLink = { href: string; label: string; icon: React.ComponentType<{ className?: string }> };

/**
 * The links a signed-in user gets, grouped. No "Overview": it is the first
 * dashboard tab, and the name at the top of each menu opens it (owner, 28 Dec 2026).
 * Shared by the desktop menu and the mobile panel.
 */
export function accountMenuGroups(account: HeaderAccount): { title?: string; links: MenuLink[] }[] {
  const groups: { title?: string; links: MenuLink[] }[] = [];
  if (!account.onboarded) {
    groups.push({ links: [{ href: "/onboarding", label: "Finish setting up your account", icon: UserCog }] });
  }
  groups.push({
    title: "Your home search",
    links: [
      { href: "/dashboard#favourites", label: "Wishlist", icon: Heart },
      { href: "/dashboard#enquiries", label: "Enquiries you sent", icon: MessageSquare },
      { href: "/dashboard#legal", label: "Legal requests", icon: Scale },
      { href: "/dashboard/inspections", label: "My inspections", icon: CalendarCheck },
      ...(account.onboarded ? [{ href: "/dashboard/account", label: "Account settings", icon: Settings }] : []),
      { href: "/help", label: "Help Center", icon: HelpCircle },
    ],
  });
  if (account.organizations.length > 0) {
    const org = account.organizations[0];
    const q = `?org=${org.id}`;
    groups.push({
      title: account.organizations.length === 1 ? org.name : "Your business",
      links: [
        { href: `/dashboard/listings${q}`, label: "Your listings", icon: Building2 },
        { href: `/dashboard/listings/new${q}`, label: "Add a listing", icon: Plus },
        { href: `/dashboard/enquiries${q}`, label: "Enquiry inbox", icon: Inbox },
      ],
    });
  }
  return groups;
}

/** Round badge with the user's initials, like most marketplaces use to show "you're signed in". */
export function AccountAvatar({ initials, className }: { initials: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-full bg-foreground font-display text-sm font-bold text-background",
        className
      )}
    >
      {initials}
    </span>
  );
}

/** Red count on the account button when there are unread notices (owner, 19 Dec 2026: the bell is gone). */
function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className="absolute -right-2 -top-2 grid min-w-[1.1rem] place-items-center rounded-full bg-destructive px-1 text-[0.6rem] font-bold leading-[1.1rem] text-destructive-foreground ring-2 ring-background"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

/**
 * Avatar button + dropdown with the user's links and sign out, on every
 * screen size. Owner, 19 Dec 2026: notifications live here (the header bell
 * was removed); unread notices show as a red count on the avatar and on the
 * Notifications row. Closes on outside click, Escape and navigation; focus
 * returns to the button.
 */
export function AccountMenu({ account, unread = 0, className }: { account: HeaderAccount; unread?: number; className?: string }) {
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const panelId = React.useId();

  React.useEffect(() => setOpen(false), [pathname]);

  React.useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className={cn("relative", className)}>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Account menu for ${account.name}${unread ? `, ${unread} unread notification${unread === 1 ? "" : "s"}` : ""}`}
        onClick={() => setOpen((v) => !v)}
        className="rounded-full outline-none ring-offset-2 ring-offset-background transition-shadow focus-visible:ring-2 focus-visible:ring-primary aria-expanded:ring-2 aria-expanded:ring-primary"
      >
        <span className="relative block">
          <AccountAvatar initials={account.initials} />
          <UnreadBadge count={unread} />
        </span>
      </button>

      <div
        ref={panelRef}
        id={panelId}
        hidden={!open}
        onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}
        className="absolute right-0 top-full z-50 mt-3 max-h-[calc(100dvh-8rem)] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border bg-card text-foreground shadow-elevated ring-1 ring-black/5"
      >
        <AccountMenuContent account={account} unread={unread} />
      </div>
    </div>
  );
}

/** Name, grouped links and sign out. Used inside the dropdown and the mobile menu. */
export function AccountMenuContent({ account, unread = 0 }: { account: HeaderAccount; unread?: number }) {
  return (
    <div>
      <Link href="/dashboard" className="flex items-center gap-3 border-b p-4 transition-colors hover:bg-muted">
        <AccountAvatar initials={account.initials} className="size-10" />
        <span className="min-w-0 flex-1">
          <span className="sr-only">Your dashboard: </span>
          <span className="block truncate text-sm font-semibold">{account.name}</span>
          {account.email && <span className="block truncate text-xs text-muted-foreground">{account.email}</span>}
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
      <div className="border-b py-2">
        <Link href="/dashboard/notifications" className="flex items-center gap-3 px-4 py-2.5 text-[0.95rem] font-semibold transition-colors hover:bg-muted">
          <Bell className="size-[1.1rem] text-primary-ink" aria-hidden="true" />
          Notifications
          {unread > 0 && (
            <span className="ml-auto rounded-full bg-destructive px-2 text-xs font-bold leading-5 text-destructive-foreground">
              {unread > 99 ? "99+" : unread}
              <span className="sr-only"> unread</span>
            </span>
          )}
        </Link>
      </div>
      {accountMenuGroups(account).map((group, i) => (
        <div key={i} className="border-b py-2">
          {group.title && <p className="px-4 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-primary-ink">{group.title}</p>}
          <ul>
            {group.links.map(({ href, label, icon: Icon }) => (
              <li key={href + label}>
                <Link href={href} className="flex items-center gap-3 px-4 py-2.5 text-[0.95rem] font-semibold transition-colors hover:bg-muted">
                  <Icon className="size-[1.1rem] text-primary-ink" aria-hidden="true" />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <form action="/auth/sign-out" method="post" className="py-2">
        <button type="submit" className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-[0.95rem] font-semibold transition-colors hover:bg-muted">
          <LogOut className="size-[1.1rem] text-primary-ink" aria-hidden="true" />
          Sign out
        </button>
      </form>
    </div>
  );
}
