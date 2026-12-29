import type { FilterSpecification, GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import { loadDayStyle, loadStreetMap } from "@/frontend/components/explore/map-style";
import type { FoundPlace, MapEngine, MapOptions, MapView, Near, PlaceGroup } from "@/frontend/components/explore/map-engine";
import { distanceKm } from "@/algorithms/location";

const toFound = (props: Record<string, unknown>, at: number[], groups: PlaceGroup[]): FoundPlace => ({
  group: groups.find((g) => g.classes.includes(String(props.class)))?.id ?? "",
  name: String(props["name:en"] ?? props.name ?? ""),
  kind: String(props.class ?? ""),
  at: [at[0], at[1]],
});

/**
 * MapLibre GL JS (open source) drawing OpenFreeMap's free dark style, repainted
 * in OCHWORLD's charcoal (Phase 19). No key, cookies or bill. Places come from
 * the map's own tiles (OpenStreetMap, "poi" from zoom 11).
 */
export async function startStreetMap({ container, start, panBox, minZoom, maxZoom, label, events, signal, cooperative = false }: MapOptions): Promise<MapEngine> {
  const { ml, style } = await loadStreetMap();
  signal.throwIfAborted();
  const map: MapLibreMap = new ml.Map({
    container,
    style,
    ...("centre" in start ? { center: start.centre, zoom: start.zoom } : { bounds: start.box, fitBoundsOptions: { padding: start.padding, maxZoom: start.maxZoom } }),
    minZoom,
    maxZoom,
    maxBounds: panBox,
    renderWorldCopies: false,
    dragRotate: false,
    pitchWithRotate: false,
    cooperativeGestures: cooperative,
    attributionControl: { compact: true },
  });
  let removed = false;
  const destroy = () => {
    if (removed) return;
    removed = true;
    map.remove();
  };
  signal.addEventListener("abort", destroy, { once: true });
  // MapLibre labels its container just "Map"; say what this one is.
  map.getContainer().setAttribute("aria-label", label);
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.on("zoomend", () => events.onZoom(map.getZoom()));

  await new Promise<void>((resolve, reject) => {
    // Only a style that can't load means "no map"; a missing tile is not worth giving up for.
    map.on("error", (e) => {
      if (!map.isStyleLoaded()) reject(e.error);
    });
    map.on("load", () => resolve());
  });

  map.addSource("areas", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer({
    id: "area-halo",
    type: "circle",
    source: "areas",
    paint: {
      "circle-color": ["get", "colour"],
      "circle-blur": 0.35,
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, ["*", ["get", "r"], 0.4], 12, ["*", ["get", "r"], 0.85], 14, ["*", ["get", "r"], 1.6], 16, ["*", ["get", "r"], 3]],
    },
  });
  // Parks, restaurants, cafés, hospitals, schools, shops, banks and hotels from the street map's own tiles, hidden until their tab.
  let shown: PlaceGroup[] = [];
  let near: Near | null = null;
  const hasPlaces = Boolean(map.getSource("openmaptiles"));
  if (hasPlaces) {
    map.addLayer({
      id: "place-park-area",
      type: "fill",
      source: "openmaptiles",
      "source-layer": "landuse",
      filter: ["==", ["get", "class"], "park"],
      layout: { visibility: "none" },
      paint: { "fill-color": "rgba(95, 179, 106, 0.35)", "fill-outline-color": "rgba(95, 179, 106, 0.8)" },
    });
    map.addLayer({
      id: "place-dots",
      type: "circle",
      source: "openmaptiles",
      "source-layer": "poi",
      filter: ["in", ["get", "class"], ["literal", []]],
      layout: { visibility: "none" },
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 4, 14, 6.5, 16, 9], "circle-color": "#e8833a", "circle-stroke-color": "#111", "circle-stroke-width": 1.5 },
    });
    map.addLayer({
      id: "place-names",
      type: "symbol",
      source: "openmaptiles",
      "source-layer": "poi",
      minzoom: 14,
      filter: ["in", ["get", "class"], ["literal", []]],
      layout: {
        visibility: "none",
        "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
        "text-font": ["Noto Sans Regular"],
        "text-size": 12,
        "text-offset": [0, 1.1],
        "text-anchor": "top",
        "text-optional": true,
      },
      paint: { "text-color": "#f3ede2", "text-halo-color": "rgba(20, 18, 15, 0.9)", "text-halo-width": 1.4 },
    });
    map.on("click", "place-dots", (e) => {
      const f = e.features?.[0];
      if (f?.geometry.type === "Point") events.onPlace(toFound(f.properties as Record<string, unknown>, f.geometry.coordinates, shown));
    });
    map.on("mouseenter", "place-dots", () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", "place-dots", () => (map.getCanvas().style.cursor = ""));
  }
  // Taps on markers count as map taps too, so skip those.
  map.on("click", (e) => {
    if ((e.originalEvent.target as HTMLElement | null)?.closest(".maplibregl-marker")) return;
    events.onTap(hasPlaces && map.queryRenderedFeatures(e.point, { layers: ["place-dots"] }).length > 0);
  });

  // Changing the look swaps the street layers and keeps ours (halos and places) as they are.
  const own = ["area-halo", "place-park-area", "place-dots", "place-names"];
  let view: MapView = "gold";
  const setView = async (next: MapView) => {
    view = next;
    try {
      const base = next === "day" ? await loadDayStyle() : style;
      if (removed || view !== next) return;
      map.setStyle(base, {
        transformStyle: (before, after) => ({
          ...after,
          sources: { ...after.sources, ...(before?.sources.areas ? { areas: before.sources.areas } : {}) },
          layers: [...after.layers, ...(before?.layers.filter((l) => own.includes(l.id)) ?? [])],
        }),
      });
    } catch (why) {
      console.warn("The day map couldn't load.", why);
    }
  };

  const listPlaces = () => {
    let list: FoundPlace[] = [];
    for (const f of map.queryRenderedFeatures({ layers: ["place-dots"] })) {
      if (f.geometry.type === "Point") list.push(toFound(f.properties as Record<string, unknown>, f.geometry.coordinates, shown));
    }
    if (near) {
      const n = near;
      const km = (p: FoundPlace) => distanceKm([n.at[1], n.at[0]], [p.at[1], p.at[0]]);
      list = list.filter((p) => km(p) <= n.km).sort((x, y) => km(x) - km(y));
    }
    events.onPlaces(list, "ready");
  };

  return {
    source: "street",
    zoom: () => map.getZoom(),
    centre: () => map.getCenter().toArray() as [number, number],
    box: () => {
      const b = map.getBounds();
      return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    },
    zoomIn: () => void map.zoomIn(),
    zoomOut: () => void map.zoomOut(),
    fly: ({ centre, zoom, offset, instant }) => {
      // MapLibre fails on options that are present but undefined, so leave those out.
      const to = { center: centre, ...(zoom === undefined ? {} : { zoom }), ...(offset ? { offset } : {}) };
      if (instant) map.easeTo({ ...to, duration: 0 });
      else map.flyTo({ ...to, duration: 850 });
    },
    fit: (box, { padding, maxZoom: closest }) => void map.fitBounds(box, { padding, ...(closest === undefined ? {} : { maxZoom: closest }), duration: 800 }),
    addMarker: (element, at, { anchor, offset, z }) => {
      const marker = new ml.Marker({ element, anchor, ...(offset ? { offset } : {}) }).setLngLat(at).addTo(map);
      if (z !== undefined) marker.getElement().style.zIndex = String(z);
      return () => marker.remove();
    },
    setHalos: (halos) =>
      void (map.getSource("areas") as GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features: halos.map((h) => ({ type: "Feature", geometry: { type: "Point", coordinates: h.at }, properties: { r: h.r, colour: h.colour } })),
      }),
    showPlaces: (groups, next) => {
      shown = groups;
      near = next;
      map.off("idle", listPlaces);
      if (!hasPlaces) return;
      const show = groups.length > 0 ? "visible" : "none";
      const filter = ["in", ["get", "class"], ["literal", groups.flatMap((g) => g.classes)]] as unknown as FilterSpecification;
      map.setFilter("place-dots", filter);
      map.setFilter("place-names", filter);
      if (groups.length > 0) {
        const colours = ["match", ["get", "class"], ...groups.flatMap((g) => [g.classes, g.colour]), "#e8833a"];
        map.setPaintProperty("place-dots", "circle-color", colours as unknown as string);
      }
      map.setLayoutProperty("place-dots", "visibility", show);
      map.setLayoutProperty("place-names", "visibility", show);
      map.setLayoutProperty("place-park-area", "visibility", groups.some((g) => g.classes.includes("park")) ? "visible" : "none");
      // The list under the map: places in view, refreshed as the map moves.
      if (groups.length > 0) {
        events.onPlaces([], "loading"); // until the tiles are in: on a slow connection "none found" would be wrong
        map.on("idle", listPlaces);
        map.triggerRepaint();
      }
    },
    views: ["gold", "day"],
    setView: (next) => void setView(next),
    onMoveEnd: (handler) => {
      map.on("moveend", handler);
      return () => void map.off("moveend", handler);
    },
    destroy,
  };
}
