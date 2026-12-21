import Link from "next/link";
import { BackToTop } from "@/frontend/components/layout/back-to-top";
import { siteConfig } from "@/shared/config/site";

/**
 * Footer (owner, 21 Dec 2026, laid out like Jumia's): "Back to top", the
 * owner's links centred in even columns (two on phones, four on wider screens), a
 * "Contact us" block with labelled rows, then "All rights reserved".
 * No address row until the owner gives one. Earlier versions are in
 * `_to_delete/footer-2026-12-21/`.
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
  { label: "Cookie Notice", href: "/privacy#cookies" },
  { label: "Dispute Resolution Policy", href: "/dispute-resolution" },
];

const linkClass = "inline-block whitespace-nowrap py-1 text-[0.74rem] uppercase tracking-wide text-white/85 transition-colors hover:text-white sm:text-sm";

export function SiteFooter() {
  const rows: { label: string; value: React.ReactNode }[] = [
    { label: "Business Name", value: siteConfig.companyName },
    {
      label: "Phone Number",
      value: (
        <a href={`tel:${siteConfig.phone}`} className="hover:underline">
          {siteConfig.phoneDisplay}
        </a>
      ),
    },
    {
      label: "WhatsApp",
      value: (
        <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="hover:underline">
          {siteConfig.phoneDisplay}
        </a>
      ),
    },
  ];

  return (
    <footer className="dark bg-neutral-800 text-white pb-[env(safe-area-inset-bottom)]">
      <BackToTop />

      <div className="mx-auto max-w-content px-4 sm:px-6">
        <nav aria-label="Help and policies" className="py-6">
          <ul className="mx-auto grid w-fit grid-cols-[repeat(2,max-content)] justify-center gap-x-7 gap-y-3.5 text-center sm:grid-cols-[repeat(4,max-content)] sm:gap-x-10">
            {links.map((l) => (
              <li key={l.label}>
                {l.external ? (
                  <a href={l.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
                    {l.label}
                  </a>
                ) : (
                  <Link href={l.href} className={linkClass}>
                    {l.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </nav>

        <section id="footer-contact" aria-labelledby="footer-contact-title" className="scroll-mt-24 border-y border-white/25 py-4">
          <h2 id="footer-contact-title" className="text-center text-sm font-normal uppercase tracking-wide text-white/90 sm:text-base">
            Contact us
          </h2>
          <dl className="mx-auto mt-3 w-fit space-y-1.5 text-sm sm:text-[0.95rem]">
            {rows.map((r) => (
              <div key={r.label} className="grid grid-cols-[7.5rem_auto] gap-x-3">
                <dt className="text-white/60">{r.label}</dt>
                <dd className="text-white">{r.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <p className="py-4 text-center text-sm text-white/50">All rights reserved</p>
      </div>
    </footer>
  );
}
