"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronRight, Flame, Landmark, Minus, Plus, Search, LocateFixed, MapPin } from "lucide-react";
import { MAP_SIZE, bubbleRadius, landmarkOffset, projectCentres, type MapArea, type MapLandmark, type MapPhase } from "@/shared/explore/map";
import { propertiesHref } from "@/shared/properties/filters";
import { cn } from "@/shared/utils";

type Layer = "all" | "deals" | "landmarks" | "cadastral";

const LAYERS: { value: Layer; label: string }[] = [
  { value: "all", label: "All Zones" },
  { value: "deals", label: "Hot Deals" },
  { value: "landmarks", label: "Landmarks" },
  { value: "cadastral", label: "Cadastral" },
];

/** Halo colours per master-plan phase (Cadastral layer), from the design tokens. */
const PHASE_COLOURS: Record<MapPhase, string> = {
  "Phase 1": "hsl(var(--primary) / 0.32)",
  "Phase 2": "hsl(152 30% 45% / 0.28)",
  "Phase 3": "hsl(200 45% 50% / 0.26)",
  "Phase 4": "hsl(18 60% 55% / 0.26)",
  "Phase 5": "hsl(280 25% 55% / 0.24)",
  "Satellite town": "hsl(var(--muted-foreground) / 0.22)",
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const START_ZOOM = 1.3;
const PHONE_START_ZOOM = 1.9;

/**
 * SnapMap's fallback drawing (Phase 15): Abuja's areas as bubbles on a dotted
 * map, sized by listings, with the team's rating; layers for hot deals,
 * landmarks and master-plan phases. Drawn by us from area centres: no map
 * service, no keys, no tracking. Since Phase 19 the street map in
 * street-snap-map.tsx is shown first; this appears only if that can't run
 * (no WebGL, or the free map host is unreachable).
 */
export function SnapMapDrawing({ areas, landmarks }: { areas: MapArea[]; landmarks: MapLandmark[] }) {
  const [layer, setLayer] = useState<Layer>("all");
  const [selected, setSelected] = useState<string | undefined>(areas.find((a) => a.listingCount > 0)?.slug);
  const [query, setQuery] = useState("");
  // Start a little zoomed in: the central areas are close together.
  const [view, setView] = useState({ zoom: START_ZOOM, x: MAP_SIZE / 2, y: MAP_SIZE / 2 });
  const [size, setSize] = useState({ w: 1000, h: 600 });
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ px: number; py: number; x: number; y: number; moved: boolean } | null>(null);

  const positions = useMemo(() => {
    const pts = projectCentres(areas.map((a) => a.centre));
    return new Map(areas.map((a, i) => [a.slug, pts[i]]));
  }, [areas]);
  const maxCount = Math.max(0, ...areas.map((a) => a.listingCount));
  const bySlug = useMemo(() => new Map(areas.map((a) => [a.slug, a])), [areas]);

  // Where the listings are: the map opens there (phones a little closer in).
  const home = useMemo(() => {
    const pts = areas.filter((a) => a.listingCount > 0).map((a) => positions.get(a.slug)!).filter(Boolean);
    if (pts.length === 0) return { x: MAP_SIZE / 2, y: MAP_SIZE / 2 };
    return { x: pts.reduce((t, p) => t + p[0], 0) / pts.length, y: pts.reduce((t, p) => t + p[1], 0) / pts.length };
  }, [areas, positions]);
  const startView = () => ({ zoom: (box.current?.clientWidth ?? 1000) < 640 ? PHONE_START_ZOOM : START_ZOOM, ...home });
  useEffect(() => {
    setView(startView());
    // Once, after the first layout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Map units shown across the shorter side at zoom 1: the whole of Abuja fits.
  const unitsPerPx = MAP_SIZE / Math.min(size.w, size.h) / view.zoom;
  const toScreen = ([ux, uy]: [number, number]) => [size.w / 2 + (ux - view.x) / unitsPerPx, size.h / 2 + (uy - view.y) / unitsPerPx] as const;

  function focus(slug: string) {
    setSelected(slug);
    const p = positions.get(slug);
    if (p) setView((v) => ({ zoom: Math.max(v.zoom, 1.6), x: p[0], y: p[1] }));
  }
  const zoomBy = (f: number) => setView((v) => ({ ...v, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * f)) }));

  const visible = areas.filter((a) => (layer === "deals" ? a.dealCount > 0 : true));
  const matches = query.trim()
    ? areas.filter((a) => a.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 5)
    : [];
  const current = selected ? bySlug.get(selected) : undefined;
  const landmarksByArea = useMemo(() => {
    const m = new Map<string, MapLandmark[]>();
    for (const l of landmarks) m.set(l.districtSlug, [...(m.get(l.districtSlug) ?? []), l]);
    return m;
  }, [landmarks]);

  const cards: { key: string; title: string; detail: string; photo?: string; onClick: () => void; active: boolean }[] =
    layer === "landmarks"
      ? landmarks.map((l) => ({
          key: l.name,
          title: l.name,
          detail: `${l.kind} · ${bySlug.get(l.districtSlug)?.name ?? ""}`,
          photo: bySlug.get(l.districtSlug)?.photo,
          onClick: () => focus(l.districtSlug),
          active: false,
        }))
      : visible.slice(0, 12).map((a) => ({
          key: a.slug,
          title: a.name,
          detail:
            layer === "deals"
              ? `${a.dealCount} hot deal${a.dealCount === 1 ? "" : "s"} · ${a.listingCount} listing${a.listingCount === 1 ? "" : "s"}`
              : layer === "cadastral"
                ? `${a.phase ?? "Phase not recorded"} · ${a.listingCount} listing${a.listingCount === 1 ? "" : "s"}`
                : `${a.listingCount} listing${a.listingCount === 1 ? "" : "s"}${a.score !== null ? ` · ${a.score.toFixed(1)} ★` : ""}`,
          photo: a.photo,
          onClick: () => focus(a.slug),
          active: a.slug === selected,
        }));

  return (
    <div className="space-y-4">
      <div
        ref={box}
        className="relative h-[68dvh] min-h-[420px] touch-none select-none overflow-hidden rounded-3xl border bg-background shadow-card sm:h-[72dvh]"
        style={{
          backgroundImage: "radial-gradient(hsl(var(--muted-foreground) / 0.28) 1.2px, transparent 1.3px)",
          backgroundSize: `${28 * Math.sqrt(view.zoom)}px ${28 * Math.sqrt(view.zoom)}px`,
          backgroundPosition: `${-view.x / unitsPerPx}px ${-view.y / unitsPerPx}px`,
        }}
        onPointerDown={(e) => {
          drag.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.px, dy = e.clientY - d.py;
          if (!d.moved && Math.hypot(dx, dy) < 4) return;
          if (!d.moved) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          d.moved = true;
          setView((v) => ({ ...v, x: d.x - dx * unitsPerPx, y: d.y - dy * unitsPerPx }));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15);
        }}
        role="region"
        aria-label="SnapMap of Abuja areas. Drag to move; use the plus and minus buttons to zoom."
      >
        {/* Area halos (drawn first, under everything) */}
        {visible.map((a) => {
          const p = positions.get(a.slug);
          if (!p) return null;
          const [sx, sy] = toScreen(p);
          const r = bubbleRadius(layer === "deals" ? a.dealCount : a.listingCount, layer === "deals" ? Math.max(1, ...areas.map((x) => x.dealCount)) : maxCount) * Math.sqrt(view.zoom);
          const colour =
            layer === "cadastral"
              ? PHASE_COLOURS[a.phase ?? "Satellite town"]
              : layer === "deals"
                ? "hsl(var(--destructive) / 0.18)"
                : a.listingCount > 0
                  ? "hsl(var(--primary) / 0.2)"
                  : "hsl(var(--muted-foreground) / 0.08)";
          return (
            <span
              key={`halo-${a.slug}`}
              aria-hidden="true"
              className="pointer-events-none absolute rounded-full transition-[width,height,transform] duration-300 motion-reduce:transition-none"
              style={{ left: sx - r, top: sy - r, width: r * 2, height: r * 2, background: colour }}
            />
          );
        })}

        {/* Area markers */}
        {visible.map((a) => {
          const p = positions.get(a.slug);
          if (!p) return null;
          const [sx, sy] = toScreen(p);
          if (sx < -80 || sy < -80 || sx > size.w + 80 || sy > size.h + 80) return null;
          const prominent = a.listingCount > 0 || a.slug === selected || view.zoom >= 2;
          const isSel = a.slug === selected;
          return (
            <button
              key={a.slug}
              type="button"
              onClick={() => {
                if (!drag.current?.moved) focus(a.slug);
              }}
              aria-pressed={isSel}
              title={prominent ? undefined : a.name}
              aria-label={`${a.name}: ${a.listingCount} listings${a.score !== null ? `, rated ${a.score.toFixed(1)} out of 5` : ""}`}
              className="group absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 focus-visible:outline-none"
              style={{ left: sx, top: sy, zIndex: isSel ? 30 : prominent ? 20 : 10 }}
            >
              {prominent ? (
                <span
                  className={cn(
                    "relative grid size-11 place-items-center overflow-hidden rounded-full border-[3px] bg-card shadow-card transition-transform group-hover:scale-110 group-focus-visible:ring-2 group-focus-visible:ring-ring sm:size-12",
                    isSel ? "border-brand-gold" : "border-white"
                  )}
                >
                  {a.photo ? (
                    <Image src={a.photo} alt="" fill sizes="48px" className="object-cover" />
                  ) : (
                    <MapPin className="size-5 text-primary-ink" aria-hidden="true" />
                  )}
                </span>
              ) : (
                <span className="size-3 rounded-full border-2 border-white bg-muted-foreground/60 shadow group-hover:scale-125 group-focus-visible:ring-2 group-focus-visible:ring-ring" />
              )}
              {prominent && (
                <span
                  className={cn(
                    "whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold shadow-sm",
                    isSel ? "bg-black text-brand-gold" : "bg-card text-foreground"
                  )}
                >
                  {a.name}
                  {layer === "deals"
                    ? ` · ${a.dealCount} deal${a.dealCount === 1 ? "" : "s"}`
                    : a.score !== null
                      ? ` · ${a.score.toFixed(1)} ★`
                      : a.listingCount > 0
                        ? ` · ${a.listingCount}`
                        : ""}
                </span>
              )}
            </button>
          );
        })}

        {/* Landmarks, placed around their district (approximate) */}
        {layer === "landmarks" &&
          [...landmarksByArea.entries()].flatMap(([slug, list]) => {
            const p = positions.get(slug);
            if (!p) return [];
            const [sx, sy] = toScreen(p);
            return list.map((l, i) => {
              const [ox, oy] = landmarkOffset(i, list.length);
              return (
                <span
                  key={l.name}
                  className="pointer-events-none absolute z-40 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
                  style={{ left: sx + ox, top: sy + oy }}
                >
                  <span className="grid size-9 place-items-center rounded-full border-2 border-white bg-black text-brand-gold shadow-card">
                    <Landmark className="size-4" aria-hidden="true" />
                  </span>
                  <span className="whitespace-nowrap rounded-full bg-black px-2 py-0.5 text-[0.7rem] font-bold text-white">{l.name}</span>
                </span>
              );
            });
          })}

        {/* Search */}
        <div className="absolute left-3 right-3 top-3 z-50 sm:left-5 sm:right-5 sm:top-5 lg:right-auto lg:w-[24rem]">
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              if (matches[0]) {
                focus(matches[0].slug);
                setQuery("");
              }
            }}
            className="flex items-center gap-2 rounded-full border bg-card py-1.5 pl-4 pr-1.5 shadow-card"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <Search className="size-4 shrink-0 text-primary-ink" aria-hidden="true" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Maitama, Wuse II, Jabi…"
              aria-label="Find an area"
              className="min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none placeholder:text-muted-foreground"
            />
          </form>
          {matches.length > 0 && (
            <ul className="mt-2 overflow-hidden rounded-2xl border bg-card shadow-card" onPointerDown={(e) => e.stopPropagation()}>
              {matches.map((m) => (
                <li key={m.slug}>
                  <button
                    type="button"
                    onClick={() => {
                      focus(m.slug);
                      setQuery("");
                    }}
                    className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-muted"
                  >
                    <span className="font-semibold">{m.name}</span>
                    <span className="text-xs text-muted-foreground">{m.listingCount} listings</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Layers */}
        <div
          className="absolute left-3 right-3 top-[4.25rem] z-40 overflow-x-auto [scrollbar-width:none] sm:left-5 sm:right-5 sm:top-[4.75rem] lg:left-auto lg:top-5 lg:text-right [&::-webkit-scrollbar]:hidden"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div role="group" aria-label="Map layers" className="inline-flex gap-1 rounded-full border bg-card p-1 shadow-card">
            {LAYERS.map((l) => (
              <button
                key={l.value}
                type="button"
                aria-pressed={layer === l.value}
                onClick={() => setLayer(l.value)}
                className={cn(
                  "whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors",
                  layer === l.value ? "bg-black text-brand-gold" : "text-foreground hover:bg-muted"
                )}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        {/* Zoom */}
        <div className="absolute bottom-16 right-3 z-40 flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card sm:bottom-20 sm:right-5" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => zoomBy(1.4)} aria-label="Zoom in" className="grid size-10 place-items-center hover:bg-muted">
            <Plus className="size-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => zoomBy(1 / 1.4)} aria-label="Zoom out" className="grid size-10 place-items-center border-t hover:bg-muted">
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setView(startView())}
            aria-label="Back to the starting view"
            className="grid size-10 place-items-center border-t hover:bg-muted"
          >
            <LocateFixed className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Selected area */}
        {current && (
          <div className="absolute bottom-3 left-3 right-16 z-40 sm:bottom-5 sm:left-5 sm:right-auto" onPointerDown={(e) => e.stopPropagation()}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-black px-4 py-2.5 text-sm text-white shadow-card sm:rounded-full">
              <span className="flex items-center gap-2 font-semibold">
                <span className="size-2 rounded-full bg-brand-gold" aria-hidden="true" />
                {current.name}
                {current.score !== null && <span className="text-brand-gold">{current.score.toFixed(1)} ★</span>}
              </span>
              <span className="text-white/70">
                {current.phase ? `${current.phase} · ` : ""}
                {current.listingCount} listing{current.listingCount === 1 ? "" : "s"}
                {current.dealCount > 0 && (
                  <>
                    {" "}· <Flame className="inline size-3.5 text-brand-gold" aria-hidden="true" /> {current.dealCount} hot deal{current.dealCount === 1 ? "" : "s"}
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
          Landmarks are shown inside their district, not at their exact spot.{" "}
          <Link href="/areas/attractions" className="font-semibold text-primary-ink underline">
            All attractions
          </Link>
        </p>
      )}
      {layer === "deals" && visible.length === 0 && (
        <p className="text-sm text-muted-foreground">No hot deals right now. Check back soon.</p>
      )}

      {/* Area cards (also the accessible list of everything on the map) */}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <li key={c.key}>
            <button
              type="button"
              onClick={() => {
                c.onClick();
                box.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
              }}
              className={cn(
                "flex w-full items-center gap-3 rounded-2xl border bg-card p-3 text-left shadow-sm transition-colors hover:border-primary",
                c.active && "border-black"
              )}
            >
              <span className="relative size-14 shrink-0 overflow-hidden rounded-full bg-muted">
                {c.photo ? (
                  <Image src={c.photo} alt="" fill sizes="56px" className="object-cover" />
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
