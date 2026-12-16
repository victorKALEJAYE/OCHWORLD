"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { RankedAssistant } from "@/algorithms/assignment";
import { Button } from "@/frontend/components/ui/button";
import { assignInspection } from "@/backend/inspections/actions";
import { cn } from "@/shared/utils";

/**
 * For the OCHWORLD team: assistants ranked for this booking, with reasons.
 * Assigning goes through the database, which re-checks they are free.
 */
export function AssistantSuggestions({ bookingId, ranked, canAssign }: { bookingId: string; ranked: RankedAssistant[]; canAssign: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<string>();
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();

  return (
    <div className="space-y-2">
      <ul className="divide-y rounded-md border">
        {ranked.map((a) => (
          <li key={a.assistantId} className={cn("flex flex-wrap items-center gap-3 p-3 text-sm", !a.isFree && "text-muted-foreground")}>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {a.name}
                {a.recommended && <span className="ml-2 rounded-full bg-success/15 px-2 py-0.5 text-xs font-bold text-success">Suggested</span>}
              </p>
              <p className="text-xs text-muted-foreground">{a.reasons.join(" · ")}</p>
            </div>
            {canAssign && a.isFree && !a.isCurrent && (
              <Button
                size="sm"
                variant={a.recommended ? "secondary" : "outline"}
                disabled={pending}
                onClick={() => {
                  setBusyId(a.assistantId);
                  start(async () => {
                    const res = await assignInspection(bookingId, a.assistantId);
                    setMessage(res.ok ? { ok: true, text: `${a.name} is assigned.` } : { ok: false, text: res.message ?? "Couldn't assign." });
                    if (res.ok) router.refresh();
                  });
                }}
              >
                {pending && busyId === a.assistantId && <Loader2 className="animate-spin" aria-hidden="true" />} Assign
              </Button>
            )}
          </li>
        ))}
      </ul>
      {message && (
        <p role="status" className={message.ok ? "text-xs text-success" : "text-xs text-destructive"}>
          {message.text}
        </p>
      )}
    </div>
  );
}
