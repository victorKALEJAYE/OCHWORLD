# algorithms/sponsored

**Purpose.** Decide which paid listing, if any, fills each fixed "Sponsored" slot on a page that organic ranking has already ordered (proposal §7, ADR-0003). Organic ranking never reads ad data; this module never changes organic scores or order.

**Inputs**
- Live campaigns from `sponsored_candidates()` (already paid, within dates, under the view cap, listing published, organization verified).
- The page's organic ids, and the organic score of every listing that passes the request's hard filters.
- The slot rule, the time, and a seed (visitor-day + placement + page).

**Outputs**
- `fillSponsoredSlots(input)`: picks `{ campaignId, propertyId, position, reasons }`.
- `mergeSponsored(organic, picks)`: the list to render, organic and sponsored in order.
- Helpers: `slotIndexes`, `pacing`, `seededRandom`.

**Rules**
- Slots: search results, card 3 then every 6 (3, 9, 15…); homepage featured row, card 3. Never the first card; a slot needs an organic card after it.
- A sponsored listing must pass the request's hard filters (a rental search never shows a sale ad), must not already be on the page, and its organic score must be at least 60 % of the page's median score. An irrelevant ad stays out even though it's paid.
- Among eligible campaigns the pick is weighted random: organic score × pacing. Pacing is between 0.5 and 2: higher when a capped campaign is behind an even delivery schedule.
- One campaign and one listing at most once per page. Empty slots stay empty: the organic list simply carries on.
- **Deterministic:** the draw uses the given seed, so the same visitor sees the same picks during a visit.

**Not here (yet):** a per-visitor frequency cap across pages and auctions (fixed-price packages only until there's demand).
