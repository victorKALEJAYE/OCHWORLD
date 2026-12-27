import { Suspense } from "react";
import { FeaturedProperties, FeaturedPropertiesSkeleton } from "@/frontend/components/home/featured-properties";
import { HomesForRent, HomesForRentSkeleton } from "@/frontend/components/home/homes-for-rent";
import { BudgetHomes, PRICE_PACKAGES } from "@/frontend/components/home/budget-homes";
import { ClosingCards } from "@/frontend/components/home/closing-cards";
import { DistrictRatingsStrip } from "@/frontend/components/home/district-ratings";
import { HomeHero } from "@/frontend/components/home/home-hero";
import { HotDeals } from "@/frontend/components/home/hot-deals";
import { OfferBanners } from "@/frontend/components/home/offer-banners";
import { PremiumPartners } from "@/frontend/components/home/premium-partners";
import { AboutOchworld } from "@/frontend/components/home/about-ochworld";
import { getHomeDistricts } from "@/backend/explore/queries";
import { countListingsUpTo, getFavouriteIds, getHotDeals, getPremiumPartners, searchProperties } from "@/backend/properties/queries";
import type { PropertyCardData } from "@/shared/properties/types";

/**
 * Homepage from the owner's 15 Dec 2026 design ("Buy Smart. Invest Safely"):
 * hero with search, hot deals, affordable packages, large sliding offer banners,
 * featured, homes for rent, district rating (with SnapMap), partners, and the
 * landmarks / legal row. The "Show homes near" bar was removed (owner, 18 Dec
 * 2026): signed-in users are asked about location once (LocationPrompt) and
 * can change it in Account settings. Visitors never need an account to browse.
 */
export default async function HomePage() {
  // Every loader below is safe: a failure leaves its section out (or empty)
  // rather than breaking the page.
  const [deals, counts, homeDistricts, partners, packages] = await Promise.all([
    getHotDeals(8),
    countListingsUpTo([PRICE_PACKAGES[0]]).catch((error) => {
      console.error(error);
      return {} as Record<number, number | null>;
    }),
    getHomeDistricts(4),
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

  return (
    <main className="pb-8 sm:pb-12">
      <HomeHero underTwoMillion={counts[PRICE_PACKAGES[0]] ?? null} />
      <HotDeals deals={deals} favouriteIds={favouriteIds} />
      <BudgetHomes packages={packages} favouriteIds={favouriteIds} />
      <OfferBanners />
      <Suspense fallback={<FeaturedPropertiesSkeleton />}>
        <FeaturedProperties />
      </Suspense>
      {/* Added at the owner's request (11 Dec); in the 15 Dec design too. */}
      <Suspense fallback={<HomesForRentSkeleton />}>
        <HomesForRent />
      </Suspense>
      <DistrictRatingsStrip districts={homeDistricts} />
      {/* Owner, 19 Dec 2026: no Premium Partners on phones. */}
      <div className="hidden sm:block">
        <PremiumPartners partners={partners} />
      </div>
      <ClosingCards />
      <AboutOchworld />
    </main>
  );
}
