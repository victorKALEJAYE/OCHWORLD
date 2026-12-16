import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, ChevronRight, HelpCircle } from "lucide-react";
import { LegalHowItWorks } from "@/frontend/components/legal/legal-how-it-works";
import { LegalRequestForm } from "@/frontend/components/legal/legal-request-form";
import { LegalServiceCard } from "@/frontend/components/legal/legal-service-card";
import { getViewer } from "@/backend/auth/viewer";
import { LegalIcon } from "@/frontend/components/legal/legal-icon";
import { getLegalService, getLegalServices } from "@/backend/legal/queries";
import { getPropertyBySlug } from "@/backend/properties/queries";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ property?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const service = await getLegalService(slug).catch(() => null);
  if (!service) return { title: "Legal service not found" };
  return { title: `${service.title} in Abuja`, description: service.summary };
}

/** A single legal service: what it is, what it covers, why you'd need it, and a request form. */
export default async function LegalServicePage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { property: propertySlug } = await searchParams;
  const service = await getLegalService(slug);
  if (!service) notFound();

  const [all, property, viewer] = await Promise.all([
    getLegalServices(),
    propertySlug ? getPropertyBySlug(propertySlug).catch(() => null) : null,
    getViewer(),
  ]);
  const others = all.filter((s) => s.slug !== slug).slice(0, 3);

  return (
    <>
      <main>
        {/* Dark hero card, as on the legal services page (15 Dec 2026 design) */}
        <div className="mx-auto max-w-content px-4 pt-4 sm:px-6 sm:pt-6">
          <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1 text-sm text-muted-foreground">
            <Link href="/legal-services" className="hover:text-foreground">
              Legal services
            </Link>
            <ChevronRight className="size-4" aria-hidden="true" />
            <span className="text-foreground">{service.title}</span>
          </nav>
          <section className="relative isolate grid items-center gap-8 overflow-hidden rounded-3xl bg-black p-6 text-white shadow-card sm:p-10 lg:grid-cols-[1fr_minmax(0,400px)]">
            <span aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_85%_30%,hsl(var(--primary)/0.25),transparent_60%)]" />
            <div>
              <span className="grid size-14 place-items-center rounded-full bg-primary text-primary-foreground">
                <LegalIcon name={service.icon} className="size-7" />
              </span>
              <h1 className="mt-4 font-display text-3xl font-extrabold leading-tight sm:text-5xl">{service.title}</h1>
              <p className="mt-3 max-w-2xl text-white/85 sm:text-lg">{service.summary}</p>
              <Link
                href="#request"
                className="mt-6 inline-flex items-center justify-center rounded-full bg-primary px-6 py-3 font-bold text-primary-foreground hover:bg-primary/90"
              >
                Request {service.title.toLowerCase()}
              </Link>
            </div>
            {service.imageUrl && (
              <div className="relative hidden aspect-[4/3] overflow-hidden rounded-2xl border border-white/10 bg-white/5 lg:block">
                <Image src={service.imageUrl} alt="" fill priority sizes="400px" className="object-cover" />
              </div>
            )}
          </section>
        </div>

        <div className="mx-auto grid max-w-content gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_minmax(0,460px)]">
          <div className="space-y-12">
            <section>
              <h2 className="text-2xl font-bold">About this service</h2>
              <p className="mt-4 max-w-2xl leading-relaxed">{service.description}</p>
            </section>

            {service.covers.length > 0 && (
              <section>
                <h2 className="text-2xl font-bold">What it covers</h2>
                <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                  {service.covers.map((c) => (
                    <li key={c} className="flex gap-3 rounded-lg border bg-card p-4 text-sm">
                      <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
                      {c}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {service.reasons.length > 0 && (
              <section>
                <h2 className="text-2xl font-bold">Why you might need it</h2>
                <ul className="mt-5 space-y-3">
                  {service.reasons.map((r) => (
                    <li key={r} className="flex gap-3">
                      <HelpCircle className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      {r}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <LegalHowItWorks />
          </div>

          <div id="request" className="panel scroll-mt-20 self-start p-6 sm:p-8 lg:sticky lg:top-48 lg:scroll-mt-48">
            <h2 className="text-xl font-bold">Request {service.title.toLowerCase()}</h2>
            <p className="mb-6 mt-1 text-sm text-muted-foreground">Free to ask. A lawyer quotes before any work starts.</p>
            <LegalRequestForm
              services={all}
              service={{ slug: service.slug, title: service.title }}
              property={property ? { id: property.id, title: property.title, district: property.district } : undefined}
              defaultName={viewer?.name}
              defaultEmail={viewer?.email}
            />
          </div>
        </div>

        {others.length > 0 && (
          <section className="border-t bg-surface">
            <div className="mx-auto max-w-content px-4 py-14 sm:px-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <h2 className="text-2xl font-bold">Other legal services</h2>
                <Link href="/legal-services" className="link text-sm">
                  All legal services
                </Link>
              </div>
              <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {others.map((s) => (
                  <li key={s.slug}>
                    <LegalServiceCard service={s} />
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
      </main>
    </>
  );
}
