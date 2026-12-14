import Link from "next/link";
import { DISTRICT_PROFILES } from "@/content/explore/districts";
import type { RatedDistrict } from "@/server/explore/queries";
import type { DistrictSummary } from "@/shared/properties/types";
import { cn } from "@/shared/utils";
import { HomeSection } from "@/components/home/section-frame";
import { ScoreBadge } from "@/components/explore/score-badge";

// Abuja district ratings

export function DistrictRatingsStrip({ rated, fallback }: { rated: RatedDistrict[]; fallback: DistrictSummary[] }) {
  const items =
    rated.length > 0
      ? rated.slice(0, 4).map((d) => ({ name: d.name, slug: d.slug, score: d.score as number | null }))
      : fallback.slice(0, 4).map((d) => ({ name: d.name, slug: d.slug, score: null }));
  if (items.length === 0) return null;
  return (
    <HomeSection eyebrow="Liveability index" title="Abuja District Ratings" href="/areas#districts" linkLabel="Full district guide">
      <ul className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
        {items.map((d, i) => (
          <li key={d.slug} className={cn(i >= 2 && "hidden lg:block")}>
            <Link href={`/areas/${d.slug}`} className="panel flex h-full flex-col gap-1.5 p-3 transition-colors hover:border-primary sm:p-4">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-bold sm:text-base">{d.name}</span>
                <ScoreBadge score={d.score} />
              </span>
              <span className="hidden text-xs text-muted-foreground sm:line-clamp-2">{DISTRICT_PROFILES[d.slug]?.summary}</span>
              {DISTRICT_PROFILES[d.slug] && (
                <span className="mt-auto hidden text-xs font-semibold text-primary-ink sm:block">{DISTRICT_PROFILES[d.slug].phase}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </HomeSection>
  );
}
