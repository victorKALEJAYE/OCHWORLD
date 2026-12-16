import { NextResponse, type NextRequest } from "next/server";
import {
  isValidWebhookSignature,
  paymentsConfigured,
  recordVerifiedAdPayment,
  recordVerifiedPayment,
  verifyTransaction,
} from "@/backend/integrations/paystack";
import { scheduleEmailDelivery } from "@/backend/notifications/delivery";

/**
 * Paystack webhook (set in Paystack → Settings → API Keys & Webhooks:
 * https://<site>/api/paystack/webhook). Confirms paid inspections and
 * sponsored listings even if the customer closes the browser. Duplicate notices are harmless: the database
 * records each payment reference once.
 */
export async function POST(request: NextRequest) {
  scheduleEmailDelivery();
  if (!paymentsConfigured()) return NextResponse.json({ ok: false }, { status: 503 });
  const raw = await request.text();
  if (!isValidWebhookSignature(raw, request.headers.get("x-paystack-signature"))) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  let event: { event?: string; data?: { reference?: string } };
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (event.event !== "charge.success" || !event.data?.reference) return NextResponse.json({ ok: true });

  try {
    // Never trust the webhook body alone: ask Paystack.
    const verified = await verifyTransaction(event.data.reference);
    if (verified?.bookingId) {
      const outcome = await recordVerifiedPayment(verified);
      console.info("paystack webhook", verified.reference, outcome);
    } else if (verified?.campaignId) {
      const outcome = await recordVerifiedAdPayment(verified);
      console.info("paystack webhook (ad)", verified.reference, outcome);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("paystack webhook failed", error);
    // 500 makes Paystack retry later.
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
