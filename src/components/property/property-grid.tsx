import { FavouriteButton } from "@/components/property/favourite-button";
import { PropertyCard } from "@/components/property/property-card";
import type { PropertyCardData } from "@/lib/properties/types";
import { cn } from "@/lib/utils";

type PropertyGridProps = {
  properties: PropertyCardData[];
  /** Ids the signed-in user has favourited. Omit (or empty) for guests: hearts start empty. */
  favouriteIds?: ReadonlySet<string>;
  /**
   * "grid": search results (1, 2, then 3 across).
   * "row": on phones, one swipeable row (next card peeking in); a grid from
   *        tablet width up. For short previews such as "More in …".
   * "home": homepage rows from the owner's mockups: two small cards per row on
   *         phones, four full cards across on laptops.
   */
  layout?: "grid" | "row" | "home";
  /** Small cards on phones (set automatically for "home"). */
  compact?: boolean;
};

/**
 * Responsive grid of property cards, each with a favourite heart.
 * Clicking a card opens the property; the heart adds or removes it from favourites.
 * The first row loads its images eagerly.
 */
export function PropertyGrid({ properties, favouriteIds, layout = "grid", compact = false }: PropertyGridProps) {
  const row = layout === "row";
  const home = layout === "home";
  return (
    <ul
      className={cn(
        home && "grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4",
        layout === "grid" && "grid gap-6 sm:grid-cols-2 lg:grid-cols-3",
        row &&
          "-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-6 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3 [&::-webkit-scrollbar]:hidden"
      )}
    >
      {properties.map((p, i) => (
        <li key={p.id} className={cn(row && "w-[85%] shrink-0 snap-start sm:w-auto")}>
          <PropertyCard
            property={p}
            priority={i < 3}
            compact={home || compact}
            className="h-full"
            saveAction={<FavouriteButton propertyId={p.id} initialFavourite={favouriteIds?.has(p.id) ?? false} />}
          />
        </li>
      ))}
    </ul>
  );
}
