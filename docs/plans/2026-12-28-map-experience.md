# Map experience, booking map, sign-in and dashboard: audit and plan

Owner's brief, 28 Dec 2026. Audit first, then five phases, each approved before it goes live. Read from the code, the live site and Google's own pages on 28 Dec 2026. Dashboard pages were read in code, not seen signed in.

## Audit

| Area | Today | Gap |
| --- | --- | --- |
| 1. Map provider | Google Maps when `GOOGLE_MAPS_BROWSER_KEY` is set, else OpenFreeMap, else our drawing. All behind `explore/map-engine.ts` (the adapter the brief asks for). | Keep. The live key (ends BFdA) is still accepted from other websites. |
| 2. Home markers | Price tags from zoom 12.5, loaded by map bounds (indexed, at most 300, 350 ms debounce, stale answers dropped). Published listings only, enforced by RLS. | 0 of 11 live homes have a pin, so none show. No clustering. The panel lacks type, bedrooms, bathrooms, verification and "Schedule an inspection". |
| 3. Places | Eight kinds, one tab at a time, up to 20 per search, "Search this area" button. Name, kind and position only. | No gyms. One category at a time. No distance, address, hours, rating or directions. Not centred on a home. |
| 4. Map page | Full screen; bottom sheet on phones, side panel on laptops. | Tabs mix areas, homes and places; needs a separate category filter. |
| 5. Booking map | Drawn trip between areas; Google embed route on tap when `GOOGLE_MAPS_EMBED_KEY` is set, area centre to area centre. | No map of the home or its surroundings, before or after confirming. |
| 6. Routes, location | Car minutes between areas from OpenStreetMap (migration 39). Address lookup for listing pins only with `GOOGLE_MAPS_API_KEY`. Visitor's position stays in the browser. Pickup is typed text. | No pickup point, route or distance for the real trip. |
| 7. Sign-in | Every account goes to `/dashboard` unless `?next=` says otherwise: the fallback in `safeNextPath`, the phone menu's link, the middleware (signed-in people opening `/sign-in`), onboarding and new passwords. No rule by account type. | See Phase 3. |
| 8. Dashboard | Uses the shared tokens, but the page (`surface`, 93% light) and cards (`background`, 96%) are almost the same cream, with a cream tab bar, faint shadows and no footer. Nothing dark or gold anchors it as on the public site. | See Phase 4. |

## Google: prices and rules

US dollars per 1,000 after the free monthly amount.

| Use | Free a month | Then |
| --- | --- | --- |
| Opening the map | 10,000 | $7 |
| Places search (name, kind, position, address) | 5,000 | $32 |
| One place's rating, hours, phone, website | 1,000 | $20 |
| Route with distance and time | 10,000 | $5 |
| Address suggestions | 10,000 | $2.83 |

- Place results, ratings, hours and routes may not be stored by us (positions: 30 days at most; place IDs: no limit), so there is no server cache. Results may stay on screen for the visit.
- They may not be shown with a non-Google map. The backup map keeps its OpenStreetMap places.
- Each selected category is its own search (20 results at most, no further pages).

## Conflicts with earlier decisions

1. **Exact location.** The owner chose approximate public pins (16 Dec, migration 29). The brief wants routes to the real property. Proposed: approximate until booked; the exact point only to the customer of a confirmed physical booking and its assistant.
2. **"Search by visible bounds" and cost.** Searching as the map moves would multiply the bill. Keep one search per category chosen or button press.
3. **Verification.** Show the organization's real verification status, not a claim about the home.

## Phases

1. **Map discovery.** Home clusters and a fuller home panel; category filter with several on at once, plus gyms; "Around this home" with 1, 3 and 5 km (labelled straight-line); place panel, with rating, hours, phone and website fetched only when a place is tapped, and left out when Google has none.
2. **Booking map.** The home's area on a map in the form and summary; pickup chosen on the map or from "use my location" (asked each time); route, distance and time; exact point after confirmation. Virtual bookings never see transport. Needs a migration and a `/privacy` change. No live driver tracking.
3. **Sign-in.** One function decides: `?next=` first (booking, wishlist, invitations), then new accounts to onboarding, the team to Operations, landlords and managers to the dashboard, assistants to My assignments, everyone else to the homepage. Tests for each and for loops.
4. **Dashboard.** Fix through the tokens and shared shell: a dark header band with gold accents, a deeper page tone, white cards with clear edges. Every page, phone and laptop.
5. **Testing**, including many homes at once and every account type.

Before Phase 1 goes live: the key's website limit, and a daily limit on place details (30 a day stays inside the free amount).

Redis: still not needed. Homes come from an indexed query, and Google's results may not be cached.
