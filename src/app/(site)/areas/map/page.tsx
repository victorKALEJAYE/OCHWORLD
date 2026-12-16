import type { Metadata } from "next";
import Link from "next/link";
import { ErrorState } from "@/components/feedback/error-state";
import { SnapMap } from "@/components/explore/snap-map";
import { MobilePageBar } from "@/components/layout/mobile-page-bar";
import { getMapData } from "@/server/explore/queries";

export const metadata: Metadata = {
  title: "SnapMap: Abuja areas at a glance",
  description: "Every Abuja area on one map: how many homes are listed, hot deals, landmarks, master-plan phases and the OCHWORLD team's ratings.",
};

/** SnapMap (owner's 15 Dec 2026 design; a street map since Phase 19, approximate home pins since migration 29). */
export default async function SnapMapPage() {
  const data = await getMapData().catch((error) => {
    console.error(error);
    return null;
  });

  return (
    <>
      <MobilePageBar title="SnapMap" subtitle="Abuja at a glance" backHref="/areas" />
      <main className="mx-auto max-w-content space-y-4 px-4 pb-12 pt-4 sm:px-6 sm:pt-6">
        <div className="hidden items-end justify-between gap-4 sm:flex">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary-ink">Explore Abuja</p>
            <h1 className="font-display text-3xl font-extrabold">SnapMap</h1>
          </div>
          <Link href="/areas" className="text-sm font-semibold text-primary-ink hover:underline">
            ← All about Abuja&apos;s areas
          </Link>
        </div>
        <h1 className="sr-only sm:hidden">SnapMap</h1>
        {data && data.areas.length > 0 ? <SnapMap areas={data.areas} landmarks={data.landmarks} homes={data.homes} /> : <ErrorState />}
        <p className="text-xs text-muted-foreground">
          Areas are placed at their approximate centre. Home pins show roughly where a home is, within a few hundred metres, never the exact
          building; zoom in or tap an area to see them. Bubbles grow with the number of homes listed;
          stars are the OCHWORLD team&apos;s ratings out of 5. SnapMap doesn&apos;t use your location.
        </p>
      </main>
    </>
  );
}
