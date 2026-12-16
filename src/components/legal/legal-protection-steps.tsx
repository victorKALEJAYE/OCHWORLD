import Link from "next/link";
import { FileCheck2, FileText, Gavel } from "lucide-react";
import type { LegalServiceSummary } from "@/server/legal/queries";
import { cn } from "@/shared/utils";

/**
 * "How OCHWORLD Protects Your Investment" from the owner's 15 Dec 2026 design:
 * three numbered cards (check the title, put the deal in writing, defend it).
 * Each links to its service's request form; a card is left out if that
 * service isn't published. No turnaround or accreditation claims.
 */
export const PROTECTION_SLUGS = ["property-due-diligence", "documentation", "property-litigation"] as const;

const STEPS: Record<(typeof PROTECTION_SLUGS)[number], { icon: typeof Gavel; title: string; text: string; cta: string; style: string }> = {
  "property-due-diligence": {
    icon: FileCheck2,
    title: "AGIS Title & Root Search",
    text: "Registry search at AGIS, checks on the C of O or R of O and the survey plan, the seller's right to sell, and a written report in plain English.",
    cta: "Request AGIS Search",
    style: "bg-primary text-primary-foreground hover:bg-primary/90",
  },
  documentation: {
    icon: FileText,
    title: "Deed & Contract Drafting",
    text: "Deeds of assignment and sublease, contracts of sale and powers of attorney, drafted or reviewed so your interests are written down.",
    cta: "Draft Legal Document",
    style: "bg-black text-brand-gold hover:bg-black/85",
  },
  "property-litigation": {
    icon: Gavel,
    title: "Litigation & Tenancy Shield",
    text: "Double allocations, boundary disputes and trespass, recovery of possession from tenants, and mediation before court.",
    cta: "Speak to Counsel",
    style: "border bg-card text-foreground hover:bg-muted",
  },
};

export function LegalProtectionSteps({ services }: { services: LegalServiceSummary[] }) {
  const published = new Set(services.map((s) => s.slug));
  const steps = PROTECTION_SLUGS.filter((slug) => published.has(slug));
  if (steps.length === 0) return null;
  return (
    <section id="shield" className="mt-8 scroll-mt-24 sm:mt-12 lg:scroll-mt-48" aria-labelledby="shield-title">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-primary-ink sm:text-xs">Structured due diligence</p>
          <h2 id="shield-title" className="text-xl font-bold sm:text-3xl">
            How OCHWORLD Protects Your Investment
          </h2>
        </div>
        <p className="text-sm text-muted-foreground">Independent Abuja property lawyers</p>
      </div>
      <ol className="mt-4 grid gap-4 sm:mt-6 md:grid-cols-3 md:gap-6">
        {steps.map((slug, i) => {
          const { icon: Icon, title, text, cta, style } = STEPS[slug];
          const number = String(i + 1).padStart(2, "0");
          return (
            <li key={slug} className="panel flex flex-col p-5 sm:p-7">
              <div className="flex items-start gap-4 md:justify-between">
                <span className="grid size-12 shrink-0 place-items-center rounded-full bg-black text-brand-gold">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 md:hidden">
                  <span className="block font-mono text-xs font-bold tracking-widest text-primary-ink">STEP {number}</span>
                  <span className="block text-lg font-bold">{title}</span>
                </span>
                <span className="hidden font-mono text-lg font-bold text-primary-ink md:block" aria-hidden="true">
                  {number}
                </span>
              </div>
              <h3 className="mt-4 hidden text-xl font-bold md:block">{title}</h3>
              <p className="mt-2 flex-1 text-sm text-muted-foreground md:text-[0.95rem]">{text}</p>
              <Link
                href={`/legal-services/${slug}#request`}
                className={cn("mt-5 inline-flex w-full items-center justify-center rounded-full px-5 py-3 text-sm font-bold transition-colors", style)}
              >
                {cta}
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
