import Link from "next/link";
import { Logo } from "@/frontend/components/brand/logo";
import { Phone } from "lucide-react";
import { BackToTop } from "@/frontend/components/layout/back-to-top";
import { siteConfig } from "@/shared/config/site";

/**
 * Footer (owner, 21 Dec 2026, like Jumia's): "Back to top", a grid of help
 * links, call and WhatsApp buttons and "All rights reserved". The
 * earlier four link columns are in `_to_delete/footer-2026-12-21/`.
 *
 * Help Center, Terms and conditions and Dispute Resolution Policy are left
 * out until the owner supplies their text: add them here with their pages.
 */
const whatsappHref = `https://wa.me/${siteConfig.whatsapp}`;

const links: { label: string; href: string; external?: boolean }[] = [
  { label: "Help Center", href: "/help" },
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

      <div className="mx-auto max-w-content px-4 sm:px-6">
        {/* Owner, 21 Dec 2026 ("choose the best one"): compact rows. Logo with call and WhatsApp on one line. */}
        <div id="footer-contact" className="flex scroll-mt-24 items-center justify-between gap-4 border-b border-white/10 py-5">
          <div className="min-w-0">
            <Logo />
            <p className="mt-1 text-xs text-white/60">{siteConfig.tagline}</p>
          </div>
          <ul className="flex shrink-0 gap-2.5" aria-label="Contact us">
            <li>
              <a
                href={`tel:${siteConfig.phone}`}
                aria-label={`Call OCHWORLD on ${siteConfig.phoneDisplay}`}
                title="Call us"
                className="grid size-11 place-items-center rounded-full bg-white/10 text-brand-gold transition-colors hover:bg-white/20"
              >
                <Phone className="size-5" aria-hidden="true" />
              </a>
            </li>
            <li>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Chat with OCHWORLD on WhatsApp"
                title="WhatsApp"
                className="grid size-11 place-items-center rounded-full bg-[#25D366] text-white transition-opacity hover:opacity-90"
              >
                <WhatsAppIcon className="size-6" />
              </a>
            </li>
          </ul>
        </div>

        {/* Links in two left-aligned columns on phones, one row on laptops. */}
        <nav aria-label="Help and policies" className="border-b border-white/10 py-5">
          <ul className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:flex lg:flex-wrap lg:gap-x-8">
            {links.map((l) => (
              <li key={l.label}>
                {l.external ? (
                  <a href={l.href} target="_blank" rel="noopener noreferrer" className="text-sm text-white/75 transition-colors hover:text-white">
                    {l.label}
                  </a>
                ) : (
                  <Link href={l.href} className="text-sm text-white/75 transition-colors hover:text-white">
                    {l.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </nav>

        <p className="py-4 text-xs text-white/50">© {new Date().getFullYear()} {siteConfig.name}. All rights reserved.</p>
      </div>
    </footer>
  );
}

/** WhatsApp's speech-bubble mark (simple outline, drawn here: lucide has no brand icons). */
function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.98L2 22l5.17-1.5A9.92 9.92 0 1 0 12.04 2Zm0 18.1a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.07.89.9-2.99-.2-.31a8.18 8.18 0 1 1 6.85 3.74Zm4.5-6.13c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.55.12-.16.25-.63.8-.78.96-.14.17-.29.19-.53.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.72-1.33.08-.16.04-.3-.02-.43-.06-.12-.55-1.33-.76-1.82-.2-.48-.4-.41-.55-.42h-.47c-.16 0-.43.06-.65.3-.23.25-.86.84-.86 2.05s.88 2.38 1 2.55c.12.16 1.73 2.64 4.2 3.7 1.56.68 2.17.74 2.95.62.48-.07 1.46-.6 1.67-1.17.2-.58.2-1.07.14-1.17-.06-.1-.22-.16-.46-.28Z" />
    </svg>
  );
}
