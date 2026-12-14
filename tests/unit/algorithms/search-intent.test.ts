import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hasFilters, parseSearchIntent, suggestAreas, typoDistance, type AreaEntry } from "@/algorithms/search-intent";

// The real list of Abuja areas (supabase/data/abuja-areas.json).
const AREAS: AreaEntry[] = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "..", "..", "supabase/data/abuja-areas.json"), "utf8")
).areas;

const CASES: [string, Record<string, unknown>][] = [
  ["3 bed flat in maitma under 5m", { beds: 3, type: "apartment", district: "maitama", maxPrice: 5_000_000, text: "" }],
  ["land for sale lugbe", { type: "land", listing: "sale", district: "lugbe", text: "" }],
  ["shortlet wuse 2", { listing: "rent", period: "day", district: "wuse-ii", text: "" }],
  ["Short let in Wuse II", { listing: "rent", period: "day", district: "wuse-ii" }],
  ["duplex gwarimpa", { type: "duplex", district: "gwarinpa" }],
  ["4 bedroom duplex for rent in Gwarinpa", { beds: 4, type: "duplex", listing: "rent", district: "gwarinpa" }],
  ["three bedroom apartment jabi", { beds: 3, type: "apartment", district: "jabi" }],
  ["2bed apartment kubwa ₦1.5m", { beds: 2, type: "apartment", district: "kubwa", maxPrice: 1_500_000 }],
  ["flats between 5-10m in katampe", { type: "apartment", minPrice: 5_000_000, maxPrice: 10_000_000, district: "katampe" }],
  ["house above 200m asokoro", { minPrice: 200_000_000, district: "asokoro", text: "" }],
  ["office space cbd", { type: "office", district: "central-business-district", text: "" }],
  ["commercial property airport road", { category: "commercial", district: "airport-road" }],
  ["mini flat dutse alhaji monthly", { type: "apartment", district: "dutse", period: "month", listing: "rent" }],
  ["self contain nyanya under 500k", { type: "apartment", district: "nyanya", maxPrice: 500_000 }],
  ["bungalow gwagwalda", { type: "bungalow", district: "gwagwalada" }],
  ["plot in life camo", { type: "land", district: "life-camp" }],
  ["terrace lokogma", { type: "terrace", district: "lokogoma" }],
  ["warehouse idu industrial", { type: "warehouse", district: "idu" }],
  ["penthouse maitama with pool", { type: "penthouse", district: "maitama", text: "pool" }],
  ["semi detached house galadimawa", { type: "semi_detached_house", district: "galadimawa" }],
  ["Sunrise Estate", { text: "sunrise estate" }],
  ["Jabi Lake view", { district: "jabi", text: "lake view" }],
  ["buy 5 bedroom detached house guzape 1.2bn", { listing: "sale", beds: 5, type: "detached_house", district: "guzape", maxPrice: 1_200_000_000 }],
];

for (const [query, expected] of CASES) {
  test(`understands "${query}"`, () => {
    const intent = parseSearchIntent(query, AREAS);
    for (const [key, value] of Object.entries(expected)) {
      assert.deepEqual(intent[key as keyof typeof intent], value, `${key} for "${query}"`);
    }
  });
}

test("plain numbers are not prices, and short words are never fuzzy-matched", () => {
  const intent = parseSearchIntent("plot 2", AREAS);
  assert.equal(intent.maxPrice, undefined);
  assert.equal(parseSearchIntent("ape", AREAS).district, undefined); // not Apo
  assert.equal(parseSearchIntent("apo", AREAS).district, "apo");
});

test("ordinary words don't turn into areas", () => {
  for (const word of ["garden", "house", "estate", "street", "duplex", "lake", "furnished", "serviced"]) {
    assert.equal(parseSearchIntent(word, AREAS).district, undefined, word);
  }
});

test("misspellings are reported so the page can say what it understood", () => {
  const intent = parseSearchIntent("flat maitma", AREAS);
  assert.deepEqual(intent.corrections, [{ typed: "maitma", slug: "maitama", name: "Maitama" }]);
  assert.deepEqual(parseSearchIntent("flat maitama", AREAS).corrections, []);
});

test("hasFilters is false for plain text", () => {
  assert.equal(hasFilters(parseSearchIntent("sunrise estate", AREAS)), false);
  assert.equal(hasFilters(parseSearchIntent("maitama", AREAS)), true);
});

test("typo distance counts swapped letters as one typo", () => {
  assert.equal(typoDistance("maitama", "maitama"), 0);
  assert.equal(typoDistance("miatama", "maitama"), 1);
  assert.equal(typoDistance("maitma", "maitama"), 1);
});

test("area suggestions while typing", () => {
  assert.deepEqual(suggestAreas("ma", AREAS).map((a) => a.slug), ["mabushi", "maitama"]);
  assert.equal(suggestAreas("wuse 2", AREAS)[0].slug, "wuse-ii");
  assert.equal(suggestAreas("gwarim", AREAS)[0].slug, "gwarinpa");
  assert.equal(suggestAreas("cbd", AREAS)[0].slug, "central-business-district");
  assert.equal(suggestAreas("gwagwal", AREAS)[0].slug, "gwagwalada");
  assert.ok(suggestAreas("lugbee", AREAS).some((a) => a.slug === "lugbe"));
  const withoutAliases = AREAS.map((a) => ({ ...a, aliases: [] }));
  assert.equal(suggestAreas("gwarim", withoutAliases)[0].slug, "gwarinpa"); // half-typed, one typo
  assert.equal(suggestAreas("maitma", withoutAliases)[0].slug, "maitama");
  assert.equal(parseSearchIntent("shortlet wuse 2", withoutAliases).district, "wuse-ii");
  assert.deepEqual(suggestAreas("m", AREAS), []);
  assert.ok(suggestAreas("a", AREAS).length === 0 && suggestAreas("asokoro", AREAS).length >= 1);
});
