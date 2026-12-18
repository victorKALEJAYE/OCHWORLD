"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LocateFixed } from "lucide-react";
import { Button } from "@/frontend/components/ui/button";
import { PickerSheet } from "@/frontend/components/ui/picker-sheet";
import { chooseArea, setLocationChoice } from "@/backend/discovery/actions";
import { LOCATION_MESSAGES, findMyArea, locationAlreadyAllowed } from "./find-my-area";

type Props = {
  /** The account's saved answer; undefined = not asked yet. */
  choice?: "enabled" | "declined";
};

const SESSION_KEY = "ow_loc_session";

/**
 * "Find properties closer to you" (owner, 18 Dec 2026): asked once after
 * sign-in, never on its own. The browser's permission prompt only appears
 * after "Enable Location". The answer is saved on the account, so it isn't
 * asked again; it can be changed under Account settings.
 *
 * With location enabled and the browser already allowing it, the area is
 * refreshed at most once per browser session. Only the nearest area's name is
 * kept (the `ow_area` cookie); the exact position never leaves the browser.
 */
export function LocationPrompt({ choice }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();

  useEffect(() => {
    if (choice === undefined) {
      // A short pause so it doesn't land on top of the page as it loads.
      const t = setTimeout(() => setOpen(true), 900);
      return () => clearTimeout(t);
    }
    if (choice !== "enabled") return;
    try {
      if (sessionStorage.getItem(SESSION_KEY)) return;
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      return;
    }
    // Already allowed: refresh the area quietly, once per session. Never prompts.
    locationAlreadyAllowed().then(async (allowed) => {
      if (!allowed) return;
      const found = await findMyArea();
      if (found.ok) {
        await chooseArea(found.area.slug);
        router.refresh();
      }
    });
  }, [choice, router]);

  function later() {
    setOpen(false);
    start(async () => {
      await setLocationChoice("declined");
    });
  }

  function enable() {
    setMessage(undefined);
    start(async () => {
      const found = await findMyArea();
      if (found.ok) {
        await Promise.all([chooseArea(found.area.slug), setLocationChoice("enabled")]);
        try {
          sessionStorage.setItem(SESSION_KEY, "1");
        } catch {
          /* ignore */
        }
        setOpen(false);
        router.refresh();
        return;
      }
      // Blocked or unavailable: carry on as normal, and don't ask again.
      await setLocationChoice(found.reason === "outside" ? "enabled" : "declined");
      setMessage(LOCATION_MESSAGES[found.reason]);
    });
  }

  if (!open) return null;
  return (
    <PickerSheet
      open
      onClose={message ? () => setOpen(false) : later}
      title="Find properties closer to you"
      footer={
        message ? (
          <Button type="button" size="lg" className="w-full" onClick={() => setOpen(false)}>
            Continue browsing
          </Button>
        ) : (
          <div className="flex gap-3">
            <Button type="button" variant="outline" size="lg" className="flex-1" onClick={later} disabled={pending}>
              Maybe Later
            </Button>
            <Button type="button" size="lg" className="flex-1" onClick={enable} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <LocateFixed aria-hidden="true" />}
              Enable Location
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-3">
        <span className="grid size-14 place-items-center rounded-full bg-primary/15 text-primary-ink">
          <LocateFixed className="size-7" aria-hidden="true" />
        </span>
        {message ? (
          <p role="status" className="text-sm">
            {message} You can change this any time in Account settings.
          </p>
        ) : (
          <>
            <p>Allow OCHWORLD to use your location to recommend properties and neighbourhoods around you.</p>
            <p className="text-xs text-muted-foreground">
              We only keep the name of the nearest area, never your exact location. Homes from every other area still show. You can change
              this any time in Account settings.
            </p>
          </>
        )}
      </div>
    </PickerSheet>
  );
}
