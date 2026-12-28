"use client";

import { useState } from "react";
import { SnapMapDrawing } from "@/frontend/components/explore/snap-map-drawing";
import { StreetSnapMap } from "@/frontend/components/explore/street-snap-map";
import type { MapArea, MapHome, MapLandmark } from "@/shared/explore/map";

/**
 * SnapMap: Google Maps when a key is set; if Google can't start (no key, key
 * refused, host down), the free street map; if that can't either, our own
 * drawing, so the page always works. The drawing has no home pins.
 */
type Props = { areas: MapArea[]; landmarks: MapLandmark[]; saved: { slugs: string[]; homes: MapHome[] } | null; initialArea?: string; initialTab?: "fct" | "landmarks"; googleKey?: string };

export function SnapMap({ googleKey, ...props }: Props) {
  const [use, setUse] = useState<"google" | "street" | "drawing">(googleKey === undefined ? "street" : "google");
  if (use === "drawing") return <SnapMapDrawing areas={props.areas} landmarks={props.landmarks} initialArea={props.initialArea} />;
  return use === "google" ? (
    <StreetSnapMap key="google" {...props} googleKey={googleKey} onFail={() => setUse("street")} />
  ) : (
    <StreetSnapMap key="street" {...props} onFail={() => setUse("drawing")} />
  );
}
