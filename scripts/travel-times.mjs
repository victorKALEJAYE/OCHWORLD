#!/usr/bin/env node
/**
 * Abuja travel times from OpenStreetMap roads, written as a database migration.
 *
 *   npm run maps:travel-times -- --dry-run   # work out and print; write nothing
 *   npm run maps:travel-times                # work out, write the files below
 *
 * Free: no key, no account. Abuja's roads come from OpenStreetMap through the
 * public Overpass service (four small requests, kept in your temp folder for a
 * week), and the routes are worked out on your own computer. Google is not used:
 * its terms don't allow storing travel times (checked 25 Dec 2026).
 *
 * What it does
 *   1. Finds the quickest drive between every pair of areas in
 *      supabase/data/abuja-areas.json, at usual speeds for each kind of road. Each area is five points (its centre and
 *      four about 400 m away) and the middle of the 25 answers is used, so one
 *      point landing on the wrong side of a dual carriageway doesn't matter.
 *   2. Adds a safety margin. Those times assume clear roads; bookings use these
 *      minutes as the gap between an assistant's inspections.
 *   3. Writes supabase/data/abuja-travel-times.json and
 *      supabase/migrations/<next>_district_travel_times.sql. It does NOT touch
 *      any database: review the migration, commit, push.
 *
 * There is no rush-hour data, so peak_minutes stays null (readers then use
 * minutes). Rows the team typed in by hand are never overwritten.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const AREAS_FILE = path.join(ROOT, "supabase/data/abuja-areas.json");
const MATRIX_FILE = path.join(ROOT, "supabase/data/abuja-travel-times.json");
const MIGRATIONS = path.join(ROOT, "supabase/migrations");
const OFFSET = 0.0036; // degrees, about 400 m

/** Safety margin: half as long again plus 5 minutes, rounded up to 5, never under 15. */
const MARGIN = { factor: 1.5, extraMinutes: 5, roundTo: 5, minMinutes: 15, maxMinutes: 480 };
function withMargin(clearRoadMinutes) {
  const m = Math.ceil((clearRoadMinutes * MARGIN.factor + MARGIN.extraMinutes) / MARGIN.roundTo) * MARGIN.roundTo;
  return Math.min(MARGIN.maxMinutes, Math.max(MARGIN.minMinutes, m));
}

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

const dryRun = process.argv.includes("--dry-run");
const areas = JSON.parse(fs.readFileSync(AREAS_FILE, "utf8")).areas;
const missing = areas.filter((a) => !a.centre);
if (missing.length) fail(`Set a centre first for: ${missing.map((a) => a.name).join(", ")} (${path.relative(ROOT, AREAS_FILE)}).`);

// ---------------------------------------------------------------------------
// 1. Abuja's roads
// ---------------------------------------------------------------------------
// Usual km/h with a clear road, close to OSRM's car profile. A lower signed limit wins.
const SPEEDS = {
  motorway: 90, trunk: 85, primary: 65, secondary: 55, tertiary: 40, unclassified: 25, residential: 25, living_street: 10,
  motorway_link: 45, trunk_link: 40, primary_link: 30, secondary_link: 25, tertiary_link: 20,
};
const [SOUTH, WEST, NORTH, EAST] = [8.6, 6.95, 9.35, 7.75];
const [MID_LAT, MID_LNG] = [9.04, 7.42];
const TILES = [
  [SOUTH, WEST, MID_LAT, MID_LNG], [SOUTH, MID_LNG, MID_LAT, EAST],
  [MID_LAT, WEST, NORTH, MID_LNG], [MID_LAT, MID_LNG, NORTH, EAST],
];
const CACHE = path.join(os.tmpdir(), "ochworld-roads");
const WEEK = 7 * 24 * 60 * 60 * 1000;

/** One tile of roads, whole or not at all: a cut-off answer isn't valid JSON, so it is asked for again. */
async function loadTile(box) {
  const file = path.join(CACHE, `${box.join("_")}.json`);
  if (fs.existsSync(file) && Date.now() - fs.statSync(file).mtimeMs < WEEK) return JSON.parse(fs.readFileSync(file, "utf8"));
  const query = `[out:json][timeout:90];way["highway"~"^(${Object.keys(SPEEDS).join("|")})$"]["access"!~"^(no|private)$"](${box.join(",")});out body geom qt;`;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const response = await fetch("https://overpass-api.de/api/interpreter", {
        method: "POST",
        headers: { "User-Agent": "abuja-area-travel-times/1.0" },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(180_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = JSON.parse(await response.text());
      if (data.remark) throw new Error(data.remark);
      const ways = data.elements.map((w) => ({ id: w.id, tags: w.tags, nodes: w.nodes, geometry: w.geometry }));
      fs.mkdirSync(CACHE, { recursive: true });
      fs.writeFileSync(file, JSON.stringify(ways));
      return ways;
    } catch (error) {
      console.warn(`  roads ${box.join(",")}: ${error.message}${attempt < 4 ? "; trying again" : ""}`);
      await new Promise((r) => setTimeout(r, attempt * 5000));
    }
  }
  return fail("Couldn't get the roads from OpenStreetMap. Nothing written; try again later.");
}

// Two at a time: the public service allows two at once.
const ways = new Map();
for (let i = 0; i < TILES.length; i += 2) {
  for (const tile of await Promise.all(TILES.slice(i, i + 2).map(loadTile))) for (const w of tile) ways.set(w.id, w);
}

const index = new Map(); // OSM node id -> our number
const lats = [];
const lngs = [];
const out = []; // node -> [to, seconds, to, seconds, ...]
const into = [];
function node(id, point) {
  let k = index.get(id);
  if (k === undefined) {
    k = lats.length;
    index.set(id, k);
    lats.push(point.lat);
    lngs.push(point.lon);
    out.push([]);
    into.push([]);
  }
  return k;
}
function metres(aLat, aLng, bLat, bLng) {
  const rad = Math.PI / 180;
  const x = (bLng - aLng) * rad * Math.cos(((aLat + bLat) / 2) * rad);
  return 6371000 * Math.hypot((bLat - aLat) * rad, x);
}
function link(a, b, seconds) {
  out[a].push(b, seconds);
  into[b].push(a, seconds);
}
// Only junctions and road ends become points; the bends between them just add distance.
const uses = new Map();
for (const w of ways.values()) w.nodes.forEach((id, i) => uses.set(id, (uses.get(id) ?? 0) + (i === 0 || i === w.nodes.length - 1 ? 2 : 1)));
for (const w of ways.values()) {
  const usual = SPEEDS[w.tags.highway];
  const limit = /^\d+$/.test(w.tags.maxspeed ?? "") ? Number(w.tags.maxspeed) : Infinity;
  const speed = Math.max(5, Math.min(usual, limit)) / 3.6;
  const oneway = w.tags.oneway;
  const forwardOnly = ["yes", "1", "true"].includes(oneway) || (oneway === undefined && (w.tags.highway === "motorway" || w.tags.junction === "roundabout"));
  let a = node(w.nodes[0], w.geometry[0]);
  let length = 0;
  for (let i = 1; i < w.nodes.length; i++) {
    length += metres(w.geometry[i - 1].lat, w.geometry[i - 1].lon, w.geometry[i].lat, w.geometry[i].lon);
    if (uses.get(w.nodes[i]) < 2) continue;
    const b = node(w.nodes[i], w.geometry[i]);
    if (oneway !== "-1") link(a, b, length / speed);
    if (!forwardOnly) link(b, a, length / speed);
    a = b;
    length = 0;
  }
}

/** Seconds from one node to every node (Dijkstra with a binary heap). */
function drive(source, edges) {
  const best = new Float64Array(lats.length).fill(Infinity);
  const heap = [[0, source]];
  best[source] = 0;
  while (heap.length) {
    const [d, k] = heap[0];
    const last = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= last[0]) break;
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = last;
    }
    if (d > best[k]) continue;
    const e = edges[k];
    for (let x = 0; x < e.length; x += 2) {
      const next = d + e[x + 1];
      if (next >= best[e[x]]) continue;
      best[e[x]] = next;
      let i = heap.length;
      heap.push(null);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= next) break;
        heap[i] = heap[p];
        i = p;
      }
      heap[i] = [next, e[x]];
    }
  }
  return best;
}

function nearest([lat, lng], allowed) {
  let k = -1;
  let far = Infinity;
  for (let i = 0; i < lats.length; i++) {
    if (allowed && !allowed[i]) continue;
    const m = metres(lat, lng, lats[i], lngs[i]);
    if (m < far) [k, far] = [i, m];
  }
  return { k, metres: far };
}

// ---------------------------------------------------------------------------
// 2. Clear-road times
// ---------------------------------------------------------------------------
const SPOTS = [[0, 0], [OFFSET, 0], [-OFFSET, 0], [0, OFFSET], [0, -OFFSET]];
const points = areas.flatMap((a) => SPOTS.map(([dLat, dLng]) => [a.centre[0] + dLat, a.centre[1] + dLng]));
// Only roads you can both reach from and leave to the city centre: no cut-off estates.
const hub = nearest(areas.find((a) => a.slug === "central-business-district").centre).k;
const from = drive(hub, out);
const to = drive(hub, into);
const connected = lats.map((_, i) => Number.isFinite(from[i]) && Number.isFinite(to[i]));
const spots = points.map((p) => nearest(p, connected));
areas.forEach((a, i) => {
  if (spots[i * SPOTS.length].metres > 1500) fail(`${a.name}: no road within 1.5 km of its centre.`);
});
const durations = spots.map((s) => {
  const all = drive(s.k, out);
  return spots.map((t) => all[t.k]);
});
console.log(`${ways.size} roads, ${lats.length} junctions (${connected.filter(Boolean).length} connected).`);

function median(values) {
  const v = [...values].sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
}

const n = SPOTS.length;
const rows = [];
areas.forEach((from, i) => {
  areas.forEach((to, j) => {
    if (i === j) return;
    const seconds = [];
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) seconds.push(durations[i * n + a][j * n + b]);
    const found = seconds.filter(Number.isFinite);
    if (found.length < seconds.length / 2) fail(`No road found ${from.name} → ${to.name}: check both centres.`);
    const clear = median(found) / 60;
    rows.push({ from: from.slug, to: to.slug, clearRoadMinutes: Math.round(clear), minutes: withMargin(clear) });
  });
});

// For a human to eyeball.
const by = [...rows].sort((a, b) => b.minutes - a.minutes);
const show = (r) => `${r.from}→${r.to} ${r.clearRoadMinutes}→${r.minutes}`;
console.log(`${rows.length} pairs (clear-road minutes → with margin).`);
console.log("Longest:", by.slice(0, 6).map(show).join("; "));
console.log("Shortest:", by.slice(-6).map(show).join("; "));
const back = new Map(rows.map((r) => [`${r.from}|${r.to}`, r.minutes]));
const lopsided = rows.filter((r) => r.minutes - back.get(`${r.to}|${r.from}`) > 10);
console.log("Over 10 min slower one way than the other:", lopsided.map(show).join("; ") || "none");
if (dryRun) {
  console.log("Dry run: nothing written.");
  process.exit(0);
}

// ---------------------------------------------------------------------------
// 3. Files
// ---------------------------------------------------------------------------
fs.writeFileSync(
  MATRIX_FILE,
  JSON.stringify(
    {
      _note:
        "Car minutes between Abuja areas, generated by scripts/travel-times.mjs. clearRoadMinutes = no traffic; minutes = with the safety margin, which is what the database holds. Contains information from OpenStreetMap, © OpenStreetMap contributors, ODbL (openstreetmap.org/copyright).",
      generatedAt: new Date().toISOString(),
      margin: MARGIN,
      rows,
    },
    null,
    2
  ) + "\n"
);

// Migration names must sort after the newest one, whatever today's date is.
const newest = fs.readdirSync(MIGRATIONS).filter((f) => /^\d{14}_.*\.sql$/.test(f)).sort().at(-1);
const day = new Date(`${newest.slice(0, 4)}-${newest.slice(4, 6)}-${newest.slice(6, 8)}T00:00:00Z`);
day.setUTCDate(day.getUTCDate() + 1);
const stamp = [day.toISOString().slice(0, 10), new Date().toISOString().slice(0, 10)].sort().at(-1).replaceAll("-", "");
const sequence = parseInt(newest.slice(8, 14), 10) + 1;
const fileName = `${stamp}${String(sequence).padStart(6, "0")}_district_travel_times.sql`;

const sql = `-- Migration ${sequence}: travel times between Abuja areas (GENERATED by
-- scripts/travel-times.mjs; don't edit by hand, run the script again).
-- Car minutes on OpenStreetMap roads with a safety margin for traffic
-- (× ${MARGIN.factor} + ${MARGIN.extraMinutes} min, rounded up to ${MARGIN.roundTo}, at least ${MARGIN.minMinutes}). No rush-hour data: peak_minutes is null.
-- Bookings use these as the gap between an assistant's inspections in
-- different areas, instead of the standard gap in inspection_settings.
-- Rows the team typed in by hand (source = 'manual') are left as they are.
-- Contains information from OpenStreetMap, © OpenStreetMap contributors, ODbL.
-- Safe to run twice.

-- Centres for areas that had none.
update public.districts d
set lat = v.lat, lng = v.lng
from (values
  ${areas.map((a) => `('${a.slug}', ${a.centre[0]}, ${a.centre[1]})`).join(",\n  ")}
) as v (slug, lat, lng)
where d.slug = v.slug and d.lat is null;

insert into public.inspection_travel_times (from_district_id, to_district_id, minutes, peak_minutes, source, updated_at)
select f.id, t.id, v.minutes, null, 'maps', now()
from (values
  ${rows.map((r) => `('${r.from}', '${r.to}', ${r.minutes})`).join(",\n  ")}
) as v (from_slug, to_slug, minutes)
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
console.log("  Next: review it, run `npm run db:setup-all` and `npm run test:db`, then commit.");
