/**
 * Keeps the Abuja area list, its migration and the bootstrap SQL in step.
 * supabase/data/abuja-areas.json feeds scripts/travel-times.mjs and the
 * location tests; migration 16 puts the same areas in the database.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
// @ts-expect-error: plain JavaScript build script, no type declarations
import { buildSetupAll } from "../../scripts/setup-all.mjs";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

type Area = { slug: string; name: string; kind: string; aliases: string[]; centre: [number, number] | null };
const areas: Area[] = JSON.parse(read("supabase/data/abuja-areas.json")).areas;

test("every area in the data file is created by the migrations, and no others", () => {
  const sql = readdirSync(join(ROOT, "supabase/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .map((f) => read(`supabase/migrations/${f}`))
    .join("\n");
  const created = new Set<string>();
  for (const block of sql.matchAll(/insert into public\.districts \(name, slug\) values([\s\S]*?);/g)) {
    for (const m of block[1].matchAll(/\('[^']*', '([a-z0-9-]+)'\)/g)) created.add(m[1]);
  }
  assert.deepEqual([...created].sort(), areas.map((a) => a.slug).sort());
});

test("migration 16 sets the same kind and aliases as the data file", () => {
  const sql = read("supabase/migrations/20261214000016_abuja_areas.sql");
  for (const a of areas) {
    const row = sql.match(new RegExp(`\\('${a.slug}', '([a-z_]+)', ([^\\n]*?), (?:null|[\\d.]+), (?:null|[\\d.]+)\\)`));
    assert.ok(row, `${a.slug} missing from migration 16`);
    assert.equal(row[1], a.kind, `${a.slug} kind`);
    const aliases = [...row[2].matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((x) => x !== "{}");
    assert.deepEqual(aliases, a.aliases, `${a.slug} aliases`);
  }
});

test("area slugs are unique, centres sit inside the FCT", () => {
  assert.equal(new Set(areas.map((a) => a.slug)).size, areas.length);
  for (const a of areas) {
    if (!a.centre) continue;
    const [lat, lng] = a.centre;
    assert.ok(lat >= 8.3 && lat <= 9.6 && lng >= 6.7 && lng <= 7.9, `${a.slug} centre ${a.centre}`);
  }
});

test("supabase/setup-all.sql is up to date (run npm run db:setup-all)", () => {
  assert.equal(read("supabase/setup-all.sql"), buildSetupAll());
});
