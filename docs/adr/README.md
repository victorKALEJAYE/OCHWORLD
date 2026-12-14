# Architecture decision records

Short records of decisions that shape the codebase. Each record gives the context, the decision, the alternatives considered and the conditions that would change it. Status is **Proposed** until the owner approves the plan in [../plans/2026-12-architecture-proposal.md](../plans/2026-12-architecture-proposal.md).

Older decisions D1–D4 (database-enforced security, organizations as tenants, server actions, URL as search state) are in [../architecture.md](../architecture.md) and still stand.

| # | Decision | Status |
|---|---|---|
| [0001](0001-modular-monolith.md) | Modular monolith on Vercel + Supabase | Proposed |
| [0002](0002-two-stage-ranking.md) | Two-stage ranking: Postgres candidates, TypeScript ranker | Proposed |
| [0003](0003-ads-separate-from-organic.md) | Sponsored listings in fixed slots, separate from organic ranking | Proposed |
| [0004](0004-booking-correctness-in-postgres.md) | Booking correctness stays in Postgres | Proposed |
| [0005](0005-search-and-location-in-postgres.md) | Search and location in Postgres; travel time over distance; no PostGIS yet | Proposed |
| [0006](0006-media-metadata-per-domain.md) | Media metadata in domain tables; direct-to-storage uploads | Proposed |
