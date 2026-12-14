# algorithms/discovery

**Purpose.** Turn a ranked list into what a page shows. It spreads results across agencies and areas, and it stops the same listing appearing in two homepage sections.

**Inputs.** Ranked items `{ id, organizationId, district }` (best first), plus the diversity rules from `ranking_settings`.

**Outputs**
- `diversify(ranked, rules)`: the same items, re-ordered.
- `fillSections([{ key, items, size }])`: listings for each section, with no repeats across sections.

**Rules**
- At most 2 listings from one organization in any 10 consecutive results.
- At most 4 from one area in the first 10, unless the visitor chose that area.
- An item that would break a cap moves later. Nothing is ever dropped.
- Sections fill in order, so an earlier section wins a listing both would show.
- **Deterministic:** no randomness.

The seen-penalty for listings already shown this session is applied in `algorithms/ranking` (homepage only).
