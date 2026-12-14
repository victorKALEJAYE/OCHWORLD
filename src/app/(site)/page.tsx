import { Suspense } from "react";
import { AreaBar } from "@/components/home/area-bar";
import { FeaturedProperties, FeaturedPropertiesSkeleton } from "@/components/home/featured-properties";
import { HomesForRent, HomesForRentSkeleton } from "@/components/home/homes-for-rent";
import { BrowseCategories } from "@/components/home/browse-categories";
import { BudgetHomes, PRICE_PACKAGES } from "@/components/home/budget-homes";
import { DistrictRatingsStrip } from "@/components/home/district-ratings";
import { ExploreAbuja } from "@/components/home/explore-abuja";
import { HomeHero } from "@/components/home/home-hero";
import { HotDeals } from "@/components/home/hot-deals";
import { Landmarks } from "@/components/home/landmarks";
import { LegalSupport } from "@/components/home/legal-support";
import { ListPropertyCta } from "@/components/home/list-property-cta";
import { OfferBanners } from "@/components/home/offer-banners";
import { PremiumPartners } from "@/components/home/premium-partners";
import { getTopRatedDistricts } from "@/server/explore/queries";
import {
  countListingsUpTo,
  getDistricts,
  getFavouriteIds,
  getHotDeals,
  getPremiumPartners,
  searchProperties,
} from "@/server/properties/queries";
import type { DistrictSummary, PropertyCardData } from "@/shared/properties/types";

/**
 * Homepage from the owner's 10 Dec 2026 mockups ("Buy Smart. Invest Safely").
 * Laptops: hero (property types · banner · side cards), featured, offer
 * banners, Budget Homes packages, categories, hot deals, district ratings,
 * legal support, Explore Abuja, landmarks, partners, list-a-property.
 * Phones: hero, four categories, featured, packages, hot deals, two district
 * ratings and the list / legal-check banner (the rest is tablet and up).
 * Visitors never need an account to browse.
 */
export default async function HomePage() {
  // Every loader below is safe: a failure leaves its section out (or empty)
  // rather than breaking the page.
  const [districts, deals, counts, rated, partners, packages] = await Promise.all([
    getDistricts().catch((error): DistrictSummary[] => {
      console.error(error);
      return [];
    }),
    getHotDeals(8),
    countListingsUpTo([PRICE_PACKAGES[0]]).catch((error) => {
      console.error(error);
      return {} as Record<number, number | null>;
    }),
    getTopRatedDistricts(4),
    getPremiumPartners(6),
    Promise.all(
      PRICE_PACKAGES.map(async (amount) => ({
        amount,
        items: await searchProperties({ maxPrice: amount, sort: "price_asc", page: 1 })
          .then((r) => r.items.slice(0, 4))
          .catch((error): PropertyCardData[] => {
            console.error(error);
            return [];
          }),
      }))
    ),
  ]);

  const shown = [...deals, ...packages.flatMap((p) => p.items)];
  const favouriteIds = await getFavouriteIds([...new Set(shown.map((p) => p.id))]).catch(() => new Set<string>());
  const busiest = [...districts].sort((a, b) => b.listingCount - a.listingCount);

  return (
    <main className="pb-8 sm:pb-12">
      <HomeHero underTwoMillion={counts[PRICE_PACKAGES[0]] ?? null} />
      <BrowseCategories placement="phone" />
      <Suspense fallback={null}>
        <AreaBar />
      </Suspense>
      <Suspense fallback={<FeaturedPropertiesSkeleton />}>
        <FeaturedProperties />
      </Suspense>
      <OfferBanners />
      <BudgetHomes packages={packages} favouriteIds={favouriteIds} />
      <BrowseCategories placement="laptop" />
      {/* Added at the owner's request (11 Dec), not in the mockup. */}
      <Suspense fallback={<HomesForRentSkeleton />}>
        <HomesForRent />
      </Suspense>
      <HotDeals deals={deals} favouriteIds={favouriteIds} />
      <DistrictRatingsStrip rated={rated} fallback={busiest} />
      <LegalSupport />
      <ExploreAbuja districts={districts} />
      <Landmarks districts={districts} />
      <PremiumPartners partners={partners} />
      <ListPropertyCta />
    </main>
  );
}
