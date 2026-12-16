import { after } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { emailConfigured, sendEmail } from "@/backend/integrations/email";
import { renderNotificationEmail } from "@/shared/notifications";

/**
 * Sends due emails from the outbox (migration 23). The server proves itself
 * with the server token (the same one payments use), as an anonymous request:
 * the website never holds the secret key. Safe to run in parallel: the
 * database leases each email to one sender.
 */
export function deliveryConfigured(): boolean {
  return emailConfigured() && Boolean(process.env.INSPECTION_PAYMENT_TOKEN);
}

function serverDb() {
  return createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function deliverPendingEmails(limit = 20): Promise<{ sent: number; failed: number }> {
  if (!deliveryConfigured()) return { sent: 0, failed: 0 };
  const db = serverDb();
  const token = process.env.INSPECTION_PAYMENT_TOKEN;
  const { data, error } = await db.rpc("claim_notification_emails", { p_token: token, p_limit: limit });
  if (error) {
    if (error.code !== "PGRST202") console.error("claim_notification_emails failed", error);
    return { sent: 0, failed: 0 };
  }
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  let sent = 0;
  let failed = 0;
  for (const row of (data ?? []) as { id: string; to_address: string; subject: string; body_text: string; link: string | null }[]) {
    const { text, html } = renderNotificationEmail({ subject: row.subject, body: row.body_text, link: row.link, siteUrl });
    let ok = true;
    let reason: string | null = null;
    try {
      await sendEmail({ to: row.to_address, subject: row.subject, text, html });
    } catch (e) {
      ok = false;
      reason = e instanceof Error ? e.message : String(e);
    }
    const { error: finishError } = await db.rpc("finish_notification_email", { p_token: token, p_id: row.id, p_ok: ok, p_error: reason });
    if (finishError) console.error("finish_notification_email failed", finishError);
    if (ok) sent++;
    else failed++;
  }
  if (failed) console.error(`notification emails: ${failed} failed, ${sent} sent`);
  return { sent, failed };
}

let lastRun = 0;

/**
 * Sends due emails after the response has gone out, at most every 15 s per
 * server instance. Called after actions that create notices and on page
 * views, so emails go out within moments; the daily cron catches the rest.
 */
export function scheduleEmailDelivery() {
  if (!deliveryConfigured() || Date.now() - lastRun < 15_000) return;
  lastRun = Date.now();
  try {
    after(() => deliverPendingEmails().catch((e) => console.error("email delivery failed", e)));
  } catch {
    // Outside a request (e.g. at build time): nothing to do.
  }
}
