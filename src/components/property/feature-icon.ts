import {
  Bath,
  BedDouble,
  CircleCheck,
  CookingPot,
  Droplets,
  Dumbbell,
  ShieldCheck,
  Shirt,
  SquareParking,
  Trees,
  Waves,
  Wifi,
  Wind,
  Zap,
  type LucideIcon,
} from "lucide-react";

/** Keyword → icon for listing features ("Swimming pool", "24/7 power"…). First match wins. */
const RULES: [RegExp, LucideIcon][] = [
  [/wi-?fi|internet/i, Wifi],
  [/pool|swim/i, Waves],
  [/gym|fitness/i, Dumbbell],
  [/kitchen/i, CookingPot],
  [/park(ing)?|garage/i, SquareParking],
  [/power|generator|solar|inverter|electric/i, Zap],
  [/water|borehole/i, Droplets],
  [/security|cctv|gated|guard/i, ShieldCheck],
  [/wardrobe|closet/i, Shirt],
  [/en-?suite|bath/i, Bath],
  [/bed(room)?s?\b|spacious/i, BedDouble],
  [/air ?con|a\/c|\bac\b/i, Wind],
  [/garden|green|lawn/i, Trees],
];

export function featureIcon(feature: string): LucideIcon {
  return RULES.find(([re]) => re.test(feature))?.[1] ?? CircleCheck;
}
