import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { SnapMap } from "@/frontend/components/explore/snap-map";
import { MobilePageBar } from "@/frontend/components/layout/mobile-page-bar";
import { getMapData, getSavedMapHomes } from "@/backend/explore/queries";

export const metadata: Metadata = {
  title: "Explore Abuja: SnapMap",
  description:
    "Abuja on one map: the FCT, every zone with homes listed, district ratings, landmarks, cadastral phases, parks, restaurants, cafés, hospitals, schools, shops, banks and hotels.",
};

/**
 * Explore Abuja is the map (owner, 16 Dec 2026): SnapMap with the tabs The
 * FCT, All Zones, District Rating, Landmarks, Cadastrals, Parks, Saved,
 * Restaurants, Café, Hospitals, Schools, Shops, Banks and Hotels. The district list and guides are at /areas/districts.
 * Map-first (owner, 18 Dec 2026): nothing around the map; lists, details and
 * notes live in the sheet over it. Home pins load for the part in view.
 */
export default async function ExplorePage() {
  const [data, saved] = await Promise.all([
    getMapData().catch((error) => {
      console.error(error);
      return null;
    }),
    getSavedMapHomes().catch((error) => {
      console.error(error);
      return null;
    }),
  ]);

  return (
    <>
      <MobilePageBar title="Explore Abuja" subtitle="SnapMap" />
      <main className="mx-auto max-w-content px-4 sm:px-6 sm:pb-8 sm:pt-6">
        <div className="mb-4 hidden items-end justify-between gap-4 sm:flex">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary-ink">Explore Abuja</p>
            <h1 className="font-display text-3xl font-extrabold">SnapMap</h1>
          </div>
          <Link href="/areas/districts" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-primary-ink hover:underline">
            Districts &amp; guides <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <h1 className="sr-only sm:hidden">Explore Abuja: SnapMap</h1>
        {data && data.areas.length > 0 ? <SnapMap areas={data.areas} landmarks={data.landmarks} saved={saved} /> : <ErrorState />}
      </main>
    </>
  );
}
