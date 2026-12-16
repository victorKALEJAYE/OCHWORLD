"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, MapPin, Search } from "lucide-react";
import type { AreaSuggestion } from "@/algorithms/search-intent";
import type { ListingSuggestion } from "@/backend/search/queries";
import { formatPrice } from "@/shared/format";
import { cn } from "@/shared/utils";

type Suggestions = { areas: AreaSuggestion[]; listings: ListingSuggestion[] };
type Option = { key: string; href: string; label: string; detail: string; kind: "area" | "listing" };

const EMPTY: Suggestions = { areas: [], listings: [] };
const DEBOUNCE_MS = 250;

/**
 * Site-wide search: a plain GET form to /properties?q=…, so it works without
 * JavaScript. The search page reads areas, types, bedrooms and budgets out of
 * the text ("3 bed flat in Maitama under 5m").
 *
 * With JavaScript, suggestions appear while typing: matching areas (typos
 * allowed) and listings. Requests wait for a 250 ms pause and older ones are
 * cancelled, so a fast typist sends one request, not one per key.
 */
export function HeaderSearch({ className, id, compact = false }: { className?: string; id: string; compact?: boolean }) {
  const router = useRouter();
  const listId = useId();
  const [text, setText] = useState("");
  const [results, setResults] = useState<Suggestions>(EMPTY);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const q = text.trim();
    request.current?.abort();
    if (q.length < 2) {
      setResults(EMPTY);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search/suggest?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        if (!response.ok) return;
        setResults((await response.json()) as Suggestions);
        setActive(-1);
      } catch {
        // Cancelled or offline: keep whatever is showing; the form still works.
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text]);

  const options: Option[] = [
    ...results.areas.map((a) => ({
      key: `area-${a.slug}`,
      href: `/properties?district=${a.slug}`,
      label: a.name,
      detail: "Area",
      kind: "area" as const,
    })),
    ...results.listings.map((l) => ({
      key: `listing-${l.slug}`,
      href: `/properties/${l.slug}`,
      label: l.title,
      detail: `${l.district} · ${formatPrice(l.price, l.rentPeriod ?? undefined)}`,
      kind: "listing" as const,
    })),
  ];
  const showList = open && options.length > 0;
  const optionId = (i: number) => `${listId}-option-${i}`;

  function go(option: Option) {
    setOpen(false);
    router.push(option.href);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && options.length) {
      event.preventDefault();
      setOpen(true);
      setActive((i) => (i + 1) % options.length);
    } else if (event.key === "ArrowUp" && options.length) {
      event.preventDefault();
      setActive((i) => (i <= 0 ? options.length - 1 : i - 1));
    } else if (event.key === "Enter" && showList && active >= 0) {
      event.preventDefault();
      go(options[active]);
    } else if (event.key === "Escape") {
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <form action="/properties" method="get" role="search" aria-label="Search properties" className={cn("relative w-full", className)}>
      <div
        className={cn(
          "flex w-full items-center overflow-hidden rounded-xl border border-input bg-card pl-3 focus-within:ring-2 focus-within:ring-primary",
          compact ? "h-11 rounded-full" : "h-12"
        )}
      >
        <Search className="mr-2 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <label htmlFor={id} className="sr-only">
          Area, property type or budget
        </label>
        <input
          id={id}
          name="q"
          autoComplete="off"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? optionId(active) : undefined}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          placeholder={compact ? "Maitama, 3 bed flat…" : "Try “3 bed flat in Maitama under 5m”"}
          className="h-full min-w-0 flex-1 bg-transparent text-[0.95rem] outline-none placeholder:text-muted-foreground"
        />
        <button
          type="submit"
          className={cn(
            "h-full shrink-0 bg-primary font-semibold text-primary-foreground transition-colors hover:bg-primary/90",
            compact ? "m-1 h-9 rounded-full px-5 text-sm" : "px-7"
          )}
        >
          {compact ? "Go" : "Search"}
        </button>
      </div>

      <ul
        id={listId}
        role="listbox"
        aria-label="Suggestions"
        hidden={!showList}
        className="absolute inset-x-0 top-full z-50 mt-1 max-h-80 overflow-y-auto rounded-xl border border-border bg-card py-1 text-foreground shadow-elevated"
      >
        {options.map((option, i) => {
          const Icon = option.kind === "area" ? MapPin : Building2;
          return (
            <li
              key={option.key}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              // mousedown, not click: runs before the input's blur closes the list
              onMouseDown={(e) => {
                e.preventDefault();
                go(option);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn("flex cursor-pointer items-center gap-3 px-3 py-2 text-sm", i === active && "bg-muted")}
            >
              <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate font-medium">{option.label}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{option.detail}</span>
            </li>
          );
        })}
      </ul>
    </form>
  );
}
