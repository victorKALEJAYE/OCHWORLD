# Should OCHWORLD add Redis? (assessment, 18 Dec 2026)

**Short answer: not now.** The site's reads are small, indexed and close to the database; Redis would add a paid service, a new secret, a new place personal data could sit and cache-invalidation bugs, for no measurable gain today. Revisit when one of the triggers below is hit.

## How the site reads data today

- Every page runs on Vercel in Dublin (`dub1`), next to the Supabase database in Ireland (eu-west-1). Most pages make a handful of small queries; there is no separate API server.
- All reads go through Postgres with Row Level Security, using the visitor's own session. Supabase's REST layer pools database connections for us.
- Within one page load, repeated reads are shared with React's per-request `cache()`. Nothing is cached between visitors.
- The data is small: tens of listings and about 20 areas today.

## What was done instead (Phase 5 and earlier)

| Need from the brief | How it is handled |
| --- | --- |
| Indexes | Search (`properties_search_idx`, price, full-text and trigram indexes), booking reservations (exclusion constraint's GiST index), notifications, ads, media. Migration 34 adds: map-area pins (`properties_map_bounds_idx`), newest listings (`properties_published_newest_idx`) and live holds (`inspection_bookings_live_holds_idx`). |
| Geospatial / bounds-based map loading | SnapMap asks only for pins inside the part of the map on screen, from zoom 12.5, at most 300, newest first (Phase 2). Areas are about 20 points and load once. |
| Pagination | `/properties` loads one page at a time (`PAGE_SIZE`); "Best match" ranks at most 500 candidates, then pages. |
| Debounced search | The header search waits for a pause in typing before asking for suggestions; keystrokes are never logged. |
| Never cache availability | Booking times, holds and payments are read live every time and decided inside database functions under a lock. |

## Where a cache could help later

Only public, slow-changing reads: the list of areas, districts, travel times, legal services, ranking settings and the map's area bubbles. Each is fetched again on every request today.

The free, built-in option comes first: Next.js's data cache on Vercel (`unstable_cache` or `fetch` with `revalidate`) for those public reads, using a client that sends no visitor cookies, with a short refresh time (for example 5 minutes) and a refresh when the team edits them. No new service, no new secret, nothing personal stored.

## Why not Redis now

- **Cost and moving parts:** a hosted Redis (for example Upstash) is another account, bill and secret to manage, and another processor to name on `/privacy`.
- **Risk:** cached copies of anything tied to a visitor (saved homes, enquiries, bookings) could leak across users or go stale. Row Level Security protects Postgres, not a cache.
- **No bottleneck to fix:** with the data this small, Postgres answers these indexed queries in a few milliseconds. The bigger share of page time is the network and rendering, which Redis does not change.
- **Booking correctness must stay in Postgres** (ADR-0004); availability must never be served from a cache.

## When to look again

Reconsider (starting with the Next.js data cache, then Redis only if that isn't enough) when any of these holds for a sustained period:

- Supabase reports database CPU above about 60%, or connection limits being reached;
- typical (p95) page server time above about 800 ms, traced to database reads;
- thousands of published listings, or traffic well beyond a few thousand visits a day;
- a need that genuinely suits Redis, such as shared rate limiting across servers (e.g. for sign-in or enquiry spam).
