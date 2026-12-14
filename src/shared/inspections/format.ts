/**
 * Dates and times for inspections, always shown in Abuja time (WAT) whatever
 * the visitor's phone is set to. Pure functions: safe on server and client.
 */

export const INSPECTION_TIME_ZONE = "Africa/Lagos";

const timeFmt = new Intl.DateTimeFormat("en-NG", { timeZone: INSPECTION_TIME_ZONE, hour: "numeric", minute: "2-digit", hour12: true });
const dayFmt = new Intl.DateTimeFormat("en-NG", { timeZone: INSPECTION_TIME_ZONE, weekday: "short", day: "numeric", month: "short" });
const longDayFmt = new Intl.DateTimeFormat("en-NG", { timeZone: INSPECTION_TIME_ZONE, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const isoDayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: INSPECTION_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** "10:30 am" */
export function formatInspectionTime(iso: string | Date) {
  return timeFmt.format(new Date(iso)).replace(/\s?([ap])\.?m\.?/i, (_, x: string) => ` ${x.toLowerCase()}m`);
}

/** "Mon, 14 Dec" for a YYYY-MM-DD day (read as a calendar day, not a moment). */
export function formatInspectionDay(day: string) {
  return dayFmt.format(new Date(`${day}T12:00:00+01:00`));
}

/** "Monday, 14 December 2026" for a moment. */
export function formatInspectionDate(iso: string | Date) {
  return longDayFmt.format(new Date(iso));
}

/** "Monday, 14 December 2026, 10:00 am – 10:45 am" */
export function formatInspectionWindow(startIso: string, endIso: string) {
  return `${formatInspectionDate(startIso)}, ${formatInspectionTime(startIso)} – ${formatInspectionTime(endIso)}`;
}

/** Today's date in Abuja as YYYY-MM-DD. */
export function inspectionToday(now: Date = new Date()) {
  return isoDayFmt.format(now);
}

/** Minutes and seconds left until a moment, never negative: "9:05". */
export function formatCountdown(untilIso: string, now: number = Date.now()) {
  const total = Math.max(0, Math.floor((new Date(untilIso).getTime() - now) / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
