#!/usr/bin/env node
/**
 * Deletes upload leftovers from Supabase Storage (proposal §11.4):
 *   abandoned  uploads started more than 24 hours ago and never finished
 *   orphan     listing-photo or verification-document files older than a day
 *              that no database row, and no upload in progress, points at
 * The list comes from the database function media_cleanup_candidates()
 * (migration 20261216000020), which only the secret key may call.
 *
 *   npm run media:cleanup                 show what would be deleted (changes nothing)
 *   npm run media:cleanup -- --apply      delete it
 *   add --production to run against the live database
 *
 * People's own expired uploads are also cleared by the site the next time
 * they upload, so this is for the rest. Run it now and then (monthly is plenty).
 *
 * Needs in .env.local: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.
 * Admin script only: the secret key bypasses all security rules.
 */
import { createClient } from "@supabase/supabase-js";
import { checkTarget } from "./lib/target.mjs";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local.");
  process.exit(1);
}
checkTarget(url);
const apply = process.argv.includes("--apply");
const supabase = createClient(url, key, { auth: { persistSession: false } });

const { data, error } = await supabase.rpc("media_cleanup_candidates");
if (error) {
  console.error(error.code === "PGRST202" ? "This database doesn't have migration 20 (media) yet." : error.message);
  process.exit(1);
}

const byBucket = new Map();
for (const row of data) byBucket.set(row.bucket, [...(byBucket.get(row.bucket) ?? []), row]);
const uploads = [...new Set(data.filter((r) => r.upload_id).map((r) => r.upload_id))];

if (data.length === 0) {
  console.log("Nothing to clean up.");
  process.exit(0);
}
for (const [bucket, rows] of byBucket) {
  console.log(`\n${bucket}: ${rows.length} file(s)`);
  for (const r of rows.slice(0, 50)) console.log(`  ${r.reason.padEnd(9)} ${r.path}`);
  if (rows.length > 50) console.log(`  … and ${rows.length - 50} more`);
}
console.log(`\n${uploads.length} unfinished upload record(s).`);

if (!apply) {
  console.log("\nDry run: nothing was deleted. Add -- --apply to delete.");
  process.exit(0);
}

let failed = 0;
for (const [bucket, rows] of byBucket) {
  const paths = rows.map((r) => r.path);
  for (let i = 0; i < paths.length; i += 100) {
    const { error: removeError } = await supabase.storage.from(bucket).remove(paths.slice(i, i + 100));
    if (removeError) {
      failed++;
      console.error(`Couldn't remove some files from ${bucket}:`, removeError.message);
    }
  }
}
if (uploads.length) {
  const { error: deleteError } = await supabase.from("media_uploads").delete().in("id", uploads);
  if (deleteError) {
    failed++;
    console.error("Couldn't delete the upload records:", deleteError.message);
  }
}
console.log(failed ? "\nFinished with errors (see above)." : "\nDone.");
process.exit(failed ? 1 : 0);
