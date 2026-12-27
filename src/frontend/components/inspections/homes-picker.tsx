"use client";

import Image from "next/image";
import { Check, Home } from "lucide-react";
import { formatPrice } from "@/shared/format";
import type { PropertyCardData } from "@/shared/properties/types";
import { cn } from "@/shared/utils";

/** More homes in the same district to see on the same trip; the first one always stays. */
export function HomesPicker({
  first,
  homes,
  chosen,
  onChange,
  max,
}: {
  first: string;
  homes: PropertyCardData[];
  chosen: string[];
  onChange: (ids: string[]) => void;
  /** Including the first home. */
  max: number;
}) {
  const full = chosen.length >= max - 1;
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 rounded-2xl bg-muted px-4 py-3 text-sm">
        <Check className="size-4 shrink-0 text-success" aria-hidden="true" />
        <span>
          <span className="font-semibold">{first}</span> is your first home.
        </span>
      </p>
      <ul className="space-y-2">
        {homes.map((h) => {
          const at = chosen.indexOf(h.id);
          const selected = at >= 0;
          return (
            <li key={h.id}>
              <button
                type="button"
                aria-pressed={selected}
                disabled={!selected && full}
                onClick={() => onChange(selected ? chosen.filter((id) => id !== h.id) : [...chosen, h.id])}
                className={cn(
                  "flex w-full items-center gap-3 rounded-2xl border-2 p-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                  selected ? "border-success bg-success/10" : "border-border bg-card hover:border-success/50"
                )}
              >
                <span className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted text-muted-foreground">
                  {h.imageUrl ? <Image src={h.imageUrl} alt="" fill sizes="64px" className="object-cover" /> : <Home className="size-6" aria-hidden="true" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-sm font-semibold">{h.title}</span>
                  <span className="block text-sm text-muted-foreground">
                    {formatPrice(h.price, h.rentPeriod)} · {h.listingType === "rent" ? "Rent" : "Sale"}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={cn("grid size-7 shrink-0 place-items-center rounded-full border-2 text-xs font-bold", selected && "border-success bg-success text-success-foreground")}
                >
                  {selected && at + 2}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
