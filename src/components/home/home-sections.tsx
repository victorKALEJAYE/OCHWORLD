import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BedDouble,
  Building,
  Building2,
  ChevronRight,
  Crown,
  FileText,
  Flame,
  Gavel,
  Gem,
  Handshake,
  Home,
  House,
  KeyRound,
  LandPlot,
  Megaphone,
  Phone,
  ScanSearch,
  ShieldCheck,
  Store,
  Warehouse,
  Zap,
} from "lucide-react";
import { HeroSlideshow } from "@/components/brand/hero-slideshow";
import { MediaBackground } from "@/components/brand/media-background";
import { PackageTabs } from "@/components/home/package-tabs";
import { PropertyGrid } from "@/components/property/property-grid";
import { AutoSlider } from "@/components/ui/auto-slider";
import { districtPhoto, explorePhoto, heroPhoto, heroSlides, heroVideo } from "@/config/photos";
import { siteConfig, titleCheckHref } from "@/config/site";
import { ATTRACTIONS } from "@/content/explore/attractions";
import { DISTRICT_PROFILES } from "@/content/explore/districts";
import type { RatedDistrict } from "@/lib/explore/queries";
import { formatNairaCompact, pluralize } from "@/lib/format";
import { propertiesHref } from "@/lib/properties/filters";
import type { DistrictSummary, PartnerSummary, PropertyCardData } from "@/lib/properties/types";
import { cn } from "@/lib/utils";

/**
 * Homepage sections from the owner's 10 Dec 2026 mockups ("Buy Smart. Invest
 * Safely"): cream page, white rounded cards, black and gold strips, red for
 * hot deals. Data is fetched by the page and passed in.
 *
 * Claims stay true: no "verified", "AGIS checked" or "0% agency fee" badges on
 * listings until OCHWORLD actually checks them; title checks are offered as a
 * service instead. Partner logos only for organizations the team has flagged.
 */

// ---------------------------------------------------------------------------
// Shared frame
// ---------------------------------------------------------------------------

/** Page-width block with the small eyebrow, bold title and a "View all" link. */
export function HomeSection({
  eyebrow,
  title,
  href,
  linkLabel = "View all",
  children,
  className,
}: {
  eyebrow?: string;
  title: string;
  href?: string;
  linkLabel?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("mx-auto mt-8 max-w-content px-4 sm:mt-12 sm:px-6", className)}>
      <div className="mb-3 flex items-end justify-between gap-3 sm:mb-4">
        <div className="min-w-0">
          {eyebrow && <p className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-primary-ink sm:text-xs">{eyebrow}</p>}
          <h2 className="text-lg font-bold sm:text-2xl">{title}</h2>
        </div>
        {href && (
          <Link
            href={href}
            className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-primary-ink hover:underline sm:text-sm"
          >
            {linkLabel} <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Hero: property types (laptops) · photo banner · two side cards (laptops)
// ---------------------------------------------------------------------------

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
              <span className="pill">Fastest Finger</span>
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

// ---------------------------------------------------------------------------
// Browse by categories
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Offer banners
// ---------------------------------------------------------------------------

export function OfferBanners() {
  const ads = [
    {
      href: "/properties?listing=sale&category=residential",
      icon: Home,
      kicker: "Curated homes",
      title: "Find Your Dream Home",
      text: "Houses and flats across Abuja",
      style: "bg-black text-white",
      kickerStyle: "text-brand-gold",
      iconStyle: "bg-white/10 text-brand-gold",
    },
    {
      href: "/list-property",
      icon: Megaphone,
      kicker: "Developer spotlight",
      title: "Ads for Real Estate Developers",
      text: "Put your new estate in front of Abuja buyers",
      style: "bg-primary text-black",
      kickerStyle: "text-black/70",
      iconStyle: "bg-black/10 text-black",
    },
    {
      href: propertiesHref({ owner: "landlord", listing: "rent" }),
      icon: KeyRound,
      kicker: "No agency fee",
      title: "Rent Straight from Landlords",
      text: "Homes listed by their owners",
      style: "bg-card text-foreground border",
      kickerStyle: "text-destructive",
      iconStyle: "bg-primary text-primary-foreground",
    },
  ];
  return (
    <section aria-label="Offers" className="mx-auto mt-5 hidden max-w-content px-4 sm:mt-6 sm:px-6 md:block">
      <ul className="grid grid-cols-3 gap-5">
        {ads.map(({ href, icon: Icon, kicker, title, text, style, kickerStyle, iconStyle }) => (
          <li key={kicker}>
            <Link href={href} className={cn("flex h-full items-center gap-4 rounded-2xl p-5 shadow-card", style)}>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-[0.65rem] font-bold uppercase tracking-[0.14em]", kickerStyle)}>{kicker}</span>
                <span className="mt-1 block font-display text-base font-bold leading-snug">{title}</span>
                <span className="mt-0.5 block text-xs opacity-75">{text}</span>
              </span>
              <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", iconStyle)}>
                <Icon className="size-5" aria-hidden="true" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Fastest Finger: affordable packages with Under ₦2M / ₦5M / ₦10M tabs
// ---------------------------------------------------------------------------

export const PRICE_PACKAGES = [2_000_000, 5_000_000, 10_000_000];

export function FastestFinger({
  packages,
  favouriteIds,
}: {
  packages: { amount: number; items: PropertyCardData[] }[];
  favouriteIds?: ReadonlySet<string>;
}) {
  if (packages.every((p) => p.items.length === 0)) return null;
  return (
    <section aria-label="Fastest Finger packages" className="mx-auto mt-8 max-w-content px-4 sm:mt-12 sm:px-6">
      <PackageTabs
        header={
          <div className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
              <Zap className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold sm:text-lg">
                Fastest Finger <span className="hidden sm:inline">· Affordable Property Packages</span>
              </h2>
              <p className="hidden text-xs text-white/70 sm:block">Budget-friendly homes and plots, lowest price first</p>
            </div>
          </div>
        }
        tabs={packages.map(({ amount, items }) => ({
          label: `Under ${formatNairaCompact(amount)}`,
          panel:
            items.length > 0 ? (
              <>
                <PropertyGrid properties={items} favouriteIds={favouriteIds} layout="home" />
                <Link
                  href={propertiesHref({ maxPrice: amount, sort: "price_asc" })}
                  className="mt-3 inline-flex items-center gap-0.5 text-sm font-semibold text-primary-ink hover:underline"
                >
                  See everything under {formatNairaCompact(amount)} <ChevronRight className="size-4" aria-hidden="true" />
                </Link>
              </>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">No listings in this package yet. Check back soon.</p>
            ),
        }))}
      />
    </section>
  );
}

// ---------------------------------------------------------------------------
// Hot deals: red strip
// ---------------------------------------------------------------------------

export function HotDeals({ deals, favouriteIds }: { deals: PropertyCardData[]; favouriteIds?: ReadonlySet<string> }) {
  if (deals.length === 0) return null;
  return (
    <section className="mx-auto mt-8 max-w-content px-4 sm:mt-12 sm:px-6">
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-destructive px-4 py-3 text-destructive-foreground shadow-card sm:px-5">
        <h2 className="flex items-center gap-2 text-base font-bold sm:text-lg">
          <Flame className="hidden size-5 sm:block" aria-hidden="true" />
          Hot Deals <span className="hidden sm:inline">· Limited-Time Offers</span>
        </h2>
        <Link href="/properties" className="inline-flex items-center gap-0.5 text-xs font-semibold hover:underline sm:text-sm">
          <span className="sm:hidden">Limited offers</span>
          <span className="hidden sm:inline">View all offers</span>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
      <div className="mt-3 sm:mt-4">
        {/* The one moving row on the page (owner, 11 Dec): steps card by card, pauses on hover/touch. */}
        <AutoSlider label="Hot deals" interval={3000}>
          <PropertyGrid properties={deals} favouriteIds={favouriteIds} layout="slider" compact />
        </AutoSlider>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Abuja district ratings
// ---------------------------------------------------------------------------

export function DistrictRatingsStrip({ rated, fallback }: { rated: RatedDistrict[]; fallback: DistrictSummary[] }) {
  const items =
    rated.length > 0
      ? rated.slice(0, 4).map((d) => ({ name: d.name, slug: d.slug, score: d.score as number | null }))
      : fallback.slice(0, 4).map((d) => ({ name: d.name, slug: d.slug, score: null }));
  if (items.length === 0) return null;
  return (
    <HomeSection eyebrow="Liveability index" title="Abuja District Ratings" href="/areas#districts" linkLabel="Full district guide">
      <ul className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
        {items.map((d, i) => (
          <li key={d.slug} className={cn(i >= 2 && "hidden lg:block")}>
            <Link href={`/areas/${d.slug}`} className="panel flex h-full flex-col gap-1.5 p-3 transition-colors hover:border-primary sm:p-4">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-bold sm:text-base">{d.name}</span>
                <ScoreBadge score={d.score} />
              </span>
              <span className="hidden text-xs text-muted-foreground sm:line-clamp-2">{DISTRICT_PROFILES[d.slug]?.summary}</span>
              {DISTRICT_PROFILES[d.slug] && (
                <span className="mt-auto hidden text-xs font-semibold text-primary-ink sm:block">{DISTRICT_PROFILES[d.slug].phase}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </HomeSection>
  );
}

/** "4.9 ★" on a black pill; "Not rated" before the team scores a district. */
export function ScoreBadge({ score, className }: { score: number | null; className?: string }) {
  if (score === null) {
    return <span className={cn("shrink-0 text-[0.7rem] font-semibold text-muted-foreground", className)}>Not rated yet</span>;
  }
  return (
    <span
      aria-label={`${score.toFixed(1)} out of 5`}
      className={cn("shrink-0 rounded-full bg-black px-2.5 py-0.5 text-xs font-bold text-brand-gold", className)}
    >
      {score.toFixed(1)} ★
    </span>
  );
}

// ---------------------------------------------------------------------------
// Legal & property support (tablet and up)
// ---------------------------------------------------------------------------

const SUPPORT = [
  {
    href: titleCheckHref,
    icon: ShieldCheck,
    title: "C of O & AGIS Title Check",
    text: "A property lawyer checks the land registry records, survey and seller's right to sell before you pay.",
    cta: "Verify Title",
    dark: true,
  },
  {
    href: "/legal-services/documentation",
    icon: FileText,
    title: "Tenancy & Deed Drafting",
    text: "Deeds of assignment, tenancy agreements, powers of attorney and contracts of sale, drafted or reviewed.",
    cta: "Consult a Lawyer",
  },
  {
    href: "/legal-services/property-inspection",
    icon: ScanSearch,
    title: "Property Inspection",
    text: "Have the property inspected before you pay a deposit or move in.",
    cta: "How it works",
  },
];

export function LegalSupport() {
  return (
    <HomeSection eyebrow="Legal help" title="Legal & Property Support" href="/legal-services" linkLabel="All legal services" className="hidden md:block">
      <ul className="grid grid-cols-3 gap-5">
        {SUPPORT.map(({ href, icon: Icon, title, text, cta, dark }) => (
          <li key={title}>
            <Link
              href={href}
              className={cn(
                "flex h-full flex-col rounded-2xl p-5 shadow-card transition-colors",
                dark ? "bg-black text-white" : "panel hover:border-primary"
              )}
            >
              <Icon className={cn("size-6", dark ? "text-brand-gold" : "text-primary-ink")} aria-hidden="true" />
              <span className="mt-3 font-display text-lg font-bold">{title}</span>
              <span className={cn("mt-1 flex-1 text-sm", dark ? "text-white/75" : "text-muted-foreground")}>{text}</span>
              <span
                className={cn(
                  "mt-4 inline-flex w-fit rounded-full px-4 py-1.5 text-xs font-bold",
                  dark ? "bg-primary text-primary-foreground" : "border bg-card"
                )}
              >
                {cta}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </HomeSection>
  );
}

// ---------------------------------------------------------------------------
// Explore Abuja: photo card + four busy districts (tablet and up)
// ---------------------------------------------------------------------------

export function ExploreAbuja({ districts }: { districts: DistrictSummary[] }) {
  const popular = [...districts]
    .filter((d) => d.listingCount > 0)
    .sort((a, b) => b.listingCount - a.listingCount)
    .slice(0, 4);
  return (
    <section className="mx-auto mt-12 hidden max-w-content px-4 sm:px-6 md:block">
      <div className="panel grid overflow-hidden md:grid-cols-[1.1fr_1fr]">
        <Link href="/areas" className="group relative isolate flex min-h-[260px] flex-col justify-end p-6 text-white">
          {explorePhoto && (
            <Image src={explorePhoto} alt="" fill sizes="50vw" className="-z-10 object-cover transition-transform duration-700 group-hover:scale-[1.03]" />
          )}
          <span aria-hidden="true" className="absolute inset-0 -z-10 bg-black/55" />
          <span className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-brand-gold">Popular areas</span>
          <span className="font-display text-2xl font-extrabold">Explore Abuja</span>
          <span className="text-sm text-white/80">Districts, the master plan and team location ratings</span>
        </Link>
        <ul className="grid grid-cols-2 gap-3 p-4">
          {popular.map((d) => (
            <li key={d.slug}>
              <Link
                href={`/areas/${d.slug}`}
                className="flex h-full items-center justify-between gap-2 rounded-xl border p-4 transition-colors hover:border-primary"
              >
                <span>
                  <span className="block font-bold">{d.name}</span>
                  <span className="text-xs text-muted-foreground">{pluralize(d.listingCount, "listing")}</span>
                </span>
                <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Landmark features (tablet and up)
// ---------------------------------------------------------------------------

const LANDMARK_NAMES = ["National Mosque", "Aso Rock", "Jabi Lake", "Millennium Park"];

export function Landmarks({ districts }: { districts: DistrictSummary[] }) {
  const counts = new Map(districts.map((d) => [d.slug, d]));
  const landmarks = LANDMARK_NAMES.map((n) => ATTRACTIONS.find((a) => a.name === n)).filter(
    (a): a is (typeof ATTRACTIONS)[number] & { districtSlug: string } => Boolean(a?.districtSlug)
  );
  return (
    <HomeSection title="Landmark Features" href="/areas/attractions" linkLabel="All attractions" className="hidden md:block">
      <ul className="grid grid-cols-4 gap-5">
        {landmarks.map((a) => {
          const photo = districtPhoto(a.districtSlug);
          const district = counts.get(a.districtSlug);
          return (
            <li key={a.name}>
              <Link href={propertiesHref({ district: a.districtSlug })} className="panel group block overflow-hidden">
                <span className="relative block aspect-[16/10] bg-muted">
                  {photo && <Image src={photo} alt="" fill sizes="25vw" className="object-cover transition-transform duration-500 group-hover:scale-[1.04]" />}
                </span>
                <span className="block p-3">
                  <span className="block text-sm font-bold">Near {a.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {district ? `${district.name} · ${pluralize(district.listingCount, "home")}` : a.area}
                  </span>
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
// Premium partners (tablet and up): only organizations the team has flagged
// ---------------------------------------------------------------------------

const PARTNER_ICONS = { agency: Building, developer: Warehouse, landlord: Home } as const;

export function PremiumPartners({ partners }: { partners: PartnerSummary[] }) {
  return (
    <HomeSection title="Premium Partners" href={partners.length > 0 ? "/agents" : undefined} className="hidden md:block">
      {partners.length > 0 ? (
        <ul className="grid grid-cols-3 gap-4 lg:grid-cols-6">
          {partners.map((p) => {
            const Icon = PARTNER_ICONS[p.type] ?? Building;
            return (
              <li key={p.slug}>
                <Link
                  href={`/agents/${p.slug}`}
                  className="panel flex h-24 flex-col items-center justify-center gap-2 px-2 text-center transition-colors hover:border-primary"
                >
                  {p.logoUrl ? (
                    <Image src={p.logoUrl} alt={p.name} width={140} height={48} className="max-h-12 w-auto object-contain" />
                  ) : (
                    <>
                      <Icon className="size-6 text-primary-ink" aria-hidden="true" />
                      <span className="line-clamp-1 text-xs font-semibold">{p.name}</span>
                    </>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="space-y-4">
          {/* Placeholder tiles until real partners sign up (owner, 11 Dec): never show company names that aren't partners. */}
          <ul className="grid grid-cols-3 gap-4 lg:grid-cols-6">
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="panel flex h-24 flex-col items-center justify-center gap-2 border-dashed px-2 text-center text-muted-foreground">
                <Building className="size-6" aria-hidden="true" />
                <span className="text-xs font-semibold">Your company here</span>
              </li>
            ))}
          </ul>
        <div className="panel flex items-center justify-between gap-4 border-dashed border-primary/60 p-5">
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
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-black px-4 py-2.5 text-sm font-semibold text-white hover:bg-black/85"
          >
            <Handshake className="size-4" aria-hidden="true" /> Talk to us
          </a>
        </div>
        </div>
      )}
    </HomeSection>
  );
}

// ---------------------------------------------------------------------------
// List a property / verify a title
// ---------------------------------------------------------------------------

export function ListPropertyCta() {
  return (
    <section className="mx-auto mt-8 max-w-content px-4 sm:mt-12 sm:px-6">
      <div className="flex flex-col gap-4 rounded-2xl bg-black p-5 text-white shadow-card sm:p-8 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-brand-gold sm:text-xs">
            <span className="md:hidden">OCHWORLD legal & listings</span>
            <span className="hidden md:inline">For landlords & estate developers</span>
          </p>
          <h2 className="mt-1 text-lg font-bold sm:text-2xl">
            <span className="md:hidden">List a Property or Verify a Title</span>
            <span className="hidden md:inline">Ready to List a Property with OCHWORLD?</span>
          </h2>
          <p className="mt-1 hidden max-w-lg text-sm text-white/75 md:block">
            Publish your apartment, duplex or land and connect directly with buyers and tenants. Or call{" "}
            <a href={`tel:${siteConfig.phone}`} className="font-semibold text-brand-gold hover:underline">
              {siteConfig.phoneDisplay}
            </a>
            .
          </p>
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-2 md:flex">
          <Link
            href="/list-property"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground hover:bg-primary/90"
          >
            <Home className="hidden size-4 md:block" aria-hidden="true" />
            <span className="md:hidden">List Property</span>
            <span className="hidden md:inline">List a Property Now</span>
          </Link>
          <Link
            href={titleCheckHref}
            className="inline-flex items-center justify-center rounded-full border border-white/40 px-5 py-2.5 text-sm font-bold hover:bg-white/10"
          >
            Legal Check
          </Link>
        </div>
      </div>
      <a href={`tel:${siteConfig.phone}`} className="mt-3 flex items-center justify-center gap-1.5 text-sm text-muted-foreground md:hidden">
        <Phone className="size-4" aria-hidden="true" /> Call or WhatsApp {siteConfig.phoneDisplay}
      </a>
    </section>
  );
}
