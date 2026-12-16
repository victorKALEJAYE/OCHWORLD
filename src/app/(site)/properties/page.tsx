import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PropertyGridSkeleton } from "@/frontend/components/property/property-card-skeleton";
import { SearchResults } from "@/frontend/components/property/search-results";
import { FilterBar } from "@/frontend/components/search/filter-bar";
import { describeSearch } from "@/shared/properties/describe";
import { parsePropertyFilters, propertiesHref } from "@/shared/properties/filters";
import { getDistricts } from "@/backend/properties/queries";
import { understandSearch } from "@/backend/search/service";
import type { DistrictSummary } from "@/shared/properties/types";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function loadDistricts(): Promise<DistrictSummary[]> {
  return getDistricts().catch((error) => {
    console.error(error);
    return [];
  });
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const filters = parsePropertyFilters(await searchParams);
  const title = describeSearch(filters, await loadDistricts());
  return { title, description: `${title} on OCHWORLD. Compare prices, photos and details, and contact agents directly.` };
}

/** Search and listings: white page, filters in the URL, results streamed with skeletons. */
export default async function PropertiesPage({ searchParams }: Props) {
  const params = await searchParams;
  const filters = parsePropertyFilters(params);

  // "3 bed flat in maitma under 5m" → the same search with real filters, so the
  // URL, heading and filter bar all show what was understood (the URL is the state).
  const understood = await understandSearch(filters);
  if (understood) {
    const typed = understood.intent.corrections.map((c) => c.typed).join(", ");
    const href = propertiesHref(understood.filters);
    redirect(typed ? `${href}${href.includes("?") ? "&" : "?"}typed=${encodeURIComponent(typed)}` : href);
  }

  const districts = await loadDistricts();
  const typed = typeof params.typed === "string" ? params.typed.slice(0, 60) : null;
  const typedArea = typed && filters.district ? districts.find((d) => d.slug === filters.district)?.name : null;

  return (
    <>
      <main className="mx-auto max-w-content space-y-4 px-4 py-5 sm:space-y-6 sm:px-6 sm:py-8">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold sm:text-4xl">{describeSearch(filters, districts)}</h1>
          {typedArea && (
            <p className="text-sm text-muted-foreground">
              Showing {typedArea} for &ldquo;{typed}&rdquo;.
            </p>
          )}
        </div>
        <FilterBar filters={filters} districts={districts} />
        {/* key: show the skeleton again whenever the filters change */}
        <Suspense key={JSON.stringify(filters)} fallback={<PropertyGridSkeleton />}>
          <SearchResults filters={filters} />
        </Suspense>
      </main>
    </>
  );
}
