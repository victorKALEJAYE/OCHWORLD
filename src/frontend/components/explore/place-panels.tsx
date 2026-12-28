import { ArrowLeft, Clock, Globe, Loader2, MapPin, Navigation, Phone, Star, type LucideIcon } from "lucide-react";
import type { PlaceDetails } from "@/frontend/components/explore/map-engine";
import type { Place, PlaceKind } from "@/frontend/components/explore/street-snap-map";
import { hoursToday } from "@/shared/explore/map";
import { cn } from "@/shared/utils";

/** "What's around this home": kinds of place and how far, on the chosen home's panel. */
export function NearbyPanel({
  options,
  chosen,
  onToggle,
  distances,
  km,
  onKm,
  summary,
}: {
  options: { value: PlaceKind; label: string; icon: LucideIcon; colour: string }[];
  chosen: PlaceKind[];
  onToggle: (kind: PlaceKind) => void;
  /** In km, straight line. */
  distances: number[];
  km: number;
  onKm: (km: number) => void;
  summary?: string;
}) {
  const pill = (on: boolean) =>
    cn("inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors", on ? "bg-white text-black" : "bg-white/10 text-white/85 hover:bg-white/15");
  return (
    <section className="space-y-3" aria-label="Around this home">
      <h2 className="text-base font-bold">What&apos;s around this home?</h2>
      <div role="group" aria-label="Kinds of place" className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={chosen.includes(o.value)} onClick={() => onToggle(o.value)} className={pill(chosen.includes(o.value))}>
            <o.icon className="size-4" style={chosen.includes(o.value) ? undefined : { color: o.colour }} aria-hidden="true" />
            {o.label}
          </button>
        ))}
      </div>
      {chosen.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Distance from the home" className="flex gap-2">
            {distances.map((d) => (
              <button key={d} type="button" aria-pressed={km === d} onClick={() => onKm(d)} className={cn(pill(km === d), km === d && "bg-brand-gold")}>
                {d} km
              </button>
            ))}
          </div>
          <span className="text-white/70" aria-live="polite">
            {summary}
          </span>
        </div>
      )}
      <p className="text-xs text-white/60">The home&apos;s pin is approximate (within a few hundred metres), so distances are too.</p>
    </section>
  );
}

/** One place: only what the map service gives. Missing details are left out, never guessed. */
export function PlacePanel({ place, google, details, onBack, backLabel }: { place: Place; google: boolean; details: PlaceDetails | "loading" | "failed"; onBack: () => void; backLabel: string }) {
  const found = typeof details === "object" ? details : undefined;
  const today = found && hoursToday(found.hours);
  const directions = `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination: place.at.join(","), ...(place.id ? { destination_place_id: place.id } : {}) })}`;
  const row = "flex items-start gap-3";
  const icon = "mt-0.5 size-4 shrink-0 text-white/50";
  return (
    <section className="space-y-4" aria-label={place.name}>
      <div className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
        {found?.rating !== undefined && (
          <p className={row}>
            <Star className={cn(icon, "fill-brand-gold text-brand-gold")} aria-hidden="true" />
            <span>
              <strong>{found.rating.toFixed(1)}</strong> out of 5{found.ratings ? ` · ${found.ratings.toLocaleString("en")} Google ratings` : ""}
            </span>
          </p>
        )}
        {place.address && (
          <p className={row}>
            <MapPin className={icon} aria-hidden="true" />
            {place.address}
          </p>
        )}
        {found && found.hours.length > 0 && (
          <details className={cn(row, "block")}>
            <summary className="flex cursor-pointer items-start gap-3">
              <Clock className={icon} aria-hidden="true" />
              <span>{today ? `Today: ${today}` : "Opening hours"}</span>
            </summary>
            <ul className="mt-2 space-y-1 pl-7 text-xs text-white/70">
              {found.hours.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </details>
        )}
        {found?.phone && (
          <a href={`tel:${found.phone.replace(/[^\d+]/g, "")}`} className={cn(row, "hover:underline")}>
            <Phone className={icon} aria-hidden="true" />
            {found.phone}
          </a>
        )}
        {found?.website && (
          <a href={found.website} target="_blank" rel="noopener noreferrer nofollow" className={cn(row, "hover:underline")}>
            <Globe className={icon} aria-hidden="true" />
            Website
          </a>
        )}
        {details === "loading" && (
          <p className={cn(row, "text-white/60")} role="status">
            <Loader2 className={cn(icon, "animate-spin")} aria-hidden="true" /> Getting details…
          </p>
        )}
        <p className="text-xs text-white/60">{google ? "Google Maps" : "From OpenStreetMap"}</p>
      </div>
      <div className="flex gap-2">
        <a href={directions} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-full bg-brand-gold px-3 font-bold text-black hover:brightness-110">
          <Navigation className="size-4" aria-hidden="true" /> Directions
        </a>
        <button type="button" onClick={onBack} className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-full bg-white/10 px-3 font-semibold hover:bg-white/15">
          <ArrowLeft className="size-4" aria-hidden="true" /> {backLabel}
        </button>
      </div>
    </section>
  );
}
