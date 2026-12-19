"use client";

import * as React from "react";
import Image from "next/image";
import type { PropertyImage } from "@/shared/properties/types";
import { cardUrlFor } from "@/shared/media";
import { cn } from "@/shared/utils";

/**
 * Phones: every photo full width, swiped sideways, with a "2 / 5" counter and
 * a row of thumbnails underneath so visitors can see the other views of the
 * home at a glance and jump to one (owner, 19 Dec 2026).
 */
export function MobileGallery({ images, title }: { images: PropertyImage[]; title: string }) {
  const track = React.useRef<HTMLUListElement>(null);
  const [index, setIndex] = React.useState(0);

  const onScroll = () => {
    const el = track.current;
    if (!el) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== index) setIndex(i);
  };
  const go = (i: number) => {
    const el = track.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    setIndex(i);
  };

  return (
    <div className="space-y-2 md:hidden">
      <div className="relative overflow-hidden rounded-xl">
        <ul
          ref={track}
          onScroll={onScroll}
          className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-label={`${images.length} photos of ${title}`}
        >
          {images.map((img, i) => (
            <li key={img.url} className="relative aspect-[4/3] w-full shrink-0 snap-center bg-muted">
              <Image src={img.url} alt={img.alt || (i === 0 ? title : `${title}, photo ${i + 1}`)} fill priority={i === 0} sizes="100vw" className="object-cover" />
            </li>
          ))}
        </ul>
        {images.length > 1 && (
          <span className="pointer-events-none absolute bottom-3 right-3 rounded-full border border-white/30 bg-black/40 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-md" aria-live="polite">
            {index + 1} / {images.length}
          </span>
        )}
      </div>
      {images.length > 1 && (
        <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Choose a photo">
          {images.map((img, i) => (
            <li key={img.url} className="shrink-0">
              <button
                type="button"
                onClick={() => go(i)}
                aria-label={`Show photo ${i + 1} of ${images.length}`}
                aria-current={i === index || undefined}
                className={cn(
                  "relative block h-14 w-20 overflow-hidden rounded-lg border-2 bg-muted transition-opacity",
                  i === index ? "border-primary opacity-100" : "border-transparent opacity-70 hover:opacity-100"
                )}
              >
                <Image src={cardUrlFor(img.url)} alt="" fill sizes="80px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
