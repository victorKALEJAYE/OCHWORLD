import Image from "next/image";
import Link from "next/link";
import { districtPhoto } from "@/shared/config/photos";
import { DISTRICT_PROFILES } from "@/shared/content/explore/districts";
import { overallScore } from "@/shared/explore/constants";
import type { DistrictRatings } from "@/backend/explore/queries";
import { propertiesHref } from "@/shared/properties/filters";
import { cn } from "@/shared/utils";

/** "4.2 ★" pill, or "Not rated yet". */
function ScoreBadge({ score, className }: { score: number | null; className?: string }) {
  if (score === null) {
    return <span className={cn("shrink-0 text-[0.7rem] font-semibold text-muted-foreground", className)}>Not rated yet</span>;
  }
  return (
    <span aria-label={`${score.toFixed(1)} out of 5`} className={cn("shrink-0 rounded-full bg-black px-2.5 py-0.5 text-xs font-bold text-brand-gold", className)}>
      {score.toFixed(1)} ★
    </span>
  );
}

/** The six tiles, in the mockup's order. */
const TILES = ["security", "road_access", "electricity", "flood_safety", "lifestyle", "traffic_flow"] as const;

/** Short labels for the score tiles (full names and help live on the district page). */
const SHORT: Record<string, string> = {
  security: "Security",
  road_access: "Road Access",
  electricity: "Electricity",
  infrastructure: "Amenities",
  lifestyle: "Lifestyle",
  flood_safety: "Flood Safety",
  traffic_flow: "Traffic Flow",
};

/**
 * Large district card from the owner's Explore Abuja mockup: photo with the
 * phase, name with the overall team score, summary, six category scores
 * ("—" until rated), and "See Properties Available".
 */
export function DistrictFeatureCard({ name, slug, ratings }: { name: string; slug: string; ratings: DistrictRatings }) {
  const profile = DISTRICT_PROFILES[slug];
  const photo = districtPhoto(slug);
  const overall = overallScore(Object.fromEntries(Object.entries(ratings).map(([k, v]) => [k, v?.score])));
  const scored = TILES.filter((v) => ratings[v]);

  return (
    <article className="panel flex h-full flex-col overflow-hidden">
      <Link href={`/areas/${slug}`} className="relative hidden aspect-[16/7] bg-muted sm:block">
        {photo && <Image src={photo} alt="" fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />}
        {profile && <span className="absolute left-4 top-4 rounded-full bg-black/80 px-3 py-1 text-xs font-bold text-brand-gold">{profile.phase}</span>}
      </Link>
      <div className="flex flex-1 flex-col p-5 sm:p-7">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-xl font-extrabold sm:text-2xl">
              <Link href={`/areas/${slug}`} className="hover:underline">
                {/district$/i.test(name) ? name : `${name} District`}
              </Link>
            </h3>
            {profile && <p className="mt-0.5 text-sm font-semibold text-primary-ink sm:hidden">{profile.phase}</p>}
          </div>
          <ScoreBadge score={overall} className="mt-1" />
        </div>
        {profile && <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{profile.summary}</p>}

        <dl className="mt-4 grid grid-cols-2 gap-2.5">
          {TILES.map((value) => {
            const score = ratings[value]?.score;
            return (
              <div key={value} className="flex items-center justify-between rounded-xl bg-muted px-3 py-2.5 text-sm">
                <dt>{SHORT[value]}</dt>
                <dd className={score ? "font-bold" : "text-muted-foreground"}>{score ? score.toFixed(1) : "—"}</dd>
              </div>
            );
          })}
        </dl>
        {scored.length === 0 && <p className="mt-2 text-xs text-muted-foreground">Scores from the OCHWORLD team are coming soon.</p>}

        <Link
          href={propertiesHref({ district: slug })}
          className="mt-5 inline-flex w-full items-center justify-center rounded-full bg-black px-5 py-2.5 text-sm font-bold text-white hover:bg-black/85 sm:w-fit"
        >
          See Properties Available
        </Link>
      </div>
    </article>
  );
}
