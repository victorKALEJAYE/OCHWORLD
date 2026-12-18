import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck, Scale } from "lucide-react";
import { MobilePageBar } from "@/frontend/components/layout/mobile-page-bar";
import { LegalHowItWorks } from "@/frontend/components/legal/legal-how-it-works";
import { LegalIcon } from "@/frontend/components/legal/legal-icon";
import { LegalProtectionSteps, PROTECTION_SLUGS } from "@/frontend/components/legal/legal-protection-steps";
import { LegalRequestForm } from "@/frontend/components/legal/legal-request-form";
import { getViewer } from "@/backend/auth/viewer";
import { getLegalServices, type LegalServiceSummary } from "@/backend/legal/queries";
import { getPropertyBySlug } from "@/backend/properties/queries";
import { cn } from "@/shared/utils";

export const metadata: Metadata = {
  title: "Property legal services",
  description:
    "Due diligence, documentation, litigation, tenancy and land title services for property in Abuja, from independent property lawyers.",
};

type Props = { searchParams: Promise<{ property?: string; service?: string }> };

/** Button words per service (owner's mockup); anything else gets "Request this service". */
const CTA: Record<string, string> = {
  "property-due-diligence": "Request Due Diligence",
  documentation: "Draft Legal Document",
  "property-litigation": "Consult Counsel",
  "tenancy-matters": "Get Tenancy Support",
  "land-and-title-matters": "Request this service",
  "legal-consultation": "Book Consultation",
  "mortgage-assistance": "Get Mortgage Help",
  "property-inspection": "Book Inspection",
  "property-management": "Talk to Us",
};

/** Gold, black, outline, gold… as in the mockup's alternating buttons. */
const BUTTON_STYLES = [
  "bg-primary text-primary-foreground hover:bg-primary/90",
  "bg-black text-brand-gold hover:bg-black/85",
  "border bg-card text-foreground hover:bg-muted",
  "bg-primary text-primary-foreground hover:bg-primary/90",
];

/** True facts for the hero's three boxes (the design's "48 hrs / 100% / ₦0" aren't recorded promises). */
const HERO_FACTS = [
  { value: "Free", label: "To ask for help" },
  { value: "Quote first", label: "Before any work starts" },
  { value: "Plain English", label: "Findings and documents" },
];

/**
 * Legal services (owner's 15 Dec 2026 design): dark hero with three facts,
 * the three numbered protection cards, the other legal services, property
 * services, then how it works and a general request form. Claims stay true:
 * independent property lawyers, no turnaround, accreditation or fee promises.
 */
export default async function LegalServicesPage({ searchParams }: Props) {
  const { property: slug, service } = await searchParams;
  const [services, property, viewer] = await Promise.all([
    getLegalServices(),
    slug ? getPropertyBySlug(slug).catch(() => null) : null,
    getViewer(),
  ]);
  // Owner, 18 Dec 2026: Legal Consultation is no longer offered on this page (its own page still works).
  const legal = services.filter((s) => s.kind !== "property" && s.slug !== "legal-consultation");
  const propertyServices = services.filter((s) => s.kind === "property");
  const offered = services.filter((s) => s.slug !== "legal-consultation");

  return (
    <>
      <MobilePageBar title="Legal Services" subtitle="Property protection" />
      <main className="mx-auto max-w-content px-4 pb-12 pt-4 sm:px-6 sm:pt-6">
        <section className="relative isolate overflow-hidden rounded-3xl bg-black p-6 text-white shadow-card sm:p-10 lg:p-14">
          <span aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_85%_30%,hsl(var(--primary)/0.28),transparent_60%)]" />
          <Scale aria-hidden="true" className="absolute -right-10 top-1/2 -z-10 size-[22rem] -translate-y-1/2 text-brand-gold/10 sm:size-[30rem] lg:right-10" strokeWidth={0.75} />
          <div className="flex flex-wrap gap-2">
            <span className="pill">OCHWORLD Legal</span>
            <span className="hidden items-center rounded-full border border-brand-gold/60 px-3 py-0.5 text-xs font-semibold text-brand-gold sm:inline-flex">
              AGIS &amp; FCDA matters
            </span>
          </div>
          <h1 className="mt-4 max-w-3xl font-display text-[1.7rem] font-extrabold leading-[1.1] sm:text-5xl">
            Legal Support for Every Step of Your Property Journey
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-white/85 sm:mt-5 sm:text-lg">
            From property verification and due diligence to legal documentation, contract review, conveyancing and dispute resolution,
            we provide professional guidance to help you make informed decisions and protect your property interests.
          </p>
          <dl className="mt-6 hidden max-w-3xl grid-cols-3 gap-4 sm:grid">
            {HERO_FACTS.map((f) => (
              <div key={f.value} className="rounded-2xl border border-brand-gold/40 px-4 py-3">
                <dt className="sr-only">{f.label}</dt>
                <dd className="font-display text-xl font-bold text-brand-gold">{f.value}</dd>
                <dd className="text-sm text-white/75">{f.label}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
            {/* Owner, 16 Dec 2026: a gold line in place of the "Book Legal Consultation" button. */}
            <p className="font-display text-lg font-bold text-brand-gold sm:text-xl">Helping you Buy Smart &amp; Invest Safely</p>
            <Link
              href="#shield"
              className="hidden items-center justify-center rounded-full border border-white/40 px-6 py-3 font-bold hover:bg-white/10 sm:inline-flex"
            >
              See the 3-step protection
            </Link>
          </div>
        </section>

        <LegalProtectionSteps services={legal} />

        <h2 className="mt-10 text-xl font-bold sm:mt-12 sm:text-2xl">More legal help</h2>
        <ServiceList services={legal.filter((l) => !(PROTECTION_SLUGS as readonly string[]).includes(l.slug))} label="More legal services" />

        {propertyServices.length > 0 && (
          <section className="mt-10" aria-labelledby="property-services">
            <h2 id="property-services" className="text-xl font-bold sm:text-2xl">
              Property services
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">Mortgage help, inspections and management for owners and buyers.</p>
            <ServiceList services={propertyServices} label="Property services" offset={1} />
          </section>
        )}

        <section className="mt-10 grid gap-8 lg:grid-cols-[1fr_minmax(0,460px)]">
          <LegalHowItWorks />
          <div id="request" className="panel scroll-mt-20 p-6 sm:p-8 lg:scroll-mt-48">
            <h2 className="mb-6 text-xl font-bold">Not sure which? Tell us what you need</h2>
            <LegalRequestForm
              services={offered}
              defaultService={offered.find((s) => s.slug === service)?.slug}
              property={property ? { id: property.id, title: property.title, district: property.district } : undefined}
              defaultName={viewer?.name}
              defaultEmail={viewer?.email}
            />
          </div>
        </section>
      </main>
    </>
  );
}

function ServiceList({ services, label, offset = 0 }: { services: LegalServiceSummary[]; label: string; offset?: number }) {
  return (
    <ul aria-label={label} className="mt-4 grid gap-4 sm:mt-6 sm:gap-6 md:grid-cols-2">
      {services.map((s, i) => (
        <li key={s.slug}>
          <article className="panel flex h-full flex-col p-5 sm:p-7">
            <div className="flex items-start gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-muted text-primary-ink sm:bg-black sm:text-brand-gold">
                <LegalIcon name={s.icon} className="size-6" />
              </span>
              <div className="min-w-0">
                <h3 className="text-lg font-bold sm:text-xl">
                  <Link href={`/legal-services/${s.slug}`} className="hover:underline">
                    {s.title}
                  </Link>
                </h3>
                <p className={cn("mt-1 text-sm text-muted-foreground", s.covers?.length && "sm:hidden")}>{s.summary}</p>
              </div>
            </div>
            {s.covers && s.covers.length > 0 && (
              <ul className="mt-4 hidden flex-1 space-y-2.5 sm:block">
                {s.covers.slice(0, 5).map((c) => (
                  <li key={c} className="flex items-start gap-2.5 text-[0.95rem]">
                    <CircleCheck className="mt-0.5 size-4 shrink-0 text-primary-ink" aria-hidden="true" />
                    {c}
                  </li>
                ))}
              </ul>
            )}
            <Link
              href={`/legal-services/${s.slug}#request`}
              className={cn(
                "mt-5 inline-flex w-full items-center justify-center rounded-full px-5 py-3 text-sm font-bold transition-colors sm:w-fit sm:py-2.5",
                BUTTON_STYLES[(i + offset) % BUTTON_STYLES.length]
              )}
            >
              {CTA[s.slug] ?? "Request this service"}
            </Link>
          </article>
        </li>
      ))}
    </ul>
  );
}
