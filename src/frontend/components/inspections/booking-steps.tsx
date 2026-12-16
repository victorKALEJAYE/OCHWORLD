import { Check } from "lucide-react";
import { cn } from "@/shared/utils";

const STEPS = [
  { title: "Your details", hint: "Time, visitors and pickup" },
  { title: "Ride", hint: "How you get there" },
  { title: "Secure time", hint: "Pay and confirm" },
] as const;

/** "1 Your details · 2 Ride · 3 Secure time", from the owner's 15 Dec 2026 designs. */
export function BookingSteps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol className="panel grid grid-cols-3 gap-2 p-3 sm:p-4" aria-label="Booking steps">
      {STEPS.map((s, i) => {
        const n = (i + 1) as 1 | 2 | 3;
        const done = n < current;
        const active = n === current;
        return (
          <li key={s.title} className="flex items-center gap-3" aria-current={active ? "step" : undefined}>
            <span
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold",
                active ? "bg-black text-brand-gold" : done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
              )}
            >
              {done ? <Check className="size-4" aria-hidden="true" /> : n}
            </span>
            <span className="min-w-0">
              <span className={cn("block truncate text-sm font-semibold", !active && "text-muted-foreground")}>{s.title}</span>
              <span className="hidden truncate text-xs text-muted-foreground sm:block">{s.hint}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
