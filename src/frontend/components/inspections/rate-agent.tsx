"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Star } from "lucide-react";
import { Button } from "@/frontend/components/ui/button";
import { rateInspection } from "@/backend/inspections/actions";
import type { AgentRating } from "@/shared/inspections/types";
import { cn } from "@/shared/utils";

const WORDS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

export function Stars({ stars, className }: { stars: number; className?: string }) {
  return (
    <span role="img" aria-label={`${stars} out of 5 stars`} className={cn("inline-flex gap-0.5", className)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden="true" className={cn("size-4", n <= Math.round(stars) ? "fill-primary text-primary" : "text-muted-foreground/40")} />
      ))}
    </span>
  );
}

/** The customer rates the agent after the inspection ends; only the OCHWORLD team reads it. */
export function RateAgent({ bookingId, agent, rating }: { bookingId: string; agent: string; rating: Pick<AgentRating, "stars" | "comment"> | null }) {
  const router = useRouter();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();

  if (rating) {
    return (
      <div className="space-y-1">
        <h2 className="font-bold">Your rating of {agent}</h2>
        <Stars stars={rating.stars} />
        {rating.comment && <p className="text-sm">{rating.comment}</p>}
        <p className="text-xs text-muted-foreground">Thank you. Only the OCHWORLD team sees this.</p>
      </div>
    );
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!stars) return setMessage("Choose from 1 to 5 stars.");
        start(async () => {
          const res = await rateInspection(bookingId, stars, comment);
          setMessage(res.ok ? undefined : res.message);
          if (res.ok) router.refresh();
        });
      }}
    >
      <div>
        <h2 className="font-bold">How was {agent}?</h2>
        <p className="text-sm text-muted-foreground">Rate the agent who showed you round. Only the OCHWORLD team sees your rating.</p>
      </div>
      <fieldset className="flex flex-wrap items-center gap-1">
        <legend className="sr-only">Stars</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer rounded-lg p-1 focus-within:ring-2 focus-within:ring-ring">
            <input type="radio" name="stars" value={n} checked={stars === n} onChange={() => setStars(n)} className="sr-only" />
            <span className="sr-only">
              {n} {n === 1 ? "star" : "stars"}, {WORDS[n]}
            </span>
            <Star aria-hidden="true" className={cn("size-8", n <= stars ? "fill-primary text-primary" : "text-muted-foreground/50")} />
          </label>
        ))}
        {stars > 0 && <span className="ml-1 text-sm font-semibold">{WORDS[stars]}</span>}
      </fieldset>
      <label className="block space-y-1 text-sm font-semibold">
        Comment (optional)
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={500}
          rows={3}
          className="w-full rounded-md border bg-background px-3 py-2 text-base font-normal"
        />
      </label>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Send rating
      </Button>
    </form>
  );
}
