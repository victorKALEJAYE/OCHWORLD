import type { RideVehicle } from "@/shared/transport";
import { cn } from "@/shared/utils";

/**
 * Our own side-view drawings for the ride options (owner, 18 Dec 2026):
 * Regular is a motorcycle, Keke Napep a tricycle, Comfort a car, Executive a
 * black car. Gold body, dark tyres; they follow
 * the theme through currentColor and the primary colour.
 */
export function RideArt({ vehicle, name, className }: { vehicle: RideVehicle; name?: string; className?: string }) {
  if (vehicle === "tricycle") return <Keke className={className} />;
  return vehicle === "motorcycle" ? <Motorcycle className={className} /> : <CarArt className={className} black={/executive/i.test(name ?? "")} />;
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

function Keke({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 72" role="img" aria-label="Tricycle" className={cn("h-auto w-full", className)}>
      <ellipse cx="60" cy="68" rx="48" ry="3" className="fill-foreground/10" />
      {/* body: tall cabin, sloping front */}
      <path d="M16 54 L16 18 Q16 10 25 10 L70 10 Q78 10 82 17 L95 40 Q101 43 101 50 L101 54 Z" className="fill-primary" />
      {/* roof */}
      <path d="M16 18 Q16 8 26 8 L70 8 Q78 8 82 17 Z" className="fill-foreground" />
      {/* open side and windscreen */}
      <path d="M28 22 L56 22 L56 44 L28 44 Z" className="fill-foreground/80" />
      <path d="M62 22 L78 22 L89 41 L62 41 Z" className="fill-foreground/80" />
      {/* passenger seat */}
      <path d="M30 34 L50 34 L50 44 L30 44 Z" className="fill-primary/60" />
      {/* headlight */}
      <circle cx="97" cy="46" r="3.5" className="fill-background stroke-foreground" strokeWidth="1.5" />
      {/* wheels */}
      <circle cx="32" cy="56" r="9" className="fill-foreground" />
      <circle cx="32" cy="56" r="3.5" className="fill-muted" />
      <circle cx="92" cy="57" r="8" className="fill-foreground" />
      <circle cx="92" cy="57" r="3" className="fill-muted" />
    </svg>
  );
}

function CarArt({ className, black = false }: { className?: string; black?: boolean }) {
  return (
    <svg viewBox="0 0 120 72" role="img" aria-label="Car" className={cn("h-auto w-full", className)}>
      <ellipse cx="60" cy="68" rx="54" ry="3" className="fill-foreground/10" />
      {/* body */}
      <path
        d="M8 50 Q6 40 14 38 L30 34 L44 20 Q48 16 56 16 L78 16 Q86 16 92 22 L102 34 L110 36 Q116 38 116 46 L116 50 Q116 54 112 54 L8 54 Q6 54 8 50 Z"
        className={black ? "fill-foreground" : "fill-primary"}
      />
      {/* windows */}
      <path d="M48 22 Q50 20 54 20 L66 20 L66 34 L36 34 Z" className={black ? "fill-primary" : "fill-foreground/80"} />
      <path d="M70 20 L80 20 Q86 20 90 25 L97 34 L70 34 Z" className={black ? "fill-primary" : "fill-foreground/80"} />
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
