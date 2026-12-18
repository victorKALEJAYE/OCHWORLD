import { cn } from "@/shared/utils";

/**
 * The booking steps (owner, 18 Dec 2026: one short form, then a summary, then
 * the held booking's page). Physical and virtual bookings share them.
 */
export const BOOKING_STEPS = ["Details", "Summary", "Confirm"] as const;
export type BookingStep = (typeof BOOKING_STEPS)[number];

export function bookingStepsFor(_virtual?: boolean): BookingStep[] {
  return [...BOOKING_STEPS];
}

/**
 * Progress through the booking: "Step 2 of 3 · Summary" with a segmented bar on
 * every screen, plus the step names on laptops.
 */
export function BookingSteps({ steps, current }: { steps: readonly BookingStep[]; current: BookingStep }) {
  const index = Math.max(0, steps.indexOf(current));
  return (
    <nav aria-label="Booking progress" className="space-y-2">
      <p className="text-sm font-semibold">
        <span className="text-muted-foreground">
          Step {index + 1} of {steps.length} ·{" "}
        </span>
        {current}
      </p>
      <ol className="flex gap-1.5">
        {steps.map((s, i) => (
          <li key={s} className="min-w-0 flex-1" aria-current={i === index ? "step" : undefined}>
            <span
              aria-hidden="true"
              className={cn("block h-1.5 rounded-full transition-colors", i < index ? "bg-primary" : i === index ? "bg-foreground" : "bg-muted")}
            />
            <span aria-hidden="true" className={cn("mt-1.5 hidden truncate text-xs lg:block", i === index ? "font-semibold" : "text-muted-foreground")}>{s}</span>
            <span className="sr-only">
              {s}
              {i < index ? " (done)" : ""}
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}
