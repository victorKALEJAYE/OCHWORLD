# 0002. Two-stage ranking: Postgres candidates, TypeScript ranker

**Status:** Proposed (14 Dec 2026)

## Context
Discovery must rank listings by location, preferences, quality, trust, freshness and engagement. It must stay fast with hundreds of thousands of listings, and the model must be explainable, testable and tunable.

## Decision
1. **Stage 1.** The RPC `discovery_candidates` applies hard filters with indexes and a cheap pre-score from precomputed features, and returns at most about 200 rows.
2. **Stage 2.** `algorithms/ranking` computes the weighted score with a trust multiplier. `algorithms/discovery` applies diversity and builds sections.

Weights are stored in `ranking_settings` (versioned), with defaults in code. Pages never sort or score.

## Alternatives
- **Everything in SQL.** Fast, but the model is hard to unit-test, explain and change.
- **Everything in the app.** Requires fetching thousands of rows per request.
- **External recommendation service or machine learning.** No data to train on yet; adds cost.

## Revisit when
Engagement data supports learning-to-rank, or stage 2 exceeds about 50 ms at p95.
