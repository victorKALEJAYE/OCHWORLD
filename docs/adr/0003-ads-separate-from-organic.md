# 0003. Sponsored listings in fixed slots, separate from organic ranking

**Status:** Proposed (14 Dec 2026)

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
- Pacing and frequency caps apply.
- Unfilled slots fall back to organic results.
- Editorial "Featured" (team-chosen) is labelled separately from paid "Sponsored".

## Alternatives
- **Boost the organic score for paid listings.** Simple, but it corrupts relevance and is hard to explain to users.
- **Auctions.** Unnecessary before there is advertiser demand.

## Revisit when
Several advertisers compete for the same placements, which would justify an auction.
