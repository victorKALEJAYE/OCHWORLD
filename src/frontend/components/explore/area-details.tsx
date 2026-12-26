import { ATTRACTIONS } from "@/shared/content/explore/attractions";
import { RATING_CATEGORIES } from "@/shared/explore/constants";
import type { MapArea } from "@/shared/explore/map";

/**
 * One area in the map's panel (owner, 26 Dec 2026; it replaced the district
 * pages): what it's like, the team's ratings and places nearby. Colours are
 * inherited, so it works on the dark panel and the light fallback.
 */
export function AreaDetails({ area }: { area: MapArea }) {
  const nearby = ATTRACTIONS.filter((a) => a.districtSlug === area.slug);
  const rated = RATING_CATEGORIES.filter(({ value }) => area.ratings[value]);
  return (
    <div className="space-y-5 text-sm">
      {area.summary && <p className="leading-relaxed">{area.summary}</p>}
      <section aria-label={`${area.name} ratings`}>
        <h3 className="font-semibold">Location rating</h3>
        {rated.length === 0 ? (
          <p className="mt-1 opacity-70">The OCHWORLD team hasn&apos;t rated {area.name} yet.</p>
        ) : (
          <>
            <dl className="mt-2 space-y-3">
              {rated.map(({ value, label }) => {
                const r = area.ratings[value]!;
                return (
                  <div key={value}>
                    <div className="flex justify-between gap-3">
                      <dt>{label}</dt>
                      <dd className="font-semibold">{r.score}/5</dd>
                    </div>
                    <span aria-hidden="true" className="mt-1 block h-1.5 overflow-hidden rounded-full bg-gray-500/30">
                      <span className="block h-full rounded-full bg-brand-gold" style={{ width: `${(r.score / 5) * 100}%` }} />
                    </span>
                    {r.note && <p className="mt-1 text-xs opacity-70">{r.note}</p>}
                  </div>
                );
              })}
            </dl>
            <p className="mt-3 text-xs opacity-60">
              Scored 1 to 5 by the OCHWORLD team from visits and local knowledge, not official statistics. Visit before you commit.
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
