import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { SnapMap } from "@/frontend/components/explore/snap-map";
import { mapsBrowserKey } from "@/backend/integrations/google-embed";
import { getMapData, getSavedMapHomes } from "@/backend/explore/queries";

export const metadata: Metadata = {
  title: "Explore Abuja: SnapMap",
  description:
    "Abuja on one map: the FCT, every zone with homes listed, district ratings, landmarks, cadastral phases, parks, restaurants, cafés, hospitals, schools, shops, banks and hotels.",
};

type Props = { searchParams: Promise<{ area?: string | string[]; tab?: string | string[] }> };

/**
 * Explore Abuja is the map (owner, 16 Dec 2026): SnapMap with the tabs The
 * FCT, All Zones, District Rating, Landmarks, Cadastrals, Parks, Saved,
 * Restaurants, Café, Hospitals, Schools, Shops, Banks and Hotels. It is the only Explore page
 * (owner, 26 Dec 2026): `?area=jabi` opens on an area, `?tab=fct` on About Abuja;
 * the old district and guide pages redirect here (next.config.ts).
 * Map-first (owner, 18 Dec 2026): nothing around the map; lists, details and
 * notes live in the sheet over it. Home pins load for the part in view.
 * The map is the whole page (owner, 25 Dec 2026): no header, footer, bottom bar
 * or search, just a back button to the homepage (see the (map) layout).
 */
export default async function ExplorePage({ searchParams }: Props) {
  const [{ area, tab }, data, saved] = await Promise.all([
    searchParams,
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
    <main className="relative min-h-dvh bg-[#14120f]">
      <h1 className="sr-only">Explore Abuja: SnapMap</h1>
      <Link
        href="/"
        aria-label="Back to the homepage"
        title="Back to the homepage"
        className="absolute left-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-50 grid size-11 place-items-center rounded-full border border-white/10 bg-black/80 text-white shadow-lg shadow-black/40 backdrop-blur-md hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold sm:left-4"
      >
        <ArrowLeft className="size-5" aria-hidden="true" />
      </Link>
      {data && data.areas.length > 0 ? (
        <SnapMap
          areas={data.areas}
          landmarks={data.landmarks}
          saved={saved}
          googleKey={mapsBrowserKey()}
          initialArea={data.areas.find((a) => a.slug === area)?.slug}
          initialTab={tab === "fct" || tab === "landmarks" ? tab : undefined}
        />
      ) : (
        <div className="dark mx-auto max-w-content px-4 pt-24 text-foreground sm:px-6">
          <ErrorState />
        </div>
      )}
    </main>
  );
}
