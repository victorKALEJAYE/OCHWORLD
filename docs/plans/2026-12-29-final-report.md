# Map, booking, sign-in and dashboard: final report

29 Dec 2026. Closes the owner's brief of 28 Dec 2026 (`2026-12-28-map-experience.md`).

## What was built

| Phase | What people get | State |
| --- | --- | --- |
| 1. Explore map | Homes as price tags, crowded homes grouped into one number, places around a home (1, 3, 5 km), details of a tapped place, four map views | Live |
| 2. Booking map | Map shows straight away when choosing a ride; pickup set on the map; exact spot only for the customer and assistant of a confirmed physical booking | Live. The road line needs Google's Routes API switched on |
| 3. Sign-in | Each account type lands in the right place | Live |
| 4. Dashboard | Dark band with gold, deeper page, white cards with clear edges, on every page | Live |
| 5. Testing | This report, and a fix for pages that didn't update after an action | Live |

## Where the data comes from

- Homes: our own database, published listings only.
- Map, places, routes: Google while its key works; otherwise OpenFreeMap (free), with fewer places and no road line. Google's results are never stored.
- Drive times between areas: our own table, from OpenStreetMap.

## What it costs

US dollars per 1,000 after the free monthly amount. Checked 28 Dec 2026; limits and set-up in `docs/google-maps.md`.

| Use | Free a month | Then | Daily limit to set |
| --- | --- | --- | --- |
| Opening a map (Explore, choosing a ride, a booking's page) | 10,000 | $7 | 300 |
| Looking for places | 5,000 | $32 | 150 |
| One place's rating, hours, phone | 1,000 | $20 | 30 |
| Road, distance and time | 10,000 | $5 | 300 |

## What was tested in Phase 5

On a pretend copy of Supabase with made-up people and homes, unless it says live.

- Database security suite: 699 checks, 0 failures. Unit tests: 212, 0 failures. Production build and types pass.
- 28 pages as 7 kinds of visitor (guest, customer, landlord, agent, assistant, team, new account): all 196 right. Operations pages open for the team only.
- A booking from start to finish: date, time, ride, pickup on the map, missing phone refused, held, confirmed, second booking of the same home refused, cancelled.
- Map with 600 homes, 591 in view: loads the newest 300, groups crowded ones, longest pause 101 ms.
- Database with 50,000 homes: a normal map view took 2 ms, the whole city 27 ms, a price search 15 ms.
- Live, reading only: a signed-out visitor is refused on all 22 private tables and sees no drafts; the email job and the payment address refuse strangers; all four map views work with the real key.

## Found and fixed

After an action, a page sometimes kept its old state: a cancelled booking still said "Confirmed" until it was reloaded (the booking had been cancelled). It happened in 3 to 8 of 12 tries. The cause is a React fault inside Next.js 15.5, fixed in Next.js 16.3 (vercel/next.js issue 86055). `layout/refresh-nudge.tsx` works round it: 48 of 48 refreshes and 8 of 8 cancellations then showed at once.

Next.js was also updated from 15.5.29 to 15.5.31, which fixes security problems (some rated high). Every check above that uses the app was run again on it, with the same results.

## Not finished, or not tested

- Not tested: signing in with a real Google account, real emails, online payment (Paystack isn't set up), the road line on Google's map, and signed-in pages on the live site.
- 0 of 11 live homes have a map pin, so no prices show on the live Explore map yet.
- When last tested (28 Dec 2026) the live Google key also worked from other websites.

## Better left for later

- Next.js 16.3 or later: a major upgrade; do it on its own after launch, then remove `refresh-nudge.tsx`.
- `npm audit` still lists zod below 4.6.6 (oversized lists can use up memory) and the postcss inside Next.js. Both need breaking upgrades, so plan them with Next.js 16.
- Redis: still not needed at these speeds.
- Live driver tracking: needs a driver app, and was left out on purpose.
