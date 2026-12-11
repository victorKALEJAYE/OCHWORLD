import Link from "next/link";
import { Building2 } from "lucide-react";
import { HomeSection } from "@/components/home/home-sections";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { PropertyGrid } from "@/components/property/property-grid";
import { AutoSlider } from "@/components/ui/auto-slider";
import { PropertyGridSkeleton } from "@/components/property/property-card-skeleton";
import { Button } from "@/components/ui/button";
import { getFavouriteIds, getFeaturedProperties } from "@/lib/properties/queries";
import type { PropertyCardData } from "@/lib/properties/types";

/** Loads featured listings. Rendered inside <Suspense> so the hero shows immediately. */
export async function FeaturedProperties() {
  let properties: PropertyCardData[];
  try {
    properties = await getFeaturedProperties(6);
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
        <AutoSlider label="Your dream home">
          <PropertyGrid properties={properties} favouriteIds={favouriteIds} layout="slider" compact />
        </AutoSlider>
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
      <PropertyGridSkeleton count={3} />
    </FeaturedShell>
  );
}

function FeaturedShell({ children }: { children: React.ReactNode }) {
  return (
    <HomeSection header="strip" title="Your dream home" href="/properties">
      {children}
    </HomeSection>
  );
}
