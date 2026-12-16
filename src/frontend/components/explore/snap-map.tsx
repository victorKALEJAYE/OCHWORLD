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
export function SnapMap({ areas, landmarks, homes, saved }: { areas: MapArea[]; landmarks: MapLandmark[]; homes: MapHome[]; saved: string[] | null }) {
  const [streetFailed, setStreetFailed] = useState(false);
  return streetFailed ? (
    <SnapMapDrawing areas={areas} landmarks={landmarks} />
  ) : (
    <StreetSnapMap areas={areas} landmarks={landmarks} homes={homes} saved={saved} onFail={() => setStreetFailed(true)} />
  );
}
