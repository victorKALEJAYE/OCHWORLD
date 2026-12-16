"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronRight, MapPin } from "lucide-react";
import { ScoreBadge } from "@/frontend/components/explore/score-badge";
import { RATING_CATEGORIES } from "@/shared/explore/constants";
import type { HomeDistrict } from "@/backend/explore/queries";
import { pluralize } from "@/shared/format";
import { propertiesHref } from "@/shared/properties/filters";
import { cn } from "@/shared/utils";

/**
 * "District Rating" from the owner's 15 Dec 2026 design: a list of districts
 * (chips on phones) beside the chosen one's team scores, with a link to
 * SnapMap. Scores are the OCHWORLD team's, out of 5; unrated districts say so.
 */
export function DistrictRatingsStrip({ districts }: { districts: HomeDistrict[] }) {
  const [slug, setSlug] = useState(districts[0]?.slug);
  const current = districts.find((d) => d.slug === slug) ?? districts[0];
  if (!current) return null;
  const scored = RATING_CATEGORIES.filter((c) => current.ratings[c.value]);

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
                    </span>
                    {d.score !== null && (
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold", active ? "bg-brand-gold text-black" : "bg-black text-brand-gold")}>
                        {d.score.toFixed(1)} ★
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="rounded-2xl border p-4 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                {current.phase && <span className="pill">{current.phase}</span>}
                <h3 className="mt-2 font-display text-xl font-extrabold sm:text-2xl">{current.name}</h3>
                {current.summary && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{current.summary}</p>}
              </div>
              <div className="shrink-0 text-right">
                <p className="text-xs text-muted-foreground">Overall score</p>
                {current.score !== null ? (
                  <p className="font-display text-3xl font-extrabold text-primary-ink sm:text-4xl">{current.score.toFixed(1)}</p>
                ) : (
                  <ScoreBadge score={null} />
                )}
              </div>
            </div>

            {scored.length > 0 ? (
              <dl className="mt-5 grid gap-x-6 gap-y-4 sm:grid-cols-2">
                {scored.map(({ value, label }) => {
                  const score = current.ratings[value]!.score;
                  return (
                    <div key={value}>
                      <div className="flex justify-between text-sm">
                        <dt>{label}</dt>
                        <dd className="font-bold">{score}/5</dd>
                      </div>
                      <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted">
                        <span className={cn("block h-full rounded-full", value === "flood_safety" ? "bg-success" : "bg-primary")} style={{ width: `${(score / 5) * 100}%` }} />
                      </span>
                    </div>
                  );
                })}
              </dl>
            ) : (
              <p className="mt-5 rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
                The OCHWORLD team hasn&apos;t rated {current.name} yet. See what it&apos;s like on its area page.
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <MapPin className="size-4 text-primary-ink" aria-hidden="true" /> {pluralize(current.listingCount, "home")} listed
              </p>
              <span className="flex gap-2">
                {current.listingCount > 0 && (
                  <Link href={propertiesHref({ district: current.slug })} className="rounded-full border px-4 py-2 text-sm font-bold hover:border-primary">
                    See homes
                  </Link>
                )}
                <Link href={`/areas/${current.slug}`} className="inline-flex items-center gap-1 rounded-full bg-black px-4 py-2 text-sm font-bold text-brand-gold hover:bg-black/85">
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
