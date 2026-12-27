import { cn } from "@/shared/utils";

/** A district's overall rating as one yellow line (owner, 28 Dec 2026). The number is for screen readers. */
export function RatingLine({ score, className }: { score: number; className?: string }) {
  return (
    <span className={cn("block", className)}>
      <span className="sr-only">Rated {score.toFixed(1)} out of 5</span>
      <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-gray-500/30">
        <span className="block h-full rounded-full bg-brand-gold" style={{ width: `${(score / 5) * 100}%` }} />
      </span>
    </span>
  );
}
