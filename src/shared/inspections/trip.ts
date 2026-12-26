import { formatInspectionTime } from "./format";

/** Rides collect people at least this long before the inspection. */
export const PICKUP_LEAD_MINUTES = 45;

/** "about 25 min", "about 1 hr 25 min". Stored times already allow for traffic. */
export function formatTripMinutes(minutes: number): string {
  // Within one area the stored time is 0; no trip is shorter than 15 minutes.
  const m = Math.max(15, Math.round(minutes / 5) * 5);
  const hours = Math.floor(m / 60);
  return `about ${[hours ? `${hours} hr` : "", m % 60 ? `${m % 60} min` : ""].filter(Boolean).join(" ")}`;
}

/**
 * When to set off, as a clock time: a ride picks up 45 minutes before, or
 * earlier when the drive is longer; on your own you leave by the drive time.
 * Undefined until the inspection time is chosen (and, on your own, the area).
 */
export function tripStart(startsAt: string | undefined, minutes: number | null, own: boolean): string | undefined {
  if (!startsAt || (own && minutes === null)) return undefined;
  const drive = Math.max(15, Math.round((minutes ?? 0) / 5) * 5);
  const lead = own ? drive : Math.max(PICKUP_LEAD_MINUTES, drive);
  return formatInspectionTime(new Date(new Date(startsAt).getTime() - lead * 60_000));
}
