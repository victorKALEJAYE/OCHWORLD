#!/usr/bin/env node
/**
 * Makes the server token that lets the website record Paystack payments for
 * inspections (see migration 20261210000013 and src/lib/payments/paystack.ts).
 *
 *   npm run payments:token                 # the database in .env.local (staging)
 *   npm run payments:token -- --production  # production (asks via checkTarget)
 *
 * It prints a new random token ONCE and stores only its SHA-256 hash in the
 * database. Put the printed token in the website's server environment as
 * INSPECTION_PAYMENT_TOKEN (.env.local for local testing; Vercel → Settings →
 * Environment Variables for the live site, NOT a NEXT_PUBLIC_ variable).
 * Running it again replaces the token: update the environment variable too.
 *
 * Needs in .env.local: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY
 */
import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { checkTarget } from "./lib/target.mjs";

function fail(message, error) {
  console.error(`\n✖ ${message}`);
  if (error) console.error(error.message ?? error);
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url) fail("NEXT_PUBLIC_SUPABASE_URL is missing from .env.local");
if (!secret || secret.startsWith("PASTE")) fail("SUPABASE_SECRET_KEY is missing from .env.local.");
if (secret.startsWith("sb_publishable_")) fail("SUPABASE_SECRET_KEY is the publishable key. Use the Secret key (sb_secret_...).");

checkTarget(url);

const token = randomBytes(32).toString("base64url");
const hash = createHash("sha256").update(token, "utf8").digest("hex");

const supabase = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const { error } = await supabase.rpc("set_payment_server_token_hash", { p_hash: hash });
if (error) fail("Couldn't store the token. Has migration 20261210000013 (inspection booking) been applied?", error);

console.log("\n✔ Payment token stored (only its hash is in the database).\n");
console.log("Set this as INSPECTION_PAYMENT_TOKEN in the website's server environment:\n");
console.log(`  ${token}\n`);
console.log("It is shown only now. Don't commit it or share it in chat.");
