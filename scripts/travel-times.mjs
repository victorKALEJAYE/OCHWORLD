#!/usr/bin/env node
/**
 * Abuja travel times from Google Maps, written as a database migration.
 *
 *   npm run maps:travel-times -- --dry-run   # what it would ask Google; no key, no cost
 *   npm run maps:travel-times                # asks Google, writes the files below
 *
 * What it does
 *   1. Finds a centre for every area in supabase/data/abuja-areas.json that has
 *      none yet (Google Geocoding API), and checks it is inside the FCT.
 *   2. Asks the Google Routes API for driving times between every pair of
 *      areas, twice: a weekday at 11:00 (off-peak) and at 08:00 (morning peak).
 *   3. Writes
 *        supabase/data/abuja-areas.json          (centres filled in)
 *        supabase/data/abuja-travel-times.json   (the matrix, for review and tests)
 *        supabase/migrations/<next>_district_travel_times.sql
 *      It does NOT touch any database. The migration goes live like every
 *      other one: review it, commit, push (CI applies it).
 *
 * Needs GOOGLE_MAPS_API_KEY in .env.local (never in git or chat), from a
 * Google Cloud project with the "Routes API" and "Geocoding API" enabled.
 * Restrict the key to those two APIs. Run it again (for example every few
 * months) to refresh; rows the team typed in by hand are never overwritten.
 *
 * Cost: one run asks for 33 × 32 × 2 = 2,112 route elements and up to 33
 * geocodes, which should fall inside Google's free monthly allowance. Check
 * https://developers.google.com/maps/billing-and-pricing/pricing before running.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const AREAS_FILE = path.join(ROOT, "supabase/data/abuja-areas.json");
const MATRIX_FILE = path.join(ROOT, "supabase/data/abuja-travel-times.json");
const MIGRATIONS = path.join(ROOT, "supabase/migrations");
const FCT = { minLat: 8.3, maxLat: 9.6, minLng: 6.7, maxLng: 7.9 }; // same box as migration 16
const ORIGINS_PER_REQUEST = 11; // 11 origins + 33 destinations ≤ 50 waypoints, 363 ≤ 625 elements
const MAX_MINUTES = 480;

const dryRun = process.argv.includes("--dry-run");
const key = process.env.GOOGLE_MAPS_API_KEY;

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

const areasDoc = JSON.parse(fs.readFileSync(AREAS_FILE, "utf8"));
const areas = areasDoc.areas;
const missing = areas.filter((a) => !a.centre);
const pairs = areas.length * (areas.length - 1);
const requests = Math.ceil(areas.length / ORIGINS_PER_REQUEST) * 2;

console.log(`${areas.length} areas, ${missing.length} without a centre (${missing.map((a) => a.name).join(", ") || "none"}).`);
console.log(`Google calls: ${missing.length} geocodes + ${requests} route-matrix requests (${pairs * 2} elements).`);
if (dryRun) {
  console.log("Dry run: nothing sent, nothing written.");
  process.exit(0);
}
if (!key) fail("GOOGLE_MAPS_API_KEY is missing from .env.local (Google Cloud → APIs & Services → Credentials).");

/** Google error text without echoing the key. */
async function readError(response) {
  const text = await response.text();
  return text.replaceAll(key, "<key>").slice(0, 500);
}

// ---------------------------------------------------------------------------
// 1. Centres for new areas
// ---------------------------------------------------------------------------
for (const area of missing) {
  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", `${area.name}, Abuja, Federal Capital Territory, Nigeria`);
  url.searchParams.set("components", "country:NG");
  url.searchParams.set("key", key);
  const response = await fetch(url);
  if (!response.ok) fail(`Geocoding ${area.name} failed: HTTP ${response.status} ${await readError(response)}`);
  const body = await response.json();
  if (body.status !== "OK") fail(`Geocoding ${area.name} failed: ${body.status} ${body.error_message ?? ""}`);
  const { lat, lng } = body.results[0].geometry.location;
  if (lat < FCT.minLat || lat > FCT.maxLat || lng < FCT.minLng || lng > FCT.maxLng) {
    fail(`Google placed ${area.name} at ${lat}, ${lng}, outside the FCT. Set its centre by hand in ${path.relative(ROOT, AREAS_FILE)}.`);
  }
  area.centre = [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5];
  console.log(`  ${area.name}: ${area.centre.join(", ")} (${body.results[0].formatted_address})`);
}

// ---------------------------------------------------------------------------
// 2. Travel-time matrix
// ---------------------------------------------------------------------------
/** Next Wednesday at the given Abuja hour (WAT = UTC+1), as an RFC 3339 string. */
function nextWednesday(hourWAT) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + ((3 - d.getUTCDay() + 7) % 7 || 7));
  d.setUTCHours(hourWAT - 1, 0, 0, 0);
  return d.toISOString();
}

const waypoint = (a) => ({ waypoint: { location: { latLng: { latitude: a.centre[0], longitude: a.centre[1] } } } });

async function matrix(departureTime) {
  const minutes = new Map(); // "from|to" -> minutes
  for (let start = 0; start < areas.length; start += ORIGINS_PER_REQUEST) {
    const origins = areas.slice(start, start + ORIGINS_PER_REQUEST);
    const response = await fetch("https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "originIndex,destinationIndex,duration,condition",
      },
      body: JSON.stringify({
        origins: origins.map(waypoint),
        destinations: areas.map(waypoint),
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE",
        departureTime,
      }),
    });
    if (!response.ok) fail(`Routes API failed: HTTP ${response.status} ${await readError(response)}`);
    for (const element of await response.json()) {
      const from = origins[element.originIndex ?? 0];
      const to = areas[element.destinationIndex ?? 0];
      if (from.slug === to.slug) continue;
      if (element.condition !== "ROUTE_EXISTS" || !element.duration) {
        console.warn(`  ⚠ no route ${from.name} → ${to.name}`);
        continue;
      }
      const m = Math.min(MAX_MINUTES, Math.max(1, Math.round(parseInt(element.duration, 10) / 60)));
      minutes.set(`${from.slug}|${to.slug}`, m);
    }
  }
  return minutes;
}

const offPeakAt = nextWednesday(11);
const peakAt = nextWednesday(8);
console.log(`Asking for driving times at ${offPeakAt} (off-peak) and ${peakAt} (peak)…`);
const offPeak = await matrix(offPeakAt);
const peak = await matrix(peakAt);

const rows = [];
for (const from of areas) {
  for (const to of areas) {
    if (from.slug === to.slug) continue;
    const k = `${from.slug}|${to.slug}`;
    if (!offPeak.has(k)) continue;
    rows.push({ from: from.slug, to: to.slug, minutes: offPeak.get(k), peakMinutes: peak.get(k) ?? null });
  }
}
if (rows.length < pairs * 0.9) fail(`Only ${rows.length} of ${pairs} pairs came back; nothing written.`);

// Sanity report: the longest trips and the most lopsided pairs, for a human to eyeball.
const longest = [...rows].sort((a, b) => b.minutes - a.minutes).slice(0, 5);
console.log("Longest off-peak trips:", longest.map((r) => `${r.from}→${r.to} ${r.minutes} min`).join("; "));
const lopsided = rows.filter((r) => {
  const back = offPeak.get(`${r.to}|${r.from}`);
  return back && r.minutes > 2 * back && r.minutes - back > 10;
});
if (lopsided.length) console.log("Much slower one way than the other (check):", lopsided.map((r) => `${r.from}→${r.to}`).join(", "));

// ---------------------------------------------------------------------------
// 3. Files
// ---------------------------------------------------------------------------
fs.writeFileSync(AREAS_FILE, JSON.stringify(areasDoc, null, 2) + "\n");
fs.writeFileSync(
  MATRIX_FILE,
  JSON.stringify(
    {
      _note: "Typical car minutes between Abuja areas from the Google Routes API, generated by scripts/travel-times.mjs. minutes = weekday 11:00, peakMinutes = weekday 08:00.",
      generatedAt: new Date().toISOString(),
      offPeakDeparture: offPeakAt,
      peakDeparture: peakAt,
      rows,
    },
    null,
    2
  ) + "\n"
);

const today = new Date().toISOString().slice(0, 10).replaceAll("-", "");
const lastSequence = Math.max(...fs.readdirSync(MIGRATIONS).map((f) => parseInt(f.slice(8, 14), 10)).filter(Number.isFinite));
const fileName = `${today}${String(lastSequence + 1).padStart(6, "0")}_district_travel_times.sql`;
const q = (s) => `'${s.replaceAll("'", "''")}'`;

const sql = `-- Migration ${lastSequence + 1}: travel times between Abuja areas (GENERATED by
-- scripts/travel-times.mjs on ${new Date().toISOString().slice(0, 10)} from the Google Routes API; do not edit by hand,
-- run the script again). minutes = weekday 11:00, peak_minutes = weekday 08:00.
-- Rows the team typed in by hand (source = 'manual') are left as they are.
-- Safe to run twice.

-- Centres for areas that had none.
update public.districts d
set lat = v.lat, lng = v.lng
from (values
  ${areas.map((a) => `(${q(a.slug)}, ${a.centre[0]}, ${a.centre[1]})`).join(",\n  ")}
) as v (slug, lat, lng)
where d.slug = v.slug and d.lat is null;

insert into public.inspection_travel_times (from_district_id, to_district_id, minutes, peak_minutes, source, updated_at)
select f.id, t.id, v.minutes, v.peak_minutes, 'maps', now()
from (values
  ${rows.map((r) => `(${q(r.from)}, ${q(r.to)}, ${r.minutes}, ${r.peakMinutes ?? "null"})`).join(",\n  ")}
) as v (from_slug, to_slug, minutes, peak_minutes)
join public.districts f on f.slug = v.from_slug
join public.districts t on t.slug = v.to_slug
on conflict (from_district_id, to_district_id) do update
  set minutes = excluded.minutes,
      peak_minutes = excluded.peak_minutes,
      updated_at = excluded.updated_at
  where public.inspection_travel_times.source = 'maps';
`;
fs.writeFileSync(path.join(MIGRATIONS, fileName), sql);
console.log(`\n✓ ${rows.length} travel times written to supabase/migrations/${fileName}`);
console.log("  Next: review it, run `npm run db:setup-all` and `npm run test:db` (or ask Claude to), then commit.");
