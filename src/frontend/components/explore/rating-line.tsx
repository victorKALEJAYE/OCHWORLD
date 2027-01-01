import { cn } from "@/shared/utils";

/**
 * A district's overall rating as one yellow line (owner, 28 Dec 2026), with the
 * number beside it where asked for (owner, 1 Jan 2027). Screen readers get the
 * number once, from here.
 */
export function RatingLine({ score, showNumber = false, className }: { score: number; showNumber?: boolean; className?: string }) {
  return (
    <span className={cn("block", className)}>
      <span className="sr-only">Rated {score.toFixed(1)} out of 5</span>
      <span aria-hidden="true" className="flex items-center gap-3">
        <span className="block h-1.5 flex-1 overflow-hidden rounded-full bg-gray-500/30">
          <span className="block h-full rounded-full bg-brand-gold" style={{ width: `${(score / 5) * 100}%` }} />
        </span>
        {showNumber && <RatingNumber score={score} />}
      </span>
    </span>
  );
}

/** "4.5/5". Always beside a RatingLine or words that say it, so it is hidden from screen readers. */
export function RatingNumber({ score, className }: { score: number; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("shrink-0 whitespace-nowrap font-bold tabular-nums", className)}>
      {score.toFixed(1)}
      <span className="text-xs font-normal opacity-60">/5</span>
    </span>
  );
}
