"use client";

import { useId, useState } from "react";
import { Building2, ChevronDown, FileCheck2, Scale, ShieldCheck } from "lucide-react";
import { cn } from "@/shared/utils";

/**
 * "About OCHWORLD" at the foot of the homepage (owner, 21 Dec 2026, like
 * Jumia's): the owner's own words, word for word, laid out with a short
 * heading per paragraph (owner: "it needs proper formatting"). A few lines
 * show with "Show more"; the full text is always in the page (search engines
 * read it), only its height changes. The plain version is in
 * `_to_delete/about-2026-12-21/`.
 */
const sections: { title: string; icon: typeof Building2; body: React.ReactNode }[] = [
  {
    title: "Who we are",
    icon: Building2,
    body: (
      <>
        OCHWORLD is a digital property marketplace designed to make buying, selling, renting and investing in real estate simpler, safer and
        more accessible. We provide a platform where individuals, families, property owners, developers and investors can discover property
        opportunities, access professional property services and make informed real estate decisions.
      </>
    ),
  },
  {
    title: "Everything in one place",
    icon: ShieldCheck,
    body: (
      <>
        Whether you are looking to buy your first home, rent an apartment, book a shortlet, sell a property or invest in real estate, OCHWORLD
        brings the essential services you need together in one place. Our goal is simple: to help you{" "}
        <strong className="font-semibold text-foreground">Buy Smart. Invest Safely.</strong>
      </>
    ),
  },
  {
    title: "Legal protection and property verification",
    icon: FileCheck2,
    body: (
      <>
        Unlike conventional property listing platforms, OCHWORLD places strong emphasis on legal protection and property verification. Before a
        property is listed for sale on our platform, it undergoes the necessary due diligence checks to help establish the authenticity of its
        title, the seller&apos;s authority and other relevant property details. This is part of our commitment to reducing the risks
        associated with property transactions and helping buyers make more informed decisions.
      </>
    ),
  },
  {
    title: "Legal support for tenants and property owners",
    icon: Scale,
    body: (
      <>
        Beyond buying and selling, OCHWORLD also provides access to professional legal support for tenants and property owners. From reviewing
        tenancy agreements and verifying a landlord&apos;s authority to examining caution deposits, additional charges, renewal terms and
        other contractual obligations, our legal services are designed to help you understand your rights and responsibilities before you
        commit.
      </>
    ),
  },
];

export function AboutOchworld() {
  const [open, setOpen] = useState(false);
  const bodyId = useId();

  return (
    <section className="mx-auto mt-10 max-w-content px-4 sm:mt-14 sm:px-6" aria-labelledby="about-ochworld">
      <div className="panel overflow-hidden p-0">
        <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          {/* Heading block: dark, like the hero */}
          <div className="relative isolate bg-black p-6 text-white sm:p-8 lg:p-10">
            <div aria-hidden="true" className="absolute -right-16 -top-16 -z-10 size-56 rounded-full bg-brand-gold/15 blur-3xl" />
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-brand-gold">
              <span className="h-px w-6 bg-brand-gold" aria-hidden="true" />
              About us
            </p>
            <h2 id="about-ochworld" className="mt-3 text-balance font-display text-2xl font-extrabold leading-tight sm:text-3xl">
              <span className="text-brand-gold">OCHWORLD</span> - Your Trusted Property Marketplace in Nigeria
            </h2>
            <p className="mt-3 text-balance text-base font-semibold text-white/80 sm:text-lg">
              Buy, Rent, Sell and Invest in Property with Confidence
            </p>
            <p className="mt-6 border-l-2 border-brand-gold pl-4 font-display text-lg font-bold text-brand-gold sm:text-xl">
              Buy Smart. Invest Safely.
            </p>
          </div>

          {/* The owner's text */}
          <div className="p-6 sm:p-8 lg:p-10">
            <div
              id={bodyId}
              className={cn(
                "relative space-y-6 overflow-hidden",
                !open && "max-h-[13rem] lg:max-h-[19rem]"
              )}
            >
              {sections.map((s) => (
                <div key={s.title}>
                  <h3 className="flex items-center gap-3 font-display text-base font-bold leading-snug sm:text-lg">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/15 text-primary-ink">
                      <s.icon className="size-[1.1rem]" aria-hidden="true" />
                    </span>
                    {s.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-[0.95rem]">{s.body}</p>
                </div>
              ))}
              {!open && (
                <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-card to-transparent" />
              )}
            </div>

            <div className="mt-4 text-center lg:text-left">
              <button
                type="button"
                aria-expanded={open}
                aria-controls={bodyId}
                onClick={() => setOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border border-border px-5 py-2 text-sm font-bold text-primary-ink transition-colors hover:bg-muted"
              >
                {open ? "Show less" : "Show more"}
                <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
