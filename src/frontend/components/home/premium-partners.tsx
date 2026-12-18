import Image from "next/image";
import Link from "next/link";
import { Building, Crown, Handshake, Home, Warehouse } from "lucide-react";
import { siteConfig } from "@/shared/config/site";
import type { PartnerSummary } from "@/shared/properties/types";
import { HomeSection } from "@/frontend/components/home/section-frame";

// Premium partners (tablet and up): only organizations the team has flagged

const PARTNER_ICONS = { agency: Building, developer: Warehouse, landlord: Home } as const;

export function PremiumPartners({ partners }: { partners: PartnerSummary[] }) {
  return (
    <HomeSection title="Premium Partners" href={partners.length > 0 ? "/agents" : undefined} className="hidden md:block">
      {partners.length > 0 ? (
        <ul className="grid grid-cols-3 gap-4 lg:grid-cols-6">
          {partners.map((p) => {
            const Icon = PARTNER_ICONS[p.type] ?? Building;
            return (
              <li key={p.slug}>
                <Link
                  href={`/agents/${p.slug}`}
                  className="panel flex h-24 flex-col items-center justify-center gap-2 px-2 text-center transition-colors hover:border-primary"
                >
                  {p.logoUrl ? (
                    <Image src={p.logoUrl} alt={p.name} width={140} height={48} className="max-h-12 w-auto object-contain" />
                  ) : (
                    <>
                      <Icon className="size-6 text-primary-ink" aria-hidden="true" />
                      <span className="line-clamp-1 text-xs font-semibold">{p.name}</span>
                    </>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="space-y-4">
          {/* Placeholder tiles until real partners sign up (owner, 11 Dec): never show company names that aren't partners. */}
          <ul className="grid grid-cols-3 gap-4 lg:grid-cols-6">
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="panel flex h-24 flex-col items-center justify-center gap-2 border-dashed px-2 text-center text-muted-foreground">
                <Building className="size-6" aria-hidden="true" />
                <span className="text-xs font-semibold">Your company here</span>
              </li>
            ))}
          </ul>
        <div className="panel flex items-center justify-between gap-4 border-dashed border-primary/60 p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
              <Crown className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="font-semibold">Become a premium partner</p>
              <p className="text-sm text-muted-foreground">
                Developers, property managers and property businesses: get your brand in front of buyers across Abuja.
              </p>
            </div>
          </div>
          <a
            href={`https://wa.me/${siteConfig.whatsapp}?text=${encodeURIComponent("Hello OCHWORLD, I'd like to become a premium partner.")}`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-black px-4 py-2.5 text-sm font-semibold text-white hover:bg-black/85"
          >
            <Handshake className="size-4" aria-hidden="true" /> Talk to us
          </a>
        </div>
        </div>
      )}
    </HomeSection>
  );
}
