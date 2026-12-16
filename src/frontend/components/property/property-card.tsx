import Image from "next/image";
import Link from "next/link";
import { Bath, BedDouble, Building2, MapPin, Ruler } from "lucide-react";
import { formatNaira } from "@/shared/format";
import type { PropertyCardData, RentPeriod } from "@/shared/properties/types";
import { cn } from "@/shared/utils";

type PropertyCardProps = {
  property: PropertyCardData;
  /**
   * Slot for the save (heart) button. It needs auth and a client component,
   * so the page passes it in rather than the card fetching anything itself.
   */
  saveAction?: React.ReactNode;
  className?: string;
  /** Set on the first cards in view so their image loads eagerly. */
  priority?: boolean;
  /** Two-per-row phone card: price, title and area only on phones; full card from tablet width. */
  compact?: boolean;
};

const PERIOD_SHORT: Record<RentPeriod, string> = { year: "/yr", month: "/mo", day: "/night" };

/**
 * Listing card (owner's 10 Dec 2026 mockups): rounded white card, a pill on
 * the photo (deal label in red, "Featured" in gold, otherwise sale/rent),
 * a bold naira price with a small period, title, district and key specs.
 * Paid placements say "Sponsored" instead (ADR-0003), never "Featured".
 * The whole card is one link; the save button sits above it in the stacking order.
 */
export function PropertyCard({ property, saveAction, className, priority, compact = false }: PropertyCardProps) {
  const { id, slug, title, listingType, price, rentPeriod, district, bedrooms, bathrooms, areaSqm, imageUrl, isFeatured, dealLabel, sponsoredCampaignId } =
    property;
  const sponsored = Boolean(sponsoredCampaignId);

  return (
    <article
      className={cn("group relative flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card", className)}
      data-sponsored-campaign={sponsoredCampaignId}
      data-sponsored-property={sponsored ? id : undefined}
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-muted">
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt=""
            fill
            priority={priority}
            sizes={compact ? "(min-width: 1024px) 25vw, 50vw" : "(min-width: 1280px) 25vw, (min-width: 768px) 33vw, 100vw"}
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="grid size-full place-items-center text-muted-foreground">
            <Building2 className="size-10" aria-hidden="true" />
          </div>
        )}

        <span
          className={cn(
            "absolute left-2 top-2 rounded-full px-2.5 py-0.5 text-[0.7rem] font-bold sm:left-3 sm:top-3 sm:text-xs",
            sponsored
              ? "bg-background text-foreground ring-1 ring-border"
              : dealLabel
              ? "bg-destructive text-destructive-foreground"
              : isFeatured
                ? "bg-primary text-primary-foreground"
                : "bg-black/80 text-white"
          )}
        >
          {sponsored
            ? "Sponsored"
            : (dealLabel ?? (isFeatured ? "Featured" : listingType === "sale" ? "For sale" : rentPeriod === "day" ? "Short-let" : "For rent"))}
        </span>

        {saveAction && (
          <div className={cn("absolute right-2 top-2 z-10 sm:right-3 sm:top-3", compact && "origin-top-right scale-[0.8] sm:scale-100")}>
            {saveAction}
          </div>
        )}
      </div>

      <div className={cn("flex flex-1 flex-col gap-1", compact ? "p-2.5 sm:p-4" : "p-4")}>
        <p className={cn("font-display font-extrabold leading-tight", compact ? "text-[0.95rem] sm:text-lg" : "text-lg")}>
          {formatNaira(price)}
          {rentPeriod && <span className="ml-0.5 text-xs font-semibold text-muted-foreground">{PERIOD_SHORT[rentPeriod]}</span>}
        </p>

        <h3 className={cn("line-clamp-1 font-semibold", compact ? "text-xs sm:text-sm" : "text-sm")}>
          <Link
            href={`/properties/${slug}`}
            className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {title}
          </Link>
        </h3>
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <MapPin className="size-3.5 shrink-0 text-primary-ink" aria-hidden="true" />
          <span className="truncate">{district}, Abuja</span>
        </p>

        <PropertySpecs bedrooms={bedrooms} bathrooms={bathrooms} areaSqm={areaSqm} className={cn(compact && "hidden sm:flex")} />
      </div>
    </article>
  );
}

function PropertySpecs({
  bedrooms,
  bathrooms,
  areaSqm,
  className,
}: Pick<PropertyCardData, "bedrooms" | "bathrooms" | "areaSqm"> & { className?: string }) {
  const specs = [
    bedrooms !== undefined && { icon: BedDouble, label: `${bedrooms} bed` },
    bathrooms !== undefined && { icon: Bath, label: `${bathrooms} bath` },
    areaSqm !== undefined && { icon: Ruler, label: `${areaSqm.toLocaleString()} m²` },
  ].filter(Boolean) as { icon: typeof BedDouble; label: string }[];

  if (specs.length === 0) return null;

  return (
    <ul className={cn("mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-2 text-xs text-muted-foreground", className)}>
      {specs.map(({ icon: Icon, label }) => (
        <li key={label} className="flex items-center gap-1">
          <Icon className="size-3.5" aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  );
}
