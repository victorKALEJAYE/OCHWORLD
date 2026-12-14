import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SPONSORED_DEFAULTS,
  fillSponsoredSlots,
  mergeSponsored,
  pacing,
  seededRandom,
  slotIndexes,
  type Campaign,
} from "@/algorithms/sponsored";

const now = new Date("2026-12-14T12:00:00Z");
const day = 86_400_000;

function campaign(id: string, propertyId: string, over: Partial<Campaign> = {}): Campaign {
  return {
    campaignId: id,
    propertyId,
    startsAt: new Date(now.getTime() - 3 * day),
    endsAt: new Date(now.getTime() + 4 * day),
    impressions: 0,
    impressionsCap: null,
    ...over,
  };
}

const page = Array.from({ length: 12 }, (_, i) => `p${i + 1}`);
const scores = new Map<string, number>([...page.map((id, i) => [id, 0.9 - i * 0.02] as [string, number]), ["adGood", 0.7], ["adWeak", 0.2], ["adMid", 0.6]]);

test("search slots are the 3rd and 9th card on a page of 12, never the first", () => {
  assert.deepEqual(slotIndexes(12, SPONSORED_DEFAULTS.search), [2, 8]);
  assert.deepEqual(slotIndexes(2, SPONSORED_DEFAULTS.search), [], "a slot needs an organic card after it");
  assert.deepEqual(slotIndexes(3, SPONSORED_DEFAULTS.search), [2]);
  assert.deepEqual(slotIndexes(4, SPONSORED_DEFAULTS.home), [2]);
  assert.deepEqual(slotIndexes(5, { positions: [1, 3] }), [2], "position 1 is never sponsored");
});

test("only relevant ads that pass the search's filters fill slots", () => {
  const picks = fillSponsoredSlots({
    campaigns: [campaign("c-weak", "adWeak"), campaign("c-good", "adGood"), campaign("c-other", "notInFilters"), campaign("c-dup", "p5")],
    pageIds: page,
    scores,
    rule: SPONSORED_DEFAULTS.search,
    now,
    seed: "v1|2026-12-14|search|1",
  });
  assert.deepEqual(picks.map((p) => p.campaignId), ["c-good"], "weak (below 60 % of median), outside the filters, or already on the page: out");
  assert.equal(picks[0].position, 2);
});

test("empty slots stay empty: no campaigns, the organic page is unchanged", () => {
  const picks = fillSponsoredSlots({ campaigns: [], pageIds: page, scores, rule: SPONSORED_DEFAULTS.search, now, seed: "x" });
  assert.deepEqual(picks, []);
  assert.deepEqual(mergeSponsored(page, []).map((e) => e.item), page);
});

test("two eligible campaigns fill both slots, each once", () => {
  const picks = fillSponsoredSlots({
    campaigns: [campaign("c-good", "adGood"), campaign("c-mid", "adMid"), campaign("c-good-again", "adGood")],
    pageIds: page,
    scores,
    rule: SPONSORED_DEFAULTS.search,
    now,
    seed: "v2",
  });
  assert.equal(picks.length, 2);
  assert.deepEqual(new Set(picks.map((p) => p.propertyId)), new Set(["adGood", "adMid"]));
  const merged = mergeSponsored(page, picks.map((p) => ({ position: p.position, item: p.propertyId })));
  assert.equal(merged.length, 14);
  assert.equal(merged[2].kind, "sponsored");
  assert.equal(merged[8].kind, "sponsored");
  assert.deepEqual(merged.filter((e) => e.kind === "organic").map((e) => e.item), page, "organic order is untouched");
});

test("the same seed gives the same picks; seeds spread picks across campaigns", () => {
  const input = (seed: string) => ({
    campaigns: [campaign("a", "adGood"), campaign("b", "adMid")],
    pageIds: page.slice(0, 4),
    scores,
    rule: SPONSORED_DEFAULTS.home,
    now,
    seed,
  });
  assert.deepEqual(fillSponsoredSlots(input("same")), fillSponsoredSlots(input("same")));
  const firsts = new Set(Array.from({ length: 40 }, (_, i) => fillSponsoredSlots(input(`visitor-${i}`))[0].campaignId));
  assert.deepEqual(firsts, new Set(["a", "b"]));
});

test("pacing favours capped campaigns that are behind schedule", () => {
  const behind = campaign("b", "x", { impressionsCap: 1000, impressions: 100 }); // 3 of 7 days gone, 10 % delivered
  const ahead = campaign("a", "x", { impressionsCap: 1000, impressions: 900 });
  const uncapped = campaign("u", "x");
  assert.ok(pacing(behind, now) > 1.5);
  assert.ok(pacing(ahead, now) < 0.6);
  assert.equal(pacing(uncapped, now), 1);
  assert.ok(pacing(behind, now) <= 2 && pacing(ahead, now) >= 0.5);
});

test("seededRandom is repeatable and in [0, 1)", () => {
  const a = seededRandom("abc");
  const b = seededRandom("abc");
  const xs = Array.from({ length: 100 }, () => a());
  assert.deepEqual(xs, Array.from({ length: 100 }, () => b()));
  assert.ok(xs.every((x) => x >= 0 && x < 1));
});
