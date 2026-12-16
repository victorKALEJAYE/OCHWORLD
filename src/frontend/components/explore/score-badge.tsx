import { cn } from "@/shared/utils";

/** "4.9 ★" on a black pill; "Not rated" before the team scores a district. */
export function ScoreBadge({ score, className }: { score: number | null; className?: string }) {
  if (score === null) {
    return <span className={cn("shrink-0 text-[0.7rem] font-semibold text-muted-foreground", className)}>Not rated yet</span>;
  }
  return (
    <span
      aria-label={`${score.toFixed(1)} out of 5`}
      className={cn("shrink-0 rounded-full bg-black px-2.5 py-0.5 text-xs font-bold text-brand-gold", className)}
    >
      {score.toFixed(1)} ★
    </span>
  );
}
