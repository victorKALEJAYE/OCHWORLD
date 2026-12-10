import type { Metadata } from "next";
import Link from "next/link";
import { Map as MapIcon, Stamp, TreePine } from "lucide-react";
import { MediaBackground } from "@/components/brand/media-background";
import { DistrictGrid } from "@/components/directory/district-grid";
import { DistrictFeatureCard } from "@/components/explore/district-feature-card";
import { ExploreNav } from "@/components/explore/explore-nav";
import { ErrorState } from "@/components/feedback/error-state";
import { MobilePageBar } from "@/components/layout/mobile-page-bar";
import { explorePhoto, exploreVideo } from "@/config/photos";
import { getDistrict, getDistrictRatings, getTopRatedDistricts, type DistrictRatings } from "@/lib/explore/queries";
import { getDistricts } from "@/lib/properties/queries";
import type { DistrictSummary } from "@/lib/properties/types";

export const metadata: Metadata = {
  title: "Explore Abuja",
  description: "How Abuja is planned, what to see, and what each district is like, with properties available in each.",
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

/**
 * Explore Abuja hub (owner's 10 Dec 2026 mockup): photo hero, three guide
 * cards, the two best-rated districts in detail (or the two busiest before
 * any are rated), then every district.
 */
export default async function AreasPage() {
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
      : [...(districts ?? [])].sort((a, b) => b.listingCount - a.listingCount).slice(0, 2);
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
      <MobilePageBar title="Explore Abuja" subtitle="District intelligence" />
      <ExploreNav active="overview" />
      <main className="mx-auto max-w-content px-4 pb-12 pt-4 sm:px-6 sm:pt-6">
        <section className="relative isolate flex min-h-[230px] flex-col justify-end overflow-hidden rounded-2xl bg-black p-5 text-white shadow-card sm:min-h-[320px] sm:p-9">
          <MediaBackground photo={explorePhoto} video={exploreVideo} tint="bg-black/55" priority />
          <span className="pill">Abuja Master Plan</span>
          <h1 className="mt-3 max-w-2xl font-display text-[1.7rem] font-extrabold leading-[1.1] sm:text-5xl">
            <span className="sm:hidden">FCT Districts & Cadastral Zones</span>
            <span className="hidden sm:inline">Explore Abuja Districts & Cadastral Zones</span>
          </h1>
          <p className="mt-3 hidden max-w-2xl text-white/85 sm:block">
            Understand how the FCT is planned, land-use designations and approvals, the city&apos;s attractions, and how our team rates each
            district before you buy or rent.
          </p>
        </section>

        <ul className="mt-4 grid gap-4 sm:mt-6 md:grid-cols-3">
          {GUIDES.map(({ href, icon: Icon, title, text }, i) => (
            <li key={href} className={i > 0 ? "hidden md:block" : undefined}>
              <Link href={href} className="panel flex h-full gap-4 p-5 transition-colors hover:border-primary md:flex-col md:p-6">
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-black text-brand-gold md:bg-black">
                  <Icon className="size-6" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-lg font-bold">
                    <span className="md:hidden">Master Plan Overview</span>
                    <span className="hidden md:inline">{title}</span>
                  </span>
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

        <section id="districts" className="mt-10 scroll-mt-20 lg:scroll-mt-48">
          <h2 className="text-xl font-bold sm:text-2xl">All districts</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Pick a district for its profile, map, location rating and the properties available there.
          </p>
          <div className="mt-5">{districts ? <DistrictGrid districts={districts} /> : <ErrorState />}</div>
        </section>
      </main>
    </>
  );
}
