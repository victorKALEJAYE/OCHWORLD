import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BedDouble,
  Building,
  ChevronRight,
  Crown,
  Flame,
  Gem,
  Handshake,
  Home,
  KeyRound,
  LandPlot,
  Landmark,
  MapPin,
  Megaphone,
  Phone,
  Scale,
  Star,
} from "lucide-react";
import { MediaBackground } from "@/components/brand/media-background";
import { LegalIcon } from "@/components/legal/legal-icon";
import { PropertyGrid } from "@/components/property/property-grid";
import { HeroSearch } from "@/components/search/hero-search";
import { districtPhoto, heroPhoto, heroVideo } from "@/config/photos";
import { siteConfig } from "@/config/site";
import { ATTRACTIONS } from "@/content/explore/attractions";
import type { RatedDistrict } from "@/lib/explore/queries";
import { formatNairaCompact, pluralize } from "@/lib/format";
import type { LegalServiceSummary } from "@/lib/legal/queries";
import { propertiesHref } from "@/lib/properties/filters";
import type { DistrictSummary, PartnerSummary, PropertyCardData } from "@/lib/properties/types";
import { cn } from "@/lib/utils";

/**
 * Homepage sections, in the order the owner set on 29 Nov 2026. The page is a
 * light grey canvas with each section on its own white card (the Jumia
 * pattern); gold marks the brand and the deals, black the strong banners.
 * Data is fetched by the page and passed in, so these stay simple to preview.
 */

// ---------------------------------------------------------------------------
// Shared section frame
// ---------------------------------------------------------------------------

export function HomeSection({
  title,
  href,
  linkLabel = "See all",
  description,
  children,
  className,
}: {
  title: string;
  href?: string;
  linkLabel?: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("mx-auto mt-4 max-w-content px-4 sm:mt-6 sm:px-6", className)}>
      <div className="rounded-xl bg-card p-4 shadow-card sm:p-6">
        <SectionHeader title={title} href={href} linkLabel={linkLabel} description={description} />
        {children}
      </div>
    </section>
  );
}

export function SectionHeader({
  title,
  description,
  href,
  linkLabel = "See all",
}: {
  title: string;
  description?: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-4 sm:mb-5">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2.5 text-lg font-bold sm:text-2xl">
          <span aria-hidden="true" className="h-5 w-1 shrink-0 rounded-full bg-primary sm:h-6" />
          {title}
        </h2>
        {description && <p className="mt-1 pl-3.5 text-sm text-muted-foreground">{description}</p>}
      </div>
      {href && (
        <Link
          href={href}
          className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 text-sm font-semibold text-foreground hover:underline"
        >
          {linkLabel}
          <ChevronRight className="size-4 text-primary" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Hero: compact banner card, as in the owner's mockup
// ---------------------------------------------------------------------------

export function HomeHero({ districts }: { districts: DistrictSummary[] }) {
  return (
    <section className="mx-auto max-w-content px-4 pt-4 sm:px-6 sm:pt-6">
      <div className="relative isolate overflow-hidden rounded-xl bg-black text-white">
        <MediaBackground photo={heroPhoto} video={heroVideo} tint="bg-black/55" priority />
        <div className="px-5 py-6 sm:px-10 sm:py-12">
          <h1 className="font-display text-[1.9rem] font-extrabold leading-[1.1] tracking-tight sm:text-5xl">
            Buy. Rent. Invest.
            <span className="block text-brand-gold">In Abuja.</span>
          </h1>
          <p className="mt-2 max-w-md text-sm text-white/85 sm:mt-3 sm:text-base">
            Homes, apartments, offices and land across the Federal Capital Territory.
          </p>
          <HeroSearch districts={districts} className="mt-4 sm:mt-6" />
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 2. Ad banners
// ---------------------------------------------------------------------------

export function AdBanners() {
  const ads = [
    {
      href: "/properties?listing=sale&category=residential",
      icon: Home,
      kicker: "Find your dream home",
      title: "Houses and flats across Abuja",
      cta: "Start browsing",
      style: "bg-black text-white",
      kickerStyle: "text-brand-gold",
      ctaStyle: "bg-primary text-primary-foreground",
    },
    {
      href: propertiesHref({ owner: "landlord", listing: "rent" }),
      icon: KeyRound,
      kicker: "No agency fee",
      title: "Rent straight from landlords",
      cta: "See landlord homes",
      style: "bg-primary text-black",
      kickerStyle: "text-black/70",
      ctaStyle: "bg-black text-white",
    },
    {
      href: "/list-property",
      icon: Megaphone,
      kicker: "For real estate developers",
      title: "Put your estate in front of buyers",
      cta: "Advertise with us",
      style: "bg-card text-foreground border-2 border-primary",
      kickerStyle: "text-muted-foreground",
      ctaStyle: "bg-primary text-primary-foreground",
    },
  ];
  return (
    <section aria-label="Offers" className="mx-auto mt-4 max-w-content px-4 sm:mt-6 sm:px-6">
      <ul className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-4 sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
        {ads.map(({ href, icon: Icon, kicker, title, cta, style, kickerStyle, ctaStyle }) => (
          <li key={kicker} className="w-[85%] shrink-0 snap-start sm:w-auto">
            <Link
              href={href}
              className={cn("relative flex h-full min-h-36 flex-col overflow-hidden rounded-xl p-5 shadow-card", style)}
            >
              <Icon aria-hidden="true" className="absolute -bottom-4 -right-3 size-28 opacity-15" />
              <span className={cn("text-xs font-semibold uppercase tracking-[0.14em]", kickerStyle)}>{kicker}</span>
              <span className="mt-1.5 max-w-[15rem] font-display text-xl font-bold leading-snug">{title}</span>
              <span className={cn("mt-auto inline-flex w-fit items-center gap-1 rounded-full px-3.5 py-1.5 text-sm font-semibold", ctaStyle, "mt-4")}>
                {cta} <ArrowRight className="size-4" aria-hidden="true" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 3. Affordable property packages
// ---------------------------------------------------------------------------

export const PRICE_PACKAGES = [2_000_000, 5_000_000, 10_000_000];
const PACKAGE_NAMES: Record<number, string> = { 2: "Two million", 5: "Five million", 10: "Ten million" };

export function PricePackages({ counts }: { counts: Record<number, number | null> }) {
  return (
    <HomeSection
      title="Affordable property packages"
      description="Rent or buy within your budget"
      href={propertiesHref({ sort: "price_asc" })}
    >
      <ul className="grid grid-cols-3 gap-2.5 sm:gap-4">
        {PRICE_PACKAGES.map((amount) => {
          const count = counts[amount];
          const millions = amount / 1_000_000;
          return (
            <li key={amount}>
              <Link
                href={propertiesHref({ maxPrice: amount, sort: "price_asc" })}
                className="flex h-full flex-col rounded-lg border border-primary/30 bg-primary/10 p-3 transition-colors hover:border-primary sm:p-5"
              >
                <span className="text-[0.7rem] font-semibold uppercase tracking-wide text-muted-foreground sm:text-xs">Under</span>
                <span className="font-display text-2xl font-extrabold leading-tight sm:text-4xl">{formatNairaCompact(amount)}</span>
                <span className="mt-1 text-xs font-semibold sm:text-sm">{PACKAGE_NAMES[millions] ?? `₦${millions}M`} package</span>
                {count !== null && count !== undefined && (
                  <span className="mt-2 text-xs text-muted-foreground">{pluralize(count, "property", "properties")}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </HomeSection>
  );
}

// ---------------------------------------------------------------------------
// 4. Browse by categories: small square boxes
// ---------------------------------------------------------------------------

const categories = [
  { icon: Home, label: "Buy", href: propertiesHref({ listing: "sale" }) },
  { icon: KeyRound, label: "Rent", href: propertiesHref({ listing: "rent" }) },
  { icon: LandPlot, label: "Land", href: propertiesHref({ category: "land" }) },
  { icon: BedDouble, label: "Short-let", href: propertiesHref({ listing: "rent", period: "day" }) },
  { icon: Building, label: "Commercial", href: propertiesHref({ category: "commercial" }) },
  { icon: Gem, label: "Luxury", href: propertiesHref({ listing: "sale", minPrice: 300_000_000, sort: "price_desc" }) },
];

export function BrowseCategories() {
  return (
    <HomeSection title="Browse by categories">
      <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-6 sm:gap-4">
        {categories.map(({ icon: Icon, label, href }) => (
          <li key={label}>
            <Link
              href={href}
              className="flex aspect-square flex-col items-center justify-center gap-2 rounded-lg bg-primary/10 p-2 text-center transition-colors hover:bg-primary/20 sm:aspect-auto sm:py-5"
            >
              <span className="grid size-11 place-items-center rounded-full bg-card shadow-card">
                <Icon className="size-5 text-primary" aria-hidden="true" />
              </span>
              <span className="text-sm font-semibold">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </HomeSection>
  );
}

// ---------------------------------------------------------------------------
// 5. Hot deals: Jumia "flash sales" style gold header strip
// ---------------------------------------------------------------------------

export function HotDeals({ deals, favouriteIds }: { deals: PropertyCardData[]; favouriteIds?: ReadonlySet<string> }) {
  if (deals.length === 0) return null;
  return (
    <section className="mx-auto mt-4 max-w-content px-4 sm:mt-6 sm:px-6">
      <div className="overflow-hidden rounded-xl bg-card shadow-card">
        <div className="flex items-center justify-between gap-4 bg-primary px-4 py-3 text-black sm:px-6">
          <h2 className="flex items-center gap-2 text-lg font-bold sm:text-2xl">
            <Flame className="size-5 sm:size-6" aria-hidden="true" />
            Hot deals
          </h2>
          <Link href="/properties" className="inline-flex items-center gap-0.5 text-sm font-semibold hover:underline">
            See all <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <div className="p-4 sm:p-6">
          <p className="mb-4 text-sm text-muted-foreground">Offers checked by the OCHWORLD team, to rent or buy.</p>
          <PropertyGrid properties={deals} favouriteIds={favouriteIds} layout="row" />
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 6. District ratings: 3 or 4 locations
// ---------------------------------------------------------------------------

export function DistrictRatingsStrip({ rated, fallback }: { rated: RatedDistrict[]; fallback: DistrictSummary[] }) {
  const items =
    rated.length > 0
      ? rated.map((d) => ({ name: d.name, slug: d.slug, score: d.score as number | null }))
      : fallback.slice(0, 4).map((d) => ({ name: d.name, slug: d.slug, score: null }));
  if (items.length === 0) return null;
  return (
    <HomeSection title="District ratings" description="Rated by the OCHWORLD team" href="/areas#districts">
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-4">
        {items.map((d) => (
          <li key={d.slug}>
            <Link
              href={`/areas/${d.slug}`}
              className="flex h-full flex-col items-center rounded-lg border p-4 text-center transition-colors hover:border-primary"
            >
              <span className="grid size-10 place-items-center rounded-full bg-primary/10">
                <Landmark className="size-5 text-primary" aria-hidden="true" />
              </span>
              <span className="mt-2 font-semibold">{d.name}</span>
              {d.score !== null ? (
                <span className="mt-0.5 inline-flex items-center gap-1 text-sm font-semibold" aria-label={`Rated ${d.score} out of 5`}>
                  {d.score.toFixed(1)}
                  <Star className="size-4 fill-primary text-primary" aria-hidden="true" />
                </span>
              ) : (
                <span className="mt-0.5 text-xs text-muted-foreground">Rating coming soon</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </HomeSection>
  );
}

// ---------------------------------------------------------------------------
// 7. Legal & property support
// ---------------------------------------------------------------------------

export function PropertySupport({ services }: { services: LegalServiceSummary[] }) {
  const property = services.filter((s) => s.kind === "property");
  const tiles = [
    {
      key: "legal",
      href: "/legal-services",
      title: "Legal services",
      text: "Title checks, documents, tenancy and land matters with a property lawyer",
      icon: <Scale className="size-5" aria-hidden="true" />,
    },
    ...property.map((s) => ({
      key: s.slug,
      href: `/legal-services/${s.slug}`,
      title: s.title,
      text: s.summary,
      icon: <LegalIcon name={s.icon} className="size-5" />,
    })),
  ];
  return (
    <HomeSection title="Legal & property support" href="/legal-services">
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-4">
        {tiles.map((t) => (
          <li key={t.key}>
            <Link
              href={t.href}
              className="flex h-full flex-col gap-3 rounded-lg border p-4 transition-colors hover:border-primary"
            >
              <span className="grid size-10 place-items-center rounded-lg bg-primary text-primary-foreground">{t.icon}</span>
              <span>
                <span className="block text-sm font-semibold sm:text-base">{t.title}</span>
                <span className="mt-1 line-clamp-2 hidden text-sm text-muted-foreground sm:block">{t.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </HomeSection>
  );
}

// ---------------------------------------------------------------------------
// 8. Popular areas, linking into Explore Abuja
// ---------------------------------------------------------------------------

export function PopularDistricts({ districts }: { districts: DistrictSummary[] }) {
  const popular = [...districts]
    .filter((d) => d.listingCount > 0)
    .sort((a, b) => b.listingCount - a.listingCount)
    .slice(0, 8);
  if (popular.length === 0) return null;

  return (
    <HomeSection title="Popular areas" href="/areas" linkLabel="Explore Abuja">
      <ul className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        {popular.map((d) => {
          const photo = districtPhoto(d.slug);
          return (
            <li key={d.slug}>
              <Link
                href={propertiesHref({ district: d.slug })}
                className="group relative block aspect-[4/3] overflow-hidden rounded-lg bg-muted"
              >
                {photo ? (
                  <Image
                    src={photo}
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 25vw, 50vw"
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                  />
                ) : (
                  <MapPin className="absolute left-1/2 top-[38%] size-6 -translate-x-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                )}
                <span className="absolute inset-x-0 bottom-0 bg-black/60 px-3 py-2 text-white">
                  <span className="block font-semibold leading-tight">{d.name}</span>
                  <span className="block text-xs text-white/80">{pluralize(d.listingCount, "listing")}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </HomeSection>
  );
}

// ---------------------------------------------------------------------------
// 9. Landmark features: properties near Abuja's landmarks
// ---------------------------------------------------------------------------

const LANDMARK_NAMES = ["National Mosque", "Jabi Lake", "Aso Rock", "Millennium Park"];

export function Landmarks() {
  const landmarks = LANDMARK_NAMES.map((n) => ATTRACTIONS.find((a) => a.name === n)).filter(
    (a): a is (typeof ATTRACTIONS)[number] & { districtSlug: string } => Boolean(a?.districtSlug)
  );
  return (
    <HomeSection title="Properties near landmarks" href="/areas/attractions" linkLabel="All landmarks">
      <ul className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-4 sm:gap-4 sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
        {landmarks.map((a) => {
          const photo = districtPhoto(a.districtSlug);
          return (
            <li key={a.name} className="w-[70%] shrink-0 snap-start sm:w-auto">
              <Link
                href={propertiesHref({ district: a.districtSlug })}
                className="group relative flex aspect-[4/3] flex-col justify-end overflow-hidden rounded-lg bg-black p-3 text-white"
              >
                {photo && (
                  <Image src={photo} alt="" fill sizes="(min-width: 640px) 25vw, 70vw" className="object-cover opacity-80 transition-transform duration-500 group-hover:scale-[1.04]" />
                )}
                <span aria-hidden="true" className="absolute inset-0 bg-black/45" />
                <span className="relative text-xs text-white/80">Properties near</span>
                <span className="relative font-display text-lg font-bold leading-tight">{a.name}</span>
                <span className="relative mt-2 inline-flex w-fit items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground">
                  Explore <ArrowRight className="size-3.5" aria-hidden="true" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </HomeSection>
  );
}

// ---------------------------------------------------------------------------
// 10. Premium partners
// ---------------------------------------------------------------------------

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

export function PremiumPartners({ partners }: { partners: PartnerSummary[] }) {
  return (
    <HomeSection title="Premium partners" href={partners.length > 0 ? "/agents" : undefined}>
      {partners.length > 0 ? (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-4">
          {partners.map((p) => (
            <li key={p.slug}>
              <Link
                href={propertiesHref({ agency: p.slug })}
                className="flex h-20 items-center justify-center gap-3 rounded-lg border px-3 transition-colors hover:border-primary"
              >
                {p.logoUrl ? (
                  <Image src={p.logoUrl} alt={p.name} width={140} height={48} className="max-h-12 w-auto object-contain" />
                ) : (
                  <>
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-black text-sm font-bold text-brand-gold">
                      {initials(p.name)}
                    </span>
                    <span className="line-clamp-2 text-sm font-semibold">{p.name}</span>
                  </>
                )}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-start gap-4 rounded-lg border border-dashed border-primary/60 bg-primary/5 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
              <Crown className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="font-semibold">Become a premium partner</p>
              <p className="text-sm text-muted-foreground">
                Developers, agencies and property businesses: get your brand in front of buyers across Abuja.
              </p>
            </div>
          </div>
          <a
            href={`https://wa.me/${siteConfig.whatsapp}?text=${encodeURIComponent("Hello OCHWORLD, I'd like to become a premium partner.")}`}
            className="inline-flex shrink-0 items-center gap-2 rounded-md bg-black px-4 py-2.5 text-sm font-semibold text-white hover:bg-black/85"
          >
            <Handshake className="size-4" aria-hidden="true" /> Talk to us
          </a>
        </div>
      )}
    </HomeSection>
  );
}

// ---------------------------------------------------------------------------
// 11. List a property
// ---------------------------------------------------------------------------

export function ListPropertyCta() {
  return (
    <section className="mx-auto mt-4 max-w-content px-4 sm:mt-6 sm:px-6">
      <div className="flex flex-col items-start justify-between gap-5 rounded-xl bg-black p-6 text-white sm:flex-row sm:items-center sm:p-10">
        <div className="flex items-start gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-full border border-primary/60">
            <Home className="size-6 text-brand-gold" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-xl font-bold sm:text-2xl">Have a property to sell or rent?</h2>
            <p className="mt-1 max-w-lg text-sm text-white/75 sm:text-base">
              List it on OCHWORLD and reach buyers and tenants searching in Abuja every day.
            </p>
            <a href={`tel:${siteConfig.phone}`} className="mt-2 inline-flex items-center gap-1.5 text-sm text-white/75 hover:text-white">
              <Phone className="size-4" aria-hidden="true" /> Or call {siteConfig.phoneDisplay}
            </a>
          </div>
        </div>
        <Link
          href="/list-property"
          className="inline-flex shrink-0 items-center gap-2 rounded-md bg-primary px-5 py-3 font-semibold text-primary-foreground hover:bg-primary/90"
        >
          List your property <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
