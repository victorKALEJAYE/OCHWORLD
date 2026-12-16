import type { StyleSpecification } from "maplibre-gl";

/**
 * SnapMap's colours (owner, 16 Dec 2026: the plain dark style was "too
 * dark"). We take OpenFreeMap's dark style and repaint it warm charcoal in
 * OCHWORLD's tones: roads clearly lighter than the ground, water deep blue,
 * parks faintly green, readable place names. Layers we don't name keep their
 * colours, so a change to the source style can't break the map.
 */
export const BASE_STYLE_URL = "https://tiles.openfreemap.org/styles/dark";

const ROAD_MINOR = "#3d3832";
const ROAD_MAJOR = "#544c42";
const ROAD_CASING = "rgba(105, 96, 82, 0.9)";

const PAINT: Record<string, Record<string, unknown>> = {
  background: { "background-color": "#26231f" },
  water: { "fill-color": "#1d3347" },
  waterway: { "line-color": "#1d3347" },
  landcover_ice_shelf: { "fill-color": "#26231f" },
  landcover_glacier: { "fill-color": "#26231f" },
  landuse_residential: { "fill-color": "#2b2824" },
  landcover_wood: { "fill-color": "#28332a" },
  landuse_park: { "fill-color": "#2a372b" },
  building: { "fill-color": "#34302a", "fill-outline-color": "#3f3a33" },
  "aeroway-area": { "fill-color": "#2f2b26" },
  "aeroway-runway": { "line-color": "#3d3832" },
  "aeroway-taxiway": { "line-color": "#3d3832" },
  road_area_pier: { "fill-color": "#26231f" },
  road_pier: { "line-color": "#26231f" },
  highway_path: { "line-color": ROAD_MINOR },
  highway_minor: { "line-color": ROAD_MINOR },
  highway_major_casing: { "line-color": ROAD_CASING },
  highway_major_inner: { "line-color": ROAD_MAJOR },
  highway_major_subtle: { "line-color": ROAD_MINOR },
  highway_motorway_casing: { "line-color": "rgba(130, 115, 90, 0.95)" },
  highway_motorway_inner: { "line-color": "#6a5d4a" },
  highway_motorway_subtle: { "line-color": ROAD_MINOR },
  railway: { "line-color": "#4a443c" },
  railway_minor: { "line-color": "#4a443c" },
  railway_transit: { "line-color": "#4a443c" },
  railway_dashline: { "line-color": "#26231f" },
  railway_minor_dashline: { "line-color": "#26231f" },
  railway_transit_dashline: { "line-color": "#26231f" },
  boundary_state: { "line-color": "#5a534a" },
  water_name: { "text-color": "#86a9c8", "text-halo-color": "#1d3347" },
  highway_name_other: { "text-color": "#9a9184", "text-halo-color": "#221f1b" },
  highway_name_motorway: { "text-color": "#b0a693", "text-halo-color": "#221f1b" },
};

const PLACE_LABEL = { "text-color": "#c4bcae", "text-halo-color": "rgba(24, 22, 19, 0.85)" };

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
