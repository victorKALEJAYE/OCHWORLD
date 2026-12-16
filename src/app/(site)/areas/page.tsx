import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { SnapMap } from "@/frontend/components/explore/snap-map";
import { MobilePageBar } from "@/frontend/components/layout/mobile-page-bar";
import { getMapData, getSavedHomeSlugs } from "@/backend/explore/queries";

export const metadata: Metadata = {
  title: "Explore Abuja: SnapMap",
  description:
    "Abuja on one map: the FCT, every zone with homes listed, district ratings, landmarks, cadastral phases, parks, restaurants and cafés.",
};

/**
 * Explore Abuja is the map (owner, 16 Dec 2026): SnapMap with the tabs The
 * FCT, All Zones, District Rating, Landmarks, Cadastrals, Parks, Saved,
 * Restaurants and Café. The district list and guides are at /areas/districts.
 */
export default async function ExplorePage() {
  const [data, saved] = await Promise.all([
    getMapData().catch((error) => {
      console.error(error);
      return null;
    }),
    getSavedHomeSlugs().catch((error) => {
      console.error(error);
      return null;
    }),
  ]);

  const guidesLink = (
    <Link href="/areas/districts" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-primary-ink hover:underline">
      Districts &amp; guides <ChevronRight className="size-4" aria-hidden="true" />
    </Link>
  );

  return (
    <>
      <MobilePageBar title="Explore Abuja" subtitle="SnapMap" />
      <main className="mx-auto max-w-content space-y-4 px-4 pb-12 pt-4 sm:px-6 sm:pt-6">
        <div className="hidden items-end justify-between gap-4 sm:flex">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary-ink">Explore Abuja</p>
            <h1 className="font-display text-3xl font-extrabold">SnapMap</h1>
          </div>
          {guidesLink}
        </div>
        <h1 className="sr-only sm:hidden">Explore Abuja: SnapMap</h1>
        {data && data.areas.length > 0 ? (
          <SnapMap areas={data.areas} landmarks={data.landmarks} homes={data.homes} saved={saved} />
        ) : (
          <ErrorState />
        )}
        <div className="sm:hidden">{guidesLink}</div>
        <p className="text-xs text-muted-foreground">
          Areas are placed at their approximate centre. Home pins show roughly where a home is, within a few hundred metres, never the exact
          building; red pins are hot deals. Bubbles grow with the number of homes listed; stars are the OCHWORLD team&apos;s ratings out of 5.
          Parks, restaurants and cafés come from OpenStreetMap. SnapMap doesn&apos;t use your location.
        </p>
      </main>
    </>
  );
}
