import { cn } from "@/shared/utils";

/**
 * Our own side-view drawings for the two ride options (owner, 18 Dec 2026):
 * Regular is a motorcycle, Comfort a car. Gold body, dark tyres; they follow
 * the theme through currentColor and the primary colour.
 */
export function RideArt({ vehicle, className }: { vehicle: "motorcycle" | "car"; className?: string }) {
  return vehicle === "motorcycle" ? <Motorcycle className={className} /> : <CarArt className={className} />;
}

function Motorcycle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 72" role="img" aria-label="Motorcycle" className={cn("h-auto w-full", className)}>
      <ellipse cx="60" cy="68" rx="48" ry="3" className="fill-foreground/10" />
      {/* wheels */}
      <circle cx="24" cy="52" r="14" className="fill-none stroke-foreground" strokeWidth="5" />
      <circle cx="24" cy="52" r="4" className="fill-foreground" />
      <circle cx="96" cy="52" r="14" className="fill-none stroke-foreground" strokeWidth="5" />
      <circle cx="96" cy="52" r="4" className="fill-foreground" />
      {/* fork and swing arm */}
      <path d="M96 52 L84 22" className="stroke-foreground" strokeWidth="4" strokeLinecap="round" />
      <path d="M24 52 L50 46" className="stroke-foreground" strokeWidth="4" strokeLinecap="round" />
      {/* body and tank */}
      <path d="M38 40 Q44 28 62 28 L80 28 Q86 30 84 38 L74 48 L50 48 Q42 48 38 40 Z" className="fill-primary" />
      <path d="M52 30 Q58 20 72 22 L80 28 L56 30 Z" className="fill-primary" />
      {/* seat */}
      <path d="M30 32 Q34 26 52 27 L56 30 L34 34 Z" className="fill-foreground" />
      {/* engine */}
      <rect x="54" y="40" width="16" height="10" rx="2" className="fill-foreground/70" />
      {/* exhaust */}
      <path d="M44 52 L20 56" className="stroke-foreground/50" strokeWidth="3" strokeLinecap="round" />
      {/* handlebar and headlight */}
      <path d="M84 22 L78 14 M84 22 L90 18" className="stroke-foreground" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="90" cy="28" r="4" className="fill-primary stroke-foreground" strokeWidth="1.5" />
    </svg>
  );
}

function CarArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 72" role="img" aria-label="Car" className={cn("h-auto w-full", className)}>
      <ellipse cx="60" cy="68" rx="54" ry="3" className="fill-foreground/10" />
      {/* body */}
      <path
        d="M8 50 Q6 40 14 38 L30 34 L44 20 Q48 16 56 16 L78 16 Q86 16 92 22 L102 34 L110 36 Q116 38 116 46 L116 50 Q116 54 112 54 L8 54 Q6 54 8 50 Z"
        className="fill-primary"
      />
      {/* windows */}
      <path d="M48 22 Q50 20 54 20 L66 20 L66 34 L36 34 Z" className="fill-foreground/80" />
      <path d="M70 20 L80 20 Q86 20 90 25 L97 34 L70 34 Z" className="fill-foreground/80" />
      {/* door line and handle */}
      <path d="M68 20 L68 52" className="stroke-foreground/30" strokeWidth="1.5" />
      <rect x="72" y="38" width="7" height="2" rx="1" className="fill-foreground/50" />
      {/* lights */}
      <rect x="108" y="40" width="7" height="4" rx="2" className="fill-background" />
      <rect x="7" y="41" width="5" height="4" rx="2" className="fill-destructive" />
      {/* wheels */}
      <circle cx="32" cy="54" r="11" className="fill-foreground" />
      <circle cx="32" cy="54" r="4.5" className="fill-muted" />
      <circle cx="92" cy="54" r="11" className="fill-foreground" />
      <circle cx="92" cy="54" r="4.5" className="fill-muted" />
    </svg>
  );
}
