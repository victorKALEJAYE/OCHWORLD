"use client";

import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import type { MapView } from "@/frontend/components/explore/map-engine";
import { cn } from "@/shared/utils";

/** A small drawing of each look, in plain CSS: no pictures to load. */
const VIEWS: Record<MapView, { label: string; art: string }> = {
  gold: { label: "Gold", art: "linear-gradient(115deg, transparent 44%, #a5822f 44% 54%, transparent 54%), linear-gradient(25deg, transparent 60%, #6a5630 60% 65%, transparent 65%), #14120f" },
  day: { label: "Day", art: "linear-gradient(115deg, transparent 44%, #f7c948 44% 54%, transparent 54%), linear-gradient(25deg, transparent 60%, #fff 60% 66%, transparent 66%), linear-gradient(160deg, #bfe3c0 40%, #e9e6df 40%)" },
  satellite: { label: "Satellite", art: "radial-gradient(circle at 25% 30%, #7d8a5c 0 18%, transparent 19%), radial-gradient(circle at 72% 65%, #a08d6d 0 22%, transparent 23%), linear-gradient(115deg, transparent 46%, #c9c0ae 46% 50%, transparent 50%), #3f5136" },
  terrain: { label: "Terrain", art: "radial-gradient(ellipse at 30% 85%, #9fbf8f 0 40%, transparent 41%), radial-gradient(ellipse at 78% 75%, #7ea56f 0 38%, transparent 39%), #e4ecd9" },
};

/** Chooses how the map looks (owner, 29 Dec 2026, like Snapchat's map views). Changing it isn't another map load. */
export function MapViewPanel({ views, value, onChange, onClose, className }: { views: MapView[]; value: MapView; onChange: (view: MapView) => void; onClose: () => void; className?: string }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus();
    // Capture: Escape closes this, not the sheet or panel the map sits in.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close.current();
    };
    const onDown = (e: PointerEvent) => {
      const at = e.target as HTMLElement;
      if (!panel.current?.contains(at) && !at.closest("[data-map-views]")) close.current();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, []);
  return (
    <div ref={panel} role="group" aria-label="Map view" className={cn("flex gap-1 rounded-2xl border border-white/10 bg-black/90 p-2 text-white shadow-lg shadow-black/40", className)}>
      {views.map((view) => {
        const on = view === value;
        return (
          <button
            key={view}
            type="button"
            aria-pressed={on}
            onClick={() => {
              onChange(view);
              onClose();
            }}
            className="rounded-xl p-1 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <span className={cn("relative mx-auto mb-1 block size-12 rounded-xl border-2", on ? "border-brand-gold" : "border-white/25")} style={{ background: VIEWS[view].art }}>
              {on && <Check className="absolute -right-1.5 -top-1.5 size-4 rounded-full bg-brand-gold p-0.5 text-black" aria-hidden="true" />}
            </span>
            <span className="block w-14 text-center">{VIEWS[view].label}</span>
          </button>
        );
      })}
    </div>
  );
}
