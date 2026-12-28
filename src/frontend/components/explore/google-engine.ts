import { haloScale, type FoundPlace, type Halo, type MapEngine, type MapOptions, type PlaceGroup } from "@/frontend/components/explore/map-engine";
import { cameraForBox, fromWorldPixel, worldPixel, type Box, type LngLat } from "@/shared/explore/map";

/**
 * SnapMap on Google Maps (owner, 28 Dec 2026), used when GOOGLE_MAPS_BROWSER_KEY
 * is set. Google bills one "map load" per visit to the page and one "Nearby
 * Search" per place tab or "Search this area", so nothing searches by itself
 * while the map moves. Google's rules: keep its logo and credits visible, never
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
type GPlace = { displayName?: string | null; location?: GLatLng | null; primaryType?: string | null };
type GMaps = {
  Map: new (el: HTMLElement, options: Record<string, unknown>) => GMap;
  OverlayView: { new (): GOverlay; preventMapHitsFrom: (el: Element) => void };
  places: { Place: { searchNearby: (request: Record<string, unknown>) => Promise<{ places: GPlace[] }> } };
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
};

/** OCHWORLD's warm charcoal, as in map-style.ts. Google's own business icons are hidden: the tabs show places. */
const STYLE = [
  { elementType: "geometry", stylers: [{ color: "#26231f" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#c4bcae" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#181613" }] },
  { featureType: "administrative", elementType: "geometry.stroke", stylers: [{ color: "#5a534a" }] },
  { featureType: "administrative.land_parcel", stylers: [{ visibility: "off" }] },
  { featureType: "landscape.man_made", elementType: "geometry", stylers: [{ color: "#2b2824" }] },
  { featureType: "poi", elementType: "labels", stylers: [{ visibility: "off" }] },
  { featureType: "poi", elementType: "geometry", stylers: [{ color: "#2b2824" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#2a372b" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#3d3832" }] },
  { featureType: "road", elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { featureType: "road", elementType: "labels.text.fill", stylers: [{ color: "#a79d8e" }] },
  { featureType: "road.arterial", elementType: "geometry", stylers: [{ color: "#4a433a" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#6a5d4a" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#1d3347" }] },
  { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#86a9c8" }] },
];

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

export async function startGoogleMap(key: string, { container, start, panBox, minZoom, maxZoom, label, events, signal }: MapOptions): Promise<MapEngine> {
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
    backgroundColor: "#26231f",
    disableDefaultUI: true,
    clickableIcons: false,
    gestureHandling: "greedy",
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

  // Places: one search per tab or button press.
  let group: PlaceGroup | null = null;
  let searchId = 0;
  let searchedAt: { at: LngLat; zoom: number } | undefined;
  let dots: (() => void)[] = [];
  let names: HTMLElement[] = [];
  let timer: number | undefined;
  const clearDots = () => {
    dots.forEach((remove) => remove());
    dots = [];
    names = [];
  };
  /** Hides names that would sit on top of another; zooming in brings them back. The dots, and the list, keep every place. */
  const tidyNames = () => {
    const kept: DOMRect[] = [];
    const boxes = names.map((n) => n.getBoundingClientRect());
    names.forEach((n, i) => {
      const r = boxes[i];
      const clash = kept.some((k) => r.left < k.right + 4 && r.right + 4 > k.left && r.top < k.bottom + 2 && r.bottom + 2 > k.top);
      n.style.visibility = clash ? "hidden" : "";
      if (!clash) kept.push(r);
    });
  };
  async function search() {
    if (!group) return;
    const wanted = group;
    const id = ++searchId;
    const here = { at: centre(), zoom: googleZoom() };
    searchedAt = undefined;
    events.onPlaces([], "loading");
    const metresPerPixel = (156543.03 * Math.cos((here.at[1] * Math.PI) / 180)) / 2 ** here.zoom;
    const radius = Math.min(50_000, Math.max(300, (Math.min(host.clientWidth, host.clientHeight) / 2) * 1.25 * metresPerPixel));
    try {
      const { places } = await maps.places.Place.searchNearby({
        // Only these fields: asking for ratings or opening hours moves the request to a dearer price.
        fields: ["displayName", "location", "primaryType"],
        locationRestriction: { center: literal(here.at), radius },
        includedTypes: wanted.googleTypes,
        maxResultCount: MAX_PLACES,
      });
      if (id !== searchId) return;
      clearDots();
      const found: FoundPlace[] = [];
      for (const p of places) {
        if (!p.location) continue;
        const type = p.primaryType ?? "";
        const kind = KIND_BY_TYPE[type] ?? type;
        const place: FoundPlace = { name: p.displayName ?? "", kind, at: [p.location.lng(), p.location.lat()] };
        found.push(place);
        dots.push(addMarker(placeDot(place, wanted.colour), place.at, { anchor: "center", z: 4 }));
      }
      tidyNames();
      searchedAt = here;
      events.onPlaces(found, "ready");
    } catch (error) {
      if (id !== searchId) return;
      console.warn("SnapMap: Google places search failed.", error);
      clearDots();
      searchedAt = here;
      events.onPlaces([], "failed");
    }
  }
  function placeDot(place: FoundPlace, colour: string) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "relative grid size-7 place-items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-full";
    button.setAttribute("aria-label", place.name || "Place");
    const dot = document.createElement("span");
    dot.className = "size-4 rounded-full border-2 border-[#111] shadow";
    dot.style.background = colour;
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
    if (!group || !searchedAt) return;
    const [x0, y0] = worldPixel(searchedAt.at, googleZoom());
    const [x1, y1] = worldPixel(centre(), googleZoom());
    if (searchedAt.zoom !== googleZoom() || Math.hypot(x1 - x0, y1 - y0) > 120) events.onPlacesStale();
  });

  const onRefused = () => events.onFail(new Error("Google refused the map key"));
  refusedListeners.add(onRefused);
  let halos: (() => void)[] = [];
  const destroy = () => {
    refusedListeners.delete(onRefused);
    window.clearTimeout(timer);
    searchId++;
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
    setHalos: (list: Halo[]) => {
      halos.forEach((remove) => remove());
      halos = list.map((h) => {
        const box = document.createElement("div");
        Object.assign(box.style, { position: "absolute", borderRadius: "9999px", transform: "translate(-50%, -50%)", background: `radial-gradient(circle, ${h.colour} 65%, transparent 100%)`, pointerEvents: "none" });
        return add({ box, at: h.at, layer: "overlayLayer", radius: h.r });
      });
    },
    showPlaces: (next) => {
      group = next;
      searchId++;
      searchedAt = undefined;
      clearDots();
      window.clearTimeout(timer);
      // After the map has moved to its new spot and quick tab changes have passed.
      if (next) {
        events.onPlaces([], "loading");
        timer = window.setTimeout(search, 700);
      }
    },
    searchHere: () => void search(),
    onMoveEnd: (handler) => {
      const l = map.addListener("idle", handler);
      return () => l.remove();
    },
    destroy,
  };
}
