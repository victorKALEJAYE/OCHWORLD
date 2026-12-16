"use client";

import { useEffect } from "react";
import { noteShown } from "@/frontend/client/preferences";

/** Remembers, for this browser session only, which listings a homepage row showed (seen-penalty). */
export function ShownTracker({ ids }: { ids: string[] }) {
  const key = ids.join(",");
  useEffect(() => {
    if (key) noteShown(key.split(","));
  }, [key]);
  return null;
}
