/** The owner's wording (18 Dec 2026) when someone else took the time first. */
export const SLOT_TAKEN_MESSAGE = "Sorry, this time slot is no longer available. Please select another available time.";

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
      return SLOT_TAKEN_MESSAGE;
    case "transport_unavailable":
      return "Transport isn't available right now. Please book without transport, or contact us.";
    case "invalid_details":
      if (detail === "too_many_passengers") return "That vehicle doesn't have enough seats. Choose a bigger one.";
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
