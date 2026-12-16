import { NextResponse, type NextRequest } from "next/server";
import { paymentsConfigured, recordVerifiedAdPayment, verifyTransaction } from "@/backend/integrations/paystack";
import { scheduleEmailDelivery } from "@/backend/notifications/delivery";

/**
 * Where Paystack sends an organization after paying for an ad (?reference=…).
 * We verify with Paystack, record the payment (safe if the webhook got there
 * first) and show the ads page with the outcome.
 */
export async function GET(request: NextRequest) {
  scheduleEmailDelivery();
  const reference = request.nextUrl.searchParams.get("reference") ?? request.nextUrl.searchParams.get("trxref");
  const back = new URL("/dashboard/ads", request.nextUrl.origin);
  if (!reference || !paymentsConfigured()) return NextResponse.redirect(back);

  try {
    const verified = await verifyTransaction(reference);
    if (!verified?.campaignId) {
      back.searchParams.set("payment", "not_verified");
      return NextResponse.redirect(back);
    }
    back.searchParams.set("payment", await recordVerifiedAdPayment(verified));
    return NextResponse.redirect(back);
  } catch (error) {
    console.error("ad payment callback failed", error);
    back.searchParams.set("payment", "error");
    return NextResponse.redirect(back);
  }
}
