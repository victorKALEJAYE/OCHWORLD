/** Travel times between areas (migration 39) and how the booking form shows them. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { formatTripMinutes, tripStart } from "@/shared/inspections/trip";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const areas: { slug: string; centre: [number, number] | null }[] = JSON.parse(read("supabase/data/abuja-areas.json")).areas;
const rows: { from: string; to: string; clearRoadMinutes: number; minutes: number }[] = JSON.parse(read("supabase/data/abuja-travel-times.json")).rows;

test("every pair of areas has one travel time, always longer than a clear road", () => {
  assert.equal(new Set(rows.map((r) => `${r.from}|${r.to}`)).size, rows.length);
  assert.equal(rows.length, areas.length * (areas.length - 1));
  for (const r of rows) assert.ok(r.minutes >= 15 && r.minutes >= r.clearRoadMinutes * 1.4 && r.minutes <= 120, `${r.from}→${r.to}`);
});

test("migration 39 holds the same minutes as the data file", () => {
  const sql = read("supabase/migrations/20270103000039_district_travel_times.sql");
  for (const r of rows) assert.ok(sql.includes(`('${r.from}', '${r.to}', ${r.minutes})`), `${r.from}→${r.to}`);
});

test("trip times read plainly", () => {
  assert.equal(formatTripMinutes(0), "about 15 min");
  assert.equal(formatTripMinutes(25), "about 25 min");
  assert.equal(formatTripMinutes(60), "about 1 hr");
  assert.equal(formatTripMinutes(85), "about 1 hr 25 min");
});

test("pickup is 45 minutes before, or earlier when the drive is longer", () => {
  const ten = "2027-01-05T09:00:00Z"; // 10:00 in Abuja
  assert.equal(tripStart(ten, 25, false), "9:15 am");
  assert.equal(tripStart(ten, null, false), "9:15 am");
  assert.equal(tripStart(ten, 85, false), "8:35 am");
  assert.equal(tripStart(ten, 25, true), "9:35 am");
  assert.equal(tripStart(ten, null, true), undefined);
  assert.equal(tripStart(undefined, 25, false), undefined);
});
