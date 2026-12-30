import Link from "next/link";
import { Building2, CalendarCheck, Car, ChevronRight, CircleCheck, Coffee, Droplets, MapPin, Route, Ruler, Shield, ShieldCheck, Video, Zap } from "lucide-react";
import { ScoreBadge } from "@/frontend/components/explore/score-badge";
import { MobilePageBar } from "@/frontend/components/layout/mobile-page-bar";
import { buttonVariants } from "@/frontend/components/ui/button";
import { featureIcon } from "@/frontend/components/property/feature-icon";
import { FavouriteButton } from "@/frontend/components/property/favourite-button";
import { MobileContactBar } from "@/frontend/components/property/mobile-contact-bar";
import { PropertyFacts } from "@/frontend/components/property/property-facts";
import { PropertyGallery } from "@/frontend/components/property/property-gallery";
import { PropertyGrid } from "@/frontend/components/property/property-grid";
import { RATING_CATEGORIES, RATING_SOURCE, overallScore, type RatingCategory } from "@/shared/explore/constants";
import type { TitleDocument } from "@/shared/properties/constants";
import type { InspectionType } from "@/shared/inspections/types";
import type { TransportType } from "@/shared/transport";
import type { DistrictRatings } from "@/backend/explore/queries";
import { formatListedDate, formatNaira } from "@/shared/format";
import { areaMapHref } from "@/shared/explore/map";
import { propertiesHref } from "@/shared/properties/filters";
import type { PropertyCardData, PropertyDetail } from "@/shared/properties/types";
import type { Viewer } from "@/backend/auth/viewer";

type Props = {
  property: PropertyDetail;
  similar: PropertyCardData[];
  viewer: Viewer | null;
  /** Whether the viewer has this property in favourites. */
  saved: boolean;
  /** The OCHWORLD team's scores for the property's district (may be empty). */
  ratings?: DistrictRatings;
  /** Which similar listings the viewer has favourited. */
  similarFavouriteIds?: ReadonlySet<string>;
  /** Inspection booking, when it is set up (types exist and the tables are live). */
  inspection?: { types: InspectionType[]; transportTypes: TransportType[]; holdMinutes: number; payLater: boolean } | null;
};

type Kind = "sale" | "rent" | "shortlet";

/** Words that change with the kind of listing (owner's buy / rent / short-let mockups). */
const COPY: Record<
  Kind,
  { barTitle: string; barSubtitle: string; eyebrow: string; priceLabel: string; contactTitle: string; contactButton: string }
> = {
  sale: {
    barTitle: "Own a Home",
    barSubtitle: "Property for sale",
    eyebrow: "Property for sale",
    priceLabel: "Asking price",
    contactTitle: "Request a Viewing",
    contactButton: "Request viewing",
  },
  rent: {
    barTitle: "Rent a Home",
    barSubtitle: "Rentals in Abuja",
    eyebrow: "Rental listing",
    priceLabel: "Rent",
    contactTitle: "Book Rental Inspection",
    contactButton: "Request viewing",
  },
  shortlet: {
    barTitle: "Short-Let Booking",
    barSubtitle: "Short stays",
    eyebrow: "Short-let apartment",
    priceLabel: "Price per night",
    contactTitle: "Request to Book",
    contactButton: "Request to book",
  },
};

/**
 * Property page from the owner's 10 Dec 2026 mockups: photo card, an info card
 * (eyebrow, title, location, big price), facts and features as icon tiles,
 * the district's location rating, a black price box and the enquiry form,
 * a "Schedule an Inspection" panel (pick a free time, hold it, pay), and a
 * black "legal due diligence" card. Short-let stays still use the enquiry form
 * as a booking request; the legal card offers a title check rather than
 * claiming one was done.
 */
export function PropertyDetailView({ property, similar, viewer, saved, ratings = {}, similarFavouriteIds, inspection }: Props) {
  const kind: Kind = property.listingType === "sale" ? "sale" : property.rentPeriod === "day" ? "shortlet" : "rent";
  const copy = COPY[kind];
  const location = [property.address, property.district, "Abuja"].filter(Boolean).join(", ");
  const period = property.rentPeriod ? { year: "/yr", month: "/mo", day: "/night" }[property.rentPeriod] : null;
  // Still being built (the agency's own figure); finished homes show nothing.
  const building = property.completionPercent !== undefined && property.completionPercent < 100;
  const plot = property.landSizeSqm ?? (property.category === "land" ? property.areaSqm : undefined);

  return (
    <>
      <MobilePageBar title={copy.barTitle} subtitle={copy.barSubtitle} backHref={propertiesHref({ listing: property.listingType })} />
      <main className="mx-auto max-w-content px-4 pb-24 pt-4 sm:px-6 sm:pt-6 lg:pb-12">
        <nav aria-label="Breadcrumb" className="mb-4 hidden text-sm text-muted-foreground lg:block">
          <ol className="flex flex-wrap items-center gap-1">
            <li>
              <Link href="/properties" className="hover:text-foreground">
                Properties
              </Link>
            </li>
            <li aria-hidden="true">
              <ChevronRight className="size-3.5" />
            </li>
            <li>
              <Link href={propertiesHref({ district: property.districtSlug })} className="hover:text-foreground">
                {property.district}
              </Link>
            </li>
            <li aria-hidden="true">
              <ChevronRight className="size-3.5" />
            </li>
            <li aria-current="page" className="truncate text-foreground">
              {property.title}
            </li>
          </ol>
        </nav>

        <div className="grid gap-4 sm:gap-6 lg:grid-cols-[1fr_360px]">
          <div className="min-w-0 space-y-4 sm:space-y-6">
            {/* Photos, with the listing's own labels */}
            <div className="panel relative p-2 sm:p-3">
              <PropertyGallery images={property.images} title={property.title} />
              <div className="pointer-events-none absolute inset-x-4 top-4 flex items-start justify-between gap-2 sm:inset-x-6 sm:top-6">
                <span className="flex flex-wrap gap-1.5">
                  {property.dealLabel && (
                    <span className="rounded-full bg-destructive px-3 py-1 text-xs font-bold text-destructive-foreground">
                      {property.dealLabel}
                      {building && <span className="hidden md:inline"> · {property.completionPercent}% complete</span>}
                    </span>
                  )}
                  {property.isFeatured && <span className="rounded-full bg-black/80 px-3 py-1 text-xs font-bold text-brand-gold">Featured</span>}
                </span>
                {property.titleDocument && (
                  <span className="rounded-full bg-black/80 px-3 py-1 text-xs font-bold text-brand-gold">{TITLE_SHORT[property.titleDocument]}</span>
                )}
              </div>
              {plot && (
                // Bottom left on phones; the photo counter sits bottom right. Completion shows just below.
                <span className="pointer-events-none absolute bottom-4 left-4 flex items-center gap-1.5 rounded-full bg-black/75 px-3 py-1 text-xs font-bold text-white sm:bottom-6 sm:left-6 md:hidden">
                  <Ruler className="size-3.5" aria-hidden="true" /> {plot.toLocaleString()} m² plot
                </span>
              )}
            </div>

            {/* Title, location, price, facts, development status */}
            <section className="panel p-5 sm:p-7">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary-ink">{copy.eyebrow}</p>
                  <h1 className="mt-1 text-2xl font-extrabold leading-tight sm:text-3xl">{property.title}</h1>
                  <p className="mt-2 flex items-start gap-1.5 text-sm text-muted-foreground sm:text-base">
                    <MapPin className="mt-0.5 size-4 shrink-0 text-primary-ink" aria-hidden="true" />
                    {location}
                  </p>
                </div>
                <div className="shrink-0 border-t pt-4 sm:border-0 sm:pt-0 sm:text-right">
                  <p className="text-xs font-semibold text-muted-foreground">{copy.priceLabel}</p>
                  <p className="font-display text-3xl font-extrabold leading-none sm:text-4xl">
                    {formatNaira(property.price)}
                    {period && <span className="ml-0.5 text-sm font-semibold text-muted-foreground">{period}</span>}
                  </p>
                  {property.publishedAt && <p className="mt-2 text-xs text-muted-foreground">{formatListedDate(property.publishedAt)}</p>}
                </div>
              </div>
              <div className="mt-5 border-t pt-5">
                <PropertyFacts property={property} />
                {property.titleDocument && (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Title document as stated by {property.organization.name}. All relevant documents are available for inspection.
                  </p>
                )}
              </div>
              {building && <DevelopmentStatus percent={property.completionPercent!} note={property.developmentNote} />}
            </section>

            <LegalDueDiligence listingType={property.listingType} />

            {property.features.length > 0 && (
              <section className="panel p-5 sm:p-7">
                <h2 className="text-lg font-bold sm:text-xl">{kind === "shortlet" ? "Included Amenities" : "Available Facilities & Key Features"}</h2>
                <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
                  {property.features.map((f) => {
                    const Icon = featureIcon(f);
                    return (
                      <li key={f} className="flex items-center gap-3 rounded-xl bg-muted px-3 py-2.5 text-sm font-semibold sm:bg-transparent sm:p-0 sm:font-medium">
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-card text-primary-ink sm:bg-muted">
                          <Icon className="size-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">{f}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {property.description && (
              <section className="panel p-5 sm:p-7">
                <h2 className="text-lg font-bold sm:text-xl">About this property</h2>
                <div className="mt-3 space-y-3 text-sm leading-relaxed sm:text-base">
                  {property.description.split(/\n{2,}/).map((para, i) => (
                    <p key={i}>{para}</p>
                  ))}
                </div>
              </section>
            )}

            <LocationRating district={property.district} districtSlug={property.districtSlug} ratings={ratings} />
          </div>

          <aside className="space-y-4 lg:sticky lg:top-48 lg:self-start">
            {inspection && inspection.types.length > 0 && (
              <div id="inspection" className="panel scroll-mt-20 space-y-4 p-5 sm:p-6 lg:scroll-mt-48">
                {(() => {
                  const rides = inspection.transportTypes.some((t) => t.isActive);
                  // Owner, 19 Dec 2026: no price here; the booking form shows the fee once the type, time and ride are chosen.
                  return (
                    <>
                      <div>
                        <h2 className="font-display text-xl font-bold">{kind === "sale" ? "Schedule an inspection" : "Request a viewing"}</h2>
                        <p className="text-xs text-muted-foreground">
                          Choose physical or virtual.{rides ? " A ride there is available for an extra fee." : ""} You&apos;ll see the fee before you book.
                        </p>
                      </div>
                      <div className="grid grid-cols-2 divide-x overflow-hidden rounded-2xl border">
                        {inspection.types.map((t) => (
                          <Link
                            key={t.id}
                            href={`/properties/${property.slug}/inspect?mode=${t.mode}`}
                            className="flex items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-muted"
                          >
                            <span>
                              <span className="block text-xs text-muted-foreground">{t.mode === "virtual" ? "Video call" : "In person"}</span>
                              <span className="block font-semibold">{t.mode === "virtual" ? "Virtual" : "Physical"}</span>
                            </span>
                            {t.mode === "virtual" ? <Video className="size-5 text-muted-foreground" aria-hidden="true" /> : <MapPin className="size-5 text-muted-foreground" aria-hidden="true" />}
                          </Link>
                        ))}
                      </div>
                      <Link href={`/properties/${property.slug}/inspect`} className={buttonVariants({ size: "lg", className: "h-14 w-full text-base" })}>
                        <CalendarCheck aria-hidden="true" /> Book an inspection
                      </Link>
                      <p className="text-center text-xs text-muted-foreground">
                        With an OCHWORLD property assistant. We hold your time for {inspection.holdMinutes} minutes while you {inspection.payLater ? "confirm" : "pay"}.
                      </p>
                    </>
                  );
                })()}
              </div>
            )}

            {/* Owner, 19 Dec 2026: the agent contact card and enquiry form were removed; booking an inspection is the way in. */}
            <FavouriteButton propertyId={property.id} initialFavourite={saved} variant="full" />
            {!viewer && (
              <p className="text-center text-xs text-muted-foreground">Sign in to keep a wishlist and track your inspections.</p>
            )}
          </aside>
        </div>

        {inspection && inspection.types.length > 0 && (
          <MobileContactBar price={`${formatNaira(property.price)}${period ?? ""}`} href={`/properties/${property.slug}/inspect`} watchId="inspection" />
        )}

        {similar.length > 0 && (
          <section className="mt-10 sm:mt-14">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
              <h2 className="text-xl font-bold sm:text-2xl">More in {property.district}</h2>
              <Link href={propertiesHref({ district: property.districtSlug })} className="text-sm font-semibold text-primary-ink hover:underline">
                View all
              </Link>
            </div>
            <PropertyGrid properties={similar} favouriteIds={similarFavouriteIds} layout="row" />
          </section>
        )}
      </main>
    </>
  );
}

const TITLE_SHORT: Record<TitleDocument, string> = {
  c_of_o: "C of O",
  r_of_o: "R of O",
  deed_of_assignment: "Deed of Assignment",
  governors_consent: "Governor's Consent",
  allocation_letter: "Allocation letter",
  other: "Title document stated",
};

/** "Development status: 89% complete" for homes still being built, as the agency reports it. */
function DevelopmentStatus({ percent, note }: { percent: number; note?: string }) {
  return (
    <div className="mt-5 rounded-xl border p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-bold">Development status</h2>
        <span className="rounded-full bg-black px-2.5 py-0.5 text-xs font-bold text-brand-gold">{percent}% complete</span>
      </div>
      <span
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Development status"
        className="mt-3 block h-2 overflow-hidden rounded-full bg-muted"
      >
        <span className="block h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </span>
      <p className="mt-2 text-xs text-muted-foreground">
        {note ? `${note} ` : ""}As reported by whoever listed it.
      </p>
    </div>
  );
}

const RATING_ICONS: Record<RatingCategory, typeof MapPin> = {
  security: Shield,
  road_access: Route,
  electricity: Zap,
  infrastructure: Building2,
  lifestyle: Coffee,
  flood_safety: Droplets,
  traffic_flow: Car,
};

/** The district's team scores (out of 5) as tiles with bars, or a short "not rated yet" note. */
function LocationRating({ district, districtSlug, ratings }: { district: string; districtSlug: string; ratings: DistrictRatings }) {
  const overall = overallScore(Object.fromEntries(Object.entries(ratings).map(([k, v]) => [k, v?.score])));
  const scored = RATING_CATEGORIES.filter((c) => ratings[c.value]);
  return (
    <section className="panel p-5 sm:p-7" aria-labelledby="location-rating">
      <div className="flex items-center justify-between gap-3">
        <h2 id="location-rating" className="text-lg font-bold sm:text-xl">
          Location Rating <span className="hidden sm:inline">· {district}</span>
        </h2>
        <ScoreBadge score={overall} />
      </div>
      {scored.length > 0 ? (
        <dl className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {scored.map(({ value, label }) => {
            const score = ratings[value]!.score;
            const Icon = RATING_ICONS[value];
            return (
              <div key={value} className="rounded-xl bg-muted px-3.5 py-3">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <dt className="flex min-w-0 items-center gap-1.5">
                    <Icon className="size-3.5 shrink-0 text-primary-ink" aria-hidden="true" />
                    <span className="truncate">{label}</span>
                  </dt>
                  <dd className="font-bold">{score}/5</dd>
                </div>
                <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-card">
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${(score / 5) * 100}%` }} />
                </span>
              </div>
            );
          })}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">The OCHWORLD team hasn&apos;t rated {district} yet.</p>
      )}
      {scored.length > 0 && <p className="mt-3 text-xs text-muted-foreground">{RATING_SOURCE}</p>}
      <Link href={areaMapHref(districtSlug)} className="mt-4 inline-flex items-center gap-0.5 text-sm font-semibold text-primary-ink hover:underline">
        About {district} <ChevronRight className="size-4" aria-hidden="true" />
      </Link>
    </section>
  );
}

/**
 * Compact black card (owner, 16 Dec 2026): every property is verified by
 * OCHWORLD's lawyers and a registered surveyor, documents can be inspected,
 * and it lists what the lawyers check. A free service, so no button or fee
 * line. Rent: "Legal Support" with a gold "Before You Pay" pill; sale: ends "Buy and Invest Safely".
 */
function LegalDueDiligence({ listingType }: { listingType: "sale" | "rent" }) {
  const checks =
    listingType === "sale"
      ? ["Seller or developer's authority to sell", "AGIS title and root of title search", "Litigation and encumbrance search", "Survey plan and documents review"]
      : ["Tenancy agreement review", "Landlord's right to let", "Fees, deposit and service charge", "Notice and renewal terms"];
  // Owner, 21 Dec 2026: rent listings are headed "Legal Support" with "Before You Pay" where the
  // Verified badge was (no footer line);
  // sale listings keep "Legal Due Diligence" and end with "Buy and Invest Safely".
  const rent = listingType === "rent";
  return (
    <section className="rounded-2xl bg-black p-4 text-white shadow-card sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex min-w-0 items-center gap-2 font-display text-base font-bold leading-tight text-brand-gold">
          <ShieldCheck className="size-5 shrink-0" aria-hidden="true" /> <span className="text-balance">{rent ? "Legal Support" : "Legal Due Diligence"}</span>
        </h2>
        {/* Owner, 21 Dec 2026: on rent listings "Before You Pay" takes the badge's place. */}
        {rent ? (
          <span className="shrink-0 whitespace-nowrap rounded-full bg-brand-gold px-2.5 py-0.5 text-[0.7rem] font-bold text-black">Before You Pay</span>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-success px-2.5 py-0.5 text-[0.7rem] font-bold text-success-foreground">
            <CircleCheck className="size-3.5" aria-hidden="true" /> Verified
          </span>
        )}
      </div>
      {/* Owner, 18 Dec 2026: the "duly verified… documents available" paragraph was removed. */}
      <p className="mt-3 text-xs font-semibold text-white/90">What our property lawyers check for your added peace of mind:</p>
      <ul className="mt-2 grid gap-1.5 text-xs text-white/80 sm:grid-cols-2 sm:text-[0.8rem]">
        {checks.map((c) => (
          <li key={c} className="flex items-start gap-2">
            <CircleCheck className="mt-px size-3.5 shrink-0 text-brand-gold" aria-hidden="true" /> {c}
          </li>
        ))}
      </ul>
      {!rent && (
        <p className="mt-3 border-t border-white/15 pt-2.5 text-xs font-bold uppercase tracking-wide text-brand-gold">Buy and Invest Safely</p>
      )}
    </section>
  );
}
