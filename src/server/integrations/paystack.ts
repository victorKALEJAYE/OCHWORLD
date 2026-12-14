import { createHmac, timingSafeEqual } from "node:crypto";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

/**
 * Paystack (server only). Needs two server-side environment variables, never
 * NEXT_PUBLIC_ and never in git:
 *   PAYSTACK_SECRET_KEY        Paystack → Settings → API Keys (sk_test_… while testing)
 *   INSPECTION_PAYMENT_TOKEN   made by `npm run payments:token` (see scripts/payment-token.mjs)
 *
 * A payment only counts after Paystack itself confirms it (verifyTransaction),
 * whether we heard about it from the customer's return or from the webhook.
 */

const API = "https://api.paystack.co";

export function paymentsConfigured() {
  return Boolean(process.env.PAYSTACK_SECRET_KEY && process.env.INSPECTION_PAYMENT_TOKEN);
}

function secret() {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new Error("PAYSTACK_SECRET_KEY is not set");
  return key;
}

export async function initializeTransaction(input: {
  email: string;
  amountNaira: number;
  reference: string;
  callbackUrl: string;
  metadata: Record<string, string>;
}): Promise<string> {
  const res = await fetch(`${API}/transaction/initialize`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: input.email,
      amount: Math.round(input.amountNaira * 100), // kobo
      currency: "NGN",
      reference: input.reference,
      callback_url: input.callbackUrl,
      metadata: input.metadata,
    }),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: { authorization_url?: string } } | null;
  if (!res.ok || !json?.status || !json.data?.authorization_url) {
    throw new Error(`Paystack initialize failed: ${res.status} ${json?.message ?? ""}`);
  }
  return json.data.authorization_url;
}

export type VerifiedPayment = {
  reference: string;
  amountNaira: number;
  bookingId?: string;
  /** Set for sponsored-listing payments (migration 21). */
  campaignId?: string;
  raw: Record<string, unknown>;
};

/** Asks Paystack directly. Returns null unless the payment succeeded in NGN. */
export async function verifyTransaction(reference: string): Promise<VerifiedPayment | null> {
  const res = await fetch(`${API}/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${secret()}` },
    cache: "no-store",
  });
  const json = (await res.json().catch(() => null)) as {
    status?: boolean;
    data?: { status?: string; amount?: number; currency?: string; reference?: string; metadata?: { booking_id?: string; campaign_id?: string } | string };
  } | null;
  const d = json?.data;
  if (!res.ok || !json?.status || !d || d.status !== "success" || d.currency !== "NGN" || typeof d.amount !== "number") return null;
  const meta = typeof d.metadata === "object" && d.metadata ? d.metadata : {};
  return {
    reference: d.reference ?? reference,
    amountNaira: Math.floor(d.amount / 100),
    bookingId: meta.booking_id,
    campaignId: meta.campaign_id,
    raw: { id: (d as Record<string, unknown>).id, paid_at: (d as Record<string, unknown>).paid_at, channel: (d as Record<string, unknown>).channel },
  };
}

/** Checks the x-paystack-signature header against the raw request body. */
export function isValidWebhookSignature(rawBody: string, signature: string | null): boolean {
  if (!signature) return false;
  const expected = createHmac("sha512", secret()).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(signature, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Records a Paystack-verified payment. Runs as an anonymous request: the
 * database function only accepts it with the server token (whose hash it holds).
 * Returns the outcome code from record_inspection_payment.
 */
export async function recordVerifiedPayment(p: VerifiedPayment): Promise<string> {
  if (!p.bookingId) throw new Error(`Payment ${p.reference} has no booking id`);
  const db = createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.rpc("record_inspection_payment", {
    p_token: process.env.INSPECTION_PAYMENT_TOKEN,
    p_booking: p.bookingId,
    p_reference: p.reference,
    p_amount: p.amountNaira,
    p_raw: p.raw,
  });
  if (error) throw new Error(`record_inspection_payment failed: ${error.code} ${error.message}`);
  return String(data);
}

/**
 * Records a Paystack-verified payment for a sponsored listing, the same way as
 * inspections (server token, anonymous request). Returns the outcome code from
 * record_ad_payment: activated, duplicate, underpaid or needs_attention.
 */
export async function recordVerifiedAdPayment(p: VerifiedPayment): Promise<string> {
  if (!p.campaignId) throw new Error(`Payment ${p.reference} has no campaign id`);
  const db = createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.rpc("record_ad_payment", {
    p_token: process.env.INSPECTION_PAYMENT_TOKEN,
    p_campaign: p.campaignId,
    p_reference: p.reference,
    p_amount: p.amountNaira,
    p_raw: p.raw,
  });
  if (error) throw new Error(`record_ad_payment failed: ${error.code} ${error.message}`);
  return String(data);
}
