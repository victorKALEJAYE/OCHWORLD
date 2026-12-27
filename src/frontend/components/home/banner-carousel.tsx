"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Pause, Play } from "lucide-react";
import { cn } from "@/shared/utils";

export type Banner = {
  href: string;
  kicker: string;
  title: string;
  text: string;
  action: string;
  image?: string;
  tone: "dark" | "gold" | "green";
};

const TONES: Record<Banner["tone"], { box: string; kicker: string; action: string }> = {
  dark: { box: "bg-black text-white", kicker: "text-brand-gold", action: "bg-brand-gold text-black" },
  gold: { box: "bg-primary text-black", kicker: "text-black/80", action: "bg-black text-white" },
  green: { box: "bg-success text-success-foreground", kicker: "text-success-foreground/90", action: "bg-white text-black" },
};

const SLIDE_MS = 5000;

/**
 * One large banner at a time with the next one peeking in, dots underneath.
 * Swipe, tap a dot, or let it move on by itself. It waits while someone
 * touches, points at or tabs into it, can be paused, and never moves by itself
 * for people who turn motion off.
 */
export function BannerCarousel({ banners }: { banners: Banner[] }) {
  const track = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [held, setHeld] = useState(false);

  useEffect(() => setPlaying(!window.matchMedia("(prefers-reduced-motion: reduce)").matches), []);

  function show(i: number) {
    const el = track.current;
    const slide = el?.children[i] as HTMLElement | undefined;
    if (!el || !slide) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Moves only the banners, never the page.
    el.scrollTo({ left: slide.offsetLeft - (el.clientWidth - slide.offsetWidth) / 2, behavior: calm ? "auto" : "smooth" });
  }

  useEffect(() => {
    if (!playing || held || banners.length < 2) return;
    // Repeats, so a slide cut short by a scroll or a hidden tab is simply tried again.
    const id = window.setInterval(() => {
      if (!document.hidden) show((index + 1) % banners.length);
    }, SLIDE_MS);
    return () => window.clearInterval(id);
  }, [playing, held, index, banners.length]);

  function onScroll() {
    const el = track.current;
    if (!el) return;
    const middle = el.scrollLeft + el.clientWidth / 2;
    const slides = [...el.children] as HTMLElement[];
    const distance = (s: HTMLElement) => Math.abs(s.offsetLeft + s.offsetWidth / 2 - middle);
    setIndex(slides.reduce((best, s, i) => (distance(s) < distance(slides[best]) ? i : best), 0));
  }

  return (
    <section
      aria-label="Offers"
      aria-roledescription="carousel"
      className="mx-auto mt-8 max-w-content sm:mt-12"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onPointerCancel={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <ul
        ref={track}
        onScroll={onScroll}
        className="relative flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:gap-5 sm:px-6 [&::-webkit-scrollbar]:hidden"
      >
        {banners.map((b) => {
          const tone = TONES[b.tone];
          return (
            <li key={b.title} className="w-[89%] shrink-0 snap-center sm:w-[82%]">
              <Link href={b.href} className={cn("relative isolate flex h-52 overflow-hidden rounded-3xl shadow-card sm:h-72 lg:h-80", tone.box)}>
                {b.image && (
                  <span aria-hidden="true" className="absolute inset-y-0 right-0 -z-10 w-[47%] [clip-path:polygon(22%_0,100%_0,100%_100%,0_100%)] sm:w-[55%]">
                    <Image src={b.image} alt="" fill sizes="(min-width: 1280px) 560px, 50vw" className="object-cover" />
                  </span>
                )}
                <span className={cn("flex flex-col items-start justify-center p-5 sm:px-8 sm:py-5 lg:p-12", b.image ? "w-[60%] sm:w-[52%]" : "w-full")}>
                  <span className={cn("text-[0.65rem] font-bold uppercase tracking-[0.12em] sm:text-sm", tone.kicker)}>{b.kicker}</span>
                  <span className="mt-1 font-display text-xl font-extrabold leading-tight sm:text-2xl md:text-3xl lg:text-4xl">{b.title}</span>
                  <span className="mt-1.5 text-xs leading-snug sm:mt-3 sm:text-base">{b.text}</span>
                  <span className={cn("mt-3 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold sm:mt-5 sm:px-5 sm:py-2.5 sm:text-sm", tone.action)}>
                    {b.action} <ArrowRight className="size-3.5 sm:size-4" aria-hidden="true" />
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex items-center justify-center">
        {banners.map((b, i) => (
          <button key={b.title} type="button" onClick={() => show(i)} aria-label={`Show offer ${i + 1}: ${b.title}`} aria-current={i === index || undefined} className="grid h-8 min-w-6 place-items-center">
            <span className={cn("block h-2.5 rounded-full border-2 border-foreground transition-all", i === index ? "w-7 bg-foreground" : "w-2.5")} />
          </button>
        ))}
        <button type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pause the offers" : "Play the offers"} className="ml-1 grid size-8 place-items-center text-muted-foreground">
          {playing ? <Pause className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
        </button>
      </div>
    </section>
  );
}
