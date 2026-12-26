"use client";

import { useState } from "react";
import { SnapMapDrawing } from "@/frontend/components/explore/snap-map-drawing";
import { StreetSnapMap } from "@/frontend/components/explore/street-snap-map";
import type { MapArea, MapHome, MapLandmark } from "@/shared/explore/map";

/**
 * SnapMap: the dark street map (street-snap-map.tsx) first; if it can't start
 * on this device or the free map host is down, our own drawing instead, so
 * the page always works. The drawing has no home pins.
 */
type Props = { areas: MapArea[]; landmarks: MapLandmark[]; saved: { slugs: string[]; homes: MapHome[] } | null; initialArea?: string; initialTab?: "fct" | "landmarks" };

export function SnapMap({ areas, landmarks, saved, initialArea, initialTab }: Props) {
  const [streetFailed, setStreetFailed] = useState(false);
  return streetFailed ? (
    <SnapMapDrawing areas={areas} landmarks={landmarks} initialArea={initialArea} />
  ) : (
    <StreetSnapMap areas={areas} landmarks={landmarks} saved={saved} initialArea={initialArea} initialTab={initialTab} onFail={() => setStreetFailed(true)} />
  );
}
