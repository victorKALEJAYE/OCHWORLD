import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decodeProfile,
  emptyProfile,
  encodeProfile,
  learnFromListing,
  learnFromSearch,
  mergeTastes,
  tasteMatch,
  type ListingFacts,
} from "@/algorithms/preferences";
import { rankCandidates, type Candidate } from "@/algorithms/ranking";

const flat = (district: string, price: number, propertyType = "apartment"): ListingFacts => ({ district, propertyType, listingType: "rent", price });

test("a new visitor has no taste to judge by", () => {
  assert.equal(tasteMatch(flat("jabi", 3_000_000), emptyProfile().affinity), null);
  // One glance is not enough either.
  const once = learnFromListing(emptyProfile(), flat("jabi", 3_000_000), "view");
  assert.equal(tasteMatch(flat("jabi", 3_000_000), once.affinity), null);
});

test("someone browsing ₦3M Jabi flats: similar homes match better than a ₦200M Maitama mansion", () => {
  let p = emptyProfile();
  for (const price of [2_500_000, 3_000_000, 3_500_000]) p = learnFromListing(p, flat("jabi", price), "view");
  p = learnFromListing(p, flat("jabi", 3_200_000), "enquiry");
  const similar = tasteMatch(flat("jabi", 3_000_000), p.affinity)!;
  const nearby = tasteMatch(flat("wuye", 4_000_000), p.affinity)!;
  const mansion = tasteMatch({ district: "maitama", propertyType: "mansion", listingType: "sale", price: 200_000_000 }, p.affinity)!;
  assert.ok(similar > nearby && nearby > mansion, `${similar} > ${nearby} > ${mansion}`);
  assert.ok(similar > 0.9);
  assert.ok(mansion < 0.1);
});

test("an enquiry teaches more than a view", () => {
  const viewed = learnFromListing(emptyProfile(), flat("gwarinpa", 2_000_000), "view");
  const enquired = learnFromListing(emptyProfile(), flat("gwarinpa", 2_000_000), "enquiry");
  assert.ok(enquired.affinity.weight > 5 * viewed.affinity.weight);
});

test("tastes drift: recent signals outweigh old ones", () => {
  let p = emptyProfile();
  for (let i = 0; i < 5; i++) p = learnFromListing(p, flat("kubwa", 1_500_000), "save");
  for (let i = 0; i < 12; i++) p = learnFromListing(p, flat("lokogoma", 1_500_000), "save");
  assert.ok(p.affinity.districts.lokogoma > p.affinity.districts.kubwa);
});

test("searches teach intent from filters: area, type and the middle of the budget", () => {
  let p = emptyProfile();
  p = learnFromSearch(p, { district: "lugbe", type: "duplex", listing: "sale", minPrice: 20_000_000, maxPrice: 80_000_000 });
  p = learnFromSearch(p, { district: "lugbe", type: "duplex", listing: "sale", minPrice: 20_000_000, maxPrice: 80_000_000 });
  assert.ok(Math.abs(Math.exp(p.intent.logPrice!) - 40_000_000) < 1_000_000);
  assert.ok(tasteMatch({ district: "lugbe", propertyType: "duplex", listingType: "sale", price: 40_000_000 }, p.intent)! > 0.95);
  assert.deepEqual(learnFromSearch(emptyProfile(), {}), emptyProfile(), "an empty search teaches nothing");
});

test("the profile stays small and round-trips through the cookie form", () => {
  let p = emptyProfile();
  const areas = ["jabi", "wuse", "garki", "maitama", "asokoro", "lugbe", "kubwa", "gwarinpa", "karu", "nyanya", "apo", "durumi"];
  for (const [i, d] of areas.entries()) p = learnFromListing(p, flat(d, 1_000_000 * (i + 1)), "save");
  assert.ok(Object.keys(p.affinity.districts).length <= 8);
  const text = encodeProfile(p);
  assert.ok(text.length < 800, `${text.length} characters`);
  assert.deepEqual(decodeProfile(text), p);
});

test("decoding refuses anything odd", () => {
  for (const bad of ["", "x", "[]", '{"v":2}', '{"v":1,"i":1,"a":2}', "a".repeat(4000)]) assert.equal(decodeProfile(bad), null);
  const sneaky = decodeProfile('{"v":1,"i":{"d":{"<script>":5,"jabi":"9","wuse":1e9,"apo":2},"p":-4,"w":-1},"a":{}}')!;
  assert.deepEqual(sneaky.intent.districts, { apo: 2 });
  assert.equal(sneaky.intent.logPrice, null);
  assert.equal(sneaky.intent.weight, 0);
});

test("merging the browser and account tastes keeps both", () => {
  const a = learnFromListing(learnFromListing(emptyProfile(), flat("jabi", 2_000_000), "save"), flat("jabi", 2_000_000), "save").affinity;
  const b = learnFromListing(emptyProfile(), flat("wuse", 8_000_000), "enquiry").affinity;
  const m = mergeTastes(a, b);
  assert.ok(m.districts.jabi > 0 && m.districts.wuse > 0);
  const mid = Math.exp(m.logPrice!);
  assert.ok(mid > 2_000_000 && mid < 8_000_000);
});

const base: Candidate = {
  id: "x", organizationId: "o", district: "jabi", listingType: "rent", category: "residential", propertyType: "apartment",
  price: 3_000_000, bedrooms: 2, publishedAt: "2026-12-01T00:00:00Z", isFeatured: false, photoCount: 5,
  descriptionLength: 400, hasAddress: true, hasArea: true, featureCount: 4, trust: "legacy",
  views30d: 50, enquiries30d: 2, saves30d: 1,
};

test("ranking: taste lifts matching homes; the seen-penalty pushes shown ones down", () => {
  const match = { ...base, id: "match" };
  const other = { ...base, id: "other", district: "maitama", propertyType: "mansion", price: 300_000_000 };
  const now = new Date("2026-12-15T00:00:00Z");
  const neutral = rankCandidates([match, other], { now });
  assert.equal(Math.abs(neutral[0].score - neutral[1].score) < 1e-9, true, "identical quality without taste");
  const withTaste = rankCandidates([other, match], { now, affinity: new Map([["match", 1], ["other", 0]]) });
  assert.equal(withTaste[0].id, "match");
  assert.ok(withTaste[0].reasons.includes("Like homes you've looked at"));
  const seen = rankCandidates([match, other], { now, seen: new Set(["match"]) });
  assert.equal(seen[0].id, "other");
});
