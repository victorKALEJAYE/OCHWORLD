import Link from "next/link";
import { BedDouble, Building2, Gavel, Gem, Home, House, LandPlot, Store } from "lucide-react";
import { propertiesHref } from "@/shared/properties/filters";
import { cn } from "@/shared/utils";
import { HomeSection } from "@/components/home/section-frame";

// Browse by categories

const CATEGORIES = [
  { label: "Apartments", short: "Flats", icon: Building2, href: propertiesHref({ type: "apartment" }) },
  { label: "Duplexes", short: "Duplexes", icon: House, href: propertiesHref({ type: "duplex" }) },
  { label: "Land & Plots", short: "Land", icon: LandPlot, href: propertiesHref({ category: "land" }) },
  { label: "Shortlets", short: "Shortlets", icon: BedDouble, href: propertiesHref({ listing: "rent", period: "day" }) },
  { label: "Commercial", icon: Store, href: propertiesHref({ category: "commercial" }) },
  { label: "Bungalows", icon: Home, href: propertiesHref({ type: "bungalow" }) },
  { label: "Luxury Homes", icon: Gem, href: propertiesHref({ listing: "sale", minPrice: 300_000_000, sort: "price_desc" }) },
  { label: "Legal Checks", icon: Gavel, href: "/legal-services" },
];

/**
 * Category tiles. Phones: the first four, straight under the hero (mobile
 * mockup). Laptops: all eight, lower down (desktop mockup).
 */
export function BrowseCategories({ placement }: { placement: "phone" | "laptop" }) {
  const phone = placement === "phone";
  const items = phone ? CATEGORIES.slice(0, 4) : CATEGORIES;
  return (
    <HomeSection
      eyebrow={phone ? undefined : "Quick discovery"}
      title="Browse by Categories"
      href="/properties"
      linkLabel={phone ? "See all" : "All categories"}
      className={phone ? "mt-6 lg:hidden" : "hidden lg:block"}
    >
      <ul className={cn("grid gap-2.5 sm:gap-4", phone ? "grid-cols-4" : "grid-cols-8")}>
        {items.map(({ label, short, icon: Icon, href }) => (
          <li key={label}>
            <Link
              href={href}
              className="panel flex h-full flex-col items-center gap-2 px-1 py-3 text-center transition-colors hover:border-primary sm:py-4"
            >
              <span
                className={cn(
                  "grid size-10 place-items-center rounded-xl sm:size-11",
                  phone ? "bg-muted text-primary-ink" : "bg-black text-brand-gold"
                )}
              >
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span className="text-xs font-semibold leading-tight">{phone ? (short ?? label) : label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </HomeSection>
  );
}
