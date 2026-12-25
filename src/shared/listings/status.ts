import type { Enums } from "@/shared/database.types";

type ListingStatus = Enums<"listing_status">;

export const LISTING_STATUS_LABELS: Record<ListingStatus, string> = {
  draft: "Draft",
  published: "Live",
  archived: "Archived",
};

/** What the status buttons report back (`?result=`). */
export const STATUS_RESULTS: Record<string, { type: "success" | "error"; message: string }> = {
  published: { type: "success", message: "Published. It's live on the marketplace." },
  hidden: { type: "success", message: "Done. It's hidden from the marketplace." },
  "hidden-booked": {
    type: "success",
    message: "It's hidden from the marketplace, but people are booked to inspect it. We've told the OCHWORLD team, who will contact them. To keep the inspections, publish it again.",
  },
  error: { type: "error", message: "That change couldn't be saved. Refresh the page and try again." },
};
