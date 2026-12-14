import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { MobilePageBar } from "@/components/layout/mobile-page-bar";
import { LegalHowItWorks } from "@/components/legal/legal-how-it-works";
import { LegalIcon } from "@/components/legal/legal-icon";
import { LegalRequestForm } from "@/components/legal/legal-request-form";
import { getViewer } from "@/server/auth/viewer";
import { getLegalServices, type LegalServiceSummary } from "@/server/legal/queries";
import { getPropertyBySlug } from "@/server/properties/queries";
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
  "land-and-title-matters": "Request AGIS Check",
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

/**
 * Legal services (owner's 10 Dec 2026 mockup): black hero card, a card per
 * service with what it covers and its own button, property services
 * underneath, then how it works and a general request form.
 */
export default async function LegalServicesPage({ searchParams }: Props) {
  const { property: slug, service } = await searchParams;
  const [services, property, viewer] = await Promise.all([
    getLegalServices(),
    slug ? getPropertyBySlug(slug).catch(() => null) : null,
    getViewer(),
  ]);
  const legal = services.filter((s) => s.kind !== "property");
  const propertyServices = services.filter((s) => s.kind === "property");

  return (
    <>
      <MobilePageBar title="Legal Services" subtitle="Property protection" />
      <main className="mx-auto max-w-content px-4 pb-12 pt-4 sm:px-6 sm:pt-6">
        <section className="flex flex-col gap-5 rounded-2xl bg-black p-6 text-white shadow-card sm:p-10 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-3xl">
            <span className="pill">OCHWORLD Legal</span>
            <h1 className="mt-3 font-display text-[1.6rem] font-extrabold leading-[1.12] sm:text-5xl">
              <span className="sm:hidden">Property Due Diligence & Legal Protection</span>
              <span className="hidden sm:inline">Legal Services & Property Due Diligence</span>
            </h1>
            <p className="mt-3 text-sm text-white/85 sm:text-base">
              AGIS title searches, deeds, tenancy compliance and litigation support for property in Abuja, handled by independent
              property lawyers.
            </p>
          </div>
          <Link
            href="/legal-services/legal-consultation#request"
            className="hidden shrink-0 items-center justify-center rounded-full bg-primary px-6 py-3 font-bold text-primary-foreground hover:bg-primary/90 lg:inline-flex"
          >
            Book Legal Consultation
          </Link>
        </section>

        <ServiceList services={legal} label="Legal services" />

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
              services={services}
              defaultService={services.find((s) => s.slug === service)?.slug}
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
