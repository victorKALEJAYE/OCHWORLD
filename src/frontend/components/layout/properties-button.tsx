"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/utils";

const KEY = "ow_properties_button";
const GAP = 8;
/** Room kept free at the bottom: the phone bar, and Google's logo and credits on the map (its terms). */
const BOTTOM = 72;
const TOP = 64;

type Spot = { x: number; y: number };
const limit = (n: number, most: number) => Math.min(Math.max(0, n), Math.max(0, most));

/**
 * A floating button to every OCHWORLD home that people can drag anywhere on
 * the screen (owner, 29 Dec 2026). Arrow keys move it too. Where it was left
 * is kept in this browser only, as shares of the free space, so it still fits
 * after the screen turns. Hidden on the property pages it leads to.
 */
export function PropertiesButton() {
  const pathname = usePathname();
  const link = useRef<HTMLAnchorElement>(null);
  const drag = useRef<{ dx: number; dy: number; fromX: number; fromY: number; moved: boolean } | null>(null);
  const [spot, setSpot] = useState<Spot>();
  const [room, setRoom] = useState<{ w: number; h: number }>();
  const hidden = pathname.startsWith("/properties");

  useEffect(() => {
    if (hidden) return;
    const measure = () => {
      const box = link.current?.getBoundingClientRect();
      if (box) setRoom({ w: document.documentElement.clientWidth - box.width - GAP * 2, h: window.innerHeight - box.height - TOP - BOTTOM });
    };
    let saved: Spot = { x: 0, y: 0.8 };
    try {
      const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Spot> | null;
      if (kept && Number.isFinite(kept.x) && Number.isFinite(kept.y)) saved = { x: limit(kept.x!, 1), y: limit(kept.y!, 1) };
    } catch {
      // Storage blocked or unreadable: the usual spot.
    }
    setSpot(saved);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [hidden]);

  if (hidden) return null;

  const left = GAP + (spot && room ? spot.x * Math.max(0, room.w) : 0);
  const top = TOP + (spot && room ? spot.y * Math.max(0, room.h) : 0);

  function moveTo(x: number, y: number): Spot {
    const next = room ? { x: room.w > 0 ? limit(x - GAP, room.w) / room.w : 0, y: room.h > 0 ? limit(y - TOP, room.h) / room.h : 0 } : { x: 0, y: 0.8 };
    setSpot(next);
    return next;
  }
  function keep(next: Spot) {
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Not kept: it goes back to the usual spot next time.
    }
  }

  return (
    <Link
      ref={link}
      href="/properties"
      draggable={false}
      title="See all properties. Drag to move."
      aria-describedby="properties-button-help"
      style={{ left, top }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        drag.current = { dx: e.clientX - left, dy: e.clientY - top, fromX: e.clientX, fromY: e.clientY, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        if (!d.moved && Math.hypot(e.clientX - d.fromX, e.clientY - d.fromY) < 6) return; // a tap, not a drag
        d.moved = true;
        moveTo(e.clientX - d.dx, e.clientY - d.dy);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        if (d?.moved) keep(moveTo(e.clientX - d.dx, e.clientY - d.dy));
      }}
      onPointerCancel={() => (drag.current = null)}
      onClick={(e) => {
        if (drag.current?.moved) e.preventDefault(); // it was moved, not pressed
        drag.current = null;
      }}
      onKeyDown={(e) => {
        const step = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key];
        if (!step) return;
        e.preventDefault();
        keep(moveTo(left + step[0], top + step[1]));
      }}
      className={cn(
        "fixed inline-flex h-9 cursor-grab touch-none select-none items-center gap-1.5 rounded-full border border-brand-gold bg-black pl-1 pr-3 text-xs font-bold text-white shadow-lg shadow-black/40 active:cursor-grabbing",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold focus-visible:ring-offset-2 print:hidden",
        // On the map it stays under the panel, so it never covers what someone is reading.
        pathname.startsWith("/areas") ? "z-10" : "z-30",
        !(spot && room) && "invisible"
      )}
    >
      <Image src="/brand/ochworld-mark-gold.png" alt="" width={26} height={26} draggable={false} className="pointer-events-none size-[1.625rem] rounded-full" />
      Properties
      <span id="properties-button-help" className="sr-only">
        Drag it, or use the arrow keys, to move this button.
      </span>
    </Link>
  );
}
