import Link from "next/link";
import { Home, Phone } from "lucide-react";
import { siteConfig, titleCheckHref } from "@/config/site";

// List a property / verify a title

export function ListPropertyCta() {
  return (
    <section className="mx-auto mt-8 max-w-content px-4 sm:mt-12 sm:px-6">
      <div className="flex flex-col gap-4 rounded-2xl bg-black p-5 text-white shadow-card sm:p-8 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-brand-gold sm:text-xs">
            <span className="md:hidden">OCHWORLD legal & listings</span>
            <span className="hidden md:inline">For landlords & estate developers</span>
          </p>
          <h2 className="mt-1 text-lg font-bold sm:text-2xl">
            <span className="md:hidden">List a Property or Verify a Title</span>
            <span className="hidden md:inline">Ready to List a Property with OCHWORLD?</span>
          </h2>
          <p className="mt-1 hidden max-w-lg text-sm text-white/75 md:block">
            Publish your apartment, duplex or land and connect directly with buyers and tenants. Or call{" "}
            <a href={`tel:${siteConfig.phone}`} className="font-semibold text-brand-gold hover:underline">
              {siteConfig.phoneDisplay}
            </a>
            .
          </p>
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-2 md:flex">
          <Link
            href="/list-property"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground hover:bg-primary/90"
          >
            <Home className="hidden size-4 md:block" aria-hidden="true" />
            <span className="md:hidden">List Property</span>
            <span className="hidden md:inline">List a Property Now</span>
          </Link>
          <Link
            href={titleCheckHref}
            className="inline-flex items-center justify-center rounded-full border border-white/40 px-5 py-2.5 text-sm font-bold hover:bg-white/10"
          >
            Legal Check
          </Link>
        </div>
      </div>
      <a href={`tel:${siteConfig.phone}`} className="mt-3 flex items-center justify-center gap-1.5 text-sm text-muted-foreground md:hidden">
        <Phone className="size-4" aria-hidden="true" /> Call or WhatsApp {siteConfig.phoneDisplay}
      </a>
    </section>
  );
}
