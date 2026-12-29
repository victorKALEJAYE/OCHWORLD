import type { Box, LngLat, MapPadding } from "@/shared/explore/map";

/**
 * What SnapMap needs from a street map, so the same page runs on Google Maps
 * (google-engine.ts, when a key is set) or OpenFreeMap (street-engine.ts).
 * Zoom levels are MapLibre's; the Google engine converts.
 */
export type FoundPlace = { name: string; kind: string; at: LngLat; /** The category it was found under. */ group: string; id?: string; address?: string };
/** Extras for one tapped place (Google only). Anything Google doesn't have is left out. */
export type PlaceDetails = { rating?: number; ratings?: number; hours: string[]; phone?: string; website?: string };
/** Look around one spot instead of the view: a chosen home, and how far (straight line). */
export type Near = { at: LngLat; km: number };
/** The widest distance offered around a home. */
export const NEAR_MAX_KM = 5;
/** A category of places: `classes` are OpenMapTiles classes (street map), `googleTypes` Google's place types; `icon` draws one kind of place (Google only). */
export type PlaceGroup = { id: string; classes: string[]; googleTypes: string[]; colour: string; icon?: (kind: string) => Node | null };
/** How the map looks. Google has all four; the free street map has gold and day. */
export type MapView = "gold" | "day" | "satellite" | "terrain";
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
export type MapOptions = { container: HTMLElement; start: MapStart; panBox: Box; minZoom: number; maxZoom: number; label: string; events: MapEvents; signal: AbortSignal; /** For a map inside a scrolling page: one finger scrolls the page, two move the map. */ cooperative?: boolean };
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
  /** The looks this map has, the first one shown at the start. */
  views: MapView[];
  setView: (view: MapView) => void;
  /** Shows these kinds of place (none: an empty list), in the view or around one spot. */
  showPlaces: (groups: PlaceGroup[], near: Near | null) => void;
  /** Rating, hours, phone and website of one place (Google only: a paid request after the free ones, so only when tapped). */
  placeDetails?: (id: string) => Promise<PlaceDetails>;
  /** Searches again where the map is now (Google only: each search is a paid request after the free ones). */
  searchHere?: () => void;
  /** Draws a road route, or clears it with an empty list (Google only: Google's routes may not go on another map). */
  setRoute?: (path: LngLat[]) => void;
  onMoveEnd: (handler: () => void) => () => void;
  destroy: () => void;
};

/**
 * Tells which elements would sit on top of an earlier one, so names and prices
 * stay readable; the first ones win. Zooming in makes room for the rest.
 */
export function hideClashes<E extends HTMLElement>(list: E[], show: (element: E, clash: boolean) => void) {
  const boxes = list.map((e) => e.getBoundingClientRect());
  const kept: DOMRect[] = [];
  const clashes = boxes.map((r) => {
    const clash = kept.some((k) => r.left < k.right + 4 && r.right + 4 > k.left && r.top < k.bottom + 2 && r.bottom + 2 > k.top);
    if (!clash) kept.push(r);
    return clash;
  });
  list.forEach((e, i) => show(e, clashes[i]));
}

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
