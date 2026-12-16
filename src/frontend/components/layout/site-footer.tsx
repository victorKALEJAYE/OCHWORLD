import Link from "next/link";
import { Logo } from "@/frontend/components/brand/logo";
import { siteConfig, titleCheckHref } from "@/shared/config/site";

const columns = [
  {
    title: "Services",
    links: [
      { label: "Buy Property", href: "/properties?listing=sale" },
      { label: "Rent a Home", href: "/properties?listing=rent" },
      { label: "Book an Apartment", href: "/properties?listing=rent&period=day" },
      { label: "Commercial Space", href: "/properties?category=commercial" },
      { label: "Land & Plots", href: "/properties?category=land" },
    ],
  },
  {
    title: "Abuja Districts",
    links: [
      { label: "Maitama & Asokoro", href: "/areas/maitama" },
      { label: "Wuse II & Jabi", href: "/areas/wuse-ii" },
      { label: "Gwarinpa & Kubwa", href: "/areas/gwarinpa" },
      { label: "All districts", href: "/areas/districts" },
    ],
  },
  {
    title: "Legal & Support",
    links: [
      { label: "AGIS Title Check", href: titleCheckHref },
      { label: "Legal Services", href: "/legal-services" },
      { label: "List a Property", href: "/list-property" },
      { label: "Agents & Landlords", href: "/agents" },
      { label: "Sign in", href: "/sign-in" },
      { label: "Privacy", href: "/privacy" },
    ],
  },
];

/** Black footer from the owner's mockups: link columns, then the gold tagline strip. */
export function SiteFooter() {
  return (
    <footer className="dark bg-black text-white pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto grid max-w-content grid-cols-2 gap-x-6 gap-y-8 px-4 py-10 sm:px-6 md:grid-cols-[1.6fr_1fr_1fr_1fr] md:gap-10">
        <div className="col-span-2 space-y-3 md:col-span-1">
          <Logo />
          <p className="max-w-xs text-sm text-white/70">
            {siteConfig.tagline} — {siteConfig.strapline}.
          </p>
          <p className="text-sm text-white/80">
            Call or WhatsApp{" "}
            <a href={`tel:${siteConfig.phone}`} className="whitespace-nowrap font-semibold text-brand-gold hover:underline">
              {siteConfig.phoneDisplay}
            </a>
          </p>
        </div>
        {columns.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h2 className="text-sm font-semibold text-brand-gold">{col.title}</h2>
            <ul className="mt-3 space-y-2">
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-sm text-white/70 transition-colors hover:text-white">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-content flex-col gap-2 px-4 py-6 sm:px-6 md:flex-row md:items-center md:justify-between">
          <p className="font-display text-sm font-bold uppercase tracking-wide text-brand-gold sm:text-base">
            {siteConfig.name} — {siteConfig.tagline}
          </p>
          <p className="text-xs text-white/60 sm:text-sm">
            {siteConfig.strapline.replace(", ", " · ")} · © {new Date().getFullYear()}
          </p>
        </div>
      </div>
    </footer>
  );
}
