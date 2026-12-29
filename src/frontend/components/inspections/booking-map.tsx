"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { MapPin, Navigation } from "lucide-react";
import type { TripHome } from "@/frontend/components/inspections/trip-map";
import { Button } from "@/frontend/components/ui/button";
import { directionsUrl, type Point } from "@/shared/inspections/route";

const TripMap = dynamic(() => import("@/frontend/components/inspections/trip-map").then((m) => m.TripMap), { ssr: false });

/** The map on a booking's own page: exact once a physical inspection is confirmed (the database decides, migration 44). */
export function BookingMap({ googleKey, homes, pickup, confirmed }: { googleKey?: string; homes: TripHome[]; pickup?: Point; confirmed: boolean }) {
  const [shown, setShown] = useState(true); // straight away (owner, 29 Dec 2026)
  // Loads as it comes into sight, so a visit that never reaches it isn't a map load.
  const [near, setNear] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (near || !frame.current) return;
    const watch = new IntersectionObserver((seen) => seen.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "200px" });
    watch.observe(frame.current);
    return () => watch.disconnect();
  }, [near, shown]);
  const exact = homes.filter((h) => h.exact);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {exact.length === homes.length
          ? "This is the exact spot. Please keep it to yourself: other visitors only see the area."
          : exact.length > 0
            ? "Some homes show their exact spot; the others have no exact pin yet, so they show the area."
            : confirmed
              ? "This home has no exact pin yet, so the map shows the area. Your property assistant will guide you."
              : "The map shows the area for now. You get the exact spot once your booking is confirmed."}
      </p>
      {shown && (
        <div ref={frame} className="min-h-72 overflow-hidden rounded-2xl border bg-muted">
          {near && <TripMap googleKey={googleKey} homes={homes} start={pickup} startLabel="Pickup" />}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11 rounded-full" aria-expanded={shown} onClick={() => setShown(!shown)}>
          <MapPin className="size-4" aria-hidden="true" /> {shown ? "Hide map" : "Show map"}
        </Button>
        {exact.map((h) => (
          <a
            key={h.id}
            href={directionsUrl(h.at)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground hover:bg-primary/90"
          >
            <Navigation className="size-4" aria-hidden="true" /> {exact.length > 1 ? `Directions to ${h.title}` : "Get directions"}
          </a>
        ))}
      </div>
    </div>
  );
}
