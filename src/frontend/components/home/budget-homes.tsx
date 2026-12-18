import Link from "next/link";
import { ChevronRight, Zap } from "lucide-react";
import { PackageTabs } from "@/frontend/components/home/package-tabs";
import { PropertyGrid } from "@/frontend/components/property/property-grid";
import { formatNairaCompact } from "@/shared/format";
import { propertiesHref } from "@/shared/properties/filters";
import type { PropertyCardData } from "@/shared/properties/types";

// Affordable Homes (owner, 18 Dec 2026: was "Budget Homes"): packages with Under ₦2M / ₦5M / ₦10M tabs

export const PRICE_PACKAGES = [2_000_000, 5_000_000, 10_000_000];

export function BudgetHomes({
  packages,
  favouriteIds,
}: {
  packages: { amount: number; items: PropertyCardData[] }[];
  favouriteIds?: ReadonlySet<string>;
}) {
  if (packages.every((p) => p.items.length === 0)) return null;
  return (
    <section aria-label="Affordable homes packages" className="mx-auto mt-8 max-w-content px-4 sm:mt-12 sm:px-6">
      <PackageTabs
        header={
          <div className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
              <Zap className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold sm:text-lg">
                Affordable Homes <span className="hidden sm:inline">· Property Packages</span>
              </h2>
              <p className="hidden text-xs text-white/70 sm:block">Affordable homes and plots, lowest price first</p>
            </div>
          </div>
        }
        tabs={packages.map(({ amount, items }) => ({
          label: `Under ${formatNairaCompact(amount)}`,
          panel:
            items.length > 0 ? (
              <>
                <PropertyGrid properties={items} favouriteIds={favouriteIds} layout="home" />
                <Link
                  href={propertiesHref({ maxPrice: amount, sort: "price_asc" })}
                  className="mt-3 inline-flex items-center gap-0.5 text-sm font-semibold text-primary-ink hover:underline"
                >
                  See everything under {formatNairaCompact(amount)} <ChevronRight className="size-4" aria-hidden="true" />
                </Link>
              </>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">No listings in this package yet. Check back soon.</p>
            ),
        }))}
      />
    </section>
  );
}
