"use client";

import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/shared/utils";

type AutoSliderProps = {
  children: React.ReactNode;
  /** Milliseconds between moves. */
  interval?: number;
  /** What the row shows, for screen readers ("Hot deals"). */
  label: string;
  className?: string;
};

/**
 * Carousel for a row of cards (owner, 11 Dec 2026: only Hot deals moves,
 * card by card). Every few seconds it slides one card to the left and loops
 * for ever. It is still a normal swipe row, and laptops get previous/next
 * buttons.
 *
 * The child element marked `data-slider-track` is the scrolling list. It
 * must hold its items repeated (see `repeatForSlider` in shared/slider.ts),
 * with `data-slider-copies` set to the number of copies, so the loop is
 * seamless: past the first copy it jumps back by one copy, which looks the
 * same, before sliding on.
 *
 * It stops while the pointer is over it, while something in it has focus,
 * for a few seconds after a touch or button press, when it is off screen or
 * the tab is hidden, and never moves for people who ask for reduced motion
 * (the repeated copies are hidden for them).
 */
export function AutoSlider({ children, interval = 3000, label, className }: AutoSliderProps) {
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

    const timer = window.setInterval(() => {
      const running = !hover.current && !focus.current && performance.now() > pausedUntil.current && visible && !document.hidden;
      if (running) move(track, 1);
    }, interval);

    return () => {
      window.clearInterval(timer);
      observer.disconnect();
    };
  }, [interval]);

  function go(direction: 1 | -1) {
    const track = rootRef.current?.querySelector<HTMLElement>("[data-slider-track]");
    if (!track) return;
    pausedUntil.current = performance.now() + 5000;
    move(track, direction);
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

/** Slide one card along, wrapping round through the repeated copies. */
function move(track: HTMLElement, direction: 1 | -1) {
  const item = track.querySelector<HTMLElement>(":scope > *");
  if (!item) return;
  const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
  const step = item.getBoundingClientRect().width + gap;
  const setWidth = loopWidth(track);
  const max = track.scrollWidth - track.clientWidth;
  let left = track.scrollLeft;
  if (setWidth > 0 && direction === 1 && left + step > Math.min(setWidth, max) + 2) left -= setWidth;
  if (setWidth > 0 && direction === -1 && left - step < -2) left += setWidth;
  if (left !== track.scrollLeft) track.scrollTo({ left, behavior: "instant" });
  track.scrollTo({ left: left + step * direction, behavior: "smooth" });
}

/** Width of one copy of the items: the distance from the first item to the first item of the second copy. */
function loopWidth(track: HTMLElement) {
  const copies = Number(track.dataset.sliderCopies) || 1;
  const items = track.children;
  if (copies < 2 || items.length < copies) return 0;
  const perCopy = items.length / copies;
  return (items[perCopy] as HTMLElement).offsetLeft - (items[0] as HTMLElement).offsetLeft;
}

