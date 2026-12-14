import { HomeSection } from "@/components/home/section-frame";
import { PropertyGrid } from "@/components/property/property-grid";
import { PropertyGridSkeleton } from "@/components/property/property-card-skeleton";
import { propertiesHref } from "@/shared/properties/filters";
import { getFavouriteIds, searchProperties } from "@/server/properties/queries";

const FOR_RENT = { listing: "rent", category: "residential" } as const;

/**
 * Homepage row of homes for rent, newest first (a second listing row after
 * "Your dream home"). Left out when there are none or they can't be loaded.
 * Rendered inside <Suspense>.
 */
export async function HomesForRent() {
  const result = await searchProperties({ ...FOR_RENT, sort: "newest", page: 1 }).catch((error) => {
    console.error(error);
    return null;
  });
  const properties = result?.items.slice(0, 4) ?? [];
  if (properties.length === 0) return null;
  const favouriteIds = await getFavouriteIds(properties.map((p) => p.id)).catch(() => new Set<string>());
  return (
    <RentShell>
      <PropertyGrid properties={properties} favouriteIds={favouriteIds} layout="home" />
    </RentShell>
  );
}

export function HomesForRentSkeleton() {
  return (
    <RentShell>
      <PropertyGridSkeleton count={4} layout="home" />
    </RentShell>
  );
}

function RentShell({ children }: { children: React.ReactNode }) {
  return (
    <HomeSection eyebrow="Fresh to let" title="Homes for Rent" href={propertiesHref(FOR_RENT)} linkLabel="View all rentals">
      {children}
    </HomeSection>
  );
}
