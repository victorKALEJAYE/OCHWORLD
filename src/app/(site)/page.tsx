import { HomesForRent, HomesForRentSkeleton } from "@/components/home/homes-for-rent";
import { Suspense } from "react";
import { FeaturedProperties, FeaturedPropertiesSkeleton } from "@/components/home/featured-properties";
import {
  AdBanners,
  DistrictRatingsStrip,
  HomeHero,
  HomePair,
  HotDeals,
  Landmarks,
  ListPropertyCta,
  PopularDistricts,
  PremiumPartners,
  PricePackages,
  PRICE_PACKAGES,
  PropertySupport,
} from "@/components/home/home-sections";
import { getTopRatedDistricts } from "@/lib/explore/queries";
import { getLegalServices } from "@/lib/legal/queries";
import {
  countListingsUpTo,
  getDistricts,
  getFavouriteIds,
  getHotDeals,
  getPremiumPartners,
} from "@/lib/properties/queries";
import type { DistrictSummary } from "@/lib/properties/types";

/**
 * Homepage, in the owner's order (29 Nov 2026): compact hero with search, then
 * category circles, 1 your dream home (featured), 2 offer banners,
 * 3 price packages, 4 homes for rent, 5 hot deals, 6 district ratings, 7 legal & property support,
 * 8 popular areas, 9 landmarks, 10 premium partners, 11 list a property.
 * Visitors never need an account to browse.
 */
export default async function HomePage() {
  // Every loader below is safe: a failure leaves its section out (or empty)
  // rather than breaking the page.
  const [districts, deals, counts, rated, services, partners] = await Promise.all([
    getDistricts().catch((error): DistrictSummary[] => {
      console.error(error);
      return [];
    }),
    getHotDeals(6),
    countListingsUpTo(PRICE_PACKAGES).catch((error) => {
      console.error(error);
      return {} as Record<number, number | null>;
    }),
    getTopRatedDistricts(4),
    getLegalServices(),
    getPremiumPartners(8),
  ]);
  const dealFavourites = await getFavouriteIds(deals.map((d) => d.id)).catch(() => new Set<string>());
  const busiest = [...districts].sort((a, b) => b.listingCount - a.listingCount);

  return (
    <main className="pb-6 sm:pb-12">
      <HomeHero districts={districts} />
      <Suspense fallback={<FeaturedPropertiesSkeleton />}>
        <FeaturedProperties />
      </Suspense>
      <AdBanners />
      <PricePackages counts={counts} />
      <Suspense fallback={<HomesForRentSkeleton />}>
        <HomesForRent />
      </Suspense>
      <HotDeals deals={deals} favouriteIds={dealFavourites} />
      <HomePair>
        <DistrictRatingsStrip rated={rated} fallback={busiest} />
        <PropertySupport services={services} />
      </HomePair>
      <HomePair>
        <PopularDistricts districts={districts} />
        <Landmarks />
      </HomePair>
      <HomePair>
        <PremiumPartners partners={partners} />
      </HomePair>
      <ListPropertyCta />
    </main>
  );
}
