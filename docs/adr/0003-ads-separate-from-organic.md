# 0003. Sponsored listings in fixed slots, separate from organic ranking

**Status:** Accepted (14 Dec 2026, Phase 6: migration 21, `algorithms/sponsored`, `server/ads`)

## Context
Paid promotion must not make the marketplace show listings because someone paid rather than because they are relevant, and it must not bypass verification or moderation.

## Decision
- Organic ranking never reads ad data.
- `algorithms/sponsored` fills fixed, labelled "Sponsored" slots from eligible campaigns.

A campaign is eligible when:
- it is active, paid and within its cap;
- the listing is still published, moderated and verified;
- the listing passes the request's hard filters;
- its organic score is at least 60 % of the page median.

Other rules:
- Pacing applies (capped campaigns behind schedule weigh up to ×2, ahead down to ×0.5). A per-visitor frequency cap across pages is not built yet.
- The pick among eligible campaigns is weighted random (organic score × pacing), seeded by a random daily visitor id, placement and page, so a visitor sees the same picks during a visit.
- Slots: search results ("Best match" only) at cards 3, 9, 15…, never first; homepage featured row at card 3. Sponsored cards are added to a search page, so organic pagination doesn't change.
- Every campaign is reviewed by the OCHWORLD team before it can be paid for; prices are packages the team sets in the dashboard.
- Unfilled slots fall back to organic results.
- Editorial "Featured" (team-chosen) is labelled separately from paid "Sponsored".

## Alternatives
- **Boost the organic score for paid listings.** Simple, but it corrupts relevance and is hard to explain to users.
- **Auctions.** Unnecessary before there is advertiser demand.

## Revisit when
Several advertisers compete for the same placements, which would justify an auction.
