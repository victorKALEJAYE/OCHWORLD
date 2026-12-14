# 0005. Search and location in Postgres; travel time over distance; no PostGIS yet

**Status:** Proposed (14 Dec 2026)

## Context
Search must suggest while the user types, tolerate typos and understand phrases like "3 bed flat in Maitama under 5m". Location must influence ranking by real accessibility in Abuja.

## Decision
- **Search engine:** `pg_trgm` + `unaccent` + a generated `tsvector` with partial GIN indexes, plus keyset pagination.
- **Instant suggestions:** district and property-type matching runs in the browser on a small dictionary. Only listing suggestions call the database, debounced to 250 ms and cached at the CDN.
- **Query parsing:** a deterministic parser in `algorithms/search-intent`.
- **Location:** district centroids, aliases and a district-to-district travel-time matrix (reusing `inspection_travel_times`). Relevance is `max(0.15, exp(−minutes / 25))`.
- **Visitor coordinates** are converted to a district and discarded.

## Alternatives
- **Algolia, Elasticsearch or Meilisearch.** A second system to sync and pay for, and unnecessary at the current scale.
- **An LLM per search.** Cost, latency and non-determinism.
- **PostGIS now.** Listings have no exact points yet, and exact addresses are sensitive.
- **Per-request maps calls.** Cost, and they send visitor locations to a third party.

## Revisit when
- search p95 exceeds 300 ms after indexing;
- listings get map pins (then add PostGIS);
- the parser fails on more than 20 % of logged searches.
