"use client";

import { useId, useState } from "react";
import { cn } from "@/shared/utils";

/**
 * "About OCHWORLD" at the foot of the homepage (owner, 21 Dec 2026, like
 * Jumia's): the owner's own words, a few lines shown with "Show more".
 * The full text is always in the page (search engines read it); only its
 * height changes.
 */
export function AboutOchworld() {
  const [open, setOpen] = useState(false);
  const bodyId = useId();

  return (
    <section className="mx-auto mt-10 max-w-content px-4 sm:mt-14 sm:px-6" aria-labelledby="about-ochworld">
      <div className="panel p-5 sm:p-8">
        <h2 id="about-ochworld" className="font-display text-xl font-extrabold leading-tight sm:text-3xl">
          OCHWORLD - Your Trusted Property Marketplace in Nigeria
        </h2>
        <h3 className="mt-2 text-base font-bold sm:text-xl">Buy, Rent, Sell and Invest in Property with Confidence</h3>

        <div
          id={bodyId}
          className={cn(
            "relative mt-3 space-y-3 overflow-hidden text-sm leading-relaxed text-muted-foreground sm:text-base",
            !open && "max-h-[6.5rem] sm:max-h-[7.5rem]"
          )}
        >
          <p>
            OCHWORLD is a digital property marketplace designed to make buying, selling, renting and investing in real estate simpler, safer
            and more accessible. We provide a platform where individuals, families, property owners, developers and investors can discover
            property opportunities, access professional property services and make informed real estate decisions.
          </p>
          <p>
            Whether you are looking to buy your first home, rent an apartment, book a shortlet, sell a property or invest in real estate,
            OCHWORLD brings the essential services you need together in one place. Our goal is simple: to help you{" "}
            <strong className="text-foreground">Buy Smart. Invest Safely.</strong>
          </p>
          <p>
            Unlike conventional property listing platforms, OCHWORLD places strong emphasis on legal protection and property verification.
            Before a property is listed for sale on our platform, it undergoes the necessary due diligence checks to help establish the
            authenticity of its title, the seller&apos;s authority and other relevant property details. This is part of our commitment to
            reducing the risks associated with property transactions and helping buyers make more informed decisions.
          </p>
          <p>
            Beyond buying and selling, OCHWORLD also provides access to professional legal support for tenants and property owners. From
            reviewing tenancy agreements and verifying a landlord&apos;s authority to examining caution deposits, additional charges, renewal
            terms and other contractual obligations, our legal services are designed to help you understand your rights and responsibilities
            before you commit.
          </p>
          {!open && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-card to-transparent" />}
        </div>

        <div className="mt-3 text-center">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => setOpen((v) => !v)}
            className="rounded-full px-4 py-2 text-sm font-bold text-primary-ink hover:bg-muted sm:text-base"
          >
            {open ? "Show less" : "Show more"}
          </button>
        </div>
      </div>
    </section>
  );
}
