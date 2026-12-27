"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { FilterSpecification, GeoJSONSource, LngLatBoundsLike, Map as MapLibreMap, Marker } from "maplibre-gl";
import {
  Baby,
  Banknote,
  BedDouble,
  ChevronRight,
  Coffee,
  CreditCard,
  Croissant,
  Flame,
  GraduationCap,
  Hammer,
  Heart,
  Hospital,
  Landmark,
  Layers,
  LayoutGrid,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minus,
  Pill,
  Plus,
  Sandwich,
  School,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sofa,
  Sparkles,
  Star,
  Stethoscope,
  Store,
  Trees,
  UtensilsCrossed,
  Wine,
} from "lucide-react";
import { loadMapHomes } from "@/backend/explore/actions";
import { AboutAbuja } from "@/frontend/components/explore/about-abuja";
import { AreaDetails } from "@/frontend/components/explore/area-details";
import { RatingLine } from "@/frontend/components/explore/rating-line";
import { MapSheet, type SheetState } from "@/frontend/components/explore/map-sheet";
import { loadStreetMap } from "@/frontend/components/explore/map-style";
import { RATING_INTRO } from "@/shared/explore/constants";
import { bubbleRadius, landmarkOffset, type MapArea, type MapHome, type MapLandmark, type MapPhase } from "@/shared/explore/map";
import { propertiesHref } from "@/shared/properties/filters";
import { cn } from "@/shared/utils";

/**
 * SnapMap on a real street map (Phase 19, owner's choice on 16 Dec 2026):
 * MapLibre GL JS (open source) drawing OpenFreeMap's free dark style, with our
 * area bubbles and layers on top, and everything else in a sheet over
 * the map (map-first, owner 18 Dec 2026). No key, no account, no cookies, no
 * bill. "My location" asks the browser only when tapped and only moves the
 * map: the position is never sent or stored. Listing
 * pins (migration 29) sit at the approximate point the database made, 150-350 m
 * from the agency's pin, never the exact spot. If the map can't start
 * (no WebGL, host unreachable) `onFail` swaps in the drawn fallback.
 */

/** Abuja and its satellite towns, with room around them (west, south, east, north). */
const MAX_BOUNDS: LngLatBoundsLike = [6.75, 8.5, 7.9, 9.55];
/** The whole Federal Capital Territory, for "Show all of Abuja" (owner, 19 Dec 2026: zoom out to see the Abuja map). */
const FCT_BOUNDS: LngLatBoundsLike = [6.75, 8.4, 7.65, 9.35];
/** How far the map may be dragged and zoomed out: Abuja and the states around it. */
const PAN_BOUNDS: LngLatBoundsLike = [5.6, 7.6, 9.0, 10.4];
const LOAD_TIMEOUT_MS = 15000;
const MAP_LABEL = "SnapMap: street map of Abuja areas. Drag to move, pinch or use the buttons to zoom.";
/** From this zoom every area shows its photo and name, not just the busy ones. */
const DETAIL_ZOOM = 12.5;
/** Phones open closer in, on the middle of the busy areas: fitting them all leaves the bubbles on top of each other. */
const PHONE_START_ZOOM = 11.3;
const isPhone = () => window.innerWidth < 640;
/** Room around a fitted view; on laptops the side panel covers the left, so keep areas clear of it. */
const fitPadding = (base: number) =>
  window.innerWidth >= 1024 ? { top: 90, bottom: base, left: 440, right: base + 30 } : base;

/** The same, with the half-open panel covering the bottom of the screen on phones. */
const aboveSheet = (base: number) =>
  window.innerWidth >= 1024 ? fitPadding(base) : { top: 80, bottom: Math.round(window.innerHeight * 0.5), left: 30, right: 60 };
/** Shifts an area's centre up on phones, clear of the half-open panel. */
const sheetOffset = (): [number, number] => (window.innerWidth >= 1024 ? [200, 0] : [0, -Math.round(window.innerHeight * 0.2)]);

/** The owner's tabs (16 Dec 2026). Hot deals show as red pins on "All Zones". */
type Layer = "fct" | "all" | "rating" | "landmarks" | "cadastral" | "parks" | "saved" | "restaurants" | "cafes" | "shops" | "banks" | "health" | "schools" | "hotels";

const LAYERS: { value: Layer; label: string; icon: typeof Coffee }[] = [
  { value: "fct", label: "The FCT", icon: MapIcon },
  { value: "all", label: "All Zones", icon: LayoutGrid },
  { value: "rating", label: "District Rating", icon: Star },
  { value: "landmarks", label: "Landmarks", icon: Landmark },
  { value: "cadastral", label: "Cadastrals", icon: Layers },
  { value: "parks", label: "Parks", icon: Trees },
  { value: "saved", label: "Wishlist", icon: Heart },
  { value: "restaurants", label: "Restaurants", icon: UtensilsCrossed },
  { value: "cafes", label: "Café", icon: Coffee },
  // Owner, 21 Dec 2026: everyday places near a home.
  { value: "health", label: "Hospitals", icon: Hospital },
  { value: "schools", label: "Schools", icon: GraduationCap },
  { value: "shops", label: "Shops", icon: ShoppingBag },
  { value: "banks", label: "Banks", icon: Banknote },
  { value: "hotels", label: "Hotels", icon: BedDouble },
];

/**
 * Places from the street map's own data (OpenStreetMap, in OpenFreeMap's
 * "poi" tiles from zoom 11): no extra service, key or cost. Volunteers keep
 * it up to date, so the page says it may be incomplete.
 */
type PlaceLayer = "parks" | "restaurants" | "cafes" | "shops" | "banks" | "health" | "schools" | "hotels";
/** `classes` are OpenMapTiles poi classes; `nouns` names a single place by its class (else `noun`). */
const PLACES: Record<PlaceLayer, { classes: string[]; colour: string; noun: string; plural: string; icon: typeof Coffee; nouns?: Record<string, string> }> = {
  parks: { classes: ["park"], colour: "#5fb36a", noun: "Park", plural: "Parks", icon: Trees },
  restaurants: { classes: ["restaurant", "fast_food"], colour: "#e8833a", noun: "Restaurant", plural: "Restaurants", icon: UtensilsCrossed },
  cafes: { classes: ["cafe"], colour: "#c9a46a", noun: "Café", plural: "Cafés", icon: Coffee },
  health: {
    classes: ["hospital", "pharmacy", "doctors", "dentist", "clinic"],
    colour: "#e5484d",
    noun: "Hospital",
    plural: "Hospitals, clinics and pharmacies",
    icon: Hospital,
    nouns: { pharmacy: "Pharmacy", doctors: "Clinic", clinic: "Clinic", dentist: "Dentist" },
  },
  schools: { classes: ["school", "college", "kindergarten"], colour: "#5b8def", noun: "School", plural: "Schools", icon: GraduationCap, nouns: { college: "College or university", kindergarten: "Nursery school" } },
  shops: {
    classes: ["shop", "grocery", "clothing_store", "department_store", "mall", "bakery", "hardware", "furniture", "mobile_phone", "electronics", "marketplace", "alcohol_shop", "beauty"],
    colour: "#b57edc",
    noun: "Shop",
    plural: "Shops and markets",
    icon: ShoppingBag,
    nouns: { grocery: "Supermarket", mall: "Shopping mall", department_store: "Shopping mall", marketplace: "Market" },
  },
  banks: { classes: ["bank", "atm"], colour: "#3fb8a5", noun: "Bank", plural: "Banks", icon: Landmark, nouns: { atm: "ATM" } },
  hotels: { classes: ["lodging"], colour: "#d4a437", noun: "Hotel", plural: "Hotels", icon: BedDouble },
};
/** What to call one place, from its tile class. */
const NOUN_BY_CLASS = new Map<string, string>(
  Object.values(PLACES).flatMap((p) => p.classes.map((c) => [c, p.nouns?.[c] ?? p.noun] as [string, string]))
);
const isPlaceLayer = (l: Layer): l is PlaceLayer => l in PLACES;
/** Place tabs open at this zoom: the tiles carry every place from 14, and closer in shows too few. */
const PLACE_ZOOM = 14;
/** Below this the whole territory is in view, whose middle is empty country: place tabs then open on the city instead. */
const WIDE_ZOOM = 11;
/** Icons for kinds of place that differ from their tab's icon (owner, 21 Dec 2026: an icon per place type in the list). */
const ICON_BY_CLASS: Record<string, typeof Coffee> = {
  fast_food: Sandwich,
  pharmacy: Pill,
  doctors: Stethoscope,
  clinic: Stethoscope,
  dentist: Stethoscope,
  school: School,
  kindergarten: Baby,
  grocery: ShoppingCart,
  mall: Store,
  department_store: Store,
  marketplace: Store,
  clothing_store: Shirt,
  bakery: Croissant,
  hardware: Hammer,
  furniture: Sofa,
  mobile_phone: Smartphone,
  electronics: Smartphone,
  alcohol_shop: Wine,
  beauty: Sparkles,
  atm: CreditCard,
};
/** The icon for one place: its own kind's, else its tab's. */
const iconFor = (kind: string, layer: PlaceLayer) => ICON_BY_CLASS[kind] ?? PLACES[layer].icon;
type Place = { key: string; name: string; noun: string; kind: string; at: [number, number] };

/** Rating halo: gold once rated, grey before. How good it is shows as the yellow line. */
const ratingColour = (score: number | null) => (score === null ? "rgba(170, 170, 170, 0.18)" : "rgba(212, 164, 55, 0.48)");

/** Halo colours per master-plan phase (plain colours: the map can't read CSS variables). */
const PHASE_COLOURS: Record<MapPhase, string> = {
  "Phase 1": "rgba(212, 164, 55, 0.45)",
  "Phase 2": "rgba(84, 160, 120, 0.42)",
  "Phase 3": "rgba(70, 150, 200, 0.42)",
  "Phase 4": "rgba(220, 120, 80, 0.42)",
  "Phase 5": "rgba(160, 120, 200, 0.4)",
  "Satellite town": "rgba(170, 170, 170, 0.3)",
};
const GOLD_HALO = "rgba(212, 164, 55, 0.38)";
const QUIET_HALO = "rgba(170, 170, 170, 0.12)";

/** lucide "landmark" icon, as markup for the landmark markers. */
const LANDMARK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg>';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const lngLat = (a: MapArea): [number, number] => [a.centre[1], a.centre[0]];

/** Bounds around the given areas, padded so a single area still makes a box. */
function boundsOf(list: MapArea[]): [number, number, number, number] | null {
  if (list.length === 0) return null;
  const lngs = list.map((a) => a.centre[1]);
  const lats = list.map((a) => a.centre[0]);
  const pad = 0.015;
  return [Math.min(...lngs) - pad, Math.min(...lats) - pad, Math.max(...lngs) + pad, Math.max(...lats) + pad];
}

const centreOf = (b: [number, number, number, number]): [number, number] => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** A place from the street map's tiles, named in English where it has one. */
function toPlace(props: Record<string, unknown>, lng: number, lat: number, noun?: string): Place {
  const kind = String(props.class ?? "");
  const label = NOUN_BY_CLASS.get(kind) ?? noun ?? "Place";
  const name = String(props["name:en"] ?? props.name ?? "") || `Unnamed ${label.toLowerCase()}`;
  return { key: `${name}@${lng.toFixed(5)},${lat.toFixed(5)}`, name, noun: label, kind, at: [lat, lng] };
}

/** `saved`: the visitor's saved homes (all slugs, pins for those with a point), or null when signed out. */
type Props = { areas: MapArea[]; landmarks: MapLandmark[]; saved: { slugs: string[]; homes: MapHome[] } | null; initialArea?: string; initialTab?: "fct" | "landmarks"; onFail: () => void };

/** Home pins show from this zoom; they load for the part of the map in view. */
const PIN_ZOOM = DETAIL_ZOOM;
type HomeFilter = "all" | "rent" | "sale";
/** Rent before Buy (owner, 16 Dec 2026). */
const HOME_FILTERS: { value: HomeFilter; label: string }[] = [
  { value: "all", label: "All homes" },
  { value: "rent", label: "Rent" },
  { value: "sale", label: "Buy" },
];

/** A map pin with a house, for listings (gold; red for hot deals). */
const homePinSvg = (fill: string, stroke: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="36" viewBox="0 0 30 36" aria-hidden="true"><path d="M15 35s12-10.4 12-20.5A12 12 0 0 0 3 14.5C3 24.6 15 35 15 35z" fill="${fill}" stroke="${stroke}" stroke-width="2"/><path d="M9.5 15.5 15 11l5.5 4.5V21h-11z" fill="#111"/></svg>`;

export function StreetSnapMap({ areas, landmarks, saved, initialArea, initialTab, onFail }: Props) {
  const [layer, setLayer] = useState<Layer>(initialTab ?? "all");
  const [selected, setSelected] = useState<string | undefined>(initialArea); // none until the visitor picks one (owner, 26 Dec 2026)
  const [ready, setReady] = useState(false);
  const [detail, setDetail] = useState(false);
  const [homeSlug, setHomeSlug] = useState<string>();
  const [place, setPlace] = useState<Place>();
  const [places, setPlaces] = useState<Place[]>([]);
  const [sheet, setSheet] = useState<SheetState>(initialArea || initialTab ? "half" : "closed"); // slides up on a tap
  const [inView, setInView] = useState<MapHome[]>([]);
  const [pins, setPins] = useState<{ loading: boolean; capped: boolean; failed: boolean }>({ loading: false, capped: false, failed: false });
  const [homeFilter, setHomeFilter] = useState<HomeFilter>("all");
  const [locating, setLocating] = useState(false);
  const [toast, setToast] = useState<string>();
  const youMarker = useRef<Marker | null>(null);
  const pinRequest = useRef(0);
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerClass = useRef<typeof Marker | null>(null);
  const markers = useRef<Marker[]>([]);
  const failRef = useRef(onFail);
  failRef.current = onFail;

  const bySlug = useMemo(() => new Map(areas.map((a) => [a.slug, a])), [areas]);
  const startBounds = useMemo(() => boundsOf(areas.filter((a) => a.listingCount > 0)) ?? boundsOf(areas), [areas]);
  const fctBounds = useMemo(() => boundsOf(areas), [areas]);
  const visible = areas;
  const savedHomes = useMemo(() => saved?.homes ?? [], [saved]);
  const current = selected ? bySlug.get(selected) : undefined;
  const home = homeSlug ? [...inView, ...savedHomes].find((h) => h.slug === homeSlug) : undefined;
  const filteredInView = useMemo(() => (homeFilter === "all" ? inView : inView.filter((h) => h.listingType === homeFilter)), [inView, homeFilter]);
  const shownHomes = useMemo(() => (layer === "all" ? filteredInView : layer === "saved" ? savedHomes : []), [filteredInView, layer, savedHomes]);
  const placeLayer = isPlaceLayer(layer);

  // Start the map once. The library loads only on this page, in the browser.
  useEffect(() => {
    let cancelled = false;
    let loaded = false;
    let map: MapLibreMap | undefined;
    const fail = (why: unknown) => {
      if (cancelled || loaded) return;
      console.warn("SnapMap: street map unavailable, showing the drawing instead.", why);
      cancelled = true;
      map?.remove();
      failRef.current();
    };
    const timer = window.setTimeout(() => fail("timed out"), LOAD_TIMEOUT_MS);

    // OpenFreeMap's dark style (free, no key, commercial use allowed; checked
    // 16 Dec 2026), repainted in OCHWORLD's warmer, lighter charcoal before it draws.
    loadStreetMap()
      .then(({ ml, style }) => {
        if (cancelled || !container.current) return;
        markerClass.current = ml.Marker;
        const start = initialArea ? bySlug.get(initialArea) : undefined;
        map = new ml.Map({
          container: container.current,
          style,
          ...(start
            ? { center: lngLat(start), zoom: 13 }
            : startBounds && isPhone()
            ? { center: centreOf(startBounds), zoom: PHONE_START_ZOOM }
            : { bounds: startBounds ?? undefined, fitBoundsOptions: { padding: fitPadding(70), maxZoom: 13 } }),
          minZoom: 7,
          maxZoom: 17.5,
          maxBounds: PAN_BOUNDS,
          renderWorldCopies: false,
          dragRotate: false,
          pitchWithRotate: false,
          attributionControl: { compact: true },
        });
        // MapLibre labels its container just "Map"; say what this one is.
        map.getContainer().setAttribute("aria-label", MAP_LABEL);
        map.touchZoomRotate.disableRotation();
        map.keyboard.disableRotation();
        mapRef.current = map;
        // Only a style that can't load means "no map"; a missing tile is not worth giving up for.
        map.on("error", (e) => {
          if (!map?.isStyleLoaded()) fail(e.error);
        });
        map.on("zoomend", () => setDetail((map?.getZoom() ?? 0) >= DETAIL_ZOOM));
        map.on("load", () => {
          loaded = true;
          window.clearTimeout(timer);
          map!.addSource("areas", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          map!.addLayer({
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
          if (map!.getSource("openmaptiles")) {
            map!.addLayer({
              id: "place-park-area",
              type: "fill",
              source: "openmaptiles",
              "source-layer": "landuse",
              filter: ["==", ["get", "class"], "park"],
              layout: { visibility: "none" },
              paint: { "fill-color": "rgba(95, 179, 106, 0.35)", "fill-outline-color": "rgba(95, 179, 106, 0.8)" },
            });
            map!.addLayer({
              id: "place-dots",
              type: "circle",
              source: "openmaptiles",
              "source-layer": "poi",
              filter: ["in", ["get", "class"], ["literal", []]],
              layout: { visibility: "none" },
              paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 4, 14, 6.5, 16, 9], "circle-color": "#e8833a", "circle-stroke-color": "#111", "circle-stroke-width": 1.5 },
            });
            map!.addLayer({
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
            map!.on("click", "place-dots", (e) => {
              const f = e.features?.[0];
              if (!f || f.geometry.type !== "Point") return;
              const [lng, lat] = f.geometry.coordinates;
              setPlace(toPlace(f.properties as Record<string, unknown>, lng, lat));
              setSheet((st) => (st === "closed" ? "peek" : st));
            });
            map!.on("mouseenter", "place-dots", () => (map!.getCanvas().style.cursor = "pointer"));
            map!.on("mouseleave", "place-dots", () => (map!.getCanvas().style.cursor = ""));
          }
          // A tap on empty map puts the panel away; taps on markers count as map taps too, so skip those.
          map!.on("click", (e) => {
            if ((e.originalEvent.target as HTMLElement | null)?.closest(".maplibregl-marker")) return;
            setHomeSlug(undefined);
            if (map!.queryRenderedFeatures(e.point, { layers: map!.getLayer("place-dots") ? ["place-dots"] : [] }).length) return;
            setPlace(undefined);
            setSelected(undefined);
            setSheet("closed");
          });
          setDetail(map!.getZoom() >= DETAIL_ZOOM);
          setReady(true);
        });
      })
      .catch(fail);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      markers.current.forEach((m) => m.remove());
      markers.current = [];
      map?.remove();
      mapRef.current = null;
    };
    // Once: later changes go through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Halos and markers follow the layer, the selection and the zoom level.
  useEffect(() => {
    const map = mapRef.current;
    const MarkerCtor = markerClass.current;
    if (!ready || !map || !MarkerCtor) return;

    const maxCount = Math.max(0, ...areas.map((a) => a.listingCount));
    (map.getSource("areas") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      // No halos on the place and saved tabs: the places and pins matter there.
      features: (placeLayer || layer === "saved" ? [] : visible).map((a) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: lngLat(a) },
        properties: {
          r: layer === "rating" ? 34 : bubbleRadius(a.listingCount, maxCount),
          colour:
            layer === "cadastral"
              ? PHASE_COLOURS[a.phase ?? "Satellite town"]
              : layer === "rating"
                ? ratingColour(a.score)
                : a.listingCount > 0
                  ? GOLD_HALO
                  : QUIET_HALO,
        },
      })),
    });

    markers.current.forEach((m) => m.remove());
    markers.current = [];

    for (const a of visible) {
      const isSel = a.slug === selected;
      // Every area is named on The FCT and District Rating; on the place and saved tabs only the chosen one.
      const prominent = placeLayer || layer === "saved" ? isSel : a.listingCount > 0 || isSel || detail || layer === "fct" || layer === "rating";
      const button = el("button", "group relative block focus-visible:outline-none");
      button.type = "button";
      button.setAttribute("aria-pressed", String(isSel));
      button.setAttribute("aria-label", `${a.name}: ${plural(a.listingCount, "listing")}${a.score !== null ? `, rated ${a.score.toFixed(1)} out of 5` : ""}`);
      if (prominent) {
        const ring = el(
          "span",
          cn(
            "grid size-11 place-items-center overflow-hidden rounded-full border-[3px] bg-neutral-900 shadow-lg shadow-black/50 transition-transform group-hover:scale-110 group-focus-visible:ring-2 group-focus-visible:ring-brand-gold sm:size-12",
            isSel ? "border-brand-gold" : "border-white/90"
          )
        );
        if (a.photo) {
          const img = el("img", "size-full object-cover");
          img.src = `/_next/image?url=${encodeURIComponent(a.photo)}&w=96&q=70`;
          img.alt = "";
          img.loading = "lazy";
          ring.append(img);
        } else {
          ring.append(el("span", "size-2.5 rounded-full bg-brand-gold"));
        }
        const extra =
          layer === "rating"
            ? ""
            : a.score !== null ? ` · ${a.score.toFixed(1)} ★` : a.listingCount > 0 ? ` · ${a.listingCount}` : "";
        const label = el(
          "span",
          cn(
            "pointer-events-none absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold shadow-lg",
            isSel ? "bg-brand-gold text-black" : "bg-black/85 text-white ring-1 ring-white/15"
          ),
          a.name + extra
        );
        if (layer === "rating" && a.score !== null) {
          const line = el("span", "mb-0.5 mt-0.5 block h-1 overflow-hidden rounded-full bg-gray-500/50");
          const fill = el("span", cn("block h-full rounded-full", isSel ? "bg-black" : "bg-brand-gold"));
          fill.style.width = `${(a.score / 5) * 100}%`;
          line.append(fill);
          label.append(line);
        }
        button.append(ring, label);
      } else {
        button.title = a.name;
        button.append(el("span", "block size-3 rounded-full border-2 border-white/80 bg-neutral-500 shadow group-hover:scale-125 group-focus-visible:ring-2 group-focus-visible:ring-brand-gold"));
      }
      button.addEventListener("click", (e) => {
        e.stopPropagation();
        focusArea(a.slug);
      });
      const marker = new MarkerCtor({ element: button, anchor: "center" }).setLngLat(lngLat(a)).addTo(map);
      if (isSel) marker.getElement().style.zIndex = "3";
      else if (prominent) marker.getElement().style.zIndex = "2";
      markers.current.push(marker);
    }

    // Listings, once zoomed in far enough for the areas to spread out (saved homes at any zoom). Above the areas.
    if (detail || layer === "saved") {
      for (const h of shownHomes) {
        const isSel = h.slug === homeSlug;
        // MapLibre moves the marker with a transform on the outer element, so the pin scales inside it.
        const holder = el("span", "block");
        const button = el("button", cn("block origin-bottom transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white", isSel && "scale-125"));
        button.type = "button";
        button.setAttribute("aria-pressed", String(isSel));
        button.setAttribute("aria-label", `${h.title}, ${h.price}. Approximate location.`);
        button.innerHTML = homePinSvg(h.isDeal ? "#e0503c" : "#d4a437", isSel ? "#ffffff" : "#111111");
        button.addEventListener("click", (e) => {
          e.stopPropagation();
          setHomeSlug(h.slug);
          setSheet((st) => (st === "closed" ? "peek" : st));
        });
        holder.append(button);
        const marker = new MarkerCtor({ element: holder, anchor: "bottom" }).setLngLat([h.point[1], h.point[0]]).addTo(map);
        marker.getElement().style.zIndex = isSel ? "6" : "5";
        markers.current.push(marker);
      }
    }

    if (layer === "landmarks") {
      const groups = new Map<string, MapLandmark[]>();
      for (const l of landmarks) groups.set(l.districtSlug, [...(groups.get(l.districtSlug) ?? []), l]);
      for (const [slug, list] of groups) {
        const area = bySlug.get(slug);
        if (!area) continue;
        list.forEach((l, i) => {
          const chip = el("span", "pointer-events-none flex flex-col items-center gap-1");
          const icon = el("span", "grid size-9 place-items-center rounded-full border-2 border-brand-gold bg-black text-brand-gold shadow-lg");
          icon.innerHTML = LANDMARK_SVG;
          chip.append(icon, el("span", "whitespace-nowrap rounded-full bg-black/90 px-2 py-0.5 text-[0.7rem] font-bold text-white ring-1 ring-white/15", l.name));
          const marker = new MarkerCtor({ element: chip, anchor: "center", offset: landmarkOffset(i, list.length, 70) }).setLngLat(lngLat(area)).addTo(map);
          marker.getElement().style.zIndex = "4";
          markers.current.push(marker);
        });
      }
    }
    // focusArea only reads the map ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, layer, selected, detail, visible, areas, landmarks, bySlug, shownHomes, homeSlug, placeLayer]);

  // Home pins for what's on screen, once zoomed in: loaded as the map settles, never cached.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || layer !== "all") return;
    let timer: number | undefined;
    const load = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        if (map.getZoom() < PIN_ZOOM) return;
        const b = map.getBounds();
        const id = ++pinRequest.current;
        setPins((p) => ({ ...p, loading: true }));
        const res = await loadMapHomes({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() }).catch(() => null);
        if (id !== pinRequest.current) return; // a newer view has asked since
        if (res) setInView(res.homes);
        setPins({ loading: false, capped: res?.capped ?? false, failed: res === null });
      }, 350);
    };
    load();
    map.on("moveend", load);
    return () => {
      window.clearTimeout(timer);
      map.off("moveend", load);
    };
  }, [ready, layer]);

  // Places: show the chosen kind, and move close enough in to see them.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !map.getLayer("place-dots")) return;
    const show = placeLayer ? "visible" : "none";
    const filter = ["in", ["get", "class"], ["literal", placeLayer ? PLACES[layer].classes : []]] as unknown as FilterSpecification;
    map.setFilter("place-dots", filter);
    map.setFilter("place-names", filter);
    map.setPaintProperty("place-dots", "circle-color", placeLayer ? PLACES[layer].colour : "#e8833a");
    map.setLayoutProperty("place-dots", "visibility", show);
    map.setLayoutProperty("place-names", "visibility", show);
    map.setLayoutProperty("place-park-area", "visibility", layer === "parks" ? "visible" : "none");
    setPlace(undefined);
    setPlaces([]);
    if (!placeLayer) return;

    // The list under the map: places in view, refreshed as the map moves.
    const kind = layer;
    const refresh = () => {
      const seen = new Set<string>();
      const list: Place[] = [];
      for (const f of map.queryRenderedFeatures({ layers: ["place-dots"] })) {
        if (f.geometry.type !== "Point") continue;
        const p = toPlace(f.properties as Record<string, unknown>, f.geometry.coordinates[0], f.geometry.coordinates[1], PLACES[kind].noun);
        if (seen.has(p.name)) continue;
        seen.add(p.name);
        list.push(p);
        if (list.length >= 12) break;
      }
      setPlaces(list);
    };
    map.on("idle", refresh);
    // Open on the chosen area, else where the visitor is looking, else (zoomed right out) the city's busy middle.
    const area = selected ? bySlug.get(selected) : undefined;
    const zoom = map.getZoom();
    if (zoom < PLACE_ZOOM || zoom > PLACE_ZOOM + 1.5) {
      const middle = zoom < WIDE_ZOOM && startBounds ? centreOf(startBounds) : map.getCenter();
      map.flyTo({ center: area ? lngLat(area) : middle, zoom: PLACE_ZOOM, duration: 800 });
    }
    return () => {
      map.off("idle", refresh);
    };
    // Runs when the tab changes, not on every selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, layer]);

  // The FCT zooms out to the whole territory; Saved fits the saved homes.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (layer === "fct" && fctBounds) map.fitBounds(fctBounds, { padding: aboveSheet(50), duration: 800 });
    if (layer === "saved" && savedHomes.length > 0) {
      const lats = savedHomes.map((h) => h.point[0]);
      const lngs = savedHomes.map((h) => h.point[1]);
      const pad = 0.01;
      map.fitBounds([Math.min(...lngs) - pad, Math.min(...lats) - pad, Math.max(...lngs) + pad, Math.max(...lats) + pad], { padding: fitPadding(70), maxZoom: 14.5, duration: 800 });
    }
    // Only when the tab changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, layer]);

  function focusArea(slug: string) {
    setSelected(slug);
    setHomeSlug(undefined);
    setSheet("half");
    const area = bySlug.get(slug);
    const map = mapRef.current;
    if (area && map) map.flyTo({ center: lngLat(area), zoom: Math.max(map.getZoom(), 13), offset: sheetOffset(), duration: 900 });
  }

  // Opened from a link to one area: move it clear of the panel.
  useEffect(() => {
    const area = initialArea ? bySlug.get(initialArea) : undefined;
    if (ready && area) mapRef.current?.easeTo({ center: lngLat(area), offset: sheetOffset(), duration: 0 });
    // Once, when the map is up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  function say(message: string) {
    setToast(message);
    window.setTimeout(() => setToast((t) => (t === message ? undefined : t)), 4500);
  }

  /**
   * Centres the map on the visitor. The browser asks first; the position only
   * moves the map and draws a dot here. It is never sent anywhere or stored.
   */
  function showMyLocation() {
    const map = mapRef.current;
    const MarkerCtor = markerClass.current;
    if (!map || !MarkerCtor) return;
    if (!("geolocation" in navigator)) return say("This browser can't share a location.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const at: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        const [w, s, e, n] = MAX_BOUNDS as [number, number, number, number];
        if (at[0] < w || at[0] > e || at[1] < s || at[1] > n) return say("You seem to be outside Abuja, so the map stays on the city.");
        youMarker.current?.remove();
        const dot = el("span", "block size-4 rounded-full border-[3px] border-white bg-sky-500 shadow-[0_0_0_6px_rgba(56,189,248,0.3)]");
        dot.setAttribute("role", "img");
        dot.setAttribute("aria-label", "You are here");
        youMarker.current = new MarkerCtor({ element: dot, anchor: "center" }).setLngLat(at).addTo(map);
        youMarker.current.getElement().style.zIndex = "7";
        map.flyTo({ center: at, zoom: Math.max(map.getZoom(), 14), duration: 900 });
      },
      (err) => {
        setLocating(false);
        say(err.code === err.PERMISSION_DENIED ? "Location is blocked in your browser. You can still pick an area from the list." : "We couldn't get your location just now.");
      },
      { enableHighAccuracy: false, maximumAge: 5 * 60 * 1000, timeout: 10_000 }
    );
  }

  /** Zoom out to the whole of Abuja (the FCT), on phones too. */
  function resetView() {
    const map = mapRef.current;
    if (!map) return;
    map.fitBounds(FCT_BOUNDS, { padding: fitPadding(30), duration: 800 });
  }

  type Card = { score?: number | null; key: string; title: string; detail: string; photo?: string; icon?: typeof Coffee; colour?: string; onClick: () => void; active: boolean };
  const cards: Card[] =
    placeLayer
      ? places.map((p) => ({
          key: p.key,
          title: p.name,
          detail: p.noun,
          photo: undefined as string | undefined,
          icon: iconFor(p.kind, layer),
          colour: PLACES[layer].colour,
          onClick: () => {
            setPlace(p);
            mapRef.current?.flyTo({ center: [p.at[1], p.at[0]], zoom: Math.max(mapRef.current.getZoom(), 15.5), duration: 800 });
          },
          active: p.key === place?.key,
        }))
      : layer === "saved"
        ? savedHomes.map((h) => ({
            key: h.slug,
            title: h.title,
            detail: h.price,
            photo: h.photo,
            onClick: () => {
              setHomeSlug(h.slug);
              mapRef.current?.flyTo({ center: [h.point[1], h.point[0]], zoom: Math.max(mapRef.current.getZoom(), 14.5), duration: 800 });
            },
            active: h.slug === homeSlug,
          }))
        : layer === "landmarks"
      ? landmarks.map((l) => ({
          key: l.name,
          title: l.name,
          detail: `${l.kind} · ${bySlug.get(l.districtSlug)?.name ?? ""}`,
          photo: bySlug.get(l.districtSlug)?.photo,
          onClick: () => focusArea(l.districtSlug),
          active: false,
        }))
      : (layer === "rating" ? [...visible].sort((x, y) => (y.score ?? -1) - (x.score ?? -1)) : visible.slice(0, 12)).map((a) => ({
          key: a.slug,
          title: a.name,
          detail:
            layer === "rating"
              ? a.score === null ? "Not rated yet" : ""
              : layer === "cadastral"
                ? `${a.phase ?? "Phase not recorded"} · ${plural(a.listingCount, "listing")}`
                : `${plural(a.listingCount, "listing")}${a.score !== null ? ` · ${a.score.toFixed(1)} ★` : ""}`,
          score: layer === "rating" ? a.score : null,
          photo: a.photo,
          onClick: () => focusArea(a.slug),
          active: a.slug === selected,
        }));


  const panel = "border border-white/10 bg-black/80 text-white shadow-lg shadow-black/40 backdrop-blur-md";
  const layerLabel = LAYERS.find((l) => l.value === layer)?.label ?? "SnapMap";
  const placeNoun = placeLayer ? PLACES[layer].plural : "";
  const PlaceIcon = placeLayer ? (place ? iconFor(place.kind, layer) : PLACES[layer].icon) : MapPin;

  // What the sheet's always-visible strip says: the chosen home, place or area, or the tab.
  const sheetHeader = home ? (
    <div className="flex items-center gap-3">
      <span className="relative size-12 shrink-0 overflow-hidden rounded-xl bg-white/10">
        {home.photo ? <Image src={home.photo} alt="" fill sizes="48px" className="object-cover" /> : <MapPin className="absolute inset-0 m-auto size-5 text-brand-gold" aria-hidden="true" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{home.title}</span>
        <span className="block text-sm font-bold text-brand-gold">{home.price}</span>
      </span>
      <Link href={`/properties/${home.slug}`} className="inline-flex shrink-0 items-center rounded-full bg-brand-gold px-3 py-1.5 text-sm font-bold text-black hover:brightness-110">
        View <ChevronRight className="size-4" aria-hidden="true" />
      </Link>
    </div>
  ) : place && placeLayer ? (
    <div className="flex items-center gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10" style={{ color: PLACES[layer].colour }}>
        <PlaceIcon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block truncate font-semibold">{place.name}</span>
        <span className="block text-xs text-white/60">{place.noun} · from OpenStreetMap</span>
      </span>
    </div>
  ) : current && !placeLayer && layer !== "saved" ? (
    <div className="min-w-0">
      <p className="flex items-center gap-2 font-semibold">
        <span className="size-2 shrink-0 rounded-full bg-brand-gold" aria-hidden="true" />
        <span className="truncate">{current.name}</span>
        {current.score !== null && layer !== "rating" && <span className="shrink-0 text-brand-gold">{current.score.toFixed(1)} ★</span>}
      </p>
      <p className="mt-0.5 text-sm text-white/70">
        {current.phase ? `${current.phase} · ` : ""}
        {plural(current.listingCount, "listing")}
        {current.dealCount > 0 && (
          <>
            {" "}· <Flame className="inline size-3.5 text-brand-gold" aria-hidden="true" /> {plural(current.dealCount, "hot deal")}
          </>
        )}
      </p>
      {current.listingCount > 0 && (
        <Link href={propertiesHref({ district: current.slug })} className="mt-1 inline-flex items-center text-sm font-semibold text-brand-gold hover:underline">
          See homes <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      )}
    </div>
  ) : (
    <div className="min-w-0">
      <p className={layer === "rating" ? "text-xs font-semibold text-brand-gold" : "font-semibold"}>{layer === "saved" ? "Your wishlist" : placeLayer ? `${placeNoun} in view` : layer === "fct" ? "About Abuja" : layerLabel}</p>
      <p className={layer === "rating" ? "text-sm font-semibold leading-snug" : "text-sm text-white/70"}>
        {layer === "saved"
          ? saved === null
            ? "Sign in to see them on the map"
            : plural(saved.slugs.length, "saved home")
          : placeLayer
            ? places.length > 0
              ? `${places.length}${places.length >= 12 ? "+" : ""} here`
              : "Move the map to find some"
            : layer === "landmarks"
              ? plural(landmarks.length, "landmark")
              : layer === "rating"
                ? RATING_INTRO
              : plural(areas.length, "area")}
      </p>
    </div>
  );

  const chip = (on: boolean) =>
    cn("whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors", on ? "bg-brand-gold text-black" : "bg-white/10 text-white/80 hover:bg-white/15 hover:text-white");

  return (
    // The map is the whole page (owner, 25 Dec 2026): it fills the screen; lists and details live in the sheet on top.
    <div
      className={cn(
        "relative h-dvh overflow-clip bg-[#26231f] text-white [&_.maplibregl-ctrl-attrib]:!bg-black/70 [&_.maplibregl-ctrl-attrib]:text-[0.65rem] [&_.maplibregl-ctrl-attrib]:text-white/70 [&_.maplibregl-ctrl-attrib_a]:!text-white/80 [&_.maplibregl-ctrl-bottom-right]:lg:mr-14",
        // The map credit stays above the panel, however far it is open.
        sheet === "half" ? "max-lg:[&_.maplibregl-ctrl-bottom-right]:bottom-[49%]" : "max-lg:[&_.maplibregl-ctrl-bottom-right]:bottom-[calc(8.5rem+env(safe-area-inset-bottom))]"
      )}
    >
      {/* Full size, not absolute: MapLibre's stylesheet makes its container position: relative. */}
      <div ref={container} className="size-full" role="region" aria-label={MAP_LABEL} />
      {!ready && (
        <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-white/60" aria-live="polite">
          Loading the map…
        </p>
      )}

      {/* Tabs, beside the page's back button: separate floating pills with icons (owner, 26 Dec 2026). */}
      <div className="absolute left-[4.25rem] right-0 top-[calc(0.75rem+env(safe-area-inset-top))] z-20 overflow-x-auto pr-3 [scrollbar-width:none] sm:left-[4.75rem] sm:pr-4 [&::-webkit-scrollbar]:hidden">
        <div role="group" aria-label="Map tabs" className={"inline-flex gap-2"}>
          {LAYERS.map((l) => (
            <button
              key={l.value}
              type="button"
              aria-pressed={layer === l.value}
              onClick={(e) => {
                setLayer(l.value);
                setHomeSlug(undefined);
                setPlace(undefined);
                // Place tabs open around the chosen area; the others start fresh.
                if (!isPlaceLayer(l.value)) setSelected(undefined);
                // Each tab's panel slides up from the bottom; About Abuja and District Rating open further to be read (owner, 26 and 28 Dec 2026).
                setSheet(l.value === "fct" || l.value === "rating" ? "half" : "peek");
                // Bring a half-hidden pill fully into the row.
                e.currentTarget.scrollIntoView({ block: "nearest", inline: "center" });
              }}
              className={cn(
                "inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-sm font-semibold shadow-lg shadow-black/40 backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white",
                layer === l.value ? "border-brand-gold bg-brand-gold text-black" : "border-white/10 bg-black/80 text-white hover:bg-black"
              )}
            >
              <l.icon className={cn("size-4 shrink-0", layer !== l.value && "text-white/60")} aria-hidden="true" />
              {l.label}
            </button>
          ))}
        </div>
      </div>

      {toast && (
        <p role="status" className={cn("absolute left-1/2 top-[calc(4.5rem+env(safe-area-inset-top))] z-30 w-[min(22rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-2xl px-4 py-2.5 text-center text-sm", panel)}>
          {toast}
        </p>
      )}

      {/* Controls: middle right on phones (clear of the sheet), bottom right on laptops. */}
      <div className={cn("absolute right-3 z-10 flex -translate-y-1/2 flex-col overflow-hidden rounded-2xl sm:right-4 lg:bottom-8 lg:top-auto lg:translate-y-0", sheet === "half" ? "top-[28%]" : "top-1/2", panel)}>
        <button type="button" onClick={showMyLocation} aria-label="Show my location on the map" title="My location" className="grid size-11 place-items-center hover:bg-white/10">
          {locating ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <LocateFixed className="size-4 text-brand-gold" aria-hidden="true" />}
        </button>
        <button type="button" onClick={() => mapRef.current?.zoomIn()} aria-label="Zoom in" className="grid size-11 place-items-center border-t border-white/10 hover:bg-white/10">
          <Plus className="size-4" aria-hidden="true" />
        </button>
        <button type="button" onClick={() => mapRef.current?.zoomOut()} aria-label="Zoom out" className="grid size-11 place-items-center border-t border-white/10 hover:bg-white/10">
          <Minus className="size-4" aria-hidden="true" />
        </button>
        <button type="button" onClick={resetView} aria-label="Show all of Abuja" title="Show all of Abuja" className="grid size-11 place-items-center border-t border-white/10 hover:bg-white/10">
          <Maximize2 className="size-4" aria-hidden="true" />
        </button>
      </div>

      <MapSheet state={sheet} onState={setSheet} header={sheetHeader} label="Map details and list" reopenLabel={home ? "Show home" : layer === "fct" ? "About Abuja" : `Show ${layerLabel}`}>
        <div className="space-y-5 text-sm">
          {home && (
            <div className="space-y-3">
              {home.photo && (
                <span className="relative block aspect-[16/10] overflow-hidden rounded-2xl bg-white/10">
                  <Image src={home.photo} alt="" fill sizes="(min-width: 1024px) 22rem, 100vw" className="object-cover" />
                </span>
              )}
              <p className="text-white/70">
                {home.listingType === "rent" ? "For rent" : "For sale"} · Approximate location: the pin is within a few hundred metres, never the exact building.
              </p>
              <div className="flex gap-3">
                <Link href={`/properties/${home.slug}`} className="inline-flex flex-1 items-center justify-center rounded-full bg-brand-gold px-4 py-2.5 font-bold text-black hover:brightness-110">
                  View this home
                </Link>
                <button type="button" onClick={() => setHomeSlug(undefined)} className="rounded-full bg-white/10 px-4 py-2.5 font-semibold hover:bg-white/15">
                  Back to list
                </button>
              </div>
            </div>
          )}

          {current && !home && !placeLayer && layer !== "saved" && <AreaDetails area={current} />}
          {layer === "fct" && !current && <AboutAbuja />}

          {layer === "all" && !home && (
            <div className="space-y-2">
              <div role="group" aria-label="Homes on the map" className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
                {HOME_FILTERS.map((f) => (
                  <button key={f.value} type="button" aria-pressed={homeFilter === f.value} onClick={() => setHomeFilter(f.value)} className={chip(homeFilter === f.value)}>
                    {f.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-white/60" aria-live="polite">
                {!detail
                  ? "Zoom in on an area to see homes as pins. Red pins are hot deals."
                  : pins.failed
                    ? "We couldn't load homes for this part of the map. Move the map to try again."
                    : pins.loading
                      ? "Finding homes here…"
                      : filteredInView.length === 0
                        ? "No homes with a map pin in this part of the map yet."
                        : `${plural(filteredInView.length, "home")} in view${pins.capped ? " (the newest; zoom in for more)" : ""}. Red pins are hot deals.`}
              </p>
            </div>
          )}

          {layer === "saved" && saved === null && (
            <div className="flex items-center gap-3 rounded-2xl bg-white/5 p-3">
              <Heart className="size-5 shrink-0 text-brand-gold" aria-hidden="true" />
              <span className="flex-1">Sign in to see your wishlist on the map.</span>
              <Link href="/sign-in?next=%2Fareas" className="shrink-0 font-semibold text-brand-gold hover:underline">
                Sign in
              </Link>
            </div>
          )}
          {layer === "saved" && saved !== null && (
            <p className="text-white/70">
              {savedHomes.length === 0
                ? "None of the homes in your wishlist has a map point yet. "
                : saved.slugs.length > savedHomes.length
                  ? `${plural(saved.slugs.length - savedHomes.length, "saved home")} ${saved.slugs.length - savedHomes.length === 1 ? "has" : "have"} no map point yet. `
                  : "Pins show roughly where each home is, never the exact building. "}
              <Link href="/dashboard#favourites" className="font-semibold text-brand-gold underline">
                Open your wishlist
              </Link>
            </p>
          )}

          {layer === "cadastral" && (
            <ul className="flex flex-wrap gap-2 text-xs" aria-label="Master-plan phases">
              {(Object.keys(PHASE_COLOURS) as MapPhase[]).map((p) => (
                <li key={p} className="flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1">
                  <span className="size-3 rounded-full" style={{ background: PHASE_COLOURS[p] }} aria-hidden="true" />
                  {p}
                </li>
              ))}
              <li className="w-full text-white/60">
                Phases follow the Abuja Master Plan. Tap &ldquo;The FCT&rdquo; to read how Abuja is planned.
              </li>
            </ul>
          )}
          {layer === "rating" && !current && (
            <p className="text-xs text-white/60">The longer the yellow line, the better the rating. Rated by the OCHWORLD team.</p>
          )}
          {layer === "landmarks" && (
            <p className="text-xs text-white/60">
              Landmarks are shown beside their district, not at their exact spot.
            </p>
          )}
          {placeLayer && (
            <p className="text-xs text-white/60">
              {placeNoun} come from OpenStreetMap, which volunteers keep up to date, so some may be missing or out of date. Zoom in to see names; the list
              shows what&apos;s in view.
            </p>
          )}

          {/* The list (also the accessible list of what's on the map). */}
          {!home && cards.length > 0 && (
            <ul className="space-y-2" aria-label={`${layerLabel} list`}>
              {cards.map((c) => (
                <li key={c.key}>
                  <button
                    type="button"
                    onClick={() => {
                      c.onClick();
                      setSheet(placeLayer || layer === "saved" ? "peek" : "half");
                    }}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-2xl border bg-white/5 p-2.5 text-left transition-colors hover:bg-white/10",
                      c.active ? "border-brand-gold" : "border-white/10"
                    )}
                  >
                    <span className="relative size-11 shrink-0 overflow-hidden rounded-full bg-white/10">
                      {c.photo ? (
                        <Image src={c.photo} alt="" fill sizes="44px" className="object-cover" />
                      ) : c.icon ? (
                        <c.icon className="absolute inset-0 m-auto size-5" style={{ color: c.colour }} aria-hidden="true" />
                      ) : (
                        <MapPin className="absolute inset-0 m-auto size-5 text-brand-gold" aria-hidden="true" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{c.title}</span>
                      {c.score ? <RatingLine score={c.score} className="mt-2" /> : <span className="block truncate text-xs text-white/60">{c.detail}</span>}
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-white/40" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="space-y-2 border-t border-white/10 pt-4 text-xs text-white/55">
            <p>
              Areas sit at their approximate centre; bubbles grow with the homes listed and ratings are the OCHWORLD team&apos;s. Home pins show
              roughly where a home is, never the exact building. &ldquo;My location&rdquo; only moves the map on your screen: we never receive or keep it.
            </p>
          </div>
        </div>
      </MapSheet>
    </div>
  );
}
