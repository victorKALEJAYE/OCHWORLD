#!/usr/bin/env node
/**
 * Rebuilds supabase/setup-all.sql: every migration in order, for pasting into
 * the SQL Editor of a NEW Supabase project. Run after adding a migration:
 *   npm run db:setup-all
 * tests/unit/setup-all.test.ts fails if the file is out of date.
 */
import fs from "node:fs";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "..");

export function buildSetupAll() {
  const dir = path.join(ROOT, "supabase/migrations");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  let out =
    "-- OCHWORLD: full database setup (all migrations in order). Paste this whole file into the Supabase SQL Editor and click Run ONCE on a NEW project.\n" +
    "-- Generated from supabase/migrations/. Do not edit here; edit the migration files.\n";
  for (const f of files) {
    const body = fs.readFileSync(path.join(dir, f), "utf8").replace(/\r\n/g, "\n").replace(/\n+$/, "");
    out += `\n-- ===================== supabase/migrations/${f} =====================\n${body}\n`;
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  fs.writeFileSync(path.join(ROOT, "supabase/setup-all.sql"), buildSetupAll());
  console.log("✓ supabase/setup-all.sql rebuilt");
}
