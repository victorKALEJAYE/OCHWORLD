"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  BedDouble,
  CalendarCheck,
  Compass,
  Gavel,
  Heart,
  Home,
  House,
  KeyRound,
  Landmark,
  LayoutGrid,
  MessageCircle,
  Phone,
  Plus,
  Settings,
  Store,
  type LucideIcon,
} from "lucide-react";
import { navSection, type NavSection } from "@/frontend/components/layout/nav-section";
import { PickerSheet } from "@/frontend/components/ui/picker-sheet";
import { siteConfig } from "@/shared/config/site";
import { cn } from "@/shared/utils";

/** The four primary actions (owner's brief, 18 Dec 2026). Rent always before Buy (owner, 16 Dec 2026). */
const PRIMARY: { section: NavSection; href: string; label: string; icon: LucideIcon }[] = [
  { section: "home", href: "/", label: "Home", icon: Home },
  { section: "rent", href: "/properties?listing=rent", label: "Rent", icon: KeyRound },
  { section: "buy", href: "/properties?listing=sale", label: "Buy", icon: House },
  { section: "explore", href: "/areas", label: "Explore", icon: Compass },
];

type MoreLink = { section?: NavSection; href: string; label: string; detail: string; icon: LucideIcon };

/** Everything else, grouped, in the "More" sheet. */
const MORE: { title: string; links: MoreLink[] }[] = [
  {
    title: "Find a place",
    links: [
      { section: "shortlet", href: "/properties?listing=rent&period=day", label: "Shortlet", detail: "Book an apartment by the night", icon: BedDouble },
      { section: "commercial", href: "/properties?category=commercial", label: "Commercial space", detail: "Offices, shops and warehouses", icon: Store },
    ],
  },
  {
    title: "Services",
    links: [
      { section: "legal", href: "/legal-services", label: "Legal help", detail: "Title checks, documents and disputes", icon: Gavel },
      { section: "mortgage", href: "/legal-services/mortgage-assistance", label: "Mortgage assistance", detail: "Compare options and prepare your application", icon: Landmark },
      { href: "/list-property", label: "List a property", detail: "Rent out or sell with OCHWORLD", icon: Plus },
    ],
  },
  {
    title: "Your account",
    links: [
      { href: "/dashboard#favourites", label: "Saved homes", detail: "Homes you've saved", icon: Heart },
      { href: "/dashboard/inspections", label: "My inspections", detail: "Bookings and payments", icon: CalendarCheck },
      { href: "/dashboard/account", label: "Account settings", detail: "Location and recommendations", icon: Settings },
    ],
  },
];

const MORE_SECTIONS = new Set(MORE.flatMap((g) => g.links.map((l) => l.section)).filter(Boolean));

/**
 * Phone and tablet bottom bar (redesigned 18 Dec 2026, owner's brief): four
 * primary actions (Home, Rent, Buy, Explore) and "More", a sheet with the
 * rest in groups: Shortlet and Commercial, Legal, Mortgage and List a
 * property, the account links, and the phone/WhatsApp line. The current
 * place is gold with a dot ("More" lights up for anything inside it). A dark
 * pill floating above the screen edge, clear of the home indicator. Laptops
 * use the menu row under the header. Hidden on property pages, where the
 * contact bar takes the bottom of the screen.
 */
export function AppNav() {
  const pathname = usePathname() ?? "/";
  const active = navSection(pathname, useSearchParams());
  const [open, setOpen] = useState(false);
  // Property pages have their own contact bar; booking has its own bottom sheet.
  const onPropertyPage = /^\/properties\/[^/]+(\/inspect)?$/.test(pathname);
  const moreActive = MORE_SECTIONS.has(active) || pathname.startsWith("/dashboard");

  useEffect(() => setOpen(false), [pathname]);

  const item = (current: boolean) =>
    cn(
      "relative flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-full text-[0.68rem] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold",
      current ? "text-brand-gold" : "text-white/75 hover:text-white"
    );
  const dot = <span aria-hidden="true" className="absolute bottom-1 size-1 rounded-full bg-brand-gold" />;

  return (
    <>
      <nav
        aria-label="App"
        className={cn("fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 lg:hidden", onPropertyPage && "hidden")}
      >
        <ul className="mx-auto flex h-16 max-w-sm items-stretch justify-around rounded-full border border-white/10 bg-black/90 px-2 shadow-elevated backdrop-blur-md supports-[backdrop-filter]:bg-black/80">
          {PRIMARY.map(({ section, href, label, icon: Icon }) => {
            const current = active === section;
            return (
              <li key={label} className="flex-1">
                <Link href={href} aria-current={current ? "page" : undefined} className={item(current)}>
                  <Icon className="size-5" aria-hidden="true" />
                  {label}
                  {current && dot}
                </Link>
              </li>
            );
          })}
          <li className="flex-1">
            <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} className={item(moreActive || open)}>
              <LayoutGrid className="size-5" aria-hidden="true" />
              More
              {moreActive && dot}
            </button>
          </li>
        </ul>
      </nav>

      <PickerSheet
        open={open}
        onClose={() => setOpen(false)}
        title="More"
        footer={
          <div className="flex gap-3">
            <a href={`tel:${siteConfig.phone}`} className="inline-flex flex-1 items-center justify-center gap-2 rounded-full border px-4 py-3 text-sm font-semibold hover:bg-muted">
              <Phone className="size-4 text-primary-ink" aria-hidden="true" /> <span className="whitespace-nowrap">Call us</span>
              <span className="sr-only"> on {siteConfig.phoneDisplay}</span>
            </a>
            <a href={`https://wa.me/${siteConfig.whatsapp}`} className="inline-flex flex-1 items-center justify-center gap-2 rounded-full border px-4 py-3 text-sm font-semibold hover:bg-muted">
              <MessageCircle className="size-4 text-primary-ink" aria-hidden="true" /> WhatsApp
            </a>
          </div>
        }
      >
        <div className="space-y-5">
          {MORE.map((group) => (
            <section key={group.title} aria-label={group.title}>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">{group.title}</h3>
              <ul className="space-y-1">
                {group.links.map(({ section, href, label, detail, icon: Icon }) => {
                  const current = Boolean(section) && active === section;
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        onClick={() => setOpen(false)}
                        aria-current={current ? "page" : undefined}
                        className={cn("flex items-center gap-3 rounded-2xl p-2.5 transition-colors", current ? "bg-black text-white" : "hover:bg-muted")}
                      >
                        <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", current ? "text-brand-gold" : "bg-muted text-primary-ink")}>
                          <Icon className="size-5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block font-semibold">{label}</span>
                          <span className={cn("block truncate text-xs", current ? "text-white/70" : "text-muted-foreground")}>{detail}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </PickerSheet>
    </>
  );
}
