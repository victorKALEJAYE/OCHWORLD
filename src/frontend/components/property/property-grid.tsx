import { FavouriteButton } from "@/frontend/components/property/favourite-button";
import { PropertyCard } from "@/frontend/components/property/property-card";
import type { PropertyCardData } from "@/shared/properties/types";
import { repeatForSlider } from "@/shared/slider";
import { cn } from "@/shared/utils";

type PropertyGridProps = {
  properties: PropertyCardData[];
  /** Ids the signed-in user has favourited. Omit (or empty) for guests: hearts start empty. */
  favouriteIds?: ReadonlySet<string>;
  /**
   * "row": on phones, one swipeable row (next card peeking in) instead of a
   * long stack; a normal grid from tablet width up. Use for short previews
   * (homepage, "More in ..."), not for search results.
   * "slider": one row at every width, for <AutoSlider> (homepage).
   * "home": homepage rows from the owner's mockups: two small cards per row on
   *         phones, four full cards across on laptops.
   */
  layout?: "grid" | "row" | "slider" | "home";
  /** Small cards: two per phone screen in a row, four across on laptops. */
  compact?: boolean;
};

/**
 * Responsive grid of property cards, each with a favourite heart.
 * Clicking a card opens the property; the heart adds or removes it from favourites.
 * The first row loads its images eagerly.
 */
export function PropertyGrid({ properties, favouriteIds, layout = "grid", compact = false }: PropertyGridProps) {
  const row = layout === "row";
  if (layout === "home") {
    return (
      <ul className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
        {properties.map((p, i) => (
          <li key={p.id}>
            <PropertyCard
              property={p}
              priority={i < 3}
              compact
              className="h-full"
              saveAction={<FavouriteButton propertyId={p.id} initialFavourite={favouriteIds?.has(p.id) ?? false} />}
            />
          </li>
        ))}
      </ul>
    );
  }
  if (layout === "slider") {
    const { copies, slides } = repeatForSlider(properties);
    return (
      <ul
        data-slider-track
        data-slider-copies={copies}
        className="-mx-3 flex snap-x snap-mandatory scroll-px-3 gap-2.5 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:scroll-px-0 sm:gap-3 sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {slides.map(({ item: p, clone, key }, i) => (
          <li
            key={key}
            aria-hidden={clone || undefined}
            inert={clone || undefined}
            className={cn(
              "shrink-0 snap-start",
              clone && "motion-reduce:hidden",
              compact
                ? "w-[46%] sm:w-[calc((100%_-_1.5rem)/3)] lg:w-[calc((100%_-_2.25rem)/4)]"
                : "w-[85%] sm:w-[calc((100%_-_0.75rem)/2)] lg:w-[calc((100%_-_1.5rem)/3)]"
            )}
          >
            <PropertyCard
              property={p}
              priority={i < 3}
              compact={compact}
              className="h-full"
              saveAction={<FavouriteButton propertyId={p.id} initialFavourite={favouriteIds?.has(p.id) ?? false} />}
            />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul
      className={cn(
        compact ? "sm:grid sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-6" : "sm:grid sm:grid-cols-2 sm:gap-6 lg:grid-cols-3",
        row
          ? cn(
              "flex snap-x snap-mandatory overflow-x-auto pb-1 [scrollbar-width:none] sm:mx-0 sm:overflow-visible sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden",
              compact ? "-mx-3 scroll-px-3 gap-2.5 px-3" : "-mx-4 scroll-px-4 gap-4 px-4"
            )
          : "grid gap-6"
      )}
    >
      {properties.map((p, i) => (
        <li key={p.id} className={cn(row && "shrink-0 snap-start sm:w-auto", row && (compact ? "w-[46%]" : "w-[85%]"))}>
          <PropertyCard
            property={p}
            priority={i < 3}
            compact={compact}
            className="h-full"
            saveAction={<FavouriteButton propertyId={p.id} initialFavourite={favouriteIds?.has(p.id) ?? false} />}
          />
        </li>
      ))}
    </ul>
  );
}
