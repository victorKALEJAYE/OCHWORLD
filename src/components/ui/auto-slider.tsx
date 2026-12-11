"use client";

import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

type AutoSliderProps = {
  children: React.ReactNode;
  /** Pixels per second. */
  speed?: number;
  /** What the row shows, for screen readers ("Hot deals"). */
  label: string;
  className?: string;
};

/**
 * Moving row (owner, 11 Dec 2026: "let hot deals start moving"). The row
 * glides slowly to the left and loops for ever. It is still a normal swipe
 * row: people can drag it, and laptops get previous/next buttons.
 *
 * The child element marked `data-slider-track` is the scrolling list. It
 * must hold its items repeated (see `repeatForSlider` in lib/slider.ts), with
 * `data-slider-copies` set to the number of copies, so the loop is seamless.
 *
 * It stops while the pointer is over it, while something in it has focus,
 * for a few seconds after a touch or button press, when it is off screen or
 * the tab is hidden, and never moves for people who ask for reduced motion
 * (the repeated copies are hidden for them).
 */
export function AutoSlider({ children, speed = 28, label, className }: AutoSliderProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const hover = useRef(false);
  const focus = useRef(false);
  const pausedUntil = useRef(0);

  useEffect(() => {
    const track = rootRef.current?.querySelector<HTMLElement>("[data-slider-track]");
    if (!track || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let visible = true;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    observer.observe(track);

    let pos = track.scrollLeft;
    let last = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      const setWidth = loopWidth(track);
      const running = !hover.current && !focus.current && now > pausedUntil.current && visible && !document.hidden;

      // Someone dragged or a button scrolled it: carry on from there.
      if (Math.abs(track.scrollLeft - pos) > 2) pos = track.scrollLeft;

      if (running && setWidth > 0) {
        pos += (speed * dt) / 1000;
        if (pos >= setWidth) pos -= setWidth;
        track.scrollLeft = pos;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [speed]);

  function go(direction: 1 | -1) {
    const track = rootRef.current?.querySelector<HTMLElement>("[data-slider-track]");
    if (!track) return;
    pausedUntil.current = performance.now() + 4000;
    const item = track.querySelector<HTMLElement>(":scope > *");
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    const step = (item?.getBoundingClientRect().width ?? 200) + gap;
    const setWidth = loopWidth(track);
    let left = track.scrollLeft;
    // Jump by one full copy first when needed, so the move never hits an end.
    if (setWidth > 0 && direction === -1 && left - step < 0) left += setWidth;
    if (setWidth > 0 && direction === 1 && left + step > track.scrollWidth - track.clientWidth) left -= setWidth;
    track.scrollLeft = left;
    track.scrollTo({ left: left + step * direction, behavior: "smooth" });
  }

  return (
    <div
      ref={rootRef}
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
      className={cn("group/slider relative", className)}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") hover.current = true;
      }}
      onPointerLeave={() => {
        hover.current = false;
      }}
      onTouchStart={() => {
        pausedUntil.current = performance.now() + 5000;
      }}
      onFocus={() => {
        focus.current = true;
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) focus.current = false;
      }}
    >
      {children}
      <SlideButton side="left" onClick={() => go(-1)} />
      <SlideButton side="right" onClick={() => go(1)} />
    </div>
  );
}

function SlideButton({ side, onClick }: { side: "left" | "right"; onClick: () => void }) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={side === "left" ? "Previous" : "Next"}
      className={cn(
        "glass absolute top-[38%] z-10 hidden size-9 -translate-y-1/2 place-items-center rounded-full border text-foreground shadow-elevated transition-opacity hover:bg-card motion-reduce:!hidden sm:grid sm:opacity-0 sm:focus-visible:opacity-100 sm:group-hover/slider:opacity-100",
        side === "left" ? "-left-3" : "-right-3"
      )}
    >
      <Icon className="size-5" aria-hidden="true" />
    </button>
  );
}

/** Width of one copy of the items: the distance from the first item to the first item of the second copy. */
function loopWidth(track: HTMLElement) {
  const copies = Number(track.dataset.sliderCopies) || 1;
  const items = track.children;
  if (copies < 2 || items.length < copies) return 0;
  const perCopy = items.length / copies;
  return (items[perCopy] as HTMLElement).offsetLeft - (items[0] as HTMLElement).offsetLeft;
}

