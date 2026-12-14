import Link from "next/link";
import {
  ArrowRight,
  BedDouble,
  Building2,
  ChevronRight,
  Gavel,
  House,
  LandPlot,
  Megaphone,
  Store,
  Zap,
} from "lucide-react";
import { HeroSlideshow } from "@/components/brand/hero-slideshow";
import { MediaBackground } from "@/components/brand/media-background";
import { heroPhoto, heroSlides, heroVideo } from "@/config/photos";
import { titleCheckHref } from "@/config/site";
import { pluralize } from "@/shared/format";
import { propertiesHref } from "@/shared/properties/filters";

// Hero: property types (laptops) · photo banner · two side cards (laptops)

const PROPERTY_TYPES = [
  { label: "Apartments & Flats", icon: Building2, href: propertiesHref({ type: "apartment" }) },
  { label: "Duplexes", icon: House, href: propertiesHref({ type: "duplex" }) },
  { label: "Land & Plots", icon: LandPlot, href: propertiesHref({ category: "land" }) },
  { label: "Commercial Spaces", icon: Store, href: propertiesHref({ category: "commercial" }) },
  { label: "Shortlets & Suites", icon: BedDouble, href: propertiesHref({ listing: "rent", period: "day" }) },
  { label: "Legal & AGIS Checks", icon: Gavel, href: "/legal-services" },
];

export function HomeHero({ underTwoMillion }: { underTwoMillion: number | null }) {
  return (
    <section className="mx-auto max-w-content px-4 pt-4 sm:px-6 sm:pt-6">
      <div className="grid gap-4 lg:grid-cols-[240px_1fr_260px] lg:gap-5">
        {/* Property types list (laptops only) */}
        <nav aria-label="Property types" className="panel hidden p-4 lg:block">
          <p className="mb-2 text-[0.7rem] font-bold uppercase tracking-[0.14em] text-muted-foreground">Property types</p>
          <ul>
            {PROPERTY_TYPES.map(({ label, icon: Icon, href }) => (
              <li key={label}>
                <Link
                  href={href}
                  className="group flex items-center gap-2.5 rounded-lg px-2 py-2.5 text-sm font-medium transition-colors hover:bg-muted"
                >
                  <Icon className="size-4 text-primary-ink" aria-hidden="true" />
                  <span className="flex-1">{label}</span>
                  <ChevronRight className="size-4 text-muted-foreground group-hover:text-foreground" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {/* Photo banner */}
        <div className="relative isolate flex min-h-[230px] flex-col justify-end overflow-hidden rounded-2xl bg-black p-5 text-white shadow-card sm:min-h-[300px] sm:p-7">
          {heroVideo ? (
            <MediaBackground photo={heroPhoto} video={heroVideo} tint="bg-black/50" priority />
          ) : (
            <HeroSlideshow slides={heroSlides} tint="bg-black/55" />
          )}
          <div className="flex flex-wrap gap-2">
            <span className="pill">Homes direct from landlords</span>
            <span className="inline-flex items-center rounded-full border border-white/40 bg-black/30 px-3 py-0.5 text-xs font-semibold">
              AGIS title checks
            </span>
          </div>
          <h1 className="mt-3 max-w-lg font-display text-[1.6rem] font-extrabold leading-[1.12] sm:text-4xl">
            Find Abuja Homes Without Stress
          </h1>
          <p className="mt-2 hidden max-w-md text-sm text-white/85 sm:block">
            Homes from Maitama to Kubwa with clear naira prices, and a property lawyer to check the title before you pay.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/properties"
              className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90"
            >
              <span className="sm:hidden">Browse Listings</span>
              <span className="hidden sm:inline">Explore Listings</span>
              <ArrowRight className="hidden size-4 sm:block" aria-hidden="true" />
            </Link>
            <Link
              href={titleCheckHref}
              className="hidden items-center rounded-full border border-white/60 px-4 py-2 text-sm font-bold hover:bg-white/10 sm:inline-flex"
            >
              Verify Title
            </Link>
          </div>
        </div>

        {/* Two side cards (laptops only) */}
        <div className="hidden gap-5 lg:grid lg:grid-rows-2">
          <Link
            href={propertiesHref({ maxPrice: 2_000_000, sort: "price_asc" })}
            className="group flex flex-col justify-between rounded-2xl bg-black p-5 text-white shadow-card"
          >
            <span className="flex items-start justify-between">
              <span className="pill">Budget Homes</span>
              <Zap className="size-5 text-brand-gold" aria-hidden="true" />
            </span>
            <span>
              <span className="block font-display text-xl font-bold">Packages Under ₦2M</span>
              <span className="text-xs text-white/70">
                {underTwoMillion ? `${pluralize(underTwoMillion, "property", "properties")} to choose from` : "Affordable homes and plots"}
              </span>
            </span>
          </Link>
          <Link href="/list-property" className="panel group flex flex-col justify-between p-5">
            <span className="flex items-start justify-between">
              <span className="pill">Owners & Developers</span>
              <Megaphone className="size-5 text-primary-ink" aria-hidden="true" />
            </span>
            <span>
              <span className="block font-display text-xl font-bold">Sell or Rent Faster</span>
              <span className="text-xs text-muted-foreground">Reach buyers and tenants searching across Abuja</span>
            </span>
          </Link>
        </div>
      </div>
    </section>
  );
}
