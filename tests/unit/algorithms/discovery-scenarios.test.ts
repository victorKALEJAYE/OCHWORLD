/**
 * Discovery evaluation (proposal §13.1): the scenarios from the brief, run on
 * a fixed, synthetic Abuja inventory. Travel times are estimated from area
 * centres (as before migration 39), with a few real-world overrides.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DISCOVERY_DEFAULTS, diversify, fillSections } from "@/algorithms/discovery";
import { areaRelevance, type Area, type TravelTime } from "@/algorithms/location";
import { engagementScore, qualityScore, rankCandidates, type Candidate } from "@/algorithms/ranking";

const NOW = new Date("2026-12-15T12:00:00Z");
const DAY = 86_400_000;

// The inventory is made from this list, so it stays the areas these scenarios were
// written for: the seven others given centres in migration 39 are left out.
const ADDED_LATER = new Set(["airport-road", "dutse", "idu", "karu", "kuje", "mpape", "nyanya"]);
const AREAS: Area[] = (
  JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "..", "supabase/data/abuja-areas.json"), "utf8")).areas as Area[]
)
  .map((a) => (a.slug === "gwagwalada" ? { ...a, centre: [8.94, 7.08] as [number, number] } : a))
  .filter((a) => a.centre && !ADDED_LATER.has(a.slug));

// Expressway trips the straight-line estimate gets badly wrong.
const TRAVEL: TravelTime[] = [
  { from: "gwagwalada", to: "lugbe", minutes: 30 },
  { from: "gwagwalada", to: "airport-road", minutes: 25 },
];

/** Small seeded random generator, so the inventory is the same on every run. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function inventory(): Candidate[] {
  const rnd = random(42);
  const out: Candidate[] = [];
  AREAS.forEach((area, a) => {
    for (let i = 0; i < 6; i++) {
      const n = out.length;
      out.push({
        id: `l${String(n).padStart(3, "0")}`,
        organizationId: `org${(a * 6 + i) % 30}`,
        district: area.slug,
        listingType: i % 2 === 0 ? "rent" : "sale",
        category: "residential",
        propertyType: ["apartment", "duplex", "terrace"][i % 3],
        price: 1_000_000 + Math.round(rnd() * 99_000_000),
        bedrooms: 1 + Math.floor(rnd() * 5),
        publishedAt: new Date(NOW.getTime() - Math.floor(rnd() * 90) * DAY).toISOString(),
        isFeatured: false,
        photoCount: Math.floor(rnd() * 9),
        descriptionLength: Math.floor(rnd() * 600),
        hasAddress: rnd() > 0.3,
        hasArea: rnd() > 0.4,
        featureCount: Math.floor(rnd() * 6),
        trust: "legacy",
        views30d: Math.floor(rnd() * 200),
        enquiries30d: Math.floor(rnd() * 10),
        saves30d: Math.floor(rnd() * 8),
      });
    }
  });
  return out;
}

const INVENTORY = inventory();
const byId = new Map(INVENTORY.map((c) => [c.id, c]));

function discover(origin: string | null, candidates = INVENTORY) {
  const relevance = origin ? areaRelevance(origin, AREAS, TRAVEL) : null;
  const ranked = rankCandidates(candidates, {
    now: NOW,
    areaRelevance: relevance ? new Map(relevance.map((r) => [r.slug, r.relevance])) : undefined,
  });
  const items = diversify(ranked.map((r) => ({ ...r, ...byId.get(r.id)! })));
  return { items, minutes: new Map(relevance?.map((r) => [r.slug, r.minutes]) ?? []) };
}

// The proposal's "60 % of the top 20 within 30 minutes" assumes plenty of nearby
// stock. Here only 9 of 84 rentals are that close, so the test measures lift:
// nearby listings mostly make the top 20, far above their share of the stock.
test("Kubwa visitor, rentals: nearby homes are lifted, yet other areas appear", () => {
  const rentals = INVENTORY.filter((c) => c.listingType === "rent");
  const { items, minutes } = discover("kubwa", rentals);
  const isNear = (c: Candidate) => (minutes.get(c.district) ?? Infinity) <= 30;
  const top = items.slice(0, 20);
  const nearInStock = rentals.filter(isNear).length;
  const nearInTop = top.filter(isNear).length;
  assert.ok(nearInTop >= 0.7 * nearInStock, `${nearInTop} of ${nearInStock} nearby rentals in the top 20`);
  assert.ok(nearInTop / 20 >= 3 * (nearInStock / rentals.length), "nearby share of the top 20 is at least 3× their share of stock");
  const otherAreas = new Set(top.map((c) => c.district).filter((d) => (minutes.get(d) ?? Infinity) > 30));
  assert.ok(otherAreas.size >= 3, `only ${otherAreas.size} farther areas in the top 20`);
});

test("Kubwa visitor with the stored travel times: near areas are lifted, far ones still appear", () => {
  const data = (f: string) => JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "..", "supabase/data", f), "utf8"));
  const times: TravelTime[] = data("abuja-travel-times.json").rows;
  const relevance = areaRelevance("kubwa", data("abuja-areas.json").areas, times);
  assert.ok(relevance.every((r) => !r.estimated), "every area has a stored time");
  const minutes = new Map(relevance.map((r) => [r.slug, r.minutes!]));
  const rentals = INVENTORY.filter((c) => c.listingType === "rent");
  const isNear = (c: Candidate) => minutes.get(c.district)! <= 30;
  const top20 = (areas?: Map<string, number>) =>
    diversify(rankCandidates(rentals, { now: NOW, areaRelevance: areas }).map((r) => ({ ...r, ...byId.get(r.id)! }))).slice(0, 20);
  const top = top20(new Map(relevance.map((r) => [r.slug, r.relevance])));
  const withArea = top.filter(isNear).length;
  const without = top20().filter(isNear).length;
  assert.ok(withArea >= 2 * Math.max(1, without), `${withArea} near homes in the top 20 with the area, ${without} without`);
  assert.ok(new Set(top.filter((c) => !isNear(c)).map((c) => c.district)).size >= 3);
});

test("Gwagwalada visitor: Gwagwalada and Lugbe lead, but a much better Lugbe home beats a poor Gwagwalada one", () => {
  const poorLocal: Candidate = { ...INVENTORY[0], id: "poor-gwagwalada", district: "gwagwalada", photoCount: 0, descriptionLength: 20, hasAddress: false, hasArea: false, featureCount: 0, publishedAt: new Date(NOW.getTime() - 80 * DAY).toISOString(), views30d: 300, enquiries30d: 0, saves30d: 0 };
  const greatLugbe: Candidate = { ...INVENTORY[0], id: "great-lugbe", district: "lugbe", photoCount: 8, descriptionLength: 600, hasAddress: true, hasArea: true, featureCount: 5, publishedAt: NOW.toISOString(), views30d: 100, enquiries30d: 12, saves30d: 6 };
  const { items } = discover("gwagwalada", [...INVENTORY, poorLocal, greatLugbe]);
  const position = (id: string) => items.findIndex((c) => c.id === id);
  assert.ok(position("great-lugbe") < position("poor-gwagwalada"));
  const top10Areas = items.slice(0, 10).map((c) => c.district);
  assert.ok(top10Areas.filter((d) => d === "gwagwalada" || d === "lugbe").length >= 4, top10Areas.join(","));
});

test("location influences, never dictates: a far, excellent listing beats a near, poor one", () => {
  const near: Candidate = { ...INVENTORY[0], id: "near-poor", district: "kubwa", photoCount: 1, descriptionLength: 50, hasAddress: false, hasArea: false, featureCount: 0, publishedAt: new Date(NOW.getTime() - 60 * DAY).toISOString() };
  const far: Candidate = { ...INVENTORY[0], id: "far-great", district: "asokoro", photoCount: 8, descriptionLength: 600, hasAddress: true, hasArea: true, featureCount: 5, publishedAt: NOW.toISOString(), views30d: 50, enquiries30d: 8, saves30d: 4 };
  const ranked = rankCandidates([near, far], { now: NOW, areaRelevance: new Map(areaRelevance("kubwa", AREAS, TRAVEL).map((r) => [r.slug, r.relevance])) });
  assert.equal(ranked[0].id, "far-great");
});

test("no location: nothing is 'near you', and every listing still gets a sensible score", () => {
  const ranked = rankCandidates(INVENTORY, { now: NOW });
  assert.ok(ranked.every((r) => r.components.location === null));
  assert.ok(ranked.every((r) => !r.reasons.some((x) => x.startsWith("Close to"))));
  assert.ok(ranked[0].score > ranked[ranked.length - 1].score);
});

test("new visitor: every section fills when there is inventory", () => {
  const { items } = discover(null);
  const sections = fillSections([
    { key: "featured", items, size: 4 },
    { key: "rent", items: items.filter((c) => c.listingType === "rent"), size: 4 },
  ]);
  assert.equal(sections.featured.length, 4);
  assert.equal(sections.rent.length, 4);
  const ids = [...sections.featured, ...sections.rent].map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, "a listing appears in two sections");
});

test("verified beats an otherwise identical unverified listing, every time", () => {
  for (const base of INVENTORY.slice(0, 40)) {
    const ranked = rankCandidates(
      [
        { ...base, id: "unverified", trust: "unverified" },
        { ...base, id: "verified", trust: "verified" },
      ],
      { now: NOW }
    );
    assert.equal(ranked[0].id, "verified");
  }
});

test("diversity: no agency more than twice in any 10, no area more than 4 times in the first 10", () => {
  const { items } = discover("maitama");
  for (let start = 0; start + 10 <= 40; start++) {
    const window = items.slice(start, start + 10);
    const perOrg = new Map<string, number>();
    for (const c of window) perOrg.set(c.organizationId, (perOrg.get(c.organizationId) ?? 0) + 1);
    assert.ok(Math.max(...perOrg.values()) <= DISCOVERY_DEFAULTS.maxPerOrganization, `window at ${start}`);
  }
  const perArea = new Map<string, number>();
  for (const c of items.slice(0, 10)) perArea.set(c.district, (perArea.get(c.district) ?? 0) + 1);
  assert.ok(Math.max(...perArea.values()) <= DISCOVERY_DEFAULTS.maxPerDistrict);
  assert.equal(items.length, INVENTORY.length, "diversity never drops a listing");
});

test("a chosen area is not capped", () => {
  const inArea = INVENTORY.filter((c) => c.district === "jabi");
  const ranked = rankCandidates(inArea, { now: NOW }).map((r) => ({ ...r, ...byId.get(r.id)! }));
  const out = diversify(ranked, { districtChosen: true, maxPerOrganization: 10 });
  assert.equal(out.slice(0, 6).every((c) => c.district === "jabi"), true);
});

test("engagement is smoothed and can't lift a poor listing", () => {
  const good = { ...INVENTORY[0], photoCount: 8, descriptionLength: 500, hasAddress: true, hasArea: true, featureCount: 4 };
  const oneView = engagementScore({ ...good, views30d: 1, enquiries30d: 1, saves30d: 0 }, qualityScore(good));
  const proven = engagementScore({ ...good, views30d: 200, enquiries30d: 30, saves30d: 10 }, qualityScore(good));
  assert.ok(proven > oneView, `${proven} vs ${oneView}`);
  const poor = { ...good, photoCount: 0, descriptionLength: 0, hasAddress: false, hasArea: false, featureCount: 0 };
  assert.equal(engagementScore({ ...poor, views30d: 10, enquiries30d: 9 }, qualityScore(poor)), 0.2);
});

test("the same inputs give the same order", () => {
  assert.deepEqual(discover("kubwa").items.map((c) => c.id), discover("kubwa").items.map((c) => c.id));
});
