"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Baby,
  BadgeCheck,
  Banknote,
  BedDouble,
  ChevronRight,
  Coffee,
  CreditCard,
  Croissant,
  Dumbbell,
  Flame,
  Fuel,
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
import { RatingLine, RatingNumber } from "@/frontend/components/explore/rating-line";
import { MapSheet, type SheetState } from "@/frontend/components/explore/map-sheet";
import { startGoogleMap } from "@/frontend/components/explore/google-engine";
import { MapViewPanel } from "@/frontend/components/explore/map-views";
import { hideClashes, type FoundPlace, type MapEngine, type MapView, type PlaceDetails, type PlaceGroup } from "@/frontend/components/explore/map-engine";
import { NearbyPanel, PlacePanel } from "@/frontend/components/explore/place-panels";
import { startStreetMap } from "@/frontend/components/explore/street-engine";
import { RATING_INTRO, RATING_SOURCE } from "@/shared/explore/constants";
import { distanceKm } from "@/algorithms/location";
import { bubbleRadius, boxAround, clusterHomes, formatDistance, landmarkOffset, type MapArea, type MapHome, type Box, type MapLandmark, type MapPhase } from "@/shared/explore/map";
import { propertiesHref } from "@/shared/properties/filters";
import { cn } from "@/shared/utils";

/**
 * SnapMap on a real street map: Google Maps when `googleKey` is given (owner,
 * 28 Dec 2026; google-engine.ts), else MapLibre GL JS drawing OpenFreeMap's free
 * dark style (16 Dec 2026; street-engine.ts), with our area bubbles and layers on top, and everything else in a sheet over
 * the map (map-first, owner 18 Dec 2026). "My location" asks the browser only when tapped and only moves the
 * map: the position is never sent or stored. Listing
 * pins (migration 29) sit at the approximate point the database made, 150-350 m
 * from the agency's pin, never the exact spot. If the map can't start
 * (no WebGL, host unreachable, key refused) `onFail` swaps in the next one.
 */

/** Abuja and its satellite towns, with room around them (west, south, east, north). */
const MAX_BOUNDS: Box = [6.75, 8.5, 7.9, 9.55];
/** The whole Federal Capital Territory, for "Show all of Abuja" (owner, 19 Dec 2026: zoom out to see the Abuja map). */
const FCT_BOUNDS: Box = [6.75, 8.4, 7.65, 9.35];
/** How far the map may be dragged and zoomed out: Abuja and the states around it. */
const PAN_BOUNDS: Box = [5.6, 7.6, 9.0, 10.4];
/** Generous: phones on slow connections were falling back to the plain map. */
const LOAD_TIMEOUT_MS = 30000;
const MAP_LABEL = "SnapMap: street map of Abuja areas. Drag to move, pinch or use the buttons to zoom.";
/** From this zoom every area shows its photo and name, not just the busy ones. */
const DETAIL_ZOOM = 12.5;
/** Below this the photos would sit on top of each other, so every area is a dot. */
const PHOTO_ZOOM = 10;
/** Phones open closer in, on the middle of the busy areas: fitting them all leaves the bubbles on top of each other. */
const PHONE_START_ZOOM = 11.3;
const isPhone = () => window.innerWidth < 640;
/** Room around a fitted view; on laptops the side panel covers the left, so keep areas clear of it. */
const fitPadding = (base: number) =>
  window.innerWidth >= 1024 ? { top: 125, bottom: base, left: 440, right: base + 30 } : { top: base + 50, bottom: base, left: base, right: base };

/** The same, with the half-open panel covering the bottom of the screen on phones (Google's map shrinks above it instead: `resizes`). */
const aboveSheet = (base: number, resizes: boolean) =>
  window.innerWidth >= 1024 || resizes ? fitPadding(base) : { top: 120, bottom: Math.round(window.innerHeight * 0.5), left: 30, right: 60 };
/** Shifts an area's centre up on phones, clear of the half-open panel. */
const sheetOffset = (resizes: boolean): [number, number] => (window.innerWidth >= 1024 ? [200, 0] : resizes ? [0, 0] : [0, -Math.round(window.innerHeight * 0.2)]);

/** The owner's tabs (16 Dec 2026); places have their own row of switches since 28 Dec 2026. */
type Layer = "fct" | "all" | "rating" | "landmarks" | "cadastral" | "saved";

const LAYERS: { value: Layer; label: string; icon: typeof Coffee }[] = [
  { value: "fct", label: "The FCT", icon: MapIcon },
  { value: "saved", label: "Wishlist", icon: Heart }, // second (owner, 29 Dec 2026)
  { value: "all", label: "All Zones", icon: LayoutGrid },
  { value: "rating", label: "District Rating", icon: Star },
  { value: "landmarks", label: "Landmarks", icon: Landmark },
  { value: "cadastral", label: "Cadastrals", icon: Layers },
];

/**
 * On the backup map, places come from the street map's own data (OpenStreetMap, in OpenFreeMap's
 * "poi" tiles from zoom 11): no extra service, key or cost. Volunteers keep
 * it up to date, so the page says it may be incomplete.
 */
export type PlaceKind = "restaurants" | "cafes" | "shops" | "health" | "schools" | "banks" | "gyms" | "parks" | "hotels" | "fuel";
/** `classes` are OpenMapTiles poi classes, `googleTypes` Google's place types; `nouns` names a single place by its class (else `noun`). */
const PLACES: Record<PlaceKind, Omit<PlaceGroup, "id" | "icon"> & { label: string; noun: string; plural: string; icon: typeof Coffee; nouns?: Record<string, string> }> = {
  parks: { label: "Parks", classes: ["park"], googleTypes: ["park"], colour: "#5fb36a", noun: "Park", plural: "Parks", icon: Trees },
  restaurants: { label: "Restaurants", classes: ["restaurant", "fast_food"], googleTypes: ["restaurant", "fast_food_restaurant"], colour: "#e8833a", noun: "Restaurant", plural: "Restaurants", icon: UtensilsCrossed },
  cafes: { label: "Cafés", classes: ["cafe"], googleTypes: ["cafe", "coffee_shop"], colour: "#c9a46a", noun: "Café", plural: "Cafés", icon: Coffee },
  health: {
    label: "Hospitals",
    classes: ["hospital", "pharmacy", "doctors", "dentist", "clinic"],
    googleTypes: ["hospital", "pharmacy", "doctor", "dentist", "dental_clinic"],
    colour: "#e5484d",
    noun: "Hospital",
    plural: "Hospitals, clinics and pharmacies",
    icon: Hospital,
    nouns: { pharmacy: "Pharmacy", doctors: "Clinic", clinic: "Clinic", dentist: "Dentist" },
  },
  schools: { label: "Schools", classes: ["school", "college", "kindergarten"], googleTypes: ["school", "primary_school", "secondary_school", "preschool", "university"], colour: "#5b8def", noun: "School", plural: "Schools", icon: GraduationCap, nouns: { college: "College or university", kindergarten: "Nursery school" } },
  shops: {
    label: "Shops",
    classes: ["shop", "grocery", "clothing_store", "department_store", "mall", "bakery", "hardware", "furniture", "mobile_phone", "electronics", "marketplace", "alcohol_shop", "beauty"],
    googleTypes: ["supermarket", "grocery_store", "shopping_mall", "market", "convenience_store", "department_store", "clothing_store", "electronics_store", "bakery"],
    colour: "#b57edc",
    noun: "Shop",
    plural: "Shops and markets",
    icon: ShoppingBag,
    nouns: { grocery: "Supermarket", mall: "Shopping mall", department_store: "Shopping mall", marketplace: "Market" },
  },
  banks: { label: "Banks", classes: ["bank", "atm"], googleTypes: ["bank", "atm"], colour: "#3fb8a5", noun: "Bank", plural: "Banks", icon: Landmark, nouns: { atm: "ATM" } },
  hotels: { label: "Hotels", classes: ["lodging"], googleTypes: ["hotel", "lodging", "guest_house"], colour: "#d4a437", noun: "Hotel", plural: "Hotels", icon: BedDouble },
  // Owner's brief, 28 Dec 2026.
  gyms: { label: "Gyms", classes: ["sports_centre"], googleTypes: ["gym", "fitness_center"], colour: "#f06fa8", noun: "Gym", plural: "Gyms", icon: Dumbbell },
  fuel: { label: "Fuel", classes: ["fuel"], googleTypes: ["gas_station"], colour: "#9fb4c7", noun: "Petrol station", plural: "Petrol stations", icon: Fuel },
};
/** The order of the switches. */
const KINDS: PlaceKind[] = ["restaurants", "cafes", "shops", "health", "schools", "banks", "gyms", "parks", "hotels", "fuel"];
/** More at once would clutter the map, and each one is its own (paid) search. */
const MAX_KINDS = 3;
const KIND_OPTIONS = KINDS.map((value) => ({ value, label: PLACES[value].label, icon: PLACES[value].icon, colour: PLACES[value].colour }));
/** What to call one place, from its tile class. */
const NOUN_BY_CLASS = new Map<string, string>(
  Object.values(PLACES).flatMap((p) => p.classes.map((c) => [c, p.nouns?.[c] ?? p.noun] as [string, string]))
);
/** Places open at this zoom: the tiles carry every place from 14, and closer in shows too few. */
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
const iconFor = (kind: string, group: PlaceKind) => ICON_BY_CLASS[kind] ?? PLACES[group].icon;
export type Place = { key: string; name: string; noun: string; kind: string; group: PlaceKind; at: [number, number]; id?: string; address?: string };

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
function boundsOf(list: MapArea[]): Box | null {
  if (list.length === 0) return null;
  const lngs = list.map((a) => a.centre[1]);
  const lats = list.map((a) => a.centre[0]);
  const pad = 0.015;
  return [Math.min(...lngs) - pad, Math.min(...lats) - pad, Math.max(...lngs) + pad, Math.max(...lats) + pad];
}

const centreOf = (b: Box): [number, number] => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** A place from the map, with a word for what it is. */
function toPlace(found: FoundPlace): Place {
  const group = (found.group in PLACES ? found.group : "shops") as PlaceKind;
  const label = NOUN_BY_CLASS.get(found.kind) ?? PLACES[group].noun;
  const name = found.name || `Unnamed ${label.toLowerCase()}`;
  const [lng, lat] = found.at;
  return { key: found.id ?? `${name}@${lng.toFixed(5)},${lat.toFixed(5)}`, name, noun: label, kind: found.kind, group, at: [lat, lng], id: found.id, address: found.address };
}

/** How many places the list shows from the street map's tiles; Google sends at most 20. */
const STREET_LIST_MAX = 12;

/** `saved`: the visitor's saved homes (all slugs, pins for those with a point), or null when signed out. */
type Props = { areas: MapArea[]; landmarks: MapLandmark[]; saved: { slugs: string[]; homes: MapHome[] } | null; initialArea?: string; initialTab?: "fct" | "landmarks"; googleKey?: string; onFail: () => void };

/** From here homes stand apart, so they are no longer grouped. */
const NO_CLUSTER_ZOOM = 16;
const halfStep = (zoom: number) => Math.floor(zoom * 2) / 2;
/** Home pins show from this zoom; they load for the part of the map in view. */
const PIN_ZOOM = DETAIL_ZOOM;
type HomeFilter = "all" | "rent" | "sale";
/** Rent before Buy (owner, 16 Dec 2026). */
const HOME_FILTERS: { value: HomeFilter; label: string }[] = [
  { value: "all", label: "All homes" },
  { value: "rent", label: "Rent" },
  { value: "sale", label: "Buy" },
];

/** A home's price on the map (owner, 28 Dec 2026): gold, red for hot deals, white when chosen. A dot when there's no room for it. */
function priceTag(home: MapHome, isSel: boolean) {
  const colour = isSel ? "bg-white text-black" : home.isDeal ? "bg-[#c93a28] text-white" : "bg-brand-gold text-black";
  const button = el("button", cn("flex min-h-9 min-w-6 origin-bottom flex-col items-center justify-end transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white", isSel && "scale-110"));
  button.type = "button";
  button.setAttribute("aria-pressed", String(isSel));
  button.setAttribute("aria-label", `${home.title}, ${home.price}. Approximate location.`);
  const tag = el("span", cn("relative z-[1] whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-extrabold leading-4 shadow-lg shadow-black/50", colour), home.tag);
  const tip = el("span", cn("-mt-1.5 block size-2.5 rotate-45", colour));
  const dot = el("span", cn("block size-4 rounded-full border-2 border-[#111] shadow", colour));
  button.append(tag, tip, dot);
  const shrink = (small: boolean) => {
    // Inline, because our classes set `display` and would win over `hidden`.
    tag.style.display = tip.style.display = small ? "none" : "";
    dot.style.display = small ? "" : "none";
  };
  shrink(false);
  return { button, tag, shrink };
}

export function StreetSnapMap({ areas, landmarks, saved, initialArea, initialTab, googleKey, onFail }: Props) {
  const [layer, setLayer] = useState<Layer>(initialTab ?? "all");
  const [selected, setSelected] = useState<string | undefined>(initialArea); // none until the visitor picks one (owner, 26 Dec 2026)
  const [ready, setReady] = useState(false);
  const [zoomStep, setZoomStep] = useState(11); // half steps, so markers aren't redrawn for every small zoom
  const detail = zoomStep >= DETAIL_ZOOM;
  const wide = zoomStep < PHOTO_ZOOM;
  const [home, setHome] = useState<MapHome>(); // kept whole: it stays chosen when the map moves away from it
  const homeSlug = home?.slug;
  /** Kinds of place switched on, and the home they are measured from (none: what's in view). */
  const [kinds, setKinds] = useState<PlaceKind[]>([]);
  const [near, setNear] = useState<MapHome>();
  const [chosenKm, setKm] = useState(3);
  // The backup map only holds places for the streets on screen, so it can't answer for 3 or 5 km.
  const distances = googleKey !== undefined ? [1, 3, 5] : [1];
  const km = googleKey !== undefined ? chosenKm : 1;
  const [place, setPlace] = useState<Place>();
  const [places, setPlaces] = useState<Place[]>([]);
  const [sheet, setSheet] = useState<SheetState>(initialArea || initialTab ? "half" : "closed"); // slides up on a tap
  const [inView, setInView] = useState<MapHome[]>([]);
  const [pins, setPins] = useState<{ loading: boolean; capped: boolean; failed: boolean }>({ loading: false, capped: false, failed: false });
  const [homeFilter, setHomeFilter] = useState<HomeFilter>("all");
  const [locating, setLocating] = useState(false);
  const [toast, setToast] = useState<string>();
  const [stale, setStale] = useState(false);
  const [placesState, setPlacesState] = useState<"loading" | "ready" | "failed">("ready");
  const [cover, setCover] = useState(0);
  const [view, setView] = useState<MapView>("gold");
  const [viewsOpen, setViewsOpen] = useState(false);
  const iconBank = useRef<HTMLDivElement>(null);
  const google = googleKey !== undefined;
  const youMarker = useRef<(() => void) | null>(null);
  const pinRequest = useRef(0);
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapEngine | null>(null);
  const markers = useRef<(() => void)[]>([]);
  const failRef = useRef(onFail);
  failRef.current = onFail;

  const bySlug = useMemo(() => new Map(areas.map((a) => [a.slug, a])), [areas]);
  const startBounds = useMemo(() => boundsOf(areas.filter((a) => a.listingCount > 0)) ?? boundsOf(areas), [areas]);
  const fctBounds = useMemo(() => boundsOf(areas), [areas]);
  const visible = areas;
  const savedHomes = useMemo(() => saved?.homes ?? [], [saved]);
  const current = selected ? bySlug.get(selected) : undefined;
  const filteredInView = useMemo(() => (homeFilter === "all" ? inView : inView.filter((h) => h.listingType === homeFilter)), [inView, homeFilter]);
  const shownHomes = useMemo(() => (layer === "all" ? filteredInView : layer === "saved" ? savedHomes : []), [filteredInView, layer, savedHomes]);
  const placesOn = kinds.length > 0;

  // For the map's callbacks.
  const nearRef = useRef<MapHome | undefined>(undefined);
  nearRef.current = near;

  // Start the map once. The library loads only on this page, in the browser.
  useEffect(() => {
    const stop = new AbortController();
    const fail = (why: unknown) => {
      if (stop.signal.aborted) return;
      console.warn(`SnapMap: ${google ? "Google" : "street"} map unavailable, using the backup.`, why);
      stop.abort();
      failRef.current();
    };
    const timer = window.setTimeout(() => fail("timed out"), LOAD_TIMEOUT_MS);
    const area = initialArea ? bySlug.get(initialArea) : undefined;
    const options = {
      container: container.current!,
      start: area
        ? { centre: lngLat(area), zoom: 13 }
        : startBounds && isPhone()
          ? { centre: centreOf(startBounds), zoom: PHONE_START_ZOOM }
          : { box: startBounds ?? FCT_BOUNDS, padding: fitPadding(70), maxZoom: 13 },
      panBox: PAN_BOUNDS,
      minZoom: 7,
      maxZoom: 17.5,
      label: MAP_LABEL,
      signal: stop.signal,
      events: {
        onFail: fail,
        onZoom: (zoom: number) => setZoomStep(halfStep(zoom)),
        // A tap on empty map puts the panel away. A home whose surroundings are shown stays chosen.
        onTap: (onPlace: boolean) => {
          if (onPlace) return;
          setPlace(undefined);
          setSelected(undefined);
          setSheet("closed");
          if (!nearRef.current) setHome(undefined);
        },
        onPlace: (found: FoundPlace) => showPlace(toPlace(found)),
        onPlaces: (found: FoundPlace[], state: "loading" | "ready" | "failed") => {
          let list = found.map(toPlace);
          if (!google) {
            const seen = new Set<string>();
            list = list.filter((p) => !seen.has(p.name) && seen.add(p.name)).slice(0, STREET_LIST_MAX);
          }
          setPlaces(list);
          setPlacesState(state);
          setStale(false);
        },
        onPlacesStale: () => setStale(true),
      },
    };
    (googleKey !== undefined ? startGoogleMap(googleKey, options) : startStreetMap(options))
      .then((engine) => {
        if (stop.signal.aborted) return;
        window.clearTimeout(timer);
        mapRef.current = engine;
        setZoomStep(halfStep(engine.zoom()));
        setReady(true);
      })
      .catch(fail);

    return () => {
      window.clearTimeout(timer);
      markers.current.forEach((remove) => remove());
      markers.current = [];
      mapRef.current = null;
      stop.abort();
    };
    // Once: later changes go through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Halos and markers follow the layer, the selection and the zoom level.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;

    const maxCount = Math.max(0, ...areas.map((a) => a.listingCount));
    map.setHalos(
      // No halos with places on, or on the saved tab: the places and pins matter there.
      (placesOn || layer === "saved" ? [] : visible).map((a) => ({
        at: lngLat(a),
        r: layer === "rating" ? 34 : bubbleRadius(a.listingCount, maxCount),
        colour:
          layer === "cadastral"
            ? PHASE_COLOURS[a.phase ?? "Satellite town"]
            : layer === "rating"
              ? ratingColour(a.score)
              : a.listingCount > 0
                ? GOLD_HALO
                : QUIET_HALO,
      }))
    );

    markers.current.forEach((remove) => remove());
    markers.current = [];
    const names: { node: HTMLElement; rank: number }[] = [];
    const tags: ReturnType<typeof priceTag>[] = []; // most important first

    for (const a of visible) {
      const isSel = a.slug === selected;
      // Areas without homes are small dots until zoomed in, named on The FCT and District Rating; with places on, and on the saved tab, only the chosen area stands out.
      const named = layer === "fct" || layer === "rating" || (wide && layer === "all");
      const prominent = placesOn || layer === "saved" ? isSel : (a.listingCount > 0 && !wide) || isSel || detail;
      const button = el("button", "group relative block focus-visible:outline-none");
      button.type = "button";
      button.setAttribute("aria-pressed", String(isSel));
      button.setAttribute("aria-label", `${a.name}: ${plural(a.listingCount, "listing")}${a.score !== null ? `, rated ${a.score.toFixed(1)} out of 5` : ""}`);
      if (prominent) {
        const ring = el(
          "span",
          cn(
            "relative grid size-12 place-items-center rounded-full border-2 border-brand-gold bg-black p-0.5 shadow-lg shadow-black/60 transition-transform group-hover:scale-110 group-focus-visible:ring-2 group-focus-visible:ring-white",
            isSel && "scale-110 ring-4 ring-brand-gold/40"
          )
        );
        if (a.photo) {
          const img = el("img", "size-full rounded-full object-cover");
          img.src = `/_next/image?url=${encodeURIComponent(a.photo)}&w=96&q=70`;
          img.alt = "";
          img.loading = "lazy";
          ring.append(img);
        } else {
          ring.append(el("span", "size-2.5 rounded-full bg-brand-gold"));
        }
        // How many homes, on the bubble's shoulder.
        if (a.listingCount > 0) {
          ring.append(el("span", "absolute -right-2 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-black bg-brand-gold px-1 text-[0.7rem] font-extrabold leading-none text-black", String(a.listingCount)));
        }
        button.append(ring);
      } else {
        button.title = a.name;
        button.append(el("span", cn("block size-3 rounded-full border-2 border-brand-gold/80 shadow", a.listingCount > 0 ? "bg-brand-gold" : "bg-black", "group-hover:scale-125 group-focus-visible:ring-2 group-focus-visible:ring-brand-gold")));
      }
      if (prominent || named) {
        const extra =
          layer === "rating"
            ? ""
            : a.score !== null ? ` · ${a.score.toFixed(1)} ★` : "";
        const label = el(
          "span",
          cn(
            "pointer-events-none absolute left-1/2 top-full mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold shadow-lg",
            isSel ? "bg-brand-gold text-black" : "bg-black/90 text-white ring-1 ring-brand-gold/50"
          ),
          a.name + extra
        );
        names.push({ node: label, rank: isSel ? Infinity : a.listingCount });
        if (layer === "rating" && a.score !== null) {
          const line = el("span", "mb-0.5 mt-0.5 block h-1 overflow-hidden rounded-full bg-gray-500/50");
          const fill = el("span", cn("block h-full rounded-full", isSel ? "bg-black" : "bg-brand-gold"));
          fill.style.width = `${(a.score / 5) * 100}%`;
          line.append(fill);
          label.append(line);
        }
        button.append(label);
      }
      button.addEventListener("click", (e) => {
        e.stopPropagation();
        focusArea(a.slug);
      });
      markers.current.push(map.addMarker(button, lngLat(a), { anchor: "center", z: isSel ? 3 : prominent ? 2 : undefined }));
    }

    // Listings, once zoomed in far enough for the areas to spread out (saved homes at any zoom). Above the areas.
    const listed = detail || layer === "saved" ? shownHomes : [];
    // The chosen home always shows on its own; a crowd of others becomes one number.
    const others = listed.filter((h) => h.slug !== homeSlug);
    const { clusters, singles } = zoomStep >= NO_CLUSTER_ZOOM ? { clusters: [], singles: others } : clusterHomes(others, zoomStep + 1);
    for (const c of clusters) {
      const button = el(
        "button",
        "grid size-12 place-items-center rounded-full border-2 border-black bg-brand-gold text-base font-extrabold text-black shadow-lg shadow-black/60 ring-4 ring-brand-gold/30 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-white",
        String(c.items.length)
      );
      button.type = "button";
      button.setAttribute("aria-label", `${c.items.length} homes here. Zoom in to see them.`);
      button.addEventListener("click", (e) => {
        e.stopPropagation();
        map.fly({ centre: c.centre, zoom: Math.min(NO_CLUSTER_ZOOM, map.zoom() + 2) });
      });
      markers.current.push(map.addMarker(button, c.centre, { anchor: "center", z: 5 }));
    }
    // The newest and hot deals keep their price when homes crowd together, so they go on last, on top.
    const rank = (h: MapHome) => (h.slug === homeSlug ? 2 : h.isDeal ? 1 : 0);
    const drawn = [...singles].reverse().sort((x, y) => rank(x) - rank(y));
    if (home) drawn.push(home);
    for (const h of drawn) {
      const isSel = h.slug === homeSlug;
      // The map moves the marker with a transform on the outer element, so the pin scales inside it.
      const holder = el("span", "block");
      const made = priceTag(h, isSel);
      tags.unshift(made);
      made.button.addEventListener("click", (e) => {
        e.stopPropagation();
        chooseHome(h);
      });
      holder.append(made.button);
      markers.current.push(map.addMarker(holder, [h.point[1], h.point[0]], { anchor: "bottom", z: isSel ? 6 : 5 }));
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
          markers.current.push(map.addMarker(chip, lngLat(area), { anchor: "center", offset: landmarkOffset(i, list.length, 70), z: 4 }));
        });
      }
    }

    // Names and prices that would cover each other make way until there is room.
    const tidy = () => {
      hideClashes([...names].sort((x, y) => y.rank - x.rank).map((n) => n.node), (node, clash) => (node.style.visibility = clash ? "hidden" : ""));
      const byTag = new Map(tags.map((t) => [t.tag, t]));
      tags.forEach((t) => t.shrink(false));
      hideClashes(tags.map((t) => t.tag), (tag, clash) => byTag.get(tag)!.shrink(clash));
    };
    tidy();
    return map.onMoveEnd(tidy);
    // focusArea and chooseHome only read the map ref and `near`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, layer, selected, zoomStep, visible, areas, landmarks, bySlug, shownHomes, homeSlug, placesOn, near]);

  // Home pins for what's on screen, once zoomed in: loaded as the map settles, never cached.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || layer !== "all") return;
    let timer: number | undefined;
    const load = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        if (map.zoom() < PIN_ZOOM) return;
        const [west, south, east, north] = map.box();
        const id = ++pinRequest.current;
        setPins((p) => ({ ...p, loading: true }));
        const res = await loadMapHomes({ west, south, east, north }).catch(() => null);
        if (id !== pinRequest.current) return; // a newer view has asked since
        if (res) setInView(res.homes);
        setPins({ loading: false, capped: res?.capped ?? false, failed: res === null });
      }, 350);
    };
    load();
    const off = map.onMoveEnd(load);
    return () => {
      window.clearTimeout(timer);
      off();
    };
  }, [ready, layer]);

  // Places: show the chosen kinds, around the chosen home or in the view, close enough in to see them.
  const placesWereOn = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (!placesOn) {
      setPlaces([]);
      setPlacesState("ready");
      setStale(false);
    } else if (near) {
      if (google) map.fit(boxAround(near.point, km), { padding: aboveSheet(30, google), maxZoom: 15 });
      else map.fly({ centre: [near.point[1], near.point[0]], zoom: PLACE_ZOOM, offset: sheetOffset(google) });
    } else if (!placesWereOn.current) {
      // Open on the chosen area, else where the visitor is looking, else (zoomed right out) the city's busy middle.
      const area = selected ? bySlug.get(selected) : undefined;
      const zoom = map.zoom();
      if (zoom < PLACE_ZOOM || zoom > PLACE_ZOOM + 1.5) {
        const middle = zoom < WIDE_ZOOM && startBounds ? centreOf(startBounds) : map.centre();
        map.fly({ centre: area ? lngLat(area) : middle, zoom: PLACE_ZOOM });
      }
    }
    placesWereOn.current = placesOn;
    setPlace((p) => (p && kinds.includes(p.group) ? p : undefined));
    const icon = (tab: PlaceKind) => (kind: string) => {
      const bank = iconBank.current;
      const drawn = bank?.querySelector(`[data-icon="${CSS.escape(kind)}"] svg`) ?? bank?.querySelector(`[data-icon="tab-${tab}"] svg`);
      return drawn?.cloneNode(true) ?? null;
    };
    map.showPlaces(
      kinds.map((k) => ({ ...PLACES[k], id: k, icon: icon(k) })),
      near ? { at: [near.point[1], near.point[0]], km } : null
    );
    // Runs when the kinds, the home or the distance change, not on every selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, kinds, near, km]);

  // One tapped place's rating, hours and phone, only while its panel is open to read them.
  const [details, setDetails] = useState<{ key: string; found?: PlaceDetails }>();
  const reading = place && (sheet === "half" || sheet === "full") ? place : undefined;
  useEffect(() => {
    const ask = mapRef.current?.placeDetails;
    if (!reading?.id || !ask) return;
    let current = true;
    const key = reading.key;
    ask(reading.id)
      .then((found) => current && setDetails({ key, found }))
      .catch((error) => {
        console.warn("SnapMap: place details failed.", error);
        if (current) setDetails({ key });
      });
    return () => {
      current = false;
    };
  }, [reading?.id, reading?.key]);

  // The FCT zooms out to the whole territory; Saved fits the saved homes.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (layer === "fct" && fctBounds) map.fit(fctBounds, { padding: aboveSheet(50, google) });
    if (layer === "saved" && savedHomes.length > 0) {
      const lats = savedHomes.map((h) => h.point[0]);
      const lngs = savedHomes.map((h) => h.point[1]);
      const pad = 0.01;
      map.fit([Math.min(...lngs) - pad, Math.min(...lats) - pad, Math.max(...lngs) + pad, Math.max(...lats) + pad], { padding: fitPadding(70), maxZoom: 14.5 });
    }
    // Only when the tab changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, layer]);

  /** Everything measured from a home goes when that home does. */
  function leaveHome() {
    setHome(undefined);
    if (near) {
      setNear(undefined);
      setKinds([]);
      setPlace(undefined);
    }
  }

  function chooseHome(h: MapHome) {
    setPlace(undefined);
    if (near && near.slug !== h.slug) {
      setNear(undefined);
      setKinds([]);
    }
    setHome(h);
    setSheet((st) => (st === "closed" ? "peek" : st));
  }

  function showPlace(p: Place) {
    setPlace(p);
    setSheet("half");
    const map = mapRef.current;
    if (map) map.fly({ centre: [p.at[1], p.at[0]], offset: sheetOffset(google) });
  }

  /** Switches a kind of place on or off: around `from`, or (without it) wherever places are being shown now. */
  function toggleKind(kind: PlaceKind, from?: MapHome) {
    if (from && near?.slug !== from.slug) {
      setNear(from);
      setKinds([kind]);
      return;
    }
    if (kinds.includes(kind)) {
      const left = kinds.filter((k) => k !== kind);
      setKinds(left);
      if (left.length === 0) setNear(undefined);
      return;
    }
    if (kinds.length >= MAX_KINDS) return say(`Up to ${MAX_KINDS} kinds of place at a time. Switch one off first.`);
    setKinds([...kinds, kind]);
    if (layer !== "all" && layer !== "saved") setLayer("all"); // homes and places together
    if (!home) setSheet((st) => (st === "closed" ? "peek" : st));
  }

  function focusArea(slug: string) {
    setSelected(slug);
    leaveHome();
    setSheet("half");
    const area = bySlug.get(slug);
    const map = mapRef.current;
    if (area && map) map.fly({ centre: lngLat(area), zoom: Math.max(map.zoom(), 13), offset: sheetOffset(google) });
  }

  // Opened from a link to one area: move it clear of the panel.
  useEffect(() => {
    const area = initialArea ? bySlug.get(initialArea) : undefined;
    if (ready && area) mapRef.current?.fly({ centre: lngLat(area), offset: sheetOffset(google), instant: true });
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
    if (!map) return;
    if (!("geolocation" in navigator)) return say("This browser can't share a location.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const at: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        const [w, s, e, n] = MAX_BOUNDS;
        if (at[0] < w || at[0] > e || at[1] < s || at[1] > n) return say("You seem to be outside Abuja, so the map stays on the city.");
        youMarker.current?.();
        const dot = el("span", "block size-4 rounded-full border-[3px] border-white bg-sky-500 shadow-[0_0_0_6px_rgba(56,189,248,0.3)]");
        dot.setAttribute("role", "img");
        dot.setAttribute("aria-label", "You are here");
        youMarker.current = map.addMarker(dot, at, { anchor: "center", z: 7 });
        map.fly({ centre: at, zoom: Math.max(map.zoom(), 14) });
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
    map.fit(FCT_BOUNDS, { padding: fitPadding(30) });
  }

  type Card = { score?: number | null; key: string; title: string; detail: string; photo?: string; icon?: typeof Coffee; colour?: string; onClick: () => void; active: boolean };
  const cards: Card[] =
    placesOn
      ? places.map((p) => ({
          key: p.key,
          title: p.name,
          detail: near ? `${p.noun} · ${formatDistance(distanceKm(near.point, p.at))}` : p.noun,
          photo: undefined as string | undefined,
          icon: iconFor(p.kind, p.group),
          colour: PLACES[p.group].colour,
          onClick: () => showPlace(p),
          active: p.key === place?.key,
        }))
      : layer === "saved"
        ? savedHomes.map((h) => ({
            key: h.slug,
            title: h.title,
            detail: h.price,
            photo: h.photo,
            onClick: () => {
              chooseHome(h);
              mapRef.current?.fly({ centre: [h.point[1], h.point[0]], zoom: Math.max(mapRef.current.zoom(), 14.5) });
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
  const placeNoun = kinds.length === 1 ? PLACES[kinds[0]].plural : "Places";
  const PlaceIcon = place ? iconFor(place.kind, place.group) : MapPin;
  const nearHome = home && near?.slug === home.slug ? near : undefined;
  const homeFacts = home
    ? [home.type, home.bedrooms ? `${home.bedrooms} bed` : "", home.bathrooms ? `${home.bathrooms} bath` : "", home.district ?? ""].filter(Boolean).join(" · ")
    : "";

  const placesSummary =
    placesState === "loading" && places.length === 0
      ? "Looking around here…"
      : placesState === "failed" && places.length === 0
        ? "We couldn't load places just now"
        : places.length > 0
          ? `${places.length} here`
          : near
            ? google
              ? `None found within ${km} km`
              : "None found on this part of the map"
            : "None found here. Move the map to look somewhere else";

  // What the sheet's always-visible strip says: the chosen home, place or area, or the tab.
  const sheetHeader = place ? (
    <div className="flex items-center gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10" style={{ color: PLACES[place.group].colour }}>
        <PlaceIcon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block font-semibold leading-snug">{place.name}</span>
        <span className="block text-xs text-white/60">
          {place.noun}
          {near && ` · ${formatDistance(distanceKm(near.point, place.at))} from the home, in a straight line`}
        </span>
      </span>
    </div>
  ) : home ? (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-white/10">
          {home.photo ? <Image src={home.photo} alt="" fill sizes="64px" className="object-cover" /> : <MapPin className="absolute inset-0 m-auto size-5 text-brand-gold" aria-hidden="true" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{home.title}</span>
          <span className="block font-bold text-brand-gold">{home.price}</span>
          <span className="block truncate text-xs text-white/60">{homeFacts}</span>
        </span>
      </div>
      <div className="flex gap-2 text-sm">
        <Link href={`/properties/${home.slug}`} className="inline-flex min-h-10 flex-1 items-center justify-center rounded-full bg-brand-gold px-3 font-bold text-black hover:brightness-110">
          View property
        </Link>
        <Link href={`/properties/${home.slug}/inspect`} className="inline-flex min-h-10 flex-1 items-center justify-center rounded-full bg-white/10 px-3 font-semibold hover:bg-white/15">
          Book inspection
        </Link>
      </div>
    </div>
  ) : current && !placesOn && layer !== "saved" ? (
    <div className="min-w-0">
      <p className="flex items-center gap-2 font-semibold">
        <span className="size-2 shrink-0 rounded-full bg-brand-gold" aria-hidden="true" />
        <span className="truncate">{current.name}</span>
        {current.score !== null &&
          (layer === "rating" ? <RatingNumber score={current.score} className="text-brand-gold" /> : <span className="shrink-0 text-brand-gold">{current.score.toFixed(1)} ★</span>)}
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
      <p className={layer === "rating" ? "text-xs font-semibold text-brand-gold" : "font-semibold"}>{placesOn ? `${placeNoun} in view` : layer === "saved" ? "Your wishlist" : layer === "fct" ? "About Abuja" : layerLabel}</p>
      <p className={layer === "rating" ? "text-sm font-semibold leading-snug" : "text-sm text-white/70"}>
        {placesOn
          ? placesSummary
          : layer === "saved"
            ? saved === null
              ? "Sign in to see them on the map"
              : plural(saved.slugs.length, "saved home")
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
        "relative h-dvh overflow-clip bg-[#14120f] text-white [&_.maplibregl-ctrl-attrib]:!bg-black/70 [&_.maplibregl-ctrl-attrib]:text-[0.65rem] [&_.maplibregl-ctrl-attrib]:text-white/70 [&_.maplibregl-ctrl-attrib_a]:!text-white/80 [&_.maplibregl-ctrl-bottom-right]:lg:mr-14",
        // The map credit stays above the panel, however far it is open.
        sheet === "half" ? "max-lg:[&_.maplibregl-ctrl-bottom-right]:bottom-[49%]" : "max-lg:[&_.maplibregl-ctrl-bottom-right]:bottom-[calc(8.5rem+env(safe-area-inset-bottom))]"
      )}
    >
      {/* Full size, not absolute: MapLibre's stylesheet makes its container position: relative. */}
      <div
        ref={container}
        className="w-full"
        // Google's logo and credits sit at the bottom of its map and must stay visible, so its map ends where the phone panel starts.
        style={{ height: google && cover > 0 ? `calc(100% - ${cover}px)` : "100%" }}
        role="region"
        aria-label={MAP_LABEL}
      />
      {google && placesOn && !near && (stale || placesState === "failed") && (
        <button
          type="button"
          onClick={() => {
            setPlace(undefined);
            mapRef.current?.searchHere?.();
          }}
          className="absolute left-1/2 top-[calc(6.25rem+env(safe-area-inset-top))] z-20 -translate-x-1/2 rounded-full bg-brand-gold px-4 py-2 text-sm font-bold text-black shadow-lg shadow-black/40 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          Search this area
        </button>
      )}
      {/* Icons the map's own markers copy: one per tab, and one per kind that differs. */}
      <div ref={iconBank} hidden>
        {Object.entries(PLACES).map(([tab, { icon: Icon }]) => (
          <span key={tab} data-icon={`tab-${tab}`}>
            <Icon aria-hidden="true" />
          </span>
        ))}
        {Object.entries(ICON_BY_CLASS).map(([kind, Icon]) => (
          <span key={kind} data-icon={kind}>
            <Icon aria-hidden="true" />
          </span>
        ))}
      </div>
      {!ready && (
        <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-white/60" aria-live="polite">
          Loading the map…
        </p>
      )}

      {/* Tabs, beside the page's back button: separate floating pills with icons (owner, 26 Dec 2026). */}
      <div className="absolute left-[4.25rem] right-0 top-[calc(1rem+env(safe-area-inset-top))] z-20 overflow-x-auto pr-3 [scrollbar-width:none] sm:left-[4.75rem] sm:pr-4 [&::-webkit-scrollbar]:hidden">
        <div role="group" aria-label="Map tabs" className="inline-flex gap-1.5">
          {LAYERS.map((l) => (
            <button
              key={l.value}
              type="button"
              aria-pressed={layer === l.value}
              onClick={(e) => {
                setLayer(l.value);
                // Each tab starts fresh.
                setHome(undefined);
                setNear(undefined);
                setKinds([]);
                setPlace(undefined);
                setSelected(undefined);
                // Each tab's panel slides up from the bottom; About Abuja and District Rating open further to be read (owner, 26 and 28 Dec 2026).
                setSheet(l.value === "fct" || l.value === "rating" ? "half" : "peek");
                // Bring a half-hidden pill fully into the row.
                e.currentTarget.scrollIntoView({ block: "nearest", inline: "center" });
              }}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-semibold shadow-lg shadow-black/40 backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white",
                layer === l.value ? "border-brand-gold bg-brand-gold text-black" : "border-white/10 bg-black/80 text-white hover:bg-black"
              )}
            >
              <l.icon className={cn("size-3.5 shrink-0", layer !== l.value && "text-white/60")} aria-hidden="true" />
              {l.label}
            </button>
          ))}
        </div>
      </div>

      {/* What's around: switches, up to three at once (owner's brief, 28 Dec 2026). */}
      <div className="absolute inset-x-0 top-[calc(3.75rem+env(safe-area-inset-top))] z-10 overflow-x-auto px-3 [scrollbar-width:none] sm:px-4 [&::-webkit-scrollbar]:hidden">
        <div role="group" aria-label="Places on the map" className="inline-flex gap-1.5">
          {KIND_OPTIONS.map((k) => {
            const on = kinds.includes(k.value);
            return (
              <button
                key={k.value}
                type="button"
                aria-pressed={on}
                onClick={() => toggleKind(k.value)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-xs font-semibold shadow-md shadow-black/40 backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white",
                  on ? "border-white bg-white text-black" : "border-white/10 bg-black/70 text-white/85 hover:bg-black"
                )}
              >
                <span className="grid size-5 place-items-center rounded-full text-[#111]" style={{ background: k.colour }}>
                  <k.icon className="size-3" aria-hidden="true" />
                </span>
                {k.label}
              </button>
            );
          })}
        </div>
      </div>

      {toast && (
        <p role="status" className={cn("absolute left-1/2 top-[calc(6.25rem+env(safe-area-inset-top))] z-30 w-[min(22rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-2xl px-4 py-2.5 text-center text-sm", panel)}>
          {toast}
        </p>
      )}

      {/* Controls: middle right on phones (clear of the sheet), bottom right on laptops. */}
      <div className={cn("absolute right-3 z-10 -translate-y-1/2 sm:right-4 lg:bottom-8 lg:top-auto lg:translate-y-0", sheet === "half" ? "top-[28%]" : "top-1/2")}>
        {viewsOpen && mapRef.current && (
          <MapViewPanel
            className="absolute right-full top-0 mr-2"
            views={mapRef.current.views}
            value={view}
            onChange={(next) => {
              mapRef.current?.setView(next);
              setView(next);
            }}
            onClose={() => setViewsOpen(false)}
          />
        )}
        <div className={cn("flex flex-col overflow-hidden rounded-2xl", panel)}>
        <button type="button" onClick={showMyLocation} aria-label="Show my location on the map" title="My location" className="grid size-11 place-items-center hover:bg-white/10">
          {locating ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <LocateFixed className="size-4 text-brand-gold" aria-hidden="true" />}
        </button>
        <button
          type="button"
          data-map-views
          aria-expanded={viewsOpen}
          onClick={() => setViewsOpen(!viewsOpen)}
          disabled={!ready}
          aria-label="Change the map view"
          title="Map view"
          className={cn("grid size-11 place-items-center border-t border-white/10", viewsOpen ? "bg-brand-gold text-black" : "hover:bg-white/10")}
        >
          <Layers className="size-4" aria-hidden="true" />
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
      </div>

      <MapSheet view={`${layer}|${selected ?? ""}|${home?.slug ?? ""}|${place?.name ?? ""}`} onCover={setCover} raised={google} state={sheet} onState={setSheet} header={sheetHeader} label="Map details and list" reopenLabel={home ? "Show home" : placesOn ? "Show places" : layer === "fct" ? "About Abuja" : `Show ${layerLabel}`}>
        <div className="space-y-5 text-sm">
          {place && (
            <PlacePanel
              place={place}
              google={google}
              details={details?.key === place.key ? details.found ?? "failed" : place.id ? "loading" : "failed"}
              onBack={() => setPlace(undefined)}
              backLabel={nearHome ? "Back to the home" : "Back to the list"}
            />
          )}
          {home && !place && (
            <>
              {home.ownerVerified && (
                <p className="flex items-center gap-2 font-semibold">
                  <BadgeCheck className="size-4 text-brand-gold" aria-hidden="true" /> Listed by a verified owner or manager
                </p>
              )}
              <NearbyPanel
                options={KIND_OPTIONS}
                chosen={nearHome ? kinds : []}
                onToggle={(k) => toggleKind(k, home)}
                distances={distances}
                km={km}
                onKm={setKm}
                summary={nearHome ? placesSummary : undefined}
              />
            </>
          )}

          {current && !home && !placesOn && layer !== "saved" && <AreaDetails area={current} />}
          {layer === "fct" && !current && !placesOn && <AboutAbuja />}

          {layer === "all" && !home && !place && (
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
                  ? "Zoom in on an area to see homes with their prices. Red prices are hot deals."
                  : pins.failed
                    ? "We couldn't load homes for this part of the map. Move the map to try again."
                    : pins.loading
                      ? "Finding homes here…"
                      : filteredInView.length === 0
                        ? "No homes with a map pin in this part of the map yet."
                        : `${plural(filteredInView.length, "home")} in view${pins.capped ? " (the newest; zoom in for more)" : ""}. Red prices are hot deals.`}
              </p>
            </div>
          )}

          {layer === "saved" && !place && saved === null && (
            <div className="flex items-center gap-3 rounded-2xl bg-white/5 p-3">
              <Heart className="size-5 shrink-0 text-brand-gold" aria-hidden="true" />
              <span className="flex-1">Sign in to see your wishlist on the map.</span>
              <Link href="/sign-in?next=%2Fareas" className="shrink-0 font-semibold text-brand-gold hover:underline">
                Sign in
              </Link>
            </div>
          )}
          {layer === "saved" && !home && !place && saved !== null && (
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
            <p className="text-xs text-white/60">{RATING_SOURCE}</p>
          )}
          {layer === "landmarks" && (
            <p className="text-xs text-white/60">
              Landmarks are shown beside their district, not at their exact spot.
            </p>
          )}
          {placesOn && !place && (!home || nearHome) && (
            <p className="text-xs text-white/60">
              {google
                ? near
                  ? "Places come from Google Maps: the 20 nearest of each kind. Distances are in a straight line; the drive is longer."
                  : `${placeNoun} come from Google Maps, up to 20 of each kind. Move the map and tap "Search this area" to look somewhere else.`
                : `${placeNoun} come from OpenStreetMap, which volunteers keep up to date, so some may be missing or out of date. Zoom in to see names; the list shows what's in view.`}
            </p>
          )}

          {/* The list (also the accessible list of what's on the map). */}
          {!place && (!home || nearHome) && cards.length > 0 && (
            <ul className="space-y-2" aria-label={`${placesOn ? placeNoun : layerLabel} list`}>
              {cards.map((c) => (
                <li key={c.key}>
                  <button
                    type="button"
                    onClick={() => {
                      c.onClick();
                      setSheet(layer === "saved" && !placesOn ? "peek" : "half");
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
                    {c.score ? <RatingNumber score={c.score} className="text-brand-gold" /> : null}
                    <ChevronRight className="size-4 shrink-0 text-white/40" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="space-y-2 border-t border-white/10 pt-4 text-xs text-white/55">
            <p>
              Areas sit at their approximate centre; bubbles grow with the homes listed and ratings come from public information. Home pins show
              roughly where a home is, never the exact building. &ldquo;My location&rdquo; only moves the map on your screen: we never receive or keep it.
            </p>
          </div>
        </div>
      </MapSheet>
    </div>
  );
}
