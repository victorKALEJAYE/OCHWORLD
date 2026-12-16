"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { GeoJSONSource, LngLatBoundsLike, Map as MapLibreMap, Marker } from "maplibre-gl";
import { ChevronRight, Flame, LocateFixed, MapPin, Minus, Plus, Search } from "lucide-react";
import { loadStreetMap } from "@/components/explore/map-style";
import { bubbleRadius, landmarkOffset, type MapArea, type MapHome, type MapLandmark, type MapPhase } from "@/shared/explore/map";
import { propertiesHref } from "@/shared/properties/filters";
import { cn } from "@/shared/utils";

/**
 * SnapMap on a real street map (Phase 19, owner's choice on 16 Dec 2026):
 * MapLibre GL JS (open source) drawing OpenFreeMap's free dark style, with our
 * area bubbles, layers, search and the black area strip on top. No key, no
 * account, no cookies, no bill; the visitor's location is never used. Listing
 * pins (migration 29) sit at the approximate point the database made, 150-350 m
 * from the agency's pin, never the exact spot. If the map can't start
 * (no WebGL, host unreachable) `onFail` swaps in the drawn fallback.
 */

/** Abuja and its satellite towns, with room around them (west, south, east, north). */
const MAX_BOUNDS: LngLatBoundsLike = [6.75, 8.5, 7.9, 9.55];
const LOAD_TIMEOUT_MS = 15000;
const MAP_LABEL = "SnapMap: street map of Abuja areas. Drag to move, pinch or use the buttons to zoom.";
/** From this zoom every area shows its photo and name, not just the busy ones. */
const DETAIL_ZOOM = 12.5;
/** Phones open closer in, on the middle of the busy areas: fitting them all leaves the bubbles on top of each other. */
const PHONE_START_ZOOM = 11.3;
const isPhone = () => window.innerWidth < 640;

type Layer = "all" | "deals" | "landmarks" | "cadastral";

const LAYERS: { value: Layer; label: string }[] = [
  { value: "all", label: "All Zones" },
  { value: "deals", label: "Hot Deals" },
  { value: "landmarks", label: "Landmarks" },
  { value: "cadastral", label: "Cadastral" },
];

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
const DEAL_HALO = "rgba(225, 60, 50, 0.4)";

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

type Props = { areas: MapArea[]; landmarks: MapLandmark[]; homes: MapHome[]; onFail: () => void };

/** A map pin with a house, for listings (gold; red for hot deals). */
const homePinSvg = (fill: string, stroke: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="36" viewBox="0 0 30 36" aria-hidden="true"><path d="M15 35s12-10.4 12-20.5A12 12 0 0 0 3 14.5C3 24.6 15 35 15 35z" fill="${fill}" stroke="${stroke}" stroke-width="2"/><path d="M9.5 15.5 15 11l5.5 4.5V21h-11z" fill="#111"/></svg>`;

export function StreetSnapMap({ areas, landmarks, homes, onFail }: Props) {
  const [layer, setLayer] = useState<Layer>("all");
  const [selected, setSelected] = useState<string | undefined>(areas.find((a) => a.listingCount > 0)?.slug);
  const [query, setQuery] = useState("");
  const [ready, setReady] = useState(false);
  const [detail, setDetail] = useState(false);
  const [homeSlug, setHomeSlug] = useState<string>();
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerClass = useRef<typeof Marker | null>(null);
  const markers = useRef<Marker[]>([]);
  const failRef = useRef(onFail);
  failRef.current = onFail;

  const bySlug = useMemo(() => new Map(areas.map((a) => [a.slug, a])), [areas]);
  const startBounds = useMemo(() => boundsOf(areas.filter((a) => a.listingCount > 0)) ?? boundsOf(areas), [areas]);
  const visible = useMemo(() => areas.filter((a) => (layer === "deals" ? a.dealCount > 0 : true)), [areas, layer]);
  const current = selected ? bySlug.get(selected) : undefined;
  const home = homeSlug ? homes.find((h) => h.slug === homeSlug) : undefined;
  const shownHomes = useMemo(
    () => (layer === "all" ? homes : layer === "deals" ? homes.filter((h) => h.isDeal) : []),
    [homes, layer]
  );
  const matches = query.trim() ? areas.filter((a) => a.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 5) : [];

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
        map = new ml.Map({
          container: container.current,
          style,
          ...(startBounds && isPhone()
            ? { center: centreOf(startBounds), zoom: PHONE_START_ZOOM }
            : { bounds: startBounds ?? undefined, fitBoundsOptions: { padding: 70, maxZoom: 13 } }),
          minZoom: 9,
          maxZoom: 17.5,
          maxBounds: MAX_BOUNDS,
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
          // A tap on empty map closes the home card; taps on markers count as map taps too, so skip those.
          map!.on("click", (e) => {
            if (!(e.originalEvent.target as HTMLElement | null)?.closest(".maplibregl-marker")) setHomeSlug(undefined);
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
    const maxDeals = Math.max(1, ...areas.map((a) => a.dealCount));
    (map.getSource("areas") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: visible.map((a) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: lngLat(a) },
        properties: {
          r: layer === "deals" ? bubbleRadius(a.dealCount, maxDeals) : bubbleRadius(a.listingCount, maxCount),
          colour:
            layer === "cadastral"
              ? PHASE_COLOURS[a.phase ?? "Satellite town"]
              : layer === "deals"
                ? DEAL_HALO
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
      const prominent = a.listingCount > 0 || isSel || detail;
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
          layer === "deals" ? ` · ${plural(a.dealCount, "deal")}` : a.score !== null ? ` · ${a.score.toFixed(1)} ★` : a.listingCount > 0 ? ` · ${a.listingCount}` : "";
        const label = el(
          "span",
          cn(
            "pointer-events-none absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold shadow-lg",
            isSel ? "bg-brand-gold text-black" : "bg-black/85 text-white ring-1 ring-white/15"
          ),
          a.name + extra
        );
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

    // Listings, once zoomed in far enough for the areas to spread out. Above the areas.
    if (detail) {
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
  }, [ready, layer, selected, detail, visible, areas, landmarks, bySlug, shownHomes, homeSlug]);

  function focusArea(slug: string) {
    setSelected(slug);
    setHomeSlug(undefined);
    const area = bySlug.get(slug);
    const map = mapRef.current;
    if (area && map) map.flyTo({ center: lngLat(area), zoom: Math.max(map.getZoom(), 13), duration: 900 });
  }

  function resetView() {
    const map = mapRef.current;
    if (!map || !startBounds) return;
    if (isPhone()) map.flyTo({ center: centreOf(startBounds), zoom: PHONE_START_ZOOM, duration: 700 });
    else map.fitBounds(startBounds, { padding: 70, maxZoom: 13, duration: 700 });
  }

  const cards =
    layer === "landmarks"
      ? landmarks.map((l) => ({
          key: l.name,
          title: l.name,
          detail: `${l.kind} · ${bySlug.get(l.districtSlug)?.name ?? ""}`,
          photo: bySlug.get(l.districtSlug)?.photo,
          onClick: () => focusArea(l.districtSlug),
          active: false,
        }))
      : visible.slice(0, 12).map((a) => ({
          key: a.slug,
          title: a.name,
          detail:
            layer === "deals"
              ? `${plural(a.dealCount, "hot deal")} · ${plural(a.listingCount, "listing")}`
              : layer === "cadastral"
                ? `${a.phase ?? "Phase not recorded"} · ${plural(a.listingCount, "listing")}`
                : `${plural(a.listingCount, "listing")}${a.score !== null ? ` · ${a.score.toFixed(1)} ★` : ""}`,
          photo: a.photo,
          onClick: () => focusArea(a.slug),
          active: a.slug === selected,
        }));

  const panel = "border border-white/10 bg-black/80 text-white shadow-lg shadow-black/40 backdrop-blur-md";

  return (
    <div className="space-y-4">
      {/* Edge to edge on phones, a plain rounded map from tablets up: no frame around it. */}
      <div className="relative -mx-4 h-[70dvh] min-h-[420px] overflow-hidden bg-[#26231f] text-white sm:mx-0 sm:h-[72dvh] sm:rounded-3xl sm:shadow-card [&_.maplibregl-ctrl-attrib]:!bg-black/70 [&_.maplibregl-ctrl-attrib]:text-[0.65rem] [&_.maplibregl-ctrl-attrib]:text-white/70 [&_.maplibregl-ctrl-attrib_a]:!text-white/80">
        {/* Full size, not absolute: MapLibre's stylesheet makes its container position: relative. */}
        <div ref={container} className="size-full" role="region" aria-label={MAP_LABEL} />
        {!ready && (
          <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-white/60" aria-live="polite">
            Loading the map…
          </p>
        )}

        {/* Search */}
        <div className="absolute left-3 right-3 top-3 z-10 sm:left-4 sm:right-4 sm:top-4 lg:right-auto lg:w-[24rem]">
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              if (matches[0]) {
                focusArea(matches[0].slug);
                setQuery("");
              }
            }}
            className={cn("flex items-center gap-2 rounded-full py-1.5 pl-4 pr-1.5", panel)}
          >
            <Search className="size-4 shrink-0 text-brand-gold" aria-hidden="true" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Maitama, Wuse II, Jabi…"
              aria-label="Find an area"
              className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-white outline-none placeholder:text-white/50"
            />
          </form>
          {matches.length > 0 && (
            <ul className={cn("mt-2 overflow-hidden rounded-2xl", panel)}>
              {matches.map((m) => (
                <li key={m.slug}>
                  <button
                    type="button"
                    onClick={() => {
                      focusArea(m.slug);
                      setQuery("");
                    }}
                    className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-white/10"
                  >
                    <span className="font-semibold">{m.name}</span>
                    <span className="text-xs text-white/60">{plural(m.listingCount, "listing")}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Layers */}
        <div className="absolute left-3 right-3 top-[4.25rem] z-10 overflow-x-auto [scrollbar-width:none] sm:left-4 sm:right-4 sm:top-[4.5rem] lg:left-auto lg:top-4 lg:text-right [&::-webkit-scrollbar]:hidden">
          <div role="group" aria-label="Map layers" className={cn("inline-flex gap-1 rounded-full p-1", panel)}>
            {LAYERS.map((l) => (
              <button
                key={l.value}
                type="button"
                aria-pressed={layer === l.value}
                onClick={() => setLayer(l.value)}
                className={cn(
                  "whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors",
                  layer === l.value ? "bg-brand-gold text-black" : "text-white/80 hover:bg-white/10 hover:text-white"
                )}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        {/* Zoom */}
        <div className={cn("absolute bottom-24 right-3 z-10 flex flex-col overflow-hidden rounded-2xl sm:bottom-20 sm:right-4", panel)}>
          <button type="button" onClick={() => mapRef.current?.zoomIn()} aria-label="Zoom in" className="grid size-10 place-items-center hover:bg-white/10">
            <Plus className="size-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => mapRef.current?.zoomOut()} aria-label="Zoom out" className="grid size-10 place-items-center border-t border-white/10 hover:bg-white/10">
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={resetView} aria-label="Back to the starting view" className="grid size-10 place-items-center border-t border-white/10 hover:bg-white/10">
            <LocateFixed className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Chosen home */}
        {home && (
          <div className="absolute bottom-9 left-3 right-16 z-10 sm:left-4 sm:right-auto sm:w-[26rem]">
            <div className={cn("flex items-center gap-3 rounded-2xl p-2 pr-4 text-sm", panel)}>
              <span className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-white/10">
                {home.photo ? (
                  <Image src={home.photo} alt="" fill sizes="56px" className="object-cover" />
                ) : (
                  <MapPin className="absolute inset-0 m-auto size-5 text-brand-gold" aria-hidden="true" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{home.title}</span>
                <span className="block font-bold text-brand-gold">{home.price}</span>
                <span className="block text-xs text-white/60">Approximate location</span>
              </span>
              <Link href={`/properties/${home.slug}`} className="inline-flex shrink-0 items-center font-semibold text-brand-gold hover:underline">
                View <ChevronRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}

        {/* Selected area */}
        {current && !home && (
          <div className="absolute bottom-9 left-3 right-16 z-10 sm:bottom-9 sm:left-4 sm:right-auto">
            <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl px-4 py-2.5 text-sm sm:rounded-full", panel)}>
              <span className="flex items-center gap-2 font-semibold">
                <span className="size-2 rounded-full bg-brand-gold" aria-hidden="true" />
                {current.name}
                {current.score !== null && <span className="text-brand-gold">{current.score.toFixed(1)} ★</span>}
              </span>
              <span className="text-white/70">
                {current.phase ? `${current.phase} · ` : ""}
                {plural(current.listingCount, "listing")}
                {current.dealCount > 0 && (
                  <>
                    {" "}· <Flame className="inline size-3.5 text-brand-gold" aria-hidden="true" /> {plural(current.dealCount, "hot deal")}
                  </>
                )}
              </span>
              <span className="flex gap-3">
                {current.listingCount > 0 && (
                  <Link href={propertiesHref({ district: current.slug })} className="font-semibold text-brand-gold hover:underline">
                    See homes
                  </Link>
                )}
                <Link href={`/areas/${current.slug}`} className="inline-flex items-center font-semibold text-brand-gold hover:underline">
                  About <ChevronRight className="size-4" aria-hidden="true" />
                </Link>
              </span>
            </div>
          </div>
        )}
      </div>

      {layer === "cadastral" && (
        <ul className="flex flex-wrap gap-2 text-xs" aria-label="Master-plan phases">
          {(Object.keys(PHASE_COLOURS) as MapPhase[]).map((p) => (
            <li key={p} className="flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1">
              <span className="size-3 rounded-full" style={{ background: PHASE_COLOURS[p] }} aria-hidden="true" />
              {p}
            </li>
          ))}
          <li className="px-1 py-1 text-muted-foreground">
            Phases follow the Abuja Master Plan.{" "}
            <Link href="/areas/master-plan#structure" className="font-semibold text-primary-ink underline">
              How Abuja is planned
            </Link>
          </li>
        </ul>
      )}
      {layer === "landmarks" && (
        <p className="text-xs text-muted-foreground">
          Landmarks are shown beside their district, not at their exact spot.{" "}
          <Link href="/areas/attractions" className="font-semibold text-primary-ink underline">
            All attractions
          </Link>
        </p>
      )}
      {layer === "deals" && visible.length === 0 && <p className="text-sm text-muted-foreground">No hot deals right now. Check back soon.</p>}

      {/* Area cards (also the accessible list of everything on the map) */}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <li key={c.key}>
            <button
              type="button"
              onClick={() => {
                c.onClick();
                container.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
              }}
              className={cn(
                "flex w-full items-center gap-3 rounded-2xl border bg-card p-3 text-left shadow-sm transition-colors hover:border-primary",
                c.active && "border-black"
              )}
            >
              <span className="relative size-12 shrink-0 overflow-hidden rounded-full bg-muted">
                {c.photo ? (
                  <Image src={c.photo} alt="" fill sizes="48px" className="object-cover" />
                ) : (
                  <MapPin className="absolute inset-0 m-auto size-5 text-primary-ink" aria-hidden="true" />
                )}
              </span>
              <span className="min-w-0">
                <span className="block truncate font-bold">{c.title}</span>
                <span className="block truncate text-sm text-muted-foreground">{c.detail}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
