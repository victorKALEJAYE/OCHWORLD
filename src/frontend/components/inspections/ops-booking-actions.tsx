"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/frontend/components/ui/button";
import { Select } from "@/frontend/components/ui/select";
import { assignInspection, markInspectionPaid, markInspectionRefunded, setInspectionOutcome } from "@/backend/inspections/actions";
import type { InspectionBooking } from "@/shared/inspections/types";

type Option = { id: string; name: string };

/**
 * Operations controls for one booking. The database checks the chosen
 * assistant/vehicle is really free (travel gaps included) before switching.
 */
export function OpsBookingActions({
  booking,
  assistants,
  vehicles,
}: {
  booking: InspectionBooking;
  assistants: Option[];
  vehicles: Option[];
}) {
  const router = useRouter();
  const [assistantId, setAssistantId] = useState(booking.assistant?.id ?? "");
  const [vehicleId, setVehicleId] = useState(booking.vehicle?.id ?? "");
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>, done: string) =>
    start(async () => {
      const res = await fn();
      setMessage(res.ok ? { ok: true, text: done } : { ok: false, text: res.message ?? "Couldn't save." });
      if (res.ok) router.refresh();
    });

  const active = ["held", "confirmed"].includes(booking.status);
  const past = new Date(booking.startsAt).getTime() <= Date.now();
  const changed = assistantId !== (booking.assistant?.id ?? "") || vehicleId !== (booking.vehicle?.id ?? "");

  return (
    <div className="space-y-2">
      {active && !past && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-40 flex-1 text-xs font-semibold">
            Assistant
            <Select value={assistantId} onChange={(e) => setAssistantId(e.target.value)} className="h-9 text-sm">
              <option value="" disabled>
                Choose…
              </option>
              {assistants.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </label>
          {booking.needsTransport && (
            <label className="min-w-36 flex-1 text-xs font-semibold">
              Vehicle
              <Select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="h-9 text-sm">
                <option value="">Any free vehicle</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <Button
            size="sm"
            variant="secondary"
            disabled={!changed || !assistantId || pending}
            onClick={() => run(() => assignInspection(booking.id, assistantId, vehicleId || undefined), "Assignment saved.")}
          >
            {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Save
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {booking.status === "confirmed" && past && (
          <>
            <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setInspectionOutcome(booking.id, "completed"), "Marked completed.")}>
              Completed
            </Button>
            <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setInspectionOutcome(booking.id, "no_show"), "Marked no-show.")}>
              No-show
            </Button>
          </>
        )}
        {["confirmed", "completed", "no_show"].includes(booking.status) && booking.totalPrice > 0 && ["unpaid", "pending"].includes(booking.paymentStatus) && (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => markInspectionPaid(booking.id), "Marked paid.")}>
            Mark paid
          </Button>
        )}
        {booking.paymentStatus === "refund_due" && (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => markInspectionRefunded(booking.id), "Marked refunded.")}>
            Mark refunded
          </Button>
        )}
      </div>
      {message && <p className={message.ok ? "text-xs text-success" : "text-xs text-destructive"}>{message.text}</p>}
    </div>
  );
}
