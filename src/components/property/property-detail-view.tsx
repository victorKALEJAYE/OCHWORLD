import Link from "next/link";
import { CalendarCheck, ChevronRight, CircleCheck, MapPin, ShieldCheck } from "lucide-react";
import { ScoreBadge } from "@/components/explore/score-badge";
import { MobilePageBar } from "@/components/layout/mobile-page-bar";
import { buttonVariants } from "@/components/ui/button";
import { EnquiryForm } from "@/components/property/enquiry-form";
import { featureIcon } from "@/components/property/feature-icon";
import { FavouriteButton } from "@/components/property/favourite-button";
import { MobileContactBar } from "@/components/property/mobile-contact-bar";
import { OrganizationCard } from "@/components/property/organization-card";
import { PropertyFacts } from "@/components/property/property-facts";
import { PropertyGallery } from "@/components/property/property-gallery";
import { PropertyGrid } from "@/components/property/property-grid";
import { RATING_CATEGORIES, overallScore } from "@/shared/explore/constants";
import type { InspectionType } from "@/shared/inspections/types";
import type { TransportType } from "@/shared/transport";
import type { DistrictRatings } from "@/server/explore/queries";
import { formatListedDate, formatNaira, formatPrice } from "@/shared/format";
import { SUGGESTED_SERVICE } from "@/shared/legal/constants";
import { propertiesHref } from "@/shared/properties/filters";
import type { PropertyCardData, PropertyDetail } from "@/shared/properties/types";
import type { Viewer } from "@/server/auth/viewer";
import { cn } from "@/shared/utils";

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
  const contactLabel = property.organization.type === "landlord" ? "Contact landlord" : "Contact agent";
  const period = property.rentPeriod ? { year: "/yr", month: "/mo", day: "/night" }[property.rentPeriod] : null;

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

        <div className="grid gap-4 sm:gap-6 lg:grid-cols-[1fr_380px]">
          <div className="min-w-0 space-y-4 sm:space-y-6">
            {/* Photos */}
            <div className="panel relative p-2 sm:p-3">
              <PropertyGallery images={property.images} title={property.title} />
              <div className="pointer-events-none absolute left-4 top-4 flex gap-1.5 sm:left-6 sm:top-6">
                {property.dealLabel && (
                  <span className="rounded-full bg-destructive px-3 py-1 text-xs font-bold text-destructive-foreground">{property.dealLabel}</span>
                )}
                {property.isFeatured && (
                  <span className="rounded-full bg-black/80 px-3 py-1 text-xs font-bold text-brand-gold">Featured</span>
                )}
              </div>
            </div>

            {/* Title, location, price */}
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
              </div>
            </section>

            {property.features.length > 0 && (
              <section className="panel p-5 sm:p-7">
                <h2 className="text-lg font-bold sm:text-xl">{kind === "shortlet" ? "Included Amenities" : "Property Features"}</h2>
                <ul className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {property.features.map((f) => {
                    const Icon = featureIcon(f);
                    return (
                      <li key={f} className="flex items-center gap-3 rounded-xl bg-muted px-3 py-2.5 text-sm font-semibold">
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-card text-primary-ink">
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
            <div className="rounded-2xl bg-black p-5 text-white shadow-card">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-brand-gold">{copy.priceLabel}</span>
                <span className="font-display text-xl font-extrabold">{formatPrice(property.price, property.rentPeriod)}</span>
              </div>
            </div>

            {inspection && inspection.types.length > 0 && (
              <div id="inspection" className="panel scroll-mt-20 space-y-5 p-5 sm:p-6 lg:scroll-mt-48">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-primary/15 text-primary-ink">
                    <CalendarCheck className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-lg font-bold">Schedule an Inspection</h2>
                    <p className="text-sm text-muted-foreground">Visit with an OCHWORLD property assistant.</p>
                  </div>
                </div>
                <ul className="space-y-1.5 text-sm text-muted-foreground">
                  <li>1. Choose a time and tell us who&apos;s coming.</li>
                  {inspection.transportTypes.some((t) => t.isActive) && <li>2. Add a ride from anywhere in Abuja, or come on your own.</li>}
                  <li>
                    {inspection.transportTypes.some((t) => t.isActive) ? "3" : "2"}. We hold the time for {inspection.holdMinutes} minutes while you{" "}
                    {inspection.payLater ? "confirm" : "pay"}.
                  </li>
                </ul>
                <Link href={`/properties/${property.slug}/inspect`} className={buttonVariants({ className: "w-full" })}>
                  <CalendarCheck aria-hidden="true" /> Schedule inspection
                </Link>
              </div>
            )}

            <div id="contact" className="panel scroll-mt-20 space-y-5 p-5 sm:p-6 lg:scroll-mt-48">
              <h2 className="text-lg font-bold">{copy.contactTitle}</h2>
              <OrganizationCard organization={property.organization} />
              <div className="border-t pt-5">
                <EnquiryForm
                  propertyId={property.id}
                  propertyTitle={property.title}
                  defaultName={viewer?.name}
                  defaultEmail={viewer?.email}
                />
              </div>
            </div>

            <FavouriteButton propertyId={property.id} initialFavourite={saved} variant="full" />
            <LegalDueDiligence slug={property.slug} listingType={property.listingType} />
            {!viewer && (
              <p className="text-center text-xs text-muted-foreground">Sign in to keep favourites and track your enquiries.</p>
            )}
          </aside>
        </div>

        <MobileContactBar price={formatPrice(property.price, property.rentPeriod)} targetId="contact" label={contactLabel} />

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

/** The district's team scores with bars (out of 5), or a short "not rated yet" note. */
function LocationRating({ district, districtSlug, ratings }: { district: string; districtSlug: string; ratings: DistrictRatings }) {
  const overall = overallScore(Object.fromEntries(Object.entries(ratings).map(([k, v]) => [k, v?.score])));
  const scored = RATING_CATEGORIES.filter((c) => ratings[c.value]);
  return (
    <section className="panel p-5 sm:p-7" aria-labelledby="location-rating">
      <div className="flex items-center justify-between gap-3">
        <h2 id="location-rating" className="text-lg font-bold sm:text-xl">
          Location Rating
        </h2>
        <ScoreBadge score={overall} />
      </div>
      {scored.length > 0 ? (
        <dl className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {scored.map(({ value, label }) => {
            const score = ratings[value]!.score;
            return (
              <div key={value} className="rounded-xl bg-muted px-3.5 py-3">
                <div className="flex items-center justify-between text-sm">
                  <dt>{label}</dt>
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
      <Link href={`/areas/${districtSlug}`} className="mt-4 inline-flex items-center gap-0.5 text-sm font-semibold text-primary-ink hover:underline">
        About {district} <ChevronRight className="size-4" aria-hidden="true" />
      </Link>
    </section>
  );
}

/**
 * Black card pointing buyers and renters to a lawyer before they pay. It lists
 * what a check covers; it never says a check was done.
 */
function LegalDueDiligence({ slug, listingType }: { slug: string; listingType: "sale" | "rent" }) {
  const isSale = listingType === "sale";
  const checks = isSale
    ? ["AGIS title search", "Litigation and encumbrance search", "Survey and seller's authority"]
    : ["Tenancy agreement review", "Landlord's right to let", "Fees and deposit terms"];
  return (
    <div className="rounded-2xl bg-black p-5 text-white shadow-card">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-display text-lg font-bold text-brand-gold">
          <ShieldCheck className="size-5" aria-hidden="true" /> Legal Due Diligence
        </p>
        <span className="rounded-full border border-brand-gold/60 px-2.5 py-0.5 text-[0.7rem] font-semibold text-brand-gold">
          Before you pay
        </span>
      </div>
      <ul className="mt-3 space-y-1.5 text-sm text-white/85">
        {checks.map((c) => (
          <li key={c} className="flex items-center gap-2">
            <CircleCheck className="size-4 shrink-0 text-brand-gold" aria-hidden="true" /> {c}
          </li>
        ))}
      </ul>
      <Link
        href={`/legal-services/${SUGGESTED_SERVICE[listingType]}?property=${slug}#request`}
        className={cn(
          "mt-4 inline-flex w-full items-center justify-center rounded-full bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground hover:bg-primary/90"
        )}
      >
        {isSale ? "Request a title check" : "Request a tenancy review"}
      </Link>
    </div>
  );
}
