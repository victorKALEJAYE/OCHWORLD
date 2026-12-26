import type { Metadata } from "next";
import Link from "next/link";
import { Map as MapIcon, Stamp, TreePine } from "lucide-react";
import { ExploreNav } from "@/frontend/components/explore/explore-nav";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { DistrictGrid } from "@/frontend/components/directory/district-grid";
import { DistrictFeatureCard } from "@/frontend/components/explore/district-feature-card";
import { getDistrict, getDistrictRatings, getTopRatedDistricts, type DistrictRatings } from "@/backend/explore/queries";
import { getDistricts } from "@/backend/properties/queries";
import type { DistrictSummary } from "@/shared/properties/types";
import { MobilePageBar } from "@/frontend/components/layout/mobile-page-bar";

export const metadata: Metadata = {
  title: "Abuja districts & guides",
  description: "Every Abuja district, how the city is planned, what to see, and the OCHWORLD team's district ratings.",
};

const GUIDES = [
  {
    href: "/areas/master-plan#structure",
    icon: MapIcon,
    title: "FCT Structure & Cadastral Zones",
    text: "Why Abuja was planned in phases, districts and satellite towns, with residential, commercial and green-belt zones.",
  },
  {
    href: "/areas/master-plan#approvals",
    icon: Stamp,
    title: "Land-Use & Planning Approvals",
    text: "How land-use designations, development control and building plan approvals protect what you buy.",
  },
  {
    href: "/areas/attractions",
    icon: TreePine,
    title: "City Attractions & Lifestyle",
    text: "Aso Rock, Millennium Park, Jabi Lake, the National Mosque and more across the capital.",
  },
];

/** Shown until the team has rated districts (the owner's mockup features these two). */
const FEATURED_FALLBACK = ["maitama", "wuse-ii"];

/**
 * Districts & guides (was the Explore Abuja hub until 16 Dec 2026, when the
 * owner made the map the Explore page): the three guides, the two best-rated
 * districts in detail (Maitama and Wuse II before any are rated) and every
 * district. Reached from the map's "Districts & guides" link.
 */
export default async function DistrictsPage() {
  let districts: DistrictSummary[] | null = null;
  try {
    districts = await getDistricts();
  } catch (error) {
    console.error(error);
  }

  // Two featured districts: best rated, else busiest.
  const rated = await getTopRatedDistricts(2);
  const picks =
    rated.length > 0
      ? rated.map((d) => ({ name: d.name, slug: d.slug }))
      : FEATURED_FALLBACK.map((slug) => (districts ?? []).find((d) => d.slug === slug)).filter((d): d is DistrictSummary => Boolean(d));
  const featured = await Promise.all(
    picks.map(async (d) => ({
      ...d,
      ratings: await getDistrict(d.slug)
        .then((row) => (row ? getDistrictRatings(row.id) : {}))
        .catch((): DistrictRatings => ({})),
    }))
  );

  return (
    <>
      <MobilePageBar title="Districts & guides" subtitle="Explore Abuja" backHref="/areas" />
      <ExploreNav active="districts" />
      <main className="mx-auto max-w-content px-4 pb-12 pt-4 sm:px-6 sm:pt-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary-ink">
              <Link href="/areas" className="hover:underline">
                Explore Abuja
              </Link>
            </p>
            <h1 className="font-display text-2xl font-extrabold sm:text-3xl">Districts &amp; guides</h1>
          </div>
          <Link href="/areas" className="inline-flex items-center gap-1 text-sm font-semibold text-primary-ink hover:underline">
            <MapIcon className="size-4" aria-hidden="true" /> Back to the map
          </Link>
        </div>

        <ul className="mt-4 grid gap-4 sm:mt-6 md:grid-cols-3">
          {GUIDES.map(({ href, icon: Icon, title, text }) => (
            <li key={href}>
              <Link href={href} className="panel flex h-full gap-4 p-5 transition-colors hover:border-primary md:flex-col md:p-6">
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-black text-brand-gold md:bg-black">
                  <Icon className="size-6" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-lg font-bold">{title}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{text}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>

        {featured.length > 0 && (
          <ul className="mt-4 grid gap-4 sm:mt-6 sm:gap-6 lg:grid-cols-2">
            {featured.map((d) => (
              <li key={d.slug}>
                <DistrictFeatureCard name={d.name} slug={d.slug} ratings={d.ratings} />
              </li>
            ))}
          </ul>
        )}

        {/* Not in the mockup, but the only full list of districts: the homepage, district pages and Explore tabs link here. */}
        <section id="districts" className="mt-10 scroll-mt-20 lg:scroll-mt-48">
          <h2 className="text-xl font-bold sm:text-2xl">All districts</h2>
          <div className="mt-4">{districts ? <DistrictGrid districts={districts} /> : <ErrorState />}</div>
        </section>
      </main>
    </>
  );
}
