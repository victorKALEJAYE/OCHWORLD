import { ATTRACTIONS } from "@/shared/content/explore/attractions";
import { RatingLine } from "@/frontend/components/explore/rating-line";
import { RATING_INTRO } from "@/shared/explore/constants";
import type { MapArea } from "@/shared/explore/map";

/**
 * One area in the map's panel (owner, 26 Dec 2026; it replaced the district
 * pages): what it's like, the team's
 * rating (one yellow line, no list of scores: owner, 28 Dec 2026) and places nearby. Colours are
 * inherited, so it works on the dark panel and the light fallback.
 */
export function AreaDetails({ area }: { area: MapArea }) {
  const nearby = ATTRACTIONS.filter((a) => a.districtSlug === area.slug);
  return (
    <div className="space-y-5 text-sm">
      {area.summary && <p className="leading-relaxed">{area.summary}</p>}
      <section aria-label={`${area.name} ratings`}>
        <h3 className="font-semibold">{RATING_INTRO}</h3>
        {area.score === null ? (
          <p className="mt-2 opacity-70">The OCHWORLD team hasn&apos;t rated {area.name} yet.</p>
        ) : (
          <>
            <RatingLine score={area.score} className="mt-3" />
            <p className="mt-2 text-xs opacity-60">
              Rated by the OCHWORLD team from visits and local knowledge, not official statistics. Visit before you commit.
            </p>
          </>
        )}
      </section>
      {nearby.length > 0 && (
        <section aria-label={`Places in ${area.name}`}>
          <h3 className="font-semibold">Places nearby</h3>
          <ul className="mt-2 space-y-3">
            {nearby.map((a) => (
              <li key={a.name}>
                <p className="font-semibold">{a.name}</p>
                <p className="opacity-75">{a.description}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
