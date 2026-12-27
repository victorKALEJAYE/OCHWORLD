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
  /** Other homes on the same trip: only times that fit them all are free. */
  extraHomeIds?: string[];
};

/** A list as one stable value, so effects only rerun when the homes change. */
const toKey = (ids: string[] | undefined) => ids?.join(",") ?? "";
const fromKey = (key: string) => (key ? key.split(",") : []);

/**
 * Date chips, then the free times for that day. Everything comes from the
 * database's read-only availability functions; days with nothing free are
 * disabled and taken times are never shown.
 */
export function SlotPicker({ propertyId, typeId, needsTransport, value, onChange, refreshKey = 0, extraHomeIds }: Props) {
  const homes = toKey(extraHomeIds);
  const [days, setDays] = useState<InspectionDay[] | null>(null);
  const [day, setDay] = useState<string>();
  const [slots, setSlots] = useState<InspectionSlot[] | null>(null);
  const [error, setError] = useState<string>();
  const [loadingDays, startDays] = useTransition();
  const [loadingSlots, startSlots] = useTransition();

  useEffect(() => {
    startDays(async () => {
      const res = await getInspectionDays(propertyId, typeId, inspectionToday(), 21, fromKey(homes));
      if (!res.ok) return setError(res.message);
      setError(undefined);
      setDays(res.data);
      setDay((current) => (current && res.data.some((d) => d.day === current && d.slots > 0) ? current : res.data.find((d) => d.slots > 0)?.day));
    });
  }, [propertyId, typeId, refreshKey, homes]);

  useEffect(() => {
    if (!day) return setSlots(null);
    startSlots(async () => {
      const res = await getInspectionSlots(propertyId, typeId, day, fromKey(homes));
      if (!res.ok) return setError(res.message);
      setError(undefined);
      setSlots(res.data);
    });
  }, [propertyId, typeId, day, refreshKey, homes]);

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

// ── One step at a time (owner, 18 Dec 2026): the booking asks for the date, then the time ──

const weekdayFmt = new Intl.DateTimeFormat("en-NG", { weekday: "short", timeZone: "Africa/Lagos" });
const dayNumFmt = new Intl.DateTimeFormat("en-NG", { day: "numeric", timeZone: "Africa/Lagos" });
const monthFmt = new Intl.DateTimeFormat("en-NG", { month: "short", timeZone: "Africa/Lagos" });
const noon = (day: string) => new Date(`${day}T12:00:00+01:00`);

/**
 * The next three weeks as a grid of days. Only days with a free time can be
 * picked; the count comes from the database (`inspection_available_days`).
 */
export function DayPicker({
  propertyId,
  typeId,
  value,
  onChange,
  refreshKey = 0,
  extraHomeIds,
  emptyMessage,
}: {
  propertyId: string;
  typeId: string;
  value?: string;
  onChange: (day: string) => void;
  refreshKey?: number;
  extraHomeIds?: string[];
  /** Shown when no day in the three weeks has a free time. */
  emptyMessage: React.ReactNode;
}) {
  const homes = toKey(extraHomeIds);
  const [days, setDays] = useState<InspectionDay[] | null>(null);
  const [error, setError] = useState<string>();
  const [, start] = useTransition();

  useEffect(() => {
    setDays(null);
    start(async () => {
      const res = await getInspectionDays(propertyId, typeId, inspectionToday(), 21, fromKey(homes));
      if (!res.ok) return setError(res.message);
      setError(undefined);
      setDays(res.data);
    });
  }, [propertyId, typeId, refreshKey, homes]);

  if (error) return <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>;
  if (!days) return <Loading label="Finding free dates…" />;
  if (!days.some((d) => d.slots > 0)) return <div className="rounded-xl bg-muted px-4 py-4 text-sm text-muted-foreground">{emptyMessage}</div>;

  return (
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-7" role="group" aria-label="Dates">
      {days.map((d) => {
        const selected = d.day === value;
        const date = noon(d.day);
        return (
          <button
            key={d.day}
            type="button"
            disabled={d.slots === 0}
            onClick={() => onChange(d.day)}
            aria-pressed={selected}
            aria-label={`${formatInspectionDay(d.day)}: ${d.slots === 0 ? "no free times" : `${d.slots} free ${d.slots === 1 ? "time" : "times"}`}`}
            className={cn(
              "flex flex-col items-center rounded-xl border bg-background px-1 py-2 text-center transition-colors hover:border-foreground disabled:cursor-not-allowed disabled:border-transparent disabled:bg-muted/50 disabled:opacity-50",
              selected && "border-foreground bg-foreground text-background hover:border-foreground"
            )}
          >
            <span className={cn("text-xs", selected ? "text-background/80" : "text-muted-foreground")}>{weekdayFmt.format(date)}</span>
            <span className="font-display text-lg font-extrabold leading-tight">{dayNumFmt.format(date)}</span>
            <span className={cn("text-[0.7rem]", selected ? "text-background/80" : "text-muted-foreground")}>
              {d.slots === 0 ? "—" : monthFmt.format(date)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Free times on one day, split into morning and afternoon. */
export function TimePicker({
  propertyId,
  typeId,
  day,
  value,
  onChange,
  refreshKey = 0,
  extraHomeIds,
}: {
  propertyId: string;
  typeId: string;
  day: string;
  value?: string;
  onChange: (startsAt: string | undefined) => void;
  refreshKey?: number;
  extraHomeIds?: string[];
}) {
  const homes = toKey(extraHomeIds);
  const [slots, setSlots] = useState<InspectionSlot[] | null>(null);
  const [error, setError] = useState<string>();
  const [, start] = useTransition();

  useEffect(() => {
    setSlots(null);
    start(async () => {
      const res = await getInspectionSlots(propertyId, typeId, day, fromKey(homes));
      if (!res.ok) return setError(res.message);
      setError(undefined);
      setSlots(res.data);
    });
  }, [propertyId, typeId, day, refreshKey, homes]);

  // A time chosen earlier that is no longer free is cleared.
  useEffect(() => {
    if (value && slots && !slots.some((s) => s.startsAt === value)) onChange(undefined);
  }, [slots, value, onChange]);

  if (error) return <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>;
  if (!slots) return <Loading label="Loading times…" />;
  if (slots.length === 0) {
    return <p className="rounded-xl bg-muted px-4 py-4 text-sm text-muted-foreground">The last free time on this day was just taken. Please go back and pick another date.</p>;
  }
  const hour = (iso: string) => Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Africa/Lagos" }).format(new Date(iso)));
  const groups = [
    { label: "Morning", items: slots.filter((s) => hour(s.startsAt) < 12) },
    { label: "Afternoon", items: slots.filter((s) => hour(s.startsAt) >= 12) },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <fieldset key={g.label}>
          <legend className="mb-2 text-sm font-semibold text-muted-foreground">{g.label}</legend>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {g.items.map((s) => (
              <button
                key={s.startsAt}
                type="button"
                onClick={() => onChange(s.startsAt)}
                aria-pressed={s.startsAt === value}
                className={cn(
                  "rounded-xl border bg-background px-2 py-3 text-sm font-semibold transition-colors hover:border-foreground",
                  s.startsAt === value && "border-foreground bg-foreground text-background"
                )}
              >
                {formatInspectionTime(s.startsAt)}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
