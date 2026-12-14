import Link from "next/link";
import { Building2 } from "lucide-react";
import { HomeSection } from "@/components/home/section-frame";
import { ShownTracker } from "@/components/home/shown-tracker";
import { SponsoredTracker } from "@/components/property/sponsored-tracker";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { PropertyGrid } from "@/components/property/property-grid";
import { PropertyGridSkeleton } from "@/components/property/property-card-skeleton";
import { Button } from "@/components/ui/button";
import { getHomeDiscovery } from "@/server/discovery/service";
import { getFavouriteIds, getFeaturedProperties } from "@/server/properties/queries";
import type { PropertyCardData } from "@/shared/properties/types";

/**
 * Loads the first listing row: ranked by discovery (featured first, then the
 * best matches for the visitor's area), or featured-then-newest while the
 * database lacks discovery. Rendered inside <Suspense> so the hero shows immediately.
 */
export async function FeaturedProperties() {
  let properties: PropertyCardData[];
  try {
    const discovered = await getHomeDiscovery().catch((error) => {
      console.error(error);
      return null;
    });
    properties = discovered?.featured ?? (await getFeaturedProperties(4));
  } catch (error) {
    console.error(error);
    return (
      <FeaturedShell>
        <ErrorState
          description="We couldn't load listings right now. Please refresh the page in a moment."
          action={
            <Button asChild variant="secondary">
              <Link href="/">Try again</Link>
            </Button>
          }
        />
      </FeaturedShell>
    );
  }
  const favouriteIds = await getFavouriteIds(properties.map((p) => p.id));
  return <FeaturedPropertiesView properties={properties} favouriteIds={favouriteIds} />;
}

export function FeaturedPropertiesView({
  properties,
  favouriteIds,
}: {
  properties: PropertyCardData[];
  favouriteIds?: ReadonlySet<string>;
}) {
  return (
    <FeaturedShell>
      {properties.length > 0 ? (
        <>
          <PropertyGrid properties={properties} favouriteIds={favouriteIds} layout="home" />
          <ShownTracker ids={properties.filter((p) => !p.sponsoredCampaignId).map((p) => p.id)} />
          {properties.some((p) => p.sponsoredCampaignId) && <SponsoredTracker />}
        </>
      ) : (
        <EmptyState
          icon={Building2}
          title="No listings yet"
          description="New homes and spaces appear here as soon as agents publish them."
          action={
            <Button asChild variant="outline">
              <Link href="/list-property">List a property</Link>
            </Button>
          }
        />
      )}
    </FeaturedShell>
  );
}

export function FeaturedPropertiesSkeleton() {
  return (
    <FeaturedShell>
      <PropertyGridSkeleton count={4} layout="home" />
    </FeaturedShell>
  );
}

function FeaturedShell({ children }: { children: React.ReactNode }) {
  return (
    <HomeSection eyebrow="Handpicked residences" title="Featured Properties" href="/properties" linkLabel="View all listings">
      {children}
    </HomeSection>
  );
}
