import { MapPin, Search } from "lucide-react";
import type { DistrictSummary } from "@/shared/properties/types";
import { cn } from "@/shared/utils";

// Sent as ?tab=…; parsePropertyFilters turns it into listing type or property type.
const TABS = [
  { value: "", label: "All" },
  { value: "sale", label: "Buy" },
  { value: "rent", label: "Rent" },
  { value: "apartments", label: "Apartments" },
];

/**
 * Homepage search, Zillow-style: one big box. A plain GET form to
 * /properties?q=…&listing=…, so it works without JavaScript and the URL can be
 * shared. Typing a district name suggests it (native <datalist>); any other
 * text searches listing titles and addresses.
 */
export function HeroSearch({ districts, className }: { districts: DistrictSummary[]; className?: string }) {
  return (
    <form action="/properties" method="get" role="search" aria-label="Search properties" className={cn("w-full max-w-xl", className)}>
      <fieldset className="mb-3 inline-flex max-w-full glass-dark rounded-full p-1">
        <legend className="sr-only">What are you looking for?</legend>
        {TABS.map((t) => (
          <label
            key={t.label}
            className="cursor-pointer rounded-full px-3 py-1.5 text-sm font-semibold text-white transition-colors has-[:checked]:bg-white has-[:checked]:text-black has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-white sm:px-4"
          >
            <input type="radio" name="tab" value={t.value} defaultChecked={t.value === ""} className="sr-only" />
            {t.label}
          </label>
        ))}
      </fieldset>

      <div className="flex h-12 items-center rounded-lg border border-white/60 bg-white pl-3 pr-1.5 text-black shadow-elevated backdrop-blur-md supports-[backdrop-filter]:bg-white/85 focus-within:ring-2 focus-within:ring-primary sm:h-12 sm:pl-4">
        <MapPin className="mr-2 size-5 shrink-0 text-primary-ink" aria-hidden="true" />
        <label htmlFor="hero-q" className="sr-only">
          District, estate or street
        </label>
        <input
          id="hero-q"
          name="q"
          list="hero-districts"
          autoComplete="off"
          placeholder="Enter a district, estate or street"
          className="h-full min-w-0 flex-1 bg-transparent text-[0.95rem] outline-none placeholder:text-neutral-500 sm:text-base"
        />
        <datalist id="hero-districts">
          {districts.map((d) => (
            <option key={d.slug} value={d.name} />
          ))}
        </datalist>
        <button
          type="submit"
          aria-label="Search"
          className="grid size-9 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <Search className="size-5" aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
