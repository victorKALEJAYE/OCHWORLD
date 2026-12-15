import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Map as MapIcon, Stamp, TreePine } from "lucide-react";
import { MediaBackground } from "@/components/brand/media-background";
import { ErrorState } from "@/components/feedback/error-state";
import { DistrictGrid } from "@/components/directory/district-grid";
import { DistrictFeatureCard } from "@/components/explore/district-feature-card";
import { explorePhoto, exploreVideo } from "@/config/photos";
import { getDistrict, getDistrictRatings, getTopRatedDistricts, type DistrictRatings } from "@/server/explore/queries";
import { getDistricts } from "@/server/properties/queries";
import type { DistrictSummary } from "@/shared/properties/types";
import { MobilePageBar } from "@/components/layout/mobile-page-bar";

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

/** Shown until the team has rated districts (the owner's mockup features these two). */
const FEATURED_FALLBACK = ["maitama", "wuse-ii"];

/**
 * Explore Abuja hub (owner's 10 Dec 2026 mockup): photo hero, three guide
 * cards, then the two best-rated districts in detail (Maitama and Wuse II
 * before any are rated). Every district is still reachable from those cards,
 * and from the "All districts" list at the bottom.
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
      <MobilePageBar title="Explore Abuja" subtitle="District intelligence" />
      <main className="mx-auto max-w-content px-4 pb-12 pt-4 sm:px-6 sm:pt-6">
        <section className="relative isolate flex min-h-[230px] flex-col justify-end overflow-hidden rounded-2xl bg-black p-5 text-white shadow-card sm:min-h-[320px] sm:p-9">
          <MediaBackground photo={explorePhoto} video={exploreVideo} tint="bg-black/30" priority />
          <div className="glass-dark w-fit max-w-3xl rounded-2xl p-4 sm:p-6">
            <span className="glass-dark inline-flex w-fit rounded-full px-3 py-0.5 text-xs font-semibold text-brand-gold">Abuja Master Plan</span>
            <h1 className="mt-3 max-w-2xl font-display text-[1.7rem] font-extrabold leading-[1.1] sm:text-5xl">
              <span className="sm:hidden">FCT Districts & Cadastral Zones</span>
              <span className="hidden sm:inline">Explore Abuja Districts & Cadastral Zones</span>
            </h1>
            <p className="mt-3 hidden max-w-2xl text-white/85 sm:block">
              Understand how the FCT is planned, land-use designations and approvals, the city&apos;s attractions, and how our team rates each
              district before you buy or rent.
            </p>
          </div>
        </section>

        <Link
          href="/areas/map"
          className="mt-4 flex items-center justify-between gap-4 rounded-2xl bg-black p-4 text-white shadow-card transition-colors hover:bg-black/90 sm:mt-6 sm:p-5"
        >
          <span className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-gold text-black">
              <MapIcon className="size-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block font-display text-lg font-bold text-brand-gold">Open SnapMap</span>
              <span className="block text-sm text-white/75">Every area on one map: homes listed, hot deals, landmarks and ratings.</span>
            </span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-brand-gold" aria-hidden="true" />
        </Link>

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

        {/* Not in the mockup, but the only full list of districts: the homepage, district pages and Explore tabs link here. */}
        <section id="districts" className="mt-10 scroll-mt-20 lg:scroll-mt-48">
          <h2 className="text-xl font-bold sm:text-2xl">All districts</h2>
          <div className="mt-4">{districts ? <DistrictGrid districts={districts} /> : <ErrorState />}</div>
        </section>
      </main>
    </>
  );
}
