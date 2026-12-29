"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { Layers, Loader2, LocateFixed, MapPin, Minus, Plus } from "lucide-react";
import { distanceKm } from "@/algorithms/location";
import { startGoogleMap } from "@/frontend/components/explore/google-engine";
import type { MapEngine, MapView } from "@/frontend/components/explore/map-engine";
import { MapViewPanel } from "@/frontend/components/explore/map-views";
import { startStreetMap } from "@/frontend/components/explore/street-engine";
import { LOCATION_MESSAGES } from "@/frontend/components/location/find-my-area";
import { Button } from "@/frontend/components/ui/button";
import { boxOfPoints, formatRoute, readRoute, routeRequest, type DrivingRoute, type Point } from "@/shared/inspections/route";
import { PIN_BOUNDS } from "@/shared/validation/listing";

export type TripHome = { id: string; title: string; at: Point; exact: boolean };

type Props = {
  /** Google Maps browser key. Absent, or refused by Google: the free street map, without the road route. */
  googleKey?: string;
  /** The first one is where the route ends. */
  homes: TripHome[];
  /** Where the customer is picked up, or sets off from. */
  start?: Point;
  /** The middle of the area the customer picked, to open the map there. */
  areaCentre?: Point;
  /** "Pickup" or "Start". */
  startLabel: string;
  /** Lets the customer choose the start; without it the map only shows the trip. */
  onStart?: (point: Point) => void;
};

const LOAD_TIMEOUT_MS = 30_000;
const inAbuja = ([lat, lng]: Point) => lat >= PIN_BOUNDS.south && lat <= PIN_BOUNDS.north && lng >= PIN_BOUNDS.west && lng <= PIN_BOUNDS.east;

/** A small label with a point under it; text goes in as text, never HTML. */
function flag(text: string, tone: string): HTMLElement {
  const box = document.createElement("div");
  box.className = "flex flex-col items-center drop-shadow-lg";
  const label = document.createElement("span");
  label.className = `max-w-40 truncate rounded-full px-3 py-1 text-xs font-bold ${tone}`;
  label.textContent = text;
  const tip = document.createElement("span");
  tip.className = `-mt-1 size-2.5 rotate-45 ${tone}`;
  box.append(label, tip);
  return box;
}

/**
 * The booking map (owner's brief, phase 2, 29 Dec 2026): the home (or homes),
 * where the customer is picked up, and on Google the road between them with its
 * distance and time. No live driver tracking. It shows straight away (owner, 29
 * Dec 2026).
 * The browser's position is read only on "Use my location", and only moves the
 * map: nothing is chosen until the customer presses the button to set it.
 */
export function TripMap({ googleKey, homes, start, areaCentre, startLabel, onStart }: Props) {
  const [use, setUse] = useState<"google" | "street" | "none">(googleKey ? "google" : "street");
  const [engine, setEngine] = useState<MapEngine | null>(null);
  const [route, setRoute] = useState<DrivingRoute | "loading" | null>(null);
  const [choosing, setChoosing] = useState(Boolean(onStart) && !start);
  const [view, setView] = useState<MapView>("gold");
  const [viewsOpen, setViewsOpen] = useState(false);
  const [finding, setFinding] = useState(false);
  const [message, setMessage] = useState<string>();
  const container = useRef<HTMLDivElement>(null);
  const home = homes[0];
  const spots = [...homes.map((h) => h.at), ...(start ? [start] : [])];
  // Effects follow what is on the map, not new arrays with the same content.
  const homesKey = JSON.stringify(homes);
  const startKey = start?.join(",");

  useEffect(() => {
    if (use === "none" || !container.current) return;
    const stop = new AbortController();
    const next = use === "google" ? "street" : "none";
    const fail = (why: unknown) => {
      if (stop.signal.aborted) return;
      console.warn(`Booking map: ${use} map unavailable.`, why);
      stop.abort();
      setEngine(null);
      setView("gold");
      setUse(next);
    };
    const timer = window.setTimeout(() => fail("timed out"), LOAD_TIMEOUT_MS);
    const nothing = () => {};
    const options = {
      container: container.current,
      start: { box: boxOfPoints(spots), padding: 48, maxZoom: 14.5 },
      panBox: [PIN_BOUNDS.west - 0.5, PIN_BOUNDS.south - 0.5, PIN_BOUNDS.east + 0.5, PIN_BOUNDS.north + 0.5] as [number, number, number, number],
      minZoom: 8,
      maxZoom: 17.5,
      label: "Map of your trip. Drag to move, pinch to zoom.",
      events: { onFail: fail, onZoom: nothing, onTap: nothing, onPlace: nothing, onPlaces: nothing, onPlacesStale: nothing },
      signal: stop.signal,
      cooperative: !onStart, // on the booking's own page, where a finger should scroll past it
    };
    (use === "google" ? startGoogleMap(googleKey!, options) : startStreetMap(options))
      .then((ready) => {
        window.clearTimeout(timer);
        if (!stop.signal.aborted) setEngine(ready);
      })
      .catch(fail);
    return () => {
      window.clearTimeout(timer);
      stop.abort();
      setEngine(null);
    };
    // One start per map; the homes and the start point are followed below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [use, googleKey]);

  useEffect(() => {
    if (!engine) return;
    const off = homes.map((h, i) =>
      engine.addMarker(flag(homes.length > 1 ? `${i + 1}. ${h.title}` : h.title, "bg-primary text-primary-foreground"), [h.at[1], h.at[0]], { anchor: "bottom", z: 2 })
    );
    if (start) off.push(engine.addMarker(flag(startLabel, "bg-white text-black"), [start[1], start[0]], { anchor: "bottom", z: 3 }));
    if (start || !onStart) engine.fit(boxOfPoints(spots), { padding: 48, maxZoom: 14.5 });
    return () => off.forEach((remove) => remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, homesKey, startKey, startLabel]);

  // Choosing a spot: begin at the customer's area, or wide enough to find it.
  const areaKey = areaCentre?.join(",");
  useEffect(() => {
    if (!engine || !onStart || start || !home) return;
    const [lat, lng] = areaCentre ?? home.at;
    engine.fly({ centre: [lng, lat], zoom: areaCentre ? 14 : 11, ...(areaCentre ? {} : { offset: [0, -60] as [number, number] }) }); // the home above the pin, not under it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, areaKey, startKey]);

  // The road, on Google's map only (its rules). One request per start point chosen, never while the map moves.
  useEffect(() => {
    if (!engine?.setRoute || !googleKey || !start || !home) return;
    const stop = new AbortController();
    const [url, init] = routeRequest(googleKey, start, home.at);
    setRoute("loading");
    fetch(url, { ...init, signal: stop.signal })
      .then(async (r) => (r.ok ? readRoute(await r.json()) : Promise.reject(new Error(`Google routes answered ${r.status}`))))
      .then((found) => {
        setRoute(found);
        engine.setRoute?.(found?.path ?? []);
      })
      .catch((why) => {
        if (stop.signal.aborted) return;
        console.warn("Booking map: no route.", why);
        setRoute(null);
      });
    return () => {
      stop.abort();
      engine.setRoute?.([]);
      setRoute(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, googleKey, startKey, home?.at.join(",")]);

  function findMe() {
    setMessage(undefined);
    if (!("geolocation" in navigator)) return setMessage(LOCATION_MESSAGES.unsupported);
    setFinding(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setFinding(false);
        const here: Point = [coords.latitude, coords.longitude];
        if (!inAbuja(here)) return setMessage("You seem to be outside Abuja. Move the map to the right spot instead.");
        setChoosing(true);
        engine?.fly({ centre: [here[1], here[0]], zoom: 16 });
      },
      (why) => {
        setFinding(false);
        setMessage(why.code === why.PERMISSION_DENIED ? "Location is blocked in your browser. Move the map to the right spot instead." : "We couldn't get your location. Move the map to the right spot instead.");
      },
      { enableHighAccuracy: true, maximumAge: 60_000, timeout: 12_000 }
    );
  }

  function setHere() {
    if (!engine) return;
    const [lng, lat] = engine.centre();
    // About a metre: more digits say nothing useful.
    const point: Point = [Number(lat.toFixed(5)), Number(lng.toFixed(5))];
    if (!inAbuja(point)) return setMessage("That spot is outside Abuja.");
    if (home && distanceKm(point, home.at) < 0.1) return setMessage(`That's the home itself. Move the map to your ${startLabel === "Pickup" ? "pickup spot" : "starting point"}.`);
    setMessage(undefined);
    setChoosing(false);
    onStart?.(point);
  }

  if (use === "none") {
    return <p className="p-4 text-sm text-muted-foreground">The map couldn&apos;t load. You can still book: choose your area and describe the place below.</p>;
  }
  const what = startLabel.toLowerCase();
  return (
    <div>
      <div className="relative isolate h-72 bg-[#14120f]">
        {/* A new element per map: each library takes over the one it is given (MapLibre also sets its position, so size it, don't pin it). */}
        <div key={use} ref={container} className="size-full" />
        {!engine && (
          <p role="status" className="absolute inset-0 grid place-items-center text-sm text-white/70">
            Loading the map…
          </p>
        )}
        {engine && (
          <button
            type="button"
            data-map-views
            aria-expanded={viewsOpen}
            aria-label="Change the map view"
            title="Map view"
            onClick={() => setViewsOpen(!viewsOpen)}
            className="absolute right-3 top-3 z-10 grid size-11 place-items-center rounded-full border border-white/10 bg-black/80 text-white shadow-lg"
          >
            <Layers className="size-4" aria-hidden="true" />
          </button>
        )}
        {engine && viewsOpen && (
          <MapViewPanel
            className="absolute right-3 top-16 z-10"
            views={engine.views}
            value={view}
            onChange={(next) => {
              engine.setView(next);
              setView(next);
            }}
            onClose={() => setViewsOpen(false)}
          />
        )}
        {engine && choosing && (
          <MapPin className="pointer-events-none absolute left-1/2 top-1/2 size-9 -translate-x-1/2 -translate-y-full fill-white text-black drop-shadow-lg z-[5]" aria-hidden="true" />
        )}
      </div>
      <div className="space-y-2.5 bg-background p-3">
        <div className="flex flex-wrap items-center gap-2">
          {onStart && choosing && (
            <Button type="button" className="min-h-11 flex-1 rounded-full" onClick={setHere} disabled={!engine}>
              Set {what} here
            </Button>
          )}
          {onStart && !choosing && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1 rounded-full"
              disabled={!engine}
              onClick={() => {
                setChoosing(true);
                if (start) engine?.fly({ centre: [start[1], start[0]], zoom: 15 });
              }}
            >
              Change {what}
            </Button>
          )}
          {onStart && (
            <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={findMe} disabled={!engine || finding}>
              {finding ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <LocateFixed className="size-4" aria-hidden="true" />} Use my location
            </Button>
          )}
          <Button type="button" variant="outline" size="icon" className="size-11 rounded-full" aria-label="Zoom in" onClick={() => engine?.zoomIn()} disabled={!engine}>
            <Plus className="size-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="outline" size="icon" className="size-11 rounded-full" aria-label="Zoom out" onClick={() => engine?.zoomOut()} disabled={!engine}>
            <Minus className="size-4" aria-hidden="true" />
          </Button>
        </div>
        {onStart && choosing && <p className="text-xs text-muted-foreground">Move the map until the pin is on the right spot, then set it.</p>}
        <div aria-live="polite">
          {message && <p className="text-sm text-destructive">{message}</p>}
          {route === "loading" && <p className="text-sm text-muted-foreground">Finding the road…</p>}
          {route && route !== "loading" && (
            <p className="text-sm">
              <strong>{formatRoute(route)}</strong> by road without traffic{homes.length > 1 ? ", to the first home" : ""}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
