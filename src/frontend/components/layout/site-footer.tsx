import Link from "next/link";
import { Logo } from "@/frontend/components/brand/logo";
import { BackToTop } from "@/frontend/components/layout/back-to-top";
import { siteConfig } from "@/shared/config/site";

/**
 * Footer (owner, 21 Dec 2026, like Jumia's): "Back to top", a grid of help
 * links, the company's contact details and "All rights reserved". The
 * earlier four link columns are in `_to_delete/footer-2026-12-21/`.
 *
 * Help Center, Terms and conditions and Dispute Resolution Policy are left
 * out until the owner supplies their text: add them here with their pages.
 */
const whatsappHref = `https://wa.me/${siteConfig.whatsapp}`;

const links: { label: string; href: string; external?: boolean }[] = [
  { label: "Chat with us", href: whatsappHref, external: true },
  { label: "Contact us", href: "#footer-contact" },
  { label: "Privacy Notice", href: "/privacy" },
  { label: "Cookie Notice", href: "/privacy#cookies" },
  { label: "List a property", href: "/list-property" },
];

export function SiteFooter() {
  return (
    <footer className="dark bg-black text-white pb-[env(safe-area-inset-bottom)]">
      <BackToTop />

      <nav aria-label="Help and policies" className="mx-auto max-w-content px-4 py-6 sm:px-6">
        <ul className="grid grid-cols-2 gap-x-4 gap-y-4 text-center sm:grid-cols-3 lg:grid-cols-5">
          {links.map((l) => (
            <li key={l.label}>
              {l.external ? (
                <a href={l.href} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold uppercase tracking-wide text-white/80 hover:text-white sm:text-sm">
                  {l.label}
                </a>
              ) : (
                <Link href={l.href} className="text-xs font-semibold uppercase tracking-wide text-white/80 hover:text-white sm:text-sm">
                  {l.label}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </nav>

      <div className="border-t border-white/10">
        <div id="footer-contact" className="mx-auto grid max-w-content scroll-mt-24 gap-6 px-4 py-8 sm:px-6 md:grid-cols-[1fr_2fr] md:items-start">
          <div className="space-y-2">
            <Logo />
            <p className="text-sm text-white/60">{siteConfig.tagline}</p>
          </div>
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-brand-gold">Contact Us</h2>
            <dl className="mt-3 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-white/50">Company name</dt>
                <dd className="font-semibold">{siteConfig.companyName}</dd>
              </div>
              <div>
                <dt className="text-white/50">Phone number</dt>
                <dd>
                  <a href={`tel:${siteConfig.phone}`} className="font-semibold text-brand-gold hover:underline">
                    {siteConfig.phoneDisplay}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-white/50">WhatsApp</dt>
                <dd>
                  <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-gold hover:underline">
                    {siteConfig.phoneDisplay}
                  </a>
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      <div className="border-t border-white/10">
        <p className="mx-auto max-w-content px-4 py-5 text-center text-xs text-white/60 sm:px-6 sm:text-sm">
          © {new Date().getFullYear()} {siteConfig.companyName}. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
