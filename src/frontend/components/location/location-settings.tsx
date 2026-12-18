"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LocateFixed, MapPin, RotateCcw } from "lucide-react";
import { resetBrowserProfile } from "@/frontend/client/preferences";
import { Button } from "@/frontend/components/ui/button";
import { Select } from "@/frontend/components/ui/select";
import { chooseArea, resetRecommendations, setLocationChoice } from "@/backend/discovery/actions";
import { LOCATION_MESSAGES, findMyArea } from "./find-my-area";

type Props = {
  choice?: "enabled" | "declined";
  areas: { slug: string; name: string }[];
  /** The area recommendations start from (the `ow_area` cookie), if any. */
  current: string | null;
};

/**
 * Account settings → Location and recommendations. Turning location on asks
 * the browser (its own prompt) and keeps only the nearest area; turning it
 * off stops using the device location. Picking an area by hand always works.
 */
export function LocationSettings({ choice, areas, current }: Props) {
  const router = useRouter();
  const [area, setArea] = useState(current ?? "");
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();
  const enabled = choice === "enabled";
  const areaName = areas.find((a) => a.slug === area)?.name;

  function turnOn() {
    setMessage(undefined);
    start(async () => {
      const found = await findMyArea();
      if (found.ok) {
        const [, saved] = await Promise.all([chooseArea(found.area.slug), setLocationChoice("enabled")]);
        setArea(found.area.slug);
        setMessage(
          saved.status === "ok"
            ? `Location on. Recommendations now start near ${found.area.name}.`
            : `Recommendations now start near ${found.area.name}, but we couldn't save the setting on your account. Please try again.`
        );
      } else {
        if (found.reason === "outside") await setLocationChoice("enabled");
        setMessage(LOCATION_MESSAGES[found.reason]);
      }
      router.refresh();
    });
  }

  function turnOff() {
    start(async () => {
      const saved = await setLocationChoice("declined");
      setMessage(
        saved.status === "ok"
          ? "Location off. We won't use your device's location; your chosen area below still applies."
          : "We couldn't save that. Please try again."
      );
      router.refresh();
    });
  }

  function pick(slug: string) {
    setArea(slug);
    start(async () => {
      const res = await chooseArea(slug);
      setMessage(res.status === "ok" ? (slug ? "Area saved." : "Showing homes from all of Abuja.") : "We couldn't save that area. Please try again.");
      router.refresh();
    });
  }

  function reset() {
    resetBrowserProfile();
    start(async () => {
      const res = await resetRecommendations();
      setMessage(res.status === "ok" ? "Recommendations reset. We'll start learning again from here." : "We couldn't reset that. Please try again.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-background p-4">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/15 text-primary-ink">
            <LocateFixed className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="font-semibold">Use my location</p>
            <p className="text-sm text-muted-foreground">
              {enabled ? "On. We use the nearest area to recommend homes around you." : "Off. Turn it on to see homes near you first."}
            </p>
          </div>
        </div>
        {enabled ? (
          <Button type="button" variant="outline" onClick={turnOff} disabled={pending}>
            Turn off
          </Button>
        ) : (
          <Button type="button" onClick={turnOn} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <LocateFixed aria-hidden="true" />} Enable Location
          </Button>
        )}
      </div>

      <div className="space-y-2">
        <label htmlFor="settings-area" className="flex items-center gap-2 text-sm font-semibold">
          <MapPin className="size-4 text-primary-ink" aria-hidden="true" /> Show homes near
        </label>
        <Select id="settings-area" value={area} onChange={(e) => pick(e.target.value)} disabled={pending} className="sm:max-w-xs">
          <option value="">All of Abuja</option>
          {areas.map((a) => (
            <option key={a.slug} value={a.slug}>
              {a.name}
            </option>
          ))}
        </Select>
        <p className="text-xs text-muted-foreground">
          {areaName ? `Homes near ${areaName} come first; every other area still shows.` : "No area chosen: homes from all of Abuja."}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t pt-4">
        <Button type="button" variant="ghost" onClick={reset} disabled={pending}>
          <RotateCcw aria-hidden="true" /> Reset recommendations
        </Button>
        <p className="text-xs text-muted-foreground">Forgets what we&apos;ve learned from your searches and saves.</p>
      </div>

      {message && (
        <p role="status" className="rounded-xl bg-muted px-4 py-3 text-sm">
          {message}
        </p>
      )}
    </div>
  );
}
