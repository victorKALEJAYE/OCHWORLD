"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronRight, MapPin } from "lucide-react";
import { RatingLine } from "@/frontend/components/explore/rating-line";
import { RATING_INTRO, RATING_SOURCE } from "@/shared/explore/constants";
import type { HomeDistrict } from "@/backend/explore/queries";
import { pluralize } from "@/shared/format";
import { areaMapHref } from "@/shared/explore/map";
import { propertiesHref } from "@/shared/properties/filters";
import { cn } from "@/shared/utils";

/**
 * "District Rating" from the owner's 15 Dec 2026 design: a list of districts
 * (chips on phones) beside the chosen one, with a link to SnapMap. The
 * OCHWORLD team's rating is one yellow line; an unrated district shows none.
 */
export function DistrictRatingsStrip({ districts }: { districts: HomeDistrict[] }) {
  const [slug, setSlug] = useState(districts[0]?.slug);
  const current = districts.find((d) => d.slug === slug) ?? districts[0];
  if (!current) return null;
  const anyRated = districts.some((d) => d.score !== null);

  return (
    <section className="mx-auto mt-8 max-w-content px-4 sm:mt-12 sm:px-6" aria-labelledby="district-rating">
      <div className="panel p-4 sm:p-6">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <p className="flex items-center gap-1.5 text-[0.65rem] font-bold uppercase tracking-[0.16em] text-primary-ink sm:text-xs">
              <span className="size-2 rounded-full bg-success" aria-hidden="true" /> Abuja liveability index
            </p>
            <h2 id="district-rating" className="text-lg font-bold sm:text-2xl">
              District Rating
            </h2>
          </div>
          <Link href="/areas" className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-primary-ink hover:underline sm:text-sm">
            <span className="sm:hidden">SnapMap</span>
            <span className="hidden sm:inline">Open interactive SnapMap</span>
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </div>

        {/* Same as the map (owner, 28 Dec 2026): his sentence, then one yellow line each. Shown once a district is rated. */}
        {anyRated && (
          <div className="mb-4 max-w-3xl space-y-1">
            <p className="text-sm font-semibold leading-snug sm:text-base">{RATING_INTRO}</p>
            <p className="text-xs text-muted-foreground">{RATING_SOURCE}</p>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-[22rem_1fr] lg:gap-6">
          {/* Phones: chips. Laptops: cards. */}
          <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden">
            {districts.map((d) => {
              const active = d.slug === current.slug;
              return (
                <li key={d.slug} className="shrink-0">
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSlug(d.slug)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-full border px-3 py-1.5 text-left text-sm font-semibold transition-colors lg:rounded-2xl lg:p-3",
                      active ? "border-black bg-black text-white" : "bg-card hover:border-primary"
                    )}
                  >
                    <span className="relative hidden size-11 shrink-0 overflow-hidden rounded-xl bg-muted lg:block">
                      {d.photo && <Image src={d.photo} alt="" fill sizes="44px" className="object-cover" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{d.name}</span>
                      <span className={cn("hidden truncate text-xs font-normal lg:block", active ? "text-white/70" : "text-muted-foreground")}>
                        {d.phase ? `${d.phase} · ` : ""}
                        {pluralize(d.listingCount, "home")}
                      </span>
                      {d.score !== null && <RatingLine score={d.score} showNumber className="mt-1.5 hidden lg:block" />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Owner, 19 Dec 2026: condensed; an unrated district shows no score box or "not rated" note. */}
          <div className="rounded-2xl border p-4 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                {current.phase && <span className="pill">{current.phase}</span>}
                <h3 className="mt-2 font-display text-xl font-extrabold sm:text-2xl">{current.name}</h3>
                {current.summary && <p className="mt-1 line-clamp-1 text-sm text-muted-foreground sm:line-clamp-2">{current.summary}</p>}
              </div>
            </div>

            {current.score !== null && <RatingLine score={current.score} showNumber className="mt-5" />}

            <div className={cn("flex flex-wrap items-center justify-between gap-3", current.score !== null ? "mt-5 border-t pt-4" : "mt-3")}>
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <MapPin className="size-4 text-primary-ink" aria-hidden="true" /> {pluralize(current.listingCount, "home")} listed
              </p>
              <span className="flex gap-2">
                {current.listingCount > 0 && (
                  <Link href={propertiesHref({ district: current.slug })} className="rounded-full border px-4 py-2 text-sm font-bold hover:border-primary">
                    See homes
                  </Link>
                )}
                <Link href={areaMapHref(current.slug)} className="inline-flex items-center gap-1 rounded-full bg-black px-4 py-2 text-sm font-bold text-brand-gold hover:bg-black/85">
                  Explore district <ChevronRight className="size-4" aria-hidden="true" />
                </Link>
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
