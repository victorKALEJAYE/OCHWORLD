import { HomeSection } from "@/components/home/home-sections";
import { PropertyGrid } from "@/components/property/property-grid";
import { PropertyGridSkeleton } from "@/components/property/property-card-skeleton";
import { propertiesHref } from "@/lib/properties/filters";
import { getFavouriteIds, searchProperties } from "@/lib/properties/queries";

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
  const properties = result?.items.slice(0, 6) ?? [];
  if (properties.length === 0) return null;
  const favouriteIds = await getFavouriteIds(properties.map((p) => p.id)).catch(() => new Set<string>());
  return (
    <RentShell>
      <PropertyGrid properties={properties} favouriteIds={favouriteIds} layout="row" compact />
    </RentShell>
  );
}

export function HomesForRentSkeleton() {
  return (
    <RentShell>
      <PropertyGridSkeleton count={3} />
    </RentShell>
  );
}

function RentShell({ children }: { children: React.ReactNode }) {
  return (
    <HomeSection header="strip" title="Homes for rent" href={propertiesHref(FOR_RENT)}>
      {children}
    </HomeSection>
  );
}
