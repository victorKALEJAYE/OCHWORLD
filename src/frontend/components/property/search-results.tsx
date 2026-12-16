import Link from "next/link";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/frontend/components/feedback/empty-state";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { PropertyGrid } from "@/frontend/components/property/property-grid";
import { Pagination } from "@/frontend/components/search/pagination";
import { Button } from "@/frontend/components/ui/button";
import { pluralize } from "@/shared/format";
import { PAGE_SIZE } from "@/shared/properties/constants";
import { hasActiveFilters, propertiesHref, type PropertyFilters } from "@/shared/properties/filters";
import { SearchTracker } from "@/frontend/components/search/search-tracker";
import { getFavouriteIds, type SearchResult } from "@/backend/properties/queries";
import { findListings, type ListingSearch } from "@/backend/search/service";
import { withSponsored } from "@/backend/ads/service";
import { SponsoredTracker } from "@/frontend/components/property/sponsored-tracker";

/** Fetches and renders results. Wrapped in <Suspense> by the page, keyed by the filters. */
export async function SearchResults({ filters }: { filters: PropertyFilters }) {
  let result: ListingSearch;
  try {
    result = await findListings(filters);
  } catch (error) {
    console.error(error);
    return (
      <ErrorState
        action={
          <Button asChild variant="secondary">
            <Link href={propertiesHref(filters)}>Try again</Link>
          </Button>
        }
      />
    );
  }
  const favouriteIds = await getFavouriteIds([...result.items, ...result.sponsored.map((s) => s.card)].map((p) => p.id));
  return (
    <>
      <SearchResultsView result={result} filters={filters} favouriteIds={favouriteIds} />
      {result.items.length > 0 && (
        <SearchTracker
          search={{ district: filters.district, type: filters.type, listing: filters.listing, minPrice: filters.minPrice, maxPrice: filters.maxPrice }}
          filters={{
            listing: filters.listing,
            category: filters.category,
            type: filters.type,
            district: filters.district,
            period: filters.period,
            minPrice: filters.minPrice,
            maxPrice: filters.maxPrice,
            beds: filters.beds,
            hasText: !!filters.q,
          }}
          sort={result.sort}
          ids={result.ids}
          offset={result.offset}
          rankingVersion={result.rankingVersion}
        />
      )}
    </>
  );
}

export function SearchResultsView({
  result,
  filters,
  favouriteIds,
}: {
  result: SearchResult & { sort?: ListingSearch["sort"]; capped?: boolean; sponsored?: ListingSearch["sponsored"] };
  filters: PropertyFilters;
  favouriteIds?: ReadonlySet<string>;
}) {
  if (result.items.length === 0) {
    const pastEnd = filters.page > 1;
    return (
      <EmptyState
        icon={SearchX}
        title={pastEnd ? "No more results" : "No properties match your search"}
        description={
          pastEnd
            ? "This page is past the end of the results."
            : hasActiveFilters(filters)
              ? "Try a wider price range, another district or fewer filters."
              : "New listings appear here as soon as agents publish them."
        }
        action={
          pastEnd || hasActiveFilters(filters) ? (
            <Button asChild variant="outline">
              <Link href={pastEnd ? propertiesHref({ ...filters, page: 1 }) : "/properties"}>
                {pastEnd ? "Back to first page" : "Clear filters"}
              </Link>
            </Button>
          ) : undefined
        }
      />
    );
  }

  const first = (result.page - 1) * PAGE_SIZE;
  return (
    <div className="space-y-4 sm:space-y-6">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {result.pageCount > 1
          ? `Showing ${first + 1}–${first + result.items.length} of ${pluralize(result.total, "property", "properties")}`
          : pluralize(result.total, "property", "properties")}
        {result.capped && " (best matches among the newest 500)"}
        {result.sort && result.sort !== filters.sort && " · newest first"}
      </p>
      <PropertyGrid properties={withSponsored(result.items, result.sponsored ?? [])} favouriteIds={favouriteIds} />
      {(result.sponsored?.length ?? 0) > 0 && <SponsoredTracker />}
      <Pagination filters={filters} pageCount={result.pageCount} />
    </div>
  );
}
