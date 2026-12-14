"use client";

import { useState, useTransition } from "react";
import { LocateFixed, MapPin } from "lucide-react";
import { nearestArea, type Area } from "@/algorithms/location";
import { chooseArea } from "@/server/discovery/actions";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";

type AreaOption = Area & { name: string };

/**
 * "Homes near …" bar above the homepage listing rows. Choosing an area moves
 * nearby homes up; it never hides other areas. "Use my location" finds the
 * nearest area here in the browser and sends only that area's name to the
 * server: the coordinates are dropped straight away and never stored.
 */
export function AreaPicker({ areas, current }: { areas: AreaOption[]; current: string | null }) {
  const [value, setValue] = useState(current ?? "");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save(slug: string) {
    setValue(slug);
    setMessage(null);
    startTransition(async () => {
      const result = await chooseArea(slug);
      if (result.status === "error") setMessage("We couldn't save that area. Please try again.");
    });
  }

  function locate() {
    if (!("geolocation" in navigator)) {
      setMessage("Your browser can't share a location. Pick your area instead.");
      return;
    }
    setMessage("Finding your area…");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const slug = nearestArea([position.coords.latitude, position.coords.longitude], areas);
        if (slug) save(slug);
        else setMessage("You seem to be outside Abuja. Pick an area instead.");
      },
      () => setMessage("We couldn't get your location. Pick your area instead."),
      { enableHighAccuracy: false, maximumAge: 10 * 60 * 1000, timeout: 10_000 }
    );
  }

  return (
    <section className="mx-auto mt-6 max-w-content px-4 sm:mt-8 sm:px-6" aria-label="Your area">
      <div className="flex flex-col gap-2 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:gap-3 sm:p-4">
        <label htmlFor="area-picker" className="flex items-center gap-2 text-sm font-semibold">
          <MapPin className="size-4 text-primary-ink" aria-hidden="true" />
          Show homes near
        </label>
        <div className="sm:w-60">
          <Select id="area-picker" value={value} disabled={pending} onChange={(e) => save(e.target.value)}>
            <option value="">All of Abuja</option>
            {areas.map((a) => (
              <option key={a.slug} value={a.slug}>
                {a.name}
              </option>
            ))}
          </Select>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={locate} disabled={pending}>
          <LocateFixed className="size-4" aria-hidden="true" />
          Use my location
        </Button>
        <p className="text-xs text-muted-foreground sm:ml-auto" aria-live="polite">
          {message ?? (value ? "Nearby homes come first; other areas still show." : "Pick an area to see nearby homes first.")}
        </p>
      </div>
    </section>
  );
}
