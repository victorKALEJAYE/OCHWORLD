import type { Box, LngLat, MapPadding } from "@/shared/explore/map";

/**
 * What SnapMap needs from a street map, so the same page runs on Google Maps
 * (google-engine.ts, when a key is set) or OpenFreeMap (street-engine.ts).
 * Zoom levels are MapLibre's; the Google engine converts.
 */
export type FoundPlace = { name: string; kind: string; at: LngLat };
/** A place tab: `classes` are OpenMapTiles classes (street map), `googleTypes` Google's place types. */
export type PlaceGroup = { classes: string[]; googleTypes: string[]; colour: string };
export type PlacesState = "loading" | "ready" | "failed";

export type MapEvents = {
  onFail: (why: unknown) => void;
  onZoom: (zoom: number) => void;
  /** A tap on the map itself, never on a marker. `onPlace` is true when it hit a place dot. */
  onTap: (onPlace: boolean) => void;
  onPlace: (place: FoundPlace) => void;
  onPlaces: (places: FoundPlace[], state: PlacesState) => void;
  /** The map has moved away from where places were last searched (Google only). */
  onPlacesStale: () => void;
};

export type MapStart = { centre: LngLat; zoom: number } | { box: Box; padding: MapPadding; maxZoom: number };
export type MapOptions = { container: HTMLElement; start: MapStart; panBox: Box; minZoom: number; maxZoom: number; label: string; events: MapEvents; signal: AbortSignal };
export type MarkerOptions = { anchor: "center" | "bottom"; offset?: [number, number]; z?: number };
export type Halo = { at: LngLat; r: number; colour: string };

export type MapEngine = {
  source: "google" | "street";
  zoom: () => number;
  centre: () => LngLat;
  box: () => Box;
  zoomIn: () => void;
  zoomOut: () => void;
  /** `offset` moves the target that many pixels from the middle of the map. */
  fly: (to: { centre: LngLat; zoom?: number; offset?: [number, number]; instant?: boolean }) => void;
  fit: (box: Box, options: { padding: MapPadding; maxZoom?: number }) => void;
  /** Returns a function that takes the marker off. */
  addMarker: (element: HTMLElement, at: LngLat, options: MarkerOptions) => () => void;
  setHalos: (halos: Halo[]) => void;
  /** Shows one kind of place, or none. */
  showPlaces: (group: PlaceGroup | null) => void;
  /** Searches again where the map is now (Google only: each search is a paid request after the free ones). */
  searchHere?: () => void;
  onMoveEnd: (handler: () => void) => () => void;
  destroy: () => void;
};

/** How big an area's halo is at a zoom level, as a share of its size. */
export function haloScale(zoom: number): number {
  const stops: [number, number][] = [[10, 0.4], [12, 0.85], [14, 1.6], [16, 3]];
  if (zoom <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [z0, s0] = stops[i - 1], [z1, s1] = stops[i];
    if (zoom <= z1) return s0 + ((s1 - s0) * (zoom - z0)) / (z1 - z0);
  }
  return stops[stops.length - 1][1];
}
