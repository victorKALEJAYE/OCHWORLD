import { NextResponse, type NextRequest } from "next/server";
import { paymentsConfigured, recordVerifiedPayment, verifyTransaction } from "@/backend/integrations/paystack";
import { scheduleEmailDelivery } from "@/backend/notifications/delivery";

/**
 * Where Paystack sends the customer after paying (?reference=…). We verify
 * with Paystack, record the payment (safe if the webhook got there first) and
 * show the booking with the outcome.
 */
export async function GET(request: NextRequest) {
  scheduleEmailDelivery();
  const reference = request.nextUrl.searchParams.get("reference") ?? request.nextUrl.searchParams.get("trxref");
  const back = new URL("/dashboard/inspections", request.nextUrl.origin);
  if (!reference || !paymentsConfigured()) return NextResponse.redirect(back);

  try {
    const verified = await verifyTransaction(reference);
    if (!verified?.bookingId) {
      back.searchParams.set("payment", "not_verified");
      return NextResponse.redirect(back);
    }
    const outcome = await recordVerifiedPayment(verified);
    const page = new URL(`/dashboard/inspections/${verified.bookingId}`, request.nextUrl.origin);
    page.searchParams.set("payment", outcome);
    return NextResponse.redirect(page);
  } catch (error) {
    console.error("payment callback failed", error);
    back.searchParams.set("payment", "error");
    return NextResponse.redirect(back);
  }
}
