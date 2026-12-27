"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, CreditCard, Loader2, XCircle } from "lucide-react";
import { SlotPicker } from "@/frontend/components/inspections/slot-picker";
import { Button } from "@/frontend/components/ui/button";
import { cancelInspection, payForInspection, rescheduleInspection } from "@/backend/inspections/actions";
import { formatCountdown, formatInspectionTime } from "@/shared/inspections/format";
import { formatNaira } from "@/shared/format";

/** Live "time left on your hold" that refreshes the page when it runs out. */
export function HoldCountdown({ until }: { until: string }) {
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = new Date(until).getTime() - now;
  useEffect(() => {
    if (left <= 0) router.refresh();
  }, [left <= 0, router]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className="font-display text-2xl font-extrabold tabular-nums" aria-live="off" suppressHydrationWarning>
      {formatCountdown(until, now)}
    </span>
  );
}

export function PayButton({ bookingId, total, payLater = false }: { bookingId: string; total: number; payLater?: boolean }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string>();
  return (
    <div className="space-y-2">
      <Button
        size="lg"
        className="h-14 w-full text-base"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await payForInspection(bookingId);
            if (res && !res.ok) setMessage(res.message);
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CreditCard aria-hidden="true" />}
        {total === 0 || payLater ? "Confirm booking" : `Pay ${formatNaira(total)} with Paystack`}
      </Button>
      {message && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  );
}

/** `paid`: cancelling also asks the team for the refund. */
export function CancelButton({ bookingId, warning, paid = false }: { bookingId: string; warning?: string; paid?: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string>();

  if (!confirming) {
    return (
      <Button variant="outline" className="w-full" onClick={() => setConfirming(true)}>
        <XCircle aria-hidden="true" /> {paid ? "Cancel and ask for a refund" : "Cancel booking"}
      </Button>
    );
  }
  return (
    <div className="space-y-3 rounded-lg border p-3">
      {warning && <p className="text-sm text-muted-foreground">{warning}</p>}
      <label htmlFor="cancel-reason" className="text-sm font-semibold">
        Reason (optional)
      </label>
      <textarea
        id="cancel-reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={300}
        rows={2}
        className="w-full rounded-md border bg-background px-3 py-2 text-sm"
      />
      <div className="flex gap-2">
        <Button
          variant="destructive"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await cancelInspection(bookingId, reason);
              if (!res.ok) return setMessage(res.message);
              setConfirming(false);
              router.refresh();
            })
          }
        >
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />} {paid ? "Yes, cancel and ask" : "Yes, cancel"}
        </Button>
        <Button variant="ghost" onClick={() => setConfirming(false)}>
          Keep it
        </Button>
      </div>
      {message && <p className="text-sm text-destructive">{message}</p>}
    </div>
  );
}

export function RescheduleControl({
  bookingId,
  propertyId,
  typeId,
  needsTransport,
  extraHomeIds,
}: {
  bookingId: string;
  propertyId: string;
  typeId: string;
  needsTransport: boolean;
  extraHomeIds?: string[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [startsAt, setStartsAt] = useState<string>();
  const [refreshKey, setRefreshKey] = useState(0);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string>();
  const onSlot = useCallback((v: string | undefined) => setStartsAt(v), []);

  if (!open) {
    return (
      <Button variant="outline" className="w-full" onClick={() => setOpen(true)}>
        <CalendarClock aria-hidden="true" /> Change date or time
      </Button>
    );
  }
  return (
    <div className="space-y-4 rounded-lg border p-3">
      <SlotPicker
        propertyId={propertyId}
        typeId={typeId}
        needsTransport={needsTransport}
        value={startsAt}
        onChange={onSlot}
        refreshKey={refreshKey}
        extraHomeIds={extraHomeIds}
      />
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={!startsAt || pending}
          onClick={() =>
            startsAt &&
            start(async () => {
              const res = await rescheduleInspection(bookingId, startsAt);
              if (!res.ok) {
                setMessage(res.message);
                setStartsAt(undefined);
                setRefreshKey((k) => k + 1);
                return;
              }
              setOpen(false);
              router.refresh();
            })
          }
        >
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
          {startsAt ? `Move to ${formatInspectionTime(startsAt)}` : "Pick a new time"}
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          Keep current time
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Your current time stays booked until the new one is confirmed.</p>
    </div>
  );
}
