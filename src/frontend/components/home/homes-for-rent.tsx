import { HomeSection } from "@/frontend/components/home/section-frame";
import { ShownTracker } from "@/frontend/components/home/shown-tracker";
import { PropertyGrid } from "@/frontend/components/property/property-grid";
import { PropertyGridSkeleton } from "@/frontend/components/property/property-card-skeleton";
import { propertiesHref } from "@/shared/properties/filters";
import { getHomeDiscovery } from "@/backend/discovery/service";
import { getFavouriteIds, searchProperties } from "@/backend/properties/queries";

const FOR_RENT = { listing: "rent", category: "residential" } as const;

/**
 * Homepage row of homes for rent: ranked by discovery without repeating the
 * first row, or newest first while the database lacks discovery. Left out
 * when there are none or they can't be loaded. Rendered inside <Suspense>.
 */
export async function HomesForRent() {
  const discovered = await getHomeDiscovery().catch((error) => {
    console.error(error);
    return null;
  });
  const properties =
    discovered?.forRent ??
    (await searchProperties({ ...FOR_RENT, sort: "newest", page: 1 })
      .then((r) => r.items.slice(0, 4))
      .catch((error) => {
        console.error(error);
        return [];
      }));
  if (properties.length === 0) return null;
  const favouriteIds = await getFavouriteIds(properties.map((p) => p.id)).catch(() => new Set<string>());
  return (
    <RentShell>
      <PropertyGrid properties={properties} favouriteIds={favouriteIds} layout="home" />
      <ShownTracker ids={properties.map((p) => p.id)} />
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
