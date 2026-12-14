import { test } from "node:test";
import assert from "node:assert/strict";
import { RANKING_DEFAULTS } from "@/algorithms/ranking";
import { DISCOVERY_DEFAULTS } from "@/algorithms/discovery";
import { RANKING_FORM_DEFAULTS, rankingSettingsSchema, toRankingRow, weightShares } from "@/shared/ranking/settings";

test("form defaults match the ranking code's defaults", () => {
  const row = toRankingRow(RANKING_FORM_DEFAULTS);
  assert.equal(row.w_location, RANKING_DEFAULTS.weights.location);
  assert.equal(row.w_affinity, RANKING_DEFAULTS.weights.affinity);
  assert.equal(row.unverified_multiplier, RANKING_DEFAULTS.trust.unverified);
  assert.equal(row.legacy_multiplier, RANKING_DEFAULTS.trust.legacy);
  assert.equal(row.seen_multiplier, RANKING_DEFAULTS.seenMultiplier);
  assert.equal(row.freshness_days, RANKING_DEFAULTS.freshnessDays);
  assert.equal(row.max_per_organization, DISCOVERY_DEFAULTS.maxPerOrganization);
  assert.equal(row.max_per_district, DISCOVERY_DEFAULTS.maxPerDistrict);
});

test("the form rejects all-zero weights and out-of-range numbers", () => {
  const zero = { ...RANKING_FORM_DEFAULTS, w_location: 0, w_preference: 0, w_quality: 0, w_freshness: 0, w_engagement: 0, w_affinity: 0 };
  assert.equal(rankingSettingsSchema.safeParse(zero).success, false);
  assert.equal(rankingSettingsSchema.safeParse({ ...RANKING_FORM_DEFAULTS, seen_multiplier: 120 }).success, false);
  assert.equal(rankingSettingsSchema.safeParse({ ...RANKING_FORM_DEFAULTS, max_per_district: 0 }).success, false);
  assert.equal(rankingSettingsSchema.safeParse(Object.fromEntries(Object.entries(RANKING_FORM_DEFAULTS).map(([k, v]) => [k, String(v)]))).success, true);
});

test("shares are each weight's part of the total", () => {
  const s = weightShares({ w_location: 50, w_preference: 50, w_quality: 0, w_freshness: 0, w_engagement: 0, w_affinity: 0 });
  assert.equal(s.w_location, 50);
  assert.equal(s.w_quality, 0);
});
