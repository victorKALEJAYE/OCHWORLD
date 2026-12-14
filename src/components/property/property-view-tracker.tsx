"use client";

import { useEffect } from "react";
import { recordPropertyView } from "@/server/properties/actions";

const VISITOR_KEY = "ochworld_viewer_id";

/** Records an anonymous, once-per-day view without storing personal details. */
export function PropertyViewTracker({ propertyId }: { propertyId: string }) {
  useEffect(() => {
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
  }, [propertyId]);

  return null;
}
