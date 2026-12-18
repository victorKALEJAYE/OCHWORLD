"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LocateFixed, MapPin, RotateCcw, X } from "lucide-react";
import { nearestArea, type Area } from "@/algorithms/location";
import { resetBrowserProfile } from "@/frontend/client/preferences";
import { chooseArea, resetRecommendations } from "@/backend/discovery/actions";
import { Button } from "@/frontend/components/ui/button";
import { Select } from "@/frontend/components/ui/select";

type AreaOption = Area & { name: string };

/**
 * "Homes near …" bar above the homepage listing rows. Choosing an area moves
 * nearby homes up; it never hides other areas.
 *
 * Location (owner, 18 Dec 2026): instead of a button to press every visit, a
 * visitor with no area gets one short card asking to use their location. It
 * is shown once per browser (remembered in localStorage, `ow_loc_prompt`);
 * the browser's own permission prompt only appears after "Use my location".
 * If the browser already allows it, the area is found without asking. Either
 * way the nearest area is worked out here in the browser and only its name
 * goes to the server: the coordinates are dropped straight away.
 * "Reset recommendations" forgets what this browser (and, when signed in,
 * the account) has learned; the chosen area stays until changed.
 */
export function AreaPicker({ areas, current }: { areas: AreaOption[]; current: string | null }) {
  const [value, setValue] = useState(current ?? "");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const [prompt, setPrompt] = useState(false);
  const selectRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    if (current || !("geolocation" in navigator)) return;
    let asked = false;
    try {
      asked = localStorage.getItem(PROMPT_KEY) !== null;
    } catch {
      asked = true; // storage blocked: don't risk asking on every visit
    }
    // Already allowed earlier: find the area quietly. Otherwise ask once.
    const permissions = navigator.permissions?.query({ name: "geolocation" as PermissionName });
    if (!permissions) {
      if (!asked) setPrompt(true);
      return;
    }
    permissions
      .then((status) => {
        if (status.state === "granted") locate();
        else if (status.state === "prompt" && !asked) setPrompt(true);
      })
      .catch(() => {
        if (!asked) setPrompt(true);
      });
    // Runs once on arrival; `locate` only uses stable values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function closePrompt(answer: "allowed" | "declined" | "manual") {
    try {
      localStorage.setItem(PROMPT_KEY, answer);
    } catch {
      /* ignore */
    }
    setPrompt(false);
  }

  function reset() {
    resetBrowserProfile();
    setMessage(null);
    startTransition(async () => {
      const result = await resetRecommendations();
      setMessage(result.status === "ok" ? "Recommendations reset. We'll start learning again from here." : "We couldn't reset that. Please try again.");
      router.refresh();
    });
  }

  function save(slug: string) {
    setValue(slug);
    setMessage(null);
    startTransition(async () => {
      const result = await chooseArea(slug);
      if (result.status === "error") setMessage("We couldn't save that area. Please try again.");
      else router.refresh();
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
    <>
    <section className="mx-auto mt-6 max-w-content px-4 sm:mt-8 sm:px-6" aria-label="Your area">
      <div className="flex flex-col gap-2 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:gap-3 sm:p-4">
        <label htmlFor="area-picker" className="flex items-center gap-2 text-sm font-semibold">
          <MapPin className="size-4 text-primary-ink" aria-hidden="true" />
          Show homes near
        </label>
        <div className="sm:w-60">
          <Select ref={selectRef} id="area-picker" value={value} disabled={pending} onChange={(e) => save(e.target.value)}>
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
        <Button type="button" variant="ghost" size="sm" onClick={reset} disabled={pending} className="text-muted-foreground">
          <RotateCcw className="size-4" aria-hidden="true" />
          Reset recommendations
        </Button>
        <p className="text-xs text-muted-foreground sm:ml-auto" aria-live="polite">
          {message ?? (value ? "Nearby homes come first; other areas still show." : "Pick an area to see nearby homes first.")}
        </p>
      </div>
    </section>
    {prompt && (
      <div
        role="dialog"
        aria-labelledby="location-prompt-title"
        className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-2xl border bg-background p-4 shadow-card duration-300 animate-in fade-in slide-in-from-bottom-4 motion-reduce:animate-none lg:inset-x-auto lg:bottom-6 lg:right-6"
      >
        <button
          type="button"
          onClick={() => closePrompt("declined")}
          className="absolute right-2 top-2 rounded-full p-1.5 text-muted-foreground hover:bg-muted"
          aria-label="Not now"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
        <p id="location-prompt-title" className="flex items-center gap-2 pr-6 font-semibold">
          <LocateFixed className="size-4 text-primary-ink" aria-hidden="true" />
          Homes around you
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Use your location to discover properties and get better recommendations around you. We only keep the area
          name, never your exact location.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => {
              closePrompt("allowed");
              locate();
            }}
          >
            Use my location
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              closePrompt("manual");
              selectRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
              selectRef.current?.focus();
            }}
          >
            Choose an area
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => closePrompt("declined")}>
            Not now
          </Button>
        </div>
      </div>
    )}
    </>
  );
}

const PROMPT_KEY = "ow_loc_prompt";
