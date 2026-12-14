import { test } from "node:test";
import assert from "node:assert/strict";
import { adEventsSchema, adPackageSchema, clickRate, effectiveStatus } from "@/shared/ads";

test("a live or paused ad past its end shows as ended", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  assert.equal(effectiveStatus("active", "2026-12-14T11:00:00Z", now), "ended");
  assert.equal(effectiveStatus("paused", "2026-12-13T00:00:00Z", now), "ended");
  assert.equal(effectiveStatus("active", "2026-12-20T00:00:00Z", now), "active");
  assert.equal(effectiveStatus("approved", null, now), "approved");
});

test("click rate is a percentage with one decimal, null before any views", () => {
  assert.equal(clickRate(0, 0), null);
  assert.equal(clickRate(1000, 37), 3.7);
  assert.equal(clickRate(3, 1), 33.3);
});

test("package form: empty view cap means no cap; bad prices are refused", () => {
  const base = { placement: "search_results", name: "Search, 7 days", days: "7", priceNaira: "25000", organizationTypes: ["agency"], isActive: true };
  const ok = adPackageSchema.parse({ ...base, impressionsCap: "" });
  assert.equal(ok.impressionsCap, null);
  assert.equal(ok.priceNaira, 25000);
  assert.equal(adPackageSchema.parse({ ...base, impressionsCap: "5000" }).impressionsCap, 5000);
  assert.equal(adPackageSchema.safeParse({ ...base, priceNaira: "500" }).success, false);
  assert.equal(adPackageSchema.safeParse({ ...base, impressionsCap: "50" }).success, false);
  assert.equal(adPackageSchema.safeParse({ ...base, organizationTypes: [] }).success, false);
});

test("ad events: random visitor id, at most 20 events, known kinds only", () => {
  const c = "7f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b";
  assert.ok(adEventsSchema.safeParse({ visitor: "a".repeat(32), events: [{ c, k: "impression" }] }).success);
  assert.equal(adEventsSchema.safeParse({ visitor: "short", events: [{ c, k: "impression" }] }).success, false);
  assert.equal(adEventsSchema.safeParse({ visitor: "a".repeat(32), events: [{ c, k: "purchase" }] }).success, false);
  assert.equal(adEventsSchema.safeParse({ visitor: "a".repeat(32), events: Array(21).fill({ c, k: "click" }) }).success, false);
});
