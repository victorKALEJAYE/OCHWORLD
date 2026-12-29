import { NEAR_MAX_KM, haloScale, hideClashes, type FoundPlace, type Halo, type MapEngine, type MapOptions, type MapView, type Near, type PlaceDetails, type PlaceGroup, type PlacesState } from "@/frontend/components/explore/map-engine";
import { cameraForBox, fromWorldPixel, worldPixel, type Box, type LngLat } from "@/shared/explore/map";
import { distanceKm } from "@/algorithms/location";

/**
 * SnapMap on Google Maps (owner, 28 Dec 2026), used when GOOGLE_MAPS_BROWSER_KEY
 * is set. Google bills one "map load" per visit to the page, one "Nearby
 * Search" per category chosen, home chosen or "Search this area", and one "Place
 * Details" per place tapped, so nothing searches by itself while the map moves. Google's rules: keep its logo and credits visible, never
 * store its place results, and never show them on another company's map.
 * Our markers are plain elements in one overlay, so no map ID is needed.
 */

// The few parts of Google's library used here (it loads from Google, so there is no package).
type Literal = { lat: number; lng: number };
type GLatLng = { lat: () => number; lng: () => number };
type GMap = {
  getZoom: () => number | undefined;
  setZoom: (z: number) => void;
  getCenter: () => GLatLng | undefined;
  getBounds: () => { getNorthEast: () => GLatLng; getSouthWest: () => GLatLng } | undefined;
  panTo: (at: Literal) => void;
  setOptions: (options: Record<string, unknown>) => void;
  moveCamera: (camera: { center: Literal; zoom: number }) => void;
  addListener: (event: string, handler: () => void) => { remove: () => void };
};
type GOverlay = {
  onAdd: () => void;
  draw: () => void;
  onRemove: () => void;
  setMap: (map: GMap | null) => void;
  getPanes: () => { overlayLayer: HTMLElement; overlayMouseTarget: HTMLElement } | null;
  getProjection: () => { fromLatLngToDivPixel: (at: Literal) => { x: number; y: number } | null } | undefined;
};
type GPlace = {
  id?: string;
  displayName?: string | null;
  location?: GLatLng | null;
  primaryType?: string | null;
  formattedAddress?: string | null;
  rating?: number | null;
  userRatingCount?: number | null;
  regularOpeningHours?: { weekdayDescriptions: string[] } | null;
  nationalPhoneNumber?: string | null;
  websiteURI?: string | null;
  fetchFields: (request: { fields: string[] }) => Promise<unknown>;
};
type GMaps = {
  Map: new (el: HTMLElement, options: Record<string, unknown>) => GMap;
  Polyline: new (options: Record<string, unknown>) => { setMap: (map: GMap | null) => void };
  OverlayView: { new (): GOverlay; preventMapHitsFrom: (el: Element) => void };
  places: { Place: { new (options: { id: string }): GPlace; searchNearby: (request: Record<string, unknown>) => Promise<{ places: GPlace[] }> } };
};
type GoogleWindow = Window & { google?: { maps?: GMaps }; gm_authFailure?: () => void; __owGoogleMaps?: () => void };

/** Google's zoom numbers are one higher than MapLibre's for the same view. */
const ZOOM_SHIFT = 1;
const MAX_PLACES = 20;

/** Google's place types that go by another name in SnapMap (the rest are the same). */
const KIND_BY_TYPE: Record<string, string> = {
  fast_food_restaurant: "fast_food",
  coffee_shop: "cafe",
  doctor: "doctors",
  medical_clinic: "clinic",
  dental_clinic: "dentist",
  primary_school: "school",
  secondary_school: "school",
  preschool: "kindergarten",
  university: "college",
  supermarket: "grocery",
  grocery_store: "grocery",
  shopping_mall: "mall",
  market: "marketplace",
  electronics_store: "electronics",
  fitness_center: "gym",
  gas_station: "fuel",
};

const s = (featureType: string, elementType: string, color: string) => ({ featureType, elementType, stylers: [{ color }] });
const off = (featureType: string, elementType = "all") => ({ featureType, elementType, stylers: [{ visibility: "off" }] });
/** Google's own business icons are hidden: the tabs show places. */
const NO_CLUTTER = [off("poi", "labels"), off("transit"), off("road", "labels.icon"), off("administrative.land_parcel")];

/** Black and gold (owner, 28 Dec 2026), as in map-style.ts: near-black land, gold main roads, quiet street names. */
const STYLE = [
  s("all", "geometry", "#14120f"),
  s("all", "labels.text.fill", "#d6c9ab"),
  s("all", "labels.text.stroke", "#0d0b09"),
  s("administrative", "geometry.stroke", "#6b5a35"),
  s("landscape.man_made", "geometry", "#1b1814"),
  s("poi", "geometry", "#1b1814"),
  s("poi.park", "geometry", "#1a2a1d"),
  s("road", "geometry", "#393226"),
  s("road", "labels.text.fill", "#a89a7c"),
  s("road.arterial", "geometry", "#6a5630"),
  s("road.highway", "geometry", "#a5822f"),
  s("road.highway", "labels.text.fill", "#ead9ac"),
  s("water", "geometry", "#10283a"),
  s("water", "labels.text.fill", "#86a9c8"),
  ...NO_CLUTTER,
];

/** Satellite is photos with street names; day and terrain are Google's own colours. */
const VIEW_OPTIONS: Record<MapView, Record<string, unknown>> = {
  gold: { mapTypeId: "roadmap", styles: STYLE },
  day: { mapTypeId: "roadmap", styles: NO_CLUTTER },
  satellite: { mapTypeId: "hybrid", styles: NO_CLUTTER },
  terrain: { mapTypeId: "terrain", styles: NO_CLUTTER },
};

let loading: Promise<GMaps> | undefined;
let refused = false;
const refusedListeners = new Set<() => void>();

/** Loads Google's library once per page. */
function loadGoogle(key: string): Promise<GMaps> {
  const w = window as GoogleWindow;
  loading ??= new Promise<GMaps>((resolve, reject) => {
    // Google calls this when the key is wrong, not allowed on this website, or billing is off.
    w.gm_authFailure = () => {
      refused = true;
      refusedListeners.forEach((f) => f());
    };
    w.__owGoogleMaps = () => (w.google?.maps ? resolve(w.google.maps) : reject(new Error("Google Maps didn't start")));
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key, v: "quarterly", loading: "async", libraries: "places", language: "en", region: "NG", callback: "__owGoogleMaps" })}`;
    script.async = true;
    script.onerror = () => {
      loading = undefined;
      script.remove();
      reject(new Error("Google Maps couldn't load"));
    };
    document.head.append(script);
  });
  return loading;
}

const literal = ([lng, lat]: LngLat): Literal => ({ lat, lng });

export async function startGoogleMap(key: string, { container, start, panBox, minZoom, maxZoom, label, events, signal, cooperative }: MapOptions): Promise<MapEngine> {
  const maps = await loadGoogle(key);
  signal.throwIfAborted();
  if (refused) throw new Error("Google refused the map key");

  const host = document.createElement("div");
  host.className = "size-full";
  host.setAttribute("aria-label", label);
  container.append(host);
  const font = getComputedStyle(container).fontFamily;
  const low = Math.ceil(minZoom + ZOOM_SHIFT);
  const high = Math.floor(maxZoom + ZOOM_SHIFT);
  const clampZoom = (z: number) => Math.min(high, Math.max(low, Math.round(z)));

  const first =
    "centre" in start
      ? { centre: start.centre, zoom: clampZoom(start.zoom + ZOOM_SHIFT) }
      : cameraForBox(start.box, host.clientWidth, host.clientHeight, start.padding, low, clampZoom(start.maxZoom + ZOOM_SHIFT));
  const map = new maps.Map(host, {
    center: literal(first.centre),
    zoom: first.zoom,
    minZoom: low,
    maxZoom: high,
    restriction: { latLngBounds: { west: panBox[0], south: panBox[1], east: panBox[2], north: panBox[3] }, strictBounds: false },
    styles: STYLE,
    backgroundColor: "#14120f",
    tilt: 0,
    disableDefaultUI: true,
    clickableIcons: false,
    gestureHandling: cooperative ? "cooperative" : "greedy",
  });

  // One overlay holds every marker and halo; Google moves it while dragging and asks us to redraw on zoom.
  type Item = { box: HTMLElement; at: LngLat; layer: "overlayLayer" | "overlayMouseTarget"; radius?: number };
  const items = new Set<Item>();
  const overlay = new maps.OverlayView();
  const googleZoom = () => map.getZoom() ?? first.zoom;
  const put = (item: Item) => {
    const p = overlay.getProjection()?.fromLatLngToDivPixel(literal(item.at));
    if (!p) return;
    item.box.style.left = `${p.x}px`;
    item.box.style.top = `${p.y}px`;
    if (item.radius !== undefined) {
      const size = `${2 * item.radius * haloScale(googleZoom() - ZOOM_SHIFT)}px`;
      item.box.style.width = size;
      item.box.style.height = size;
    }
  };
  overlay.onAdd = () => items.forEach((i) => overlay.getPanes()?.[i.layer].append(i.box));
  overlay.draw = () => items.forEach(put);
  overlay.onRemove = () => items.forEach((i) => i.box.remove());
  overlay.setMap(map);
  const add = (item: Item) => {
    items.add(item);
    overlay.getPanes()?.[item.layer].append(item.box);
    put(item);
    return () => {
      items.delete(item);
      item.box.remove();
    };
  };

  const addMarker: MapEngine["addMarker"] = (element, at, { anchor, offset = [0, 0], z = 1 }) => {
    const box = document.createElement("div");
    // Google sets its own small font inside the map; keep ours.
    Object.assign(box.style, { position: "absolute", zIndex: String(z), fontFamily: font, fontSize: "16px", lineHeight: "1.5" });
    box.style.transform = `translate(calc(-50% + ${offset[0]}px), calc(${anchor === "bottom" ? "-100%" : "-50%"} + ${offset[1]}px))`;
    box.append(element);
    maps.OverlayView.preventMapHitsFrom(box); // a tap on a marker isn't a tap on the map; dragging still works
    return add({ box, at, layer: "overlayMouseTarget" });
  };

  // The panel resizes the map as it opens (Google's logo must stay in view), so aim again at the last target.
  let again: { run: () => void; until: number } | undefined;
  const aim = (run: () => void) => {
    run();
    again = { run, until: performance.now() + 900 };
  };
  const resize = new ResizeObserver(() => {
    if (again && performance.now() < again.until) again.run();
  });
  resize.observe(host);

  const centre = (): LngLat => {
    const c = map.getCenter();
    return c ? [c.lng(), c.lat()] : first.centre;
  };
  const go = (at: LngLat, zoom: number, instant = false) => {
    if (!instant && zoom === googleZoom()) map.panTo(literal(at));
    else map.moveCamera({ center: literal(at), zoom });
  };

  // Places: one search per category chosen, home chosen or button press. Never because the map moved.
  type Batch = { group: PlaceGroup; places: FoundPlace[]; state: PlacesState; started: boolean; from?: { at: LngLat; zoom: number } };
  const batches = new Map<string, Batch>();
  let near: Near | null = null;
  // Kept for this visit only (Google doesn't allow storing its results): changing the distance or going back to a category is not a new search.
  const aroundHome = new Map<string, FoundPlace[]>();
  const details = new Map<string, Promise<PlaceDetails>>();
  let dots: (() => void)[] = [];
  let names: HTMLElement[] = [];
  let timer: number | undefined;
  /** Hides names that would sit on top of another; zooming in brings them back. The dots, and the list, keep every place. */
  const tidyNames = () => {
    hideClashes(names, (name, clash) => (name.style.visibility = clash ? "hidden" : ""));
  };
  const spot = (n: Near | null) => n?.at.join() ?? "";
  const kmFrom = (n: Near, p: FoundPlace) => distanceKm([n.at[1], n.at[0]], [p.at[1], p.at[0]]);
  function draw() {
    dots.forEach((remove) => remove());
    dots = [];
    names = [];
    const seen = new Set<string>();
    let found = [...batches.values()].flatMap((batch) => batch.places).filter((p) => !p.id || (!seen.has(p.id) && seen.add(p.id)));
    if (near) {
      const n = near;
      found = found.filter((p) => kmFrom(n, p) <= n.km).sort((x, y) => kmFrom(n, x) - kmFrom(n, y));
    }
    for (const place of found) dots.push(addMarker(placeDot(place, batches.get(place.group)!.group), place.at, { anchor: "center", z: 4 }));
    tidyNames();
    const states = [...batches.values()].map((batch) => batch.state);
    events.onPlaces(found, states.includes("loading") ? "loading" : states.includes("failed") ? "failed" : "ready");
    checkStale();
  }
  function checkStale() {
    if (near) return;
    const zoom = googleZoom();
    const [x1, y1] = worldPixel(centre(), zoom);
    for (const { from } of batches.values()) {
      if (!from) continue;
      const [x0, y0] = worldPixel(from.at, zoom);
      if (from.zoom !== zoom || Math.hypot(x1 - x0, y1 - y0) > 120) return events.onPlacesStale();
    }
  }
  async function search(group: PlaceGroup) {
    const around = near;
    const here = { at: centre(), zoom: googleZoom() };
    const batch: Batch = { group, places: [], state: "loading", started: true, from: around ? undefined : here };
    batches.set(group.id, batch);
    const memo = `${group.id}@${spot(around)}`;
    const metresPerPixel = (156543.03 * Math.cos((here.at[1] * Math.PI) / 180)) / 2 ** here.zoom;
    const radius = Math.min(50_000, Math.max(300, (Math.min(host.clientWidth, host.clientHeight) / 2) * 1.25 * metresPerPixel));
    try {
      let places = around ? aroundHome.get(memo) : undefined;
      if (!places) {
        const answer = await maps.places.Place.searchNearby({
          // Only these fields: asking for ratings or opening hours here moves every search to a dearer price.
          fields: ["id", "displayName", "location", "primaryType", "formattedAddress"],
          // Around a home the nearest come first, so the widest search also answers the shorter distances.
          locationRestriction: around ? { center: literal(around.at), radius: NEAR_MAX_KM * 1000 } : { center: literal(here.at), radius },
          ...(around ? { rankPreference: "DISTANCE" } : {}),
          includedTypes: group.googleTypes,
          maxResultCount: MAX_PLACES,
        });
        places = answer.places.flatMap((p): FoundPlace[] => {
          if (!p.location) return [];
          const type = p.primaryType ?? "";
          return [{ name: p.displayName ?? "", kind: KIND_BY_TYPE[type] ?? type, at: [p.location.lng(), p.location.lat()], group: group.id, id: p.id, address: p.formattedAddress ?? undefined }];
        });
        if (around) aroundHome.set(memo, places);
      }
      if (batches.get(group.id) !== batch) return; // switched off, or searched again since
      batch.places = places;
      batch.state = "ready";
    } catch (error) {
      if (batches.get(group.id) !== batch) return;
      console.warn("SnapMap: Google places search failed.", error);
      batch.state = "failed";
    }
    draw();
  }
  function placeDot(place: FoundPlace, { colour, icon }: PlaceGroup) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "group relative grid size-9 place-items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-full";
    button.setAttribute("aria-label", place.name || "Place");
    const dot = document.createElement("span");
    dot.className = "grid size-7 place-items-center rounded-full border-2 border-[#111] text-[#111] shadow-lg shadow-black/50 transition-transform group-hover:scale-110 [&>svg]:size-3.5";
    dot.style.background = colour;
    const picture = icon?.(place.kind);
    if (picture) dot.append(picture);
    const name = document.createElement("span");
    name.className = "pointer-events-none absolute left-1/2 top-full max-w-36 -translate-x-1/2 truncate rounded-full bg-black/80 px-2 text-[0.7rem] font-semibold text-white";
    name.textContent = place.name;
    names.push(name);
    button.append(dot, name);
    button.addEventListener("click", () => {
      events.onTap(true);
      events.onPlace(place);
    });
    return button;
  }

  map.addListener("zoom_changed", () => events.onZoom(googleZoom() - ZOOM_SHIFT));
  map.addListener("click", () => events.onTap(false));
  map.addListener("idle", () => {
    tidyNames();
    checkStale();
  });

  const onRefused = () => events.onFail(new Error("Google refused the map key"));
  refusedListeners.add(onRefused);
  let halos: (() => void)[] = [];
  let line: { setMap: (map: GMap | null) => void } | undefined;
  const destroy = () => {
    refusedListeners.delete(onRefused);
    window.clearTimeout(timer);
    batches.clear();
    resize.disconnect();
    overlay.setMap(null);
    host.remove();
  };
  signal.addEventListener("abort", destroy, { once: true });

  await new Promise<void>((resolve) => {
    const once = map.addListener("idle", () => {
      once.remove();
      resolve();
    });
  });

  return {
    source: "google",
    zoom: () => googleZoom() - ZOOM_SHIFT,
    centre,
    box: (): Box => {
      const b = map.getBounds();
      if (!b) return panBox;
      const sw = b.getSouthWest(), ne = b.getNorthEast();
      return [sw.lng(), sw.lat(), ne.lng(), ne.lat()];
    },
    zoomIn: () => map.setZoom(clampZoom(googleZoom() + 1)),
    zoomOut: () => map.setZoom(clampZoom(googleZoom() - 1)),
    fly: ({ centre: to, zoom, offset = [0, 0], instant }) =>
      aim(() => {
        const z = zoom === undefined ? googleZoom() : clampZoom(zoom + ZOOM_SHIFT);
        const [x, y] = worldPixel(to, z);
        go(fromWorldPixel([x - offset[0], y - offset[1]], z), z, instant);
      }),
    fit: (box, { padding, maxZoom: closest }) =>
      aim(() => {
        const camera = cameraForBox(box, host.clientWidth, host.clientHeight, padding, low, closest === undefined ? high : clampZoom(closest + ZOOM_SHIFT));
        go(camera.centre, camera.zoom);
      }),
    addMarker,
    // Google counts one map load per visit; changing the view isn't another one.
    views: Object.keys(VIEW_OPTIONS) as MapView[],
    setView: (view) => map.setOptions(VIEW_OPTIONS[view]),
    setHalos: (list: Halo[]) => {
      halos.forEach((remove) => remove());
      halos = list.map((h) => {
        const box = document.createElement("div");
        Object.assign(box.style, { position: "absolute", borderRadius: "9999px", transform: "translate(-50%, -50%)", background: `radial-gradient(circle, ${h.colour} 65%, transparent 100%)`, pointerEvents: "none" });
        return add({ box, at: h.at, layer: "overlayLayer", radius: h.r });
      });
    },
    showPlaces: (groups, next) => {
      if (spot(next) !== spot(near)) batches.clear();
      near = next;
      for (const id of [...batches.keys()]) if (!groups.some((g) => g.id === id)) batches.delete(id);
      for (const group of groups) if (!batches.has(group.id)) batches.set(group.id, { group, places: [], state: "loading", started: false });
      draw();
      window.clearTimeout(timer);
      // In the view: after the map has moved to its new spot and quick changes have passed.
      timer = window.setTimeout(() => [...batches.values()].filter((batch) => !batch.started).forEach((batch) => void search(batch.group)), next ? 150 : 700);
    },
    searchHere: () => {
      if (near) return;
      const groups = [...batches.values()].map((batch) => batch.group);
      groups.forEach((group) => void search(group));
      draw();
    },
    placeDetails: (id) => {
      let asked = details.get(id);
      if (!asked) {
        const place = new maps.places.Place({ id });
        asked = place.fetchFields({ fields: ["rating", "userRatingCount", "regularOpeningHours", "nationalPhoneNumber", "websiteURI"] }).then(() => ({
          rating: place.rating ?? undefined,
          ratings: place.userRatingCount ?? undefined,
          hours: place.regularOpeningHours?.weekdayDescriptions ?? [],
          phone: place.nationalPhoneNumber ?? undefined,
          website: /^https?:\/\//i.test(place.websiteURI ?? "") ? place.websiteURI! : undefined,
        }));
        asked.catch(() => details.delete(id)); // so the next tap can try again
        details.set(id, asked);
      }
      return asked;
    },
    setRoute: (path) => {
      line?.setMap(null);
      line = path.length > 1 ? new maps.Polyline({ path: path.map(literal), map, strokeColor: "#16a34a", strokeOpacity: 1, strokeWeight: 5, clickable: false }) : undefined;
    },
    onMoveEnd: (handler) => {
      const l = map.addListener("idle", handler);
      return () => l.remove();
    },
    destroy,
  };
}
