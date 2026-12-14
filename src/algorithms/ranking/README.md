# algorithms/ranking

**Purpose.** Score organic listings for discovery: stage 2 of the two-stage pipeline (ADR-0002). Postgres (`discovery_candidates()`) applies hard filters and returns up to about 300 candidates; this module scores them and explains each score.

**Inputs**
- `Candidate[]` from `discovery_candidates()`.
- `RankingContext`:
  - `now`;
  - optional `areaRelevance` from `algorithms/location`;
  - `preference` and `affinity`, which arrive in Phase 4.
- `RankingSettings` from the `ranking_settings` table, with the defaults in `config.ts`.

**Output.** `Ranked[]`: `{ id, score 0–1, components, reasons }`, best first.

**Rules**
- `score = (Σ weight × component ÷ Σ weights of the components that have data) × trust`.
- Components:
  - **location**: travel-time relevance; it has a floor, so it never removes a listing;
  - **quality**: photos 40 %, description 25 %, address 10 %, size 10 %, features 15 %;
  - **freshness**: `exp(−days / 30)` from first publication;
  - **engagement**: (enquiries + ½ saves + 3) ÷ (views + 100), capped, and only for listings with quality ≥ 0.5;
  - **preference** (from searches) and **affinity** (from viewed, saved and enquired listings): `algorithms/preferences`. Left out when there's too little history.
- **Seen-penalty (homepage only):** listings already shown this session × 0.7.
- **Trust multiplier:** verified × 1.00, legacy (exempt) × 0.90, unverified × 0.80. Because it's applied after the sum, other points can't buy it back.
- **No advertising data.** Sponsored slots are chosen elsewhere (ADR-0003).
- **Deterministic.** Ties go to the newest listing, then the id.

**Evaluation.** `tests/unit/algorithms/discovery-scenarios.test.ts` runs the proposal's scenarios on a fixed Abuja inventory.
