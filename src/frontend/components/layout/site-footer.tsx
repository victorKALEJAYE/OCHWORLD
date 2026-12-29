import Link from "next/link";
import { Building2, MessageCircle, Phone } from "lucide-react";
import { BackToTop } from "@/frontend/components/layout/back-to-top";
import { Logo } from "@/frontend/components/brand/logo";
import { siteConfig } from "@/shared/config/site";

/**
 * Footer (owner, 21 Dec 2026, laid out like Jumia's, then "more styling"):
 * "Back to top", the brand with call and WhatsApp buttons, the owner's links
 * centred in columns sized to their words (two on phones, four on wider
 * screens), a "Contact us" card with labelled rows, then "All rights reserved".
 * No address row until the owner gives one. Earlier versions are in
 * `_to_delete/footer-2026-12-21/` and `_to_delete/footer-2026-12-21b/`.
 */
const whatsappHref = `https://wa.me/${siteConfig.whatsapp}`;

// The owner's list, in the owner's order.
const links: { label: string; href: string; external?: boolean }[] = [
  { label: "Chat with us", href: whatsappHref, external: true },
  { label: "Help Center", href: "/help" },
  { label: "Contact us", href: "#footer-contact" },
  { label: "Terms & Conditions", href: "/terms" },
  { label: "Privacy Notice", href: "/privacy" },
  { label: "List a property", href: "/list-property" },
  { label: "Cookie Notice", href: "/privacy#section-8" },
  { label: "Dispute Resolution Policy", href: "/dispute-resolution" },
];

const linkClass =
  "group inline-flex items-center gap-2 whitespace-nowrap py-1 text-[0.74rem] font-semibold uppercase tracking-wider text-white/80 transition-colors hover:text-brand-gold sm:text-[0.8rem]";

const roundButton =
  "inline-flex size-10 items-center justify-center rounded-full ring-1 ring-brand-gold/50 text-brand-gold transition-colors hover:bg-brand-gold hover:text-black";

export function SiteFooter() {
  const rows: { label: string; icon: typeof Phone; value: React.ReactNode }[] = [
    { label: "Business Name", icon: Building2, value: siteConfig.companyName },
    {
      label: "Phone Number",
      icon: Phone,
      value: (
        <a href={`tel:${siteConfig.phone}`} className="hover:text-brand-gold">
          {siteConfig.phoneDisplay}
        </a>
      ),
    },
    {
      label: "WhatsApp",
      icon: MessageCircle,
      value: (
        <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="hover:text-brand-gold">
          {siteConfig.phoneDisplay}
        </a>
      ),
    },
  ];

  return (
    <footer className="dark relative overflow-hidden bg-black text-white pb-[env(safe-area-inset-bottom)]">
      {/* Gold line and a soft glow behind the brand */}
      <div aria-hidden="true" className="h-0.5 bg-gradient-to-r from-transparent via-brand-gold to-transparent" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-20 h-64 w-[36rem] max-w-full -translate-x-1/2 rounded-full bg-brand-gold/10 blur-3xl"
      />
      <BackToTop />

      <div className="relative mx-auto max-w-content px-4 sm:px-6">
        {/* Brand */}
        <div className="flex flex-col items-center gap-3 pt-8 text-center">
          <Logo />
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/60">{siteConfig.tagline}</p>
          <div className="mt-1 flex gap-3">
            <a href={`tel:${siteConfig.phone}`} aria-label={`Call ${siteConfig.phoneDisplay}`} className={roundButton}>
              <Phone className="size-4" aria-hidden="true" />
            </a>
            <a href={whatsappHref} target="_blank" rel="noopener noreferrer" aria-label="Chat on WhatsApp" className={roundButton}>
              <MessageCircle className="size-4" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Links */}
        <nav aria-label="Help and policies" className="py-7">
          <ul className="mx-auto grid w-fit grid-cols-[repeat(2,max-content)] justify-center gap-x-5 gap-y-3 sm:grid-cols-[repeat(4,max-content)] sm:gap-x-10">
            {links.map((l) => {
              const inner = (
                <>
                  <span aria-hidden="true" className="size-1 rounded-full bg-brand-gold/70 transition-transform group-hover:scale-150" />
                  {l.label}
                </>
              );
              return (
                <li key={l.label}>
                  {l.external ? (
                    <a href={l.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
                      {inner}
                    </a>
                  ) : (
                    <Link href={l.href} className={linkClass}>
                      {inner}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Contact */}
        <section
          id="footer-contact"
          aria-labelledby="footer-contact-title"
          className="mx-auto w-full max-w-md scroll-mt-24 rounded-2xl bg-white/[0.04] p-5 ring-1 ring-white/10 sm:p-6"
        >
          <h2
            id="footer-contact-title"
            className="text-center font-display text-sm font-bold uppercase tracking-[0.18em] text-brand-gold"
          >
            Contact us
          </h2>
          <dl className="mt-4 space-y-3">
            {rows.map((r) => (
              <div key={r.label} className="flex items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-gold/15 text-brand-gold">
                  <r.icon className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <dt className="text-[0.7rem] font-semibold uppercase tracking-wider text-white/50">{r.label}</dt>
                  <dd className="text-sm font-semibold text-white sm:text-[0.95rem]">{r.value}</dd>
                </div>
              </div>
            ))}
          </dl>
        </section>

        <div className="mt-8 border-t border-white/10 py-5 text-center text-xs text-white/50 sm:text-sm">
          © {new Date().getFullYear()} {siteConfig.name}. All rights reserved
        </div>
      </div>
    </footer>
  );
}
