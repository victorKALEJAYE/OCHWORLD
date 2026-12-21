"use client";

import * as React from "react";
import Image from "next/image";
import { cn } from "@/shared/utils";

export type HeroSlide = { src: string; alt: string; position?: string };
/**
 * Words shown with a picture (owner, 21 Dec 2026). The first title is the
 * page's h1. `accent`, the start of the title, is shown in gold on its own line
 * and the rest in white (owner: "mix white and gold").
 */
export type HeroCaption = { title: string; accent?: string; text?: string };

/** Time each picture stays before fading to the next. */
const SLIDE_MS = 6000;

/**
 * Full-bleed background that fades between pictures (the National Mosque,
 * then the National Christian Centre). The parent must be
 * `relative isolate overflow-hidden`. Visitors who prefer reduced motion see
 * the first picture only. An even black tint keeps white text readable.
 */
export function HeroSlideshow({
  slides,
  captions,
  tint = "bg-black/50",
}: {
  slides: HeroSlide[];
  /** One per picture, changing with it. All are stacked in one place so the banner doesn't jump. */
  captions?: HeroCaption[];
  tint?: string;
}) {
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
      {captions && captions.length > 0 && (
        <div className="grid">
          {captions.map((c, i) => {
            const shown = i === index % captions.length;
            const Title = i === 0 ? "h1" : "p";
            return (
              <div
                key={c.title}
                className={cn(
                  "col-start-1 row-start-1 self-end transition-opacity duration-1000 ease-in-out motion-reduce:transition-none",
                  shown ? "opacity-100" : "pointer-events-none opacity-0"
                )}
              >
                <Title className="max-w-[22ch] text-balance font-display text-[1.45rem] font-extrabold leading-[1.15] tracking-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)] sm:max-w-2xl sm:text-4xl lg:text-[2.75rem]">
                  {c.accent && c.title.startsWith(c.accent) ? (
                    <>
                      <span className="block text-brand-gold">{c.accent}</span>{" "}
                      {c.title.slice(c.accent.length).trim()}
                    </>
                  ) : (
                    c.title
                  )}
                </Title>
                {c.text && (
                  <p className="mt-3 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-brand-gold sm:text-sm">
                    <span className="h-px w-6 bg-brand-gold" aria-hidden="true" />
                    {c.text}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
