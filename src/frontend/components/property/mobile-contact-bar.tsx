"use client";

import * as React from "react";
import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import { cn } from "@/shared/utils";

/**
 * Phones and tablets: the price and "Book an inspection" pinned to the bottom
 * of the screen (owner, 19 Dec 2026: replaces "Contact agent", the enquiry
 * form was removed). Hides itself while the inspection card or the footer is
 * on screen.
 */
export function MobileContactBar({ price, href, watchId, label = "Book an inspection" }: { price: string; href: string; watchId: string; label?: string }) {
  const [hidden, setHidden] = React.useState(false);

  React.useEffect(() => {
    const targets = [document.getElementById(watchId), document.querySelector("footer")].filter(Boolean) as Element[];
    if (targets.length === 0) return;
    const onScreen = new Set<Element>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) onScreen.add(e.target);
        else onScreen.delete(e.target);
      }
      setHidden(onScreen.size > 0);
    });
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, [watchId]);

  return (
    <div
      aria-hidden={hidden || undefined}
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,0.06)] backdrop-blur transition-transform duration-200 lg:hidden",
        hidden && "translate-y-full"
      )}
    >
      <div className="mx-auto flex max-w-content items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <p className="min-w-0 truncate font-display text-lg font-bold">{price}</p>
        <Link
          href={href}
          tabIndex={hidden ? -1 : undefined}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <CalendarCheck className="size-4" aria-hidden="true" />
          {label}
        </Link>
      </div>
    </div>
  );
}
