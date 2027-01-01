"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronUp, X } from "lucide-react";
import { cn } from "@/shared/utils";

export type SheetState = "closed" | "peek" | "half" | "full";

type Props = {
  state: SheetState;
  onState: (state: SheetState) => void;
  /** Always visible, also when only peeking: a title and a short summary. */
  header: ReactNode;
  /** Label of the button that brings a hidden panel back. */
  reopenLabel: string;
  label: string;
  children: ReactNode;
  /** What the panel is about. When it changes, the panel starts from its top again. */
  view?: string;
  /** Told how many pixels at the bottom of the map a phone panel covers (0 on laptops; a full panel counts as half). */
  onCover?: (pixels: number) => void;
  /** Leaves the map's bottom-left corner free on laptops, for Google's logo. */
  raised?: boolean;
};

/** Least height of the peeking strip (handle + header); it grows to fit the header. */
const PEEK_PX = 92;
/** Share of the map the open sheet may cover at most. */
const FULL_SHARE = 0.9;
const HALF_SHARE = 0.48;

/** True from the laptop breakpoint (lg), where the sheet becomes a side panel. */
function useIsWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(min-width: 1024px)");
    const update = () => setWide(q.matches);
    update();
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, []);
  return wide;
}

/**
 * The panel over SnapMap: on phones a sheet that slides up from the bottom
 * (peek, half, full; drag the handle or tap it; drag down or × to hide), on
 * laptops a panel down the left side. The map stays usable around it.
 */
export function MapSheet({ state, onState, header, reopenLabel, label, children, view, onCover, raised }: Props) {
  const wide = useIsWide();
  const root = useRef<HTMLDivElement>(null);
  const [parentH, setParentH] = useState(0);
  const handle = useRef<HTMLDivElement>(null);
  const [peekH, setPeekH] = useState(PEEK_PX);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ y: number; offset: number; t: number } | null>(null);
  const moved = useRef(false);
  const body = useRef<HTMLDivElement>(null);

  // A newly chosen district's details come first; without this the list kept its place and hid them.
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [view]);

  useLayoutEffect(() => {
    const parent = root.current?.parentElement;
    if (!parent) return;
    const update = () => setParentH(parent.clientHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  // The peeking strip is as tall as its header (an area with links needs more room than a title).
  useLayoutEffect(() => {
    const node = handle.current;
    if (!node) return;
    const update = () => setPeekH(Math.max(PEEK_PX, Math.ceil(node.getBoundingClientRect().height)));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(node);
    return () => ro.disconnect();
  }, [wide]);

  const height = Math.round(parentH * FULL_SHARE);
  const offsets: Record<SheetState, number> = {
    full: 0,
    half: Math.max(0, height - Math.round(parentH * HALF_SHARE)),
    peek: Math.max(0, height - peekH),
    closed: height + 12,
  };
  const offset = drag ?? offsets[state];
  const covered = wide || state === "closed" ? 0 : height - offsets[state === "full" ? "half" : state];
  useEffect(() => onCover?.(covered), [covered, onCover]);
  const bodyHeight = Math.max(0, height - offsets[state === "closed" ? "peek" : state] - peekH);

  function onPointerDown(e: React.PointerEvent) {
    if (wide || e.button !== 0) return;
    start.current = { y: e.clientY, offset: offsets[state], t: performance.now() };
    moved.current = false;
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!start.current) return;
    const dy = e.clientY - start.current.y;
    // Only a real drag takes over the pointer, so taps on links and buttons in the header still work.
    if (!moved.current && Math.abs(dy) > 6) {
      moved.current = true;
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* the pointer is already gone; the drag still follows the moves we get */
      }
    }
    if (moved.current) setDrag(Math.min(offsets.closed, Math.max(0, start.current.offset + dy)));
  }

  function onPointerUp(e: React.PointerEvent) {
    const s = start.current;
    start.current = null;
    if (!s || !moved.current) return;
    const end = Math.min(offsets.closed, Math.max(0, s.offset + (e.clientY - s.y)));
    const speed = (e.clientY - s.y) / Math.max(1, performance.now() - s.t); // px per ms, + is down
    const order: SheetState[] = ["full", "half", "peek", "closed"];
    const nearest = order.reduce((best, st) => (Math.abs(offsets[st] - end) < Math.abs(offsets[best] - end) ? st : best), state);
    // A quick flick moves at least one step that way; a long drag goes where it was let go.
    const from = order.indexOf(state);
    let i = order.indexOf(nearest);
    if (speed > 0.6) i = Math.max(i, from + 1);
    else if (speed < -0.6) i = Math.min(i, from - 1);
    const next = order[Math.min(order.length - 1, Math.max(0, i))];
    setDrag(null);
    onState(next);
  }

  // Laptops: a panel down the left, hidden with ×, brought back with a button.
  if (wide) {
    return (
      <div ref={root} className="contents">
        {state === "closed" ? (
          <ReopenButton label={reopenLabel} onClick={() => onState("half")} className="left-4 top-[7rem]" />
        ) : (
          <section
            aria-label={label}
            className={cn(
              "absolute left-4 top-[7rem] z-20 flex w-[24rem] flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#1c1a17]/95 text-white shadow-2xl shadow-black/50 backdrop-blur-md",
              raised ? "bottom-10" : "bottom-4"
            )}
          >
            <div className="flex items-start gap-2 border-b border-white/10 px-5 py-4">
              <div className="min-w-0 flex-1">{header}</div>
              <CloseButton onClick={() => onState("closed")} />
            </div>
            <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div ref={root} className="contents">
      {state === "closed" && drag === null && <ReopenButton label={reopenLabel} onClick={() => onState("peek")} className="bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2" />}
      <section
        aria-label={label}
        aria-hidden={state === "closed" && drag === null ? true : undefined}
        style={{ height, transform: `translateY(${offset}px)` }}
        className={cn(
          "absolute inset-x-0 bottom-0 z-20 flex flex-col rounded-t-3xl border-t border-white/10 bg-[#1c1a17]/95 text-white shadow-[0_-12px_40px_rgba(0,0,0,0.45)] backdrop-blur-md",
          drag === null && "motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out",
          parentH === 0 && "invisible"
        )}
      >
        {/* Handle: drag it, or tap to open and close. */}
        <div
          ref={handle}
          className="shrink-0 touch-none select-none px-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2"
          style={{ minHeight: PEEK_PX }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            start.current = null;
            setDrag(null);
          }}
        >
          <button
            type="button"
            onClick={() => {
              if (moved.current) return;
              onState(state === "peek" ? "half" : state === "half" ? "full" : "peek");
            }}
            aria-expanded={state === "half" || state === "full"}
            aria-label={state === "full" ? "Make the panel smaller" : "Show more"}
            className="mx-auto mb-2 flex h-5 w-16 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold"
          >
            <span className="block h-1.5 w-11 rounded-full bg-white/35" aria-hidden="true" />
          </button>
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">{header}</div>
            <CloseButton onClick={() => onState("closed")} />
          </div>
        </div>
        <div ref={body} className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-6" style={{ height: bodyHeight }} inert={state === "peek" || state === "closed" ? true : undefined}>
          {children}
        </div>
      </section>
    </div>
  );
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Hide the panel"
      className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold"
    >
      <X className="size-4" aria-hidden="true" />
    </button>
  );
}

function ReopenButton({ label, onClick, className }: { label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "absolute z-20 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/85 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-black/40 backdrop-blur-md hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold",
        className
      )}
    >
      <ChevronUp className="size-4 text-brand-gold" aria-hidden="true" />
      {label}
    </button>
  );
}
