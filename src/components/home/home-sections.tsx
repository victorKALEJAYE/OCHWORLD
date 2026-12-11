import { Children } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BedDouble,
  ChevronRight,
  Crown,
  Flame,
  Gem,
  Handshake,
  Home,
  KeyRound,
  MapPin,
  Megaphone,
  Phone,
  Scale,
  Star,
} from "lucide-react";
import { HeroSlideshow } from "@/components/brand/hero-slideshow";
import { MediaBackground } from "@/components/brand/media-background";
import { LegalIcon } from "@/components/legal/legal-icon";
import { PropertyGrid } from "@/components/property/property-grid";
import { AutoSlider } from "@/components/ui/auto-slider";
import { repeatForSlider } from "@/lib/slider";
import { HeroSearch } from "@/components/search/hero-search";
import { districtPhoto, heroPhoto, heroSlides, heroVideo } from "@/config/photos";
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
  paired = false,
  header = "plain",
}: {
  title: string;
  href?: string;
  linkLabel?: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
  /** Inside a <HomePair>: no outer page margins of its own. */
  paired?: boolean;
  /** "strip": title on a black bar across the top of the card (like Jumia's coloured section bars). */
  header?: "plain" | "strip";
}) {
  const card =
    header === "strip" ? (
      <div className={cn("h-full overflow-hidden rounded-xl bg-card shadow-card", paired && className)}>
        <div className="flex items-center justify-between gap-3 bg-black px-3 py-2.5 text-white sm:px-5 sm:py-3">
          <h2 className="flex items-center gap-2 text-base font-bold sm:text-xl">
            <span aria-hidden="true" className="h-4 w-1 shrink-0 rounded-full bg-primary sm:h-5" />
            {title}
          </h2>
          {href && (
            <Link href={href} className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand-gold hover:underline sm:text-sm">
              {linkLabel} <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          )}
        </div>
        <div className="p-3 sm:p-5">{children}</div>
      </div>
    ) : (
      <div className={cn("h-full rounded-xl bg-card p-3 shadow-card sm:p-5", paired && className)}>
        <SectionHeader title={title} href={href} linkLabel={linkLabel} description={description} />
        {children}
      </div>
    );
  if (paired) return <section className="min-w-0">{card}</section>;
  return <section className={cn("mx-auto mt-3 max-w-content px-3 sm:mt-5 sm:px-6", className)}>{card}</section>;
}

/** Two sections side by side from tablet width up (stacked on phones), as in the mockup. */
export function HomePair({ children }: { children: React.ReactNode }) {
  const pair = Children.toArray(children).length > 1;
  return (
    <div className={cn("mx-auto mt-3 grid max-w-content gap-3 px-3 sm:mt-5 sm:gap-5 sm:px-6", pair && "md:grid-cols-2")}>
      {children}
    </div>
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
    <div className="mb-3 flex items-start justify-between gap-3 sm:mb-4">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-base font-bold sm:text-xl">
          <span aria-hidden="true" className="h-4 w-1 shrink-0 rounded-full bg-primary sm:h-5" />
          {title}
        </h2>
        {description && <p className="mt-0.5 pl-3 text-xs text-muted-foreground sm:text-sm">{description}</p>}
      </div>
      {href && (
        <Link
          href={href}
          className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-foreground hover:underline sm:text-sm"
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
    <section className="mx-auto max-w-content px-3 pt-3 sm:px-6 sm:pt-5">
      <div className="relative isolate overflow-hidden rounded-xl bg-black text-white">
        {/* The owner's own video wins if set; otherwise the Mosque / National Church slideshow. */}
        {heroVideo ? (
          <MediaBackground photo={heroPhoto} video={heroVideo} tint="bg-black/55" priority />
        ) : (
          <HeroSlideshow slides={heroSlides} tint="bg-black/45" />
        )}
        <div className="px-4 py-5 sm:px-8 sm:py-7">
          <h1 className="font-display text-[1.75rem] font-extrabold leading-[1.1] tracking-tight sm:text-4xl">
            Buy. Rent. Invest.
            <span className="block text-brand-gold">In Abuja.</span>
          </h1>
          <p className="mt-1.5 max-w-md text-[0.8rem] leading-snug text-white/85 sm:mt-2 sm:text-sm">
            Homes, apartments, offices and land across the Federal Capital Territory.
          </p>
          <HeroSearch districts={districts} className="mt-3 sm:mt-4" />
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
      style: "bg-muted text-foreground border border-primary/60",
      kickerStyle: "text-primary-ink",
      ctaStyle: "bg-black text-white",
    },
    {
      href: "/list-property",
      icon: Megaphone,
      kicker: "For real estate developers",
      title: "Put your estate in front of buyers",
      cta: "Advertise with us",
      style: "bg-card text-foreground border",
      kickerStyle: "text-muted-foreground",
      ctaStyle: "bg-black text-white",
    },
  ];
  return (
    <section aria-label="Offers" className="mx-auto mt-3 max-w-content px-3 sm:mt-5 sm:px-6">
      <ul className="-mx-3 flex snap-x snap-mandatory scroll-px-3 gap-2.5 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-5 sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
        {ads.map(({ href, icon: Icon, kicker, title, cta, style, kickerStyle, ctaStyle }) => (
          <li key={kicker} className="w-[78%] shrink-0 snap-start sm:w-auto">
            <Link
              href={href}
              className={cn("relative flex h-full min-h-28 flex-col overflow-hidden rounded-xl p-4 shadow-card sm:min-h-36 sm:p-5", style)}
            >
              <Icon aria-hidden="true" className="absolute -bottom-3 -right-2 size-20 opacity-15 sm:size-28" />
              <span className={cn("text-[0.65rem] font-semibold uppercase tracking-[0.14em] sm:text-xs", kickerStyle)}>{kicker}</span>
              <span className="mt-1 max-w-[14rem] font-display text-base font-bold leading-snug sm:text-xl">{title}</span>
              <span className={cn("mt-3 inline-flex w-fit items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold sm:px-3.5 sm:py-1.5 sm:text-sm", ctaStyle)}>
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
    <section aria-labelledby="packages-heading" className="mx-auto mt-3 max-w-content px-3 sm:mt-5 sm:px-6">
      <div className="rounded-xl bg-black p-3 text-white shadow-card sm:p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10 text-brand-gold sm:size-12">
            <Home className="size-5 sm:size-6" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="packages-heading" className="text-base font-bold sm:text-xl">
              Affordable property deals
            </h2>
            <p className="text-xs text-white/70 sm:text-sm">Own or rent a home from as low as ₦2 million.</p>
          </div>
        </div>
        <ul className="mt-3 grid grid-cols-3 gap-2 sm:mt-4 sm:gap-4">
          {PRICE_PACKAGES.map((amount) => {
            const count = counts[amount];
            const millions = amount / 1_000_000;
            return (
              <li key={amount}>
                <Link
                  href={propertiesHref({ maxPrice: amount, sort: "price_asc" })}
                  className="flex h-full flex-col rounded-lg bg-card p-2.5 text-center text-foreground shadow-card transition-colors hover:ring-2 hover:ring-primary sm:p-4"
                >
                  <span className="text-[0.65rem] font-semibold uppercase tracking-wide text-muted-foreground">Under</span>
                  <span className="font-display text-lg font-extrabold leading-tight sm:text-3xl">{formatNairaCompact(amount)}</span>
                  <span className="text-[0.7rem] font-semibold leading-tight sm:text-sm">{PACKAGE_NAMES[millions] ?? `₦${millions}M`} package</span>
                  {count !== null && count !== undefined && (
                    <span className="mt-1 text-[0.65rem] text-muted-foreground sm:text-xs">{pluralize(count, "property", "properties")}</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 4. Browse by categories: small square boxes
// ---------------------------------------------------------------------------

const categories = [
  { icon: Home, label: "Buy", href: propertiesHref({ listing: "sale" }) },
  { icon: KeyRound, label: "Rent", href: propertiesHref({ listing: "rent" }) },
  { icon: BedDouble, label: "Short-let", href: propertiesHref({ listing: "rent", period: "day" }) },
  { icon: Gem, label: "Luxury", href: propertiesHref({ listing: "sale", minPrice: 300_000_000, sort: "price_desc" }) },
];

/**
 * A strip of round category buttons straight under the hero (owner's mockup):
 * no heading, thin dividers between items.
 */
export function BrowseCategories() {
  return (
    <nav aria-label="Browse by category" className="mx-auto mt-3 max-w-content px-3 sm:mt-4 sm:px-6">
      <ul className="grid grid-cols-4 divide-x rounded-xl bg-card py-2.5 shadow-card sm:py-3">
        {categories.map(({ icon: Icon, label, href }) => (
          <li key={label}>
            <Link href={href} className="group flex flex-col items-center gap-1.5 px-1 text-center">
              <span className="grid size-11 place-items-center rounded-full bg-black text-primary shadow-card transition-transform group-hover:scale-105 sm:size-12">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span className="text-xs font-semibold sm:text-sm">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// ---------------------------------------------------------------------------
// 5. Hot deals: red header strip (owner's 10 Dec colour use)
// ---------------------------------------------------------------------------

export function HotDeals({ deals, favouriteIds }: { deals: PropertyCardData[]; favouriteIds?: ReadonlySet<string> }) {
  if (deals.length === 0) return null;
  return (
    <section className="mx-auto mt-3 max-w-content px-3 sm:mt-5 sm:px-6">
      <div className="overflow-hidden rounded-xl bg-card shadow-card">
        <div className="flex items-center justify-between gap-3 bg-destructive px-3 py-2.5 text-destructive-foreground sm:px-5 sm:py-3">
          <h2 className="flex items-center gap-2 text-base font-bold sm:text-xl">
            <Flame className="size-5" aria-hidden="true" />
            Hot deals
          </h2>
          <Link href="/properties" className="inline-flex items-center gap-0.5 text-xs font-semibold hover:underline sm:text-sm">
            See all <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <div className="p-3 sm:p-5">
          <AutoSlider label="Hot deals" speed={36}>
            <PropertyGrid properties={deals} favouriteIds={favouriteIds} layout="slider" compact />
          </AutoSlider>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 6. District ratings: 3 or 4 locations
// ---------------------------------------------------------------------------

/**
 * A small ranked list (owner's mockup): #1 to #4 with a score bar. Scores are
 * the team's average out of 5. Before anything is rated it lists the busiest
 * districts as "Not rated yet".
 */
export function DistrictRatingsStrip({ rated, fallback }: { rated: RatedDistrict[]; fallback: DistrictSummary[] }) {
  const items =
    rated.length > 0
      ? rated.slice(0, 4).map((d) => ({ name: d.name, slug: d.slug, score: d.score as number | null }))
      : fallback.slice(0, 4).map((d) => ({ name: d.name, slug: d.slug, score: null }));
  if (items.length === 0) return null;
  return (
    <HomeSection paired title="District ratings" description="Top areas, rated by the OCHWORLD team" href="/areas#districts">
      <ol className="space-y-1.5">
        {items.map((d, i) => {
          const top = i === 0 && d.score !== null;
          return (
            <li key={d.slug}>
              <Link
                href={`/areas/${d.slug}`}
                className={cn(
                  "flex items-center gap-3 rounded-lg border px-3 py-2 transition-colors",
                  top ? "border-black bg-black text-white" : "hover:border-primary"
                )}
              >
                <span className={cn("w-6 shrink-0 text-xs font-bold", top ? "text-white/70" : "text-muted-foreground")}>
                  #{i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{d.name}</span>
                  <span className={cn("mt-1 block h-1.5 overflow-hidden rounded-full", top ? "bg-white/20" : "bg-muted")}>
                    {d.score !== null && (
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${(d.score / 5) * 100}%` }} />
                    )}
                  </span>
                </span>
                {d.score !== null ? (
                  <span className="shrink-0 font-display text-base font-extrabold" aria-label={`${d.score} out of 5`}>
                    {d.score.toFixed(1)}
                    <span className={cn("text-xs font-semibold", top ? "text-white/60" : "text-muted-foreground")}>/5</span>
                  </span>
                ) : (
                  <span className="shrink-0 text-xs text-muted-foreground">Not rated yet</span>
                )}
              </Link>
            </li>
          );
        })}
      </ol>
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
      icon: <Scale className="size-4" aria-hidden="true" />,
    },
    ...property.map((s) => ({
      key: s.slug,
      href: `/legal-services/${s.slug}`,
      title: s.title,
      text: s.summary,
      icon: <LegalIcon name={s.icon} className="size-4" />,
    })),
  ];
  return (
    <HomeSection paired title="Legal & property support" href="/legal-services">
      <ul className="grid grid-cols-4 gap-2">
        {tiles.map((t) => (
          <li key={t.key}>
            <Link
              href={t.href}
              title={t.text}
              className="flex h-full flex-col items-center gap-1.5 rounded-lg border px-1 py-2.5 text-center transition-colors hover:border-primary"
            >
              <span className="grid size-8 place-items-center rounded-lg bg-black text-primary sm:size-9">{t.icon}</span>
              <span className="text-[0.7rem] font-semibold leading-tight sm:text-xs">{t.title}</span>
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
    .slice(0, 4);
  if (popular.length === 0) return null;

  return (
    <HomeSection paired title="Popular areas" href="/areas" linkLabel="Explore Abuja">
      <ul className="grid grid-cols-4 gap-2">
        {popular.map((d) => {
          const photo = districtPhoto(d.slug);
          return (
            <li key={d.slug}>
              <Link
                href={propertiesHref({ district: d.slug })}
                className="group relative block aspect-square overflow-hidden rounded-lg bg-muted"
              >
                {photo ? (
                  <Image
                    src={photo}
                    alt=""
                    fill
                    sizes="(min-width: 768px) 12vw, 25vw"
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                  />
                ) : (
                  <MapPin className="absolute left-1/2 top-[38%] size-6 -translate-x-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                )}
                <span className="absolute inset-x-0 bottom-0 bg-black/60 px-1.5 py-1 text-white">
                  <span className="block truncate text-[0.7rem] font-semibold leading-tight sm:text-xs">{d.name}</span>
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
  const { copies, slides } = repeatForSlider(landmarks, 6);
  return (
    <HomeSection paired title="Properties near landmarks" href="/areas/attractions">
      <AutoSlider label="Properties near landmarks">
        <ul
          data-slider-track
          data-slider-copies={copies}
          className="-mx-3 flex gap-2.5 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:-mx-5 sm:px-5 [&::-webkit-scrollbar]:hidden"
        >
        {slides.map(({ item: a, clone, key }) => {
          const photo = districtPhoto(a.districtSlug);
          return (
            <li key={key} aria-hidden={clone || undefined} inert={clone || undefined} className={cn("w-[88%] shrink-0", clone && "motion-reduce:hidden")}>
              <Link
                href={propertiesHref({ district: a.districtSlug })}
                className="group flex h-24 overflow-hidden rounded-lg border transition-colors hover:border-primary sm:h-28"
              >
                <span className="relative w-[45%] shrink-0 bg-muted">
                  {photo && <Image src={photo} alt="" fill sizes="(min-width: 768px) 20vw, 40vw" className="object-cover" />}
                </span>
                <span className="flex min-w-0 flex-col justify-center gap-1.5 px-3">
                  <span className="text-xs leading-tight text-muted-foreground">
                    Properties near <span className="block text-sm font-semibold text-foreground">{a.name}</span>
                  </span>
                  <span className="inline-flex w-fit items-center gap-1 rounded-full bg-black px-2.5 py-0.5 text-xs font-semibold text-white">
                    Explore <ArrowRight className="size-3" aria-hidden="true" />
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      </AutoSlider>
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
    <HomeSection paired title="Premium partners" href={partners.length > 0 ? "/agents" : undefined}>
      {partners.length > 0 ? (
        <ul className="grid grid-cols-4 gap-2">
          {partners.map((p) => (
            <li key={p.slug}>
              <Link
                href={propertiesHref({ agency: p.slug })}
                className="flex h-16 flex-col items-center justify-center gap-1 rounded-lg border px-1 text-center transition-colors hover:border-primary sm:h-20 sm:flex-row sm:gap-2 sm:px-2"
              >
                {p.logoUrl ? (
                  <Image src={p.logoUrl} alt={p.name} width={140} height={48} className="max-h-12 w-auto object-contain" />
                ) : (
                  <>
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-black text-xs font-bold text-brand-gold">
                      {initials(p.name)}
                    </span>
                    <span className="line-clamp-1 text-[0.7rem] font-semibold sm:line-clamp-2 sm:text-sm">{p.name}</span>
                  </>
                )}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-primary/60 bg-card p-3 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-black text-brand-gold">
              <Crown className="size-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold">Become a premium partner</p>
              <p className="hidden text-sm text-muted-foreground sm:block">
                Developers, agencies and property businesses: get your brand in front of buyers across Abuja.
              </p>
            </div>
          </div>
          <a
            href={`https://wa.me/${siteConfig.whatsapp}?text=${encodeURIComponent("Hello OCHWORLD, I'd like to become a premium partner.")}`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-black px-3 py-2 text-xs font-semibold text-white hover:bg-black/85 sm:px-4 sm:py-2.5 sm:text-sm"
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
    <section className="mx-auto mt-3 max-w-content px-3 sm:mt-5 sm:px-6">
      <div className="flex flex-col items-start justify-between gap-4 rounded-xl bg-black p-4 text-white sm:flex-row sm:items-center sm:p-8">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full border border-primary/60 sm:size-12">
            <Home className="size-5 text-brand-gold sm:size-6" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-bold sm:text-2xl">Have a property to sell or rent?</h2>
            <p className="mt-0.5 max-w-lg text-xs text-white/75 sm:text-base">
              List it on OCHWORLD and reach buyers and tenants searching in Abuja every day.
            </p>
            <a href={`tel:${siteConfig.phone}`} className="mt-2 inline-flex items-center gap-1.5 text-sm text-white/75 hover:text-white">
              <Phone className="size-4" aria-hidden="true" /> Or call {siteConfig.phoneDisplay}
            </a>
          </div>
        </div>
        <Link
          href="/list-property"
          className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 sm:w-auto sm:py-3 sm:text-base"
        >
          List your property <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
