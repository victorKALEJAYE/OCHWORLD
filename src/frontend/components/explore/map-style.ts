import type { StyleSpecification } from "maplibre-gl";

/**
 * SnapMap's colours (owner, 16 Dec 2026: the plain dark style was "too
 * dark"; 28 Dec 2026: black and gold). We take OpenFreeMap's dark style and
 * repaint it near-black with gold main roads: roads clearly lighter than the
 * ground, water deep blue, parks faintly green, readable place names. Layers we don't name keep their
 * colours, so a change to the source style can't break the map.
 */
export const BASE_STYLE_URL = "https://tiles.openfreemap.org/styles/dark";
/** The colourful day map: same tiles, same fonts. */
const DAY_STYLE_URL = "https://tiles.openfreemap.org/styles/bright";

const ROAD_MINOR = "#393226";
const ROAD_MAJOR = "#6a5630";
const ROAD_CASING = "rgba(120, 98, 54, 0.9)";

const PAINT: Record<string, Record<string, unknown>> = {
  background: { "background-color": "#14120f" },
  water: { "fill-color": "#10283a" },
  waterway: { "line-color": "#10283a" },
  landcover_ice_shelf: { "fill-color": "#14120f" },
  landcover_glacier: { "fill-color": "#14120f" },
  landuse_residential: { "fill-color": "#1b1814" },
  landcover_wood: { "fill-color": "#17241a" },
  landuse_park: { "fill-color": "#1a2a1d" },
  building: { "fill-color": "#221e18", "fill-outline-color": "#2e2820" },
  "aeroway-area": { "fill-color": "#1f1b16" },
  "aeroway-runway": { "line-color": "#393226" },
  "aeroway-taxiway": { "line-color": "#393226" },
  road_area_pier: { "fill-color": "#14120f" },
  road_pier: { "line-color": "#14120f" },
  highway_path: { "line-color": ROAD_MINOR },
  highway_minor: { "line-color": ROAD_MINOR },
  highway_major_casing: { "line-color": ROAD_CASING },
  highway_major_inner: { "line-color": ROAD_MAJOR },
  highway_major_subtle: { "line-color": ROAD_MINOR },
  highway_motorway_casing: { "line-color": "rgba(190, 150, 60, 0.95)" },
  highway_motorway_inner: { "line-color": "#a5822f" },
  highway_motorway_subtle: { "line-color": ROAD_MINOR },
  railway: { "line-color": "#3a3327" },
  railway_minor: { "line-color": "#3a3327" },
  railway_transit: { "line-color": "#3a3327" },
  railway_dashline: { "line-color": "#14120f" },
  railway_minor_dashline: { "line-color": "#14120f" },
  railway_transit_dashline: { "line-color": "#14120f" },
  boundary_state: { "line-color": "#6b5a35" },
  water_name: { "text-color": "#86a9c8", "text-halo-color": "#10283a" },
  highway_name_other: { "text-color": "#a89a7c", "text-halo-color": "#0d0b09" },
  highway_name_motorway: { "text-color": "#ead9ac", "text-halo-color": "#0d0b09" },
};

const PLACE_LABEL = { "text-color": "#d6c9ab", "text-halo-color": "rgba(13, 11, 9, 0.85)" };

/** Returns a copy of the dark style with OCHWORLD's colours. */
export function recolourStyle(style: StyleSpecification): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((layer) => {
      const paint = PAINT[layer.id] ?? (layer.id.startsWith("place_") ? PLACE_LABEL : undefined);
      if (!paint || !("paint" in layer)) return layer;
      return { ...layer, paint: { ...layer.paint, ...paint } } as typeof layer;
    }),
  };
}

/** The day look, without the shop and school icons: the place buttons show those. */
export async function loadDayStyle(): Promise<StyleSpecification> {
  const r = await fetch(DAY_STYLE_URL);
  if (!r.ok) throw new Error(`day map style ${r.status}`);
  const style = (await r.json()) as StyleSpecification;
  return { ...style, layers: style.layers.filter((layer) => !("source-layer" in layer && layer["source-layer"] === "poi")) };
}

/**
 * Loads MapLibre and our recoloured style, in the browser only (SnapMap and
 * the listing form's pin map). The worker file is emitted by the build.
 */
export async function loadStreetMap() {
  const [ml, base] = await Promise.all([
    import("maplibre-gl"),
    fetch(BASE_STYLE_URL).then((r) => {
      if (!r.ok) throw new Error(`map style ${r.status}`);
      return r.json() as Promise<StyleSpecification>;
    }),
  ]);
  ml.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
  return { ml, style: recolourStyle(base) };
}
