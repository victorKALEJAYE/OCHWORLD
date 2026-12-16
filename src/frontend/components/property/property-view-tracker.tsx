"use client";

import { useEffect } from "react";
import type { ListingFacts } from "@/algorithms/preferences";
import { noteView, searchOutcomeFor } from "@/frontend/client/preferences";
import { recordSearchOutcome } from "@/backend/discovery/actions";
import { recordPropertyView } from "@/backend/properties/actions";

const VISITOR_KEY = "ochworld_viewer_id";

/**
 * Records an anonymous, once-per-day view without storing personal details,
 * teaches this browser's taste profile (kept on the device), and reports a
 * click from the last search's results (filters and position only).
 */
export function PropertyViewTracker({ propertyId, facts }: { propertyId: string; facts?: ListingFacts }) {
  // A string key, so a refreshed page with the same facts doesn't count twice.
  const factsKey = facts ? JSON.stringify(facts) : "";
  useEffect(() => {
    if (factsKey) noteView(propertyId, JSON.parse(factsKey) as ListingFacts);
    const outcome = searchOutcomeFor(propertyId, "click");
    if (outcome) void recordSearchOutcome(outcome).catch(() => undefined);
    try {
      let visitorId = window.localStorage.getItem(VISITOR_KEY);
      if (!visitorId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(visitorId)) {
        visitorId = crypto.randomUUID();
        window.localStorage.setItem(VISITOR_KEY, visitorId);
      }
      void recordPropertyView(propertyId, visitorId).catch(() => undefined);
    } catch {
      // Private browsing or disabled storage should not interrupt property viewing.
    }
  }, [propertyId, factsKey]);

  return null;
}
