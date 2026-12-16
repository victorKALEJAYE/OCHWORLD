"use client";

import { useEffect, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { getInspectionDays, getInspectionSlots } from "@/backend/inspections/actions";
import { formatInspectionDay, formatInspectionTime, inspectionToday } from "@/shared/inspections/format";
import type { InspectionDay, InspectionSlot } from "@/shared/inspections/types";
import { cn } from "@/shared/utils";

type Props = {
  propertyId: string;
  typeId: string;
  /** Only times with a free vehicle can be chosen. */
  needsTransport: boolean;
  value?: string;
  onChange: (startsAt: string | undefined) => void;
  /** Bump to reload (e.g. after "that time was just taken"). */
  refreshKey?: number;
};

/**
 * Date chips, then the free times for that day. Everything comes from the
 * database's read-only availability functions; days with nothing free are
 * disabled and taken times are never shown.
 */
export function SlotPicker({ propertyId, typeId, needsTransport, value, onChange, refreshKey = 0 }: Props) {
  const [days, setDays] = useState<InspectionDay[] | null>(null);
  const [day, setDay] = useState<string>();
  const [slots, setSlots] = useState<InspectionSlot[] | null>(null);
  const [error, setError] = useState<string>();
  const [loadingDays, startDays] = useTransition();
  const [loadingSlots, startSlots] = useTransition();

  useEffect(() => {
    startDays(async () => {
      const res = await getInspectionDays(propertyId, typeId, inspectionToday(), 21);
      if (!res.ok) return setError(res.message);
      setError(undefined);
      setDays(res.data);
      setDay((current) => (current && res.data.some((d) => d.day === current && d.slots > 0) ? current : res.data.find((d) => d.slots > 0)?.day));
    });
  }, [propertyId, typeId, refreshKey]);

  useEffect(() => {
    if (!day) return setSlots(null);
    startSlots(async () => {
      const res = await getInspectionSlots(propertyId, typeId, day);
      if (!res.ok) return setError(res.message);
      setError(undefined);
      setSlots(res.data);
    });
  }, [propertyId, typeId, day, refreshKey]);

  // Drop a chosen time that is no longer offered (or lost its vehicle).
  useEffect(() => {
    if (!value || !slots) return;
    const s = slots.find((x) => x.startsAt === value);
    if (!s || (needsTransport && !s.transportAvailable)) onChange(undefined);
  }, [slots, value, needsTransport, onChange]);

  if (error) return <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>;
  if (!days) return <Loading label="Finding free dates…" />;
  if (!days.some((d) => d.slots > 0)) {
    return <p className="rounded-md bg-muted px-3 py-3 text-sm text-muted-foreground">No inspection times are free in the next three weeks. Please check back soon or send the agent a message.</p>;
  }

  const offered = (slots ?? []).filter((s) => !needsTransport || s.transportAvailable);
  const noTransport = (slots ?? []).filter((s) => needsTransport && !s.transportAvailable);

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Date</legend>
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" aria-busy={loadingDays}>
          {days.map((d) => (
            <button
              key={d.day}
              type="button"
              disabled={d.slots === 0}
              onClick={() => {
                setDay(d.day);
                onChange(undefined);
              }}
              aria-pressed={d.day === day}
              className={cn(
                "shrink-0 rounded-lg border bg-background px-3 py-2 text-left text-sm transition-colors hover:border-foreground disabled:cursor-not-allowed disabled:opacity-40",
                d.day === day && "border-foreground bg-foreground text-background"
              )}
            >
              <span className="block font-semibold">{formatInspectionDay(d.day)}</span>
              <span className={cn("block text-xs", d.day === day ? "text-background/80" : "text-muted-foreground")}>
                {d.slots === 0 ? "Full" : `${d.slots} free`}
              </span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Time (Abuja time)</legend>
        {loadingSlots || !slots ? (
          <Loading label="Loading times…" />
        ) : offered.length === 0 ? (
          <p className="rounded-md bg-muted px-3 py-3 text-sm text-muted-foreground">
            {needsTransport ? "No vehicle is free on this day. Try another date, or book without transport." : "Nothing free on this day. Try another date."}
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {offered.map((s) => (
              <button
                key={s.startsAt}
                type="button"
                onClick={() => onChange(s.startsAt)}
                aria-pressed={s.startsAt === value}
                className={cn(
                  "rounded-lg border bg-background px-2 py-2 text-sm font-semibold transition-colors hover:border-foreground",
                  s.startsAt === value && "border-primary bg-primary text-primary-foreground"
                )}
              >
                {formatInspectionTime(s.startsAt)}
              </button>
            ))}
          </div>
        )}
        {noTransport.length > 0 && offered.length > 0 && (
          <p className="mt-2 text-xs text-muted-foreground">
            {noTransport.length} more {noTransport.length === 1 ? "time is" : "times are"} free without transport.
          </p>
        )}
      </fieldset>
    </div>
  );
}

function Loading({ label }: { label: string }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
      <Loader2 className="size-4 animate-spin" aria-hidden="true" /> {label}
    </p>
  );
}
