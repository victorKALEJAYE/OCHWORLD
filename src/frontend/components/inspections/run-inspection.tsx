"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, Loader2, Play } from "lucide-react";
import { Button } from "@/frontend/components/ui/button";
import { endInspection, startInspection } from "@/backend/inspections/actions";
import { formatInspectionTime } from "@/shared/inspections/format";
import { canStartInspection } from "@/shared/inspections/homes";
import type { InspectionBooking } from "@/shared/inspections/types";

/**
 * Start and End for the booking's agent or the team (owner, 27 Dec 2026).
 * Ending asks once more, because it completes the inspection. The database
 * checks who may press them and when.
 */
export function RunInspection({ booking: b }: { booking: Pick<InspectionBooking, "id" | "status" | "startsAt" | "endsAt" | "startedAt"> }) {
  const router = useRouter();
  const [ending, setEnding] = useState(false);
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();
  if (b.status !== "confirmed") return null;

  const run = (fn: typeof startInspection) =>
    start(async () => {
      const res = await fn(b.id);
      setMessage(res.ok ? undefined : res.message);
      setEnding(false);
      router.refresh();
    });
  const spinner = pending && <Loader2 className="animate-spin" aria-hidden="true" />;

  return (
    <div className="space-y-2">
      {!b.startedAt ? (
        canStartInspection(b.startsAt, b.endsAt) ? (
          <Button type="button" className="w-full sm:w-auto" disabled={pending} onClick={() => run(startInspection)}>
            {spinner || <Play aria-hidden="true" />} Start inspection
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">The Start button opens one hour before the inspection.</p>
        )
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-success">Started at {formatInspectionTime(b.startedAt)}</span>
          {ending ? (
            <>
              <Button type="button" disabled={pending} onClick={() => run(endInspection)}>
                {spinner} Yes, it&apos;s finished
              </Button>
              <Button type="button" variant="ghost" disabled={pending} onClick={() => setEnding(false)}>
                Not yet
              </Button>
            </>
          ) : (
            <Button type="button" onClick={() => setEnding(true)}>
              <CircleCheck aria-hidden="true" /> End inspection
            </Button>
          )}
        </div>
      )}
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  );
}
