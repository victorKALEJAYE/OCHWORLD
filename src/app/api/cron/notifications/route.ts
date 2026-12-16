import { NextResponse, type NextRequest } from "next/server";
import { deliverPendingEmails, deliveryConfigured } from "@/backend/notifications/delivery";

/**
 * Vercel Cron (vercel.json, once a day: the Hobby plan's limit) sends any
 * emails still waiting. Most go out straight after the action that created
 * them. Vercel sends `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!deliveryConfigured()) return NextResponse.json({ sent: 0, failed: 0, configured: false });
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < 10; i++) {
    const r = await deliverPendingEmails(50);
    sent += r.sent;
    failed += r.failed;
    if (r.sent + r.failed < 50) break;
  }
  return NextResponse.json({ sent, failed, configured: true });
}
