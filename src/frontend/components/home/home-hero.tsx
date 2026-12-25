import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { HeroSlideshow } from "@/frontend/components/brand/hero-slideshow";
import { MediaBackground } from "@/frontend/components/brand/media-background";
import { PriceOptions } from "@/frontend/components/search/price-options";
import { Select } from "@/frontend/components/ui/select";
import { heroPhoto, heroSlides, heroVideo } from "@/shared/config/photos";
import { titleCheckHref } from "@/shared/config/site";

/**
 * Hero from the owner's 15 Dec 2026 design: one wide photo banner with the
 * headline and, on laptops, a search bar (place, buy or rent, budget). A plain
 * GET form to /properties, so it works without JavaScript. Phones keep the
 * header search and a "Browse Listings" button.
 */
export function HomeHero(_props: { underTwoMillion: number | null }) {
  // Owner, 21 Dec 2026: one message per picture, changing with it.
  const captions = [
    // Owner, 21 Dec 2026 (latest wording): gold start, white rest.
    { title: "Buy. Rent. Invest. Find Your Place in Abuja Without Stress.", accent: "Buy. Rent. Invest." },
    {
      title: "Legal Support for Every Step of Your Property Journey",
      accent: "Legal Support",
      text: "For added peace of mind.",
    },
  ];
  return (
    <section className="mx-auto max-w-content px-4 pt-4 sm:px-6 sm:pt-6">
      <div className="relative isolate flex min-h-[230px] flex-col justify-end overflow-hidden rounded-3xl bg-black p-5 text-white shadow-card sm:min-h-[340px] sm:p-8 lg:min-h-[400px] lg:p-10">
        {heroVideo ? (
          <MediaBackground photo={heroPhoto} video={heroVideo} tint="bg-black/50" priority />
        ) : (
          <HeroSlideshow slides={heroSlides} captions={captions} tint="bg-black/55" />
        )}
        {heroVideo && (
          <>
            <h1 className="max-w-xl font-display text-[1.6rem] font-extrabold leading-[1.12] sm:text-4xl lg:text-5xl">{captions[0].title}</h1>

          </>
        )}

        {/* Phones and tablets: buttons (the header has the search box) */}
        <div className="mt-4 flex flex-wrap gap-2 lg:hidden">
          <Link
            href="/properties"
            className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90"
          >
            Browse Listings <ArrowRight className="hidden size-4 sm:block" aria-hidden="true" />
          </Link>
          <Link
            href={titleCheckHref}
            className="hidden items-center rounded-full border border-white/60 px-4 py-2 text-sm font-bold hover:bg-white/10 sm:inline-flex"
          >
            Verify Title
          </Link>
        </div>

        {/* Laptops: search in the banner */}
        <form
          action="/properties"
          method="get"
          role="search"
          aria-label="Search homes"
          className="mt-6 hidden max-w-4xl items-center gap-2 rounded-full bg-white p-1.5 pl-5 text-black shadow-elevated lg:flex"
        >
          <Search className="size-5 shrink-0 text-primary-ink" aria-hidden="true" />
          <label htmlFor="hero-place" className="sr-only">
            Area, estate or street
          </label>
          <input
            id="hero-place"
            name="q"
            autoComplete="off"
            placeholder="Search Maitama, Wuse II, Jahi, Kubwa…"
            className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-neutral-500"
          />
          <span className="h-6 w-px bg-border" aria-hidden="true" />
          <label htmlFor="hero-listing" className="sr-only">
            Buy or rent
          </label>
          <Select id="hero-listing" name="listing" defaultValue="" className="h-10 w-36 border-transparent bg-transparent px-2 hover:border-transparent">
            <option value="">Buy or rent</option>
            <option value="sale">Buy (own a home)</option>
            <option value="rent">Rent</option>
          </Select>
          <span className="h-6 w-px bg-border" aria-hidden="true" />
          <label htmlFor="hero-budget" className="sr-only">
            Budget
          </label>
          <Select id="hero-budget" name="maxPrice" defaultValue="" className="h-10 w-36 border-transparent bg-transparent px-2 hover:border-transparent">
            <PriceOptions anyLabel="Any budget" />
          </Select>
          <button
            type="submit"
            className="h-11 shrink-0 rounded-full bg-black px-7 text-sm font-bold text-brand-gold transition-colors hover:bg-black/85"
          >
            Search
          </button>
        </form>
      </div>
    </section>
  );
}
