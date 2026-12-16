"use client";

import * as React from "react";
import Image from "next/image";
import { cn } from "@/shared/utils";

export type HeroSlide = { src: string; alt: string; position?: string };

/** Time each picture stays before fading to the next. */
const SLIDE_MS = 6000;

/**
 * Full-bleed background that fades between pictures (the National Mosque,
 * then the National Christian Centre). The parent must be
 * `relative isolate overflow-hidden`. Visitors who prefer reduced motion see
 * the first picture only. An even black tint keeps white text readable.
 */
export function HeroSlideshow({ slides, tint = "bg-black/50" }: { slides: HeroSlide[]; tint?: string }) {
  const [index, setIndex] = React.useState(0);

  React.useEffect(() => {
    if (slides.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      if (!document.hidden) setIndex((i) => (i + 1) % slides.length);
    }, SLIDE_MS);
    return () => window.clearInterval(id);
  }, [slides.length]);

  return (
    <>
      {slides.map((s, i) => (
        <Image
          key={s.src}
          src={s.src}
          alt={i === index ? s.alt : ""}
          aria-hidden={i === index ? undefined : true}
          fill
          priority={i === 0}
          sizes="(min-width: 1280px) 1200px, 100vw"
          className={cn(
            "-z-20 object-cover transition-opacity duration-1000 ease-in-out motion-reduce:transition-none",
            i === index ? "opacity-100" : "opacity-0"
          )}
          style={{ objectPosition: s.position ?? "center" }}
        />
      ))}
      <div aria-hidden="true" className={cn("absolute inset-0 -z-10", tint)} />
    </>
  );
}
