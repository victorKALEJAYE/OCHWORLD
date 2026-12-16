import { ADS_NOT_YET } from "./queries";

/** Database error code/message → what to tell the person. */
export function adErrorMessage(error: { code?: string; message?: string } | null | undefined): string {
  const m = error?.message ?? "";
  if (error && ADS_NOT_YET.has(error.code ?? "")) return "Sponsored listings aren't available yet. Please try again later.";
  if (error?.code === "42501") return "You can only do this for listings you work on. Owners and admins pay for ads.";
  if (m === "not_verified") return "Ads are for verified accounts. Finish verification under Setup first.";
  if (m === "listing_not_published") return "Only published listings can be promoted.";
  if (m === "package_unavailable") return "That package isn't available. Please choose another.";
  if (m === "already_promoted") return "That listing already has an ad running or waiting in this placement.";
  if (m === "not_payable") return "This ad can't be paid for now. It may still be waiting for review.";
  if (m === "cannot_cancel") return "Ads that are live or paid can't be cancelled here. Contact OCHWORLD.";
  return "Something went wrong. Please try again.";
}
