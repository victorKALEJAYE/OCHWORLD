import type { SupabaseClient } from "@supabase/supabase-js";
import type { TypedSupabaseClient } from "@/lib/supabase/server";

/**
 * The inspection tables and functions (migration 13) are not in the
 * hand-written database.types.ts yet, so this module talks to them through an
 * untyped client and maps rows into lib/inspections/types.ts. Remove once the
 * database types are generated (see docs/architecture.md, "Known gaps").
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function untyped(client: TypedSupabaseClient): SupabaseClient<any, "public", any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return client as unknown as SupabaseClient<any, "public", any>;
}

/** Friendly text for the error codes the booking functions raise. */
export function inspectionErrorMessage(error: { message?: string; details?: string | null } | null | undefined): string {
  const code = error?.message ?? "";
  const detail = error?.details ?? "";
  switch (code) {
    case "sign_in_required":
      return "Please sign in to book an inspection.";
    case "slot_unavailable":
      if (detail === "too_soon") return "That time is too soon to book. Please pick a later time.";
      if (detail === "too_far") return "That date is too far ahead. Please pick an earlier date.";
      if (detail === "closed" || detail === "outside_hours") return "We don't run inspections at that time.";
      return "Sorry, that time was just taken. Please pick another time.";
    case "transport_unavailable":
      return "No vehicle is free at that time. Pick another time, or book without transport.";
    case "invalid_details":
      return "Please give your name, phone number and (for transport) a pickup place.";
    case "property_unavailable":
      return "This property is no longer available for inspections.";
    case "unknown_inspection_type":
      return "Please choose an inspection type.";
    case "hold_expired":
      return "Your hold has run out. Please choose a time again.";
    case "payment_required":
      return "This inspection needs to be paid for.";
    case "cannot_reschedule":
      return "This booking can't be moved.";
    case "too_late_to_change":
      return "It's too close to the inspection to change it online. Please contact us.";
    case "cannot_cancel":
      return "This booking can't be cancelled.";
    case "resource_unavailable":
      return "That assistant or vehicle isn't free at this time.";
    case "not_found":
      return "We couldn't find that booking.";
    default:
      return "Something went wrong. Please try again.";
  }
}
