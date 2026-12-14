/**
 * Search intent (proposal §10.2, ADR-0005): turn what someone types into
 * structured filters, deterministically, with no AI service. "3 bed flat in
 * maitma under 5m" → { beds: 3, type: "apartment", district: "maitama",
 * maxPrice: 5_000_000 }, plus a note that "maitma" was read as Maitama.
 * Pure: the caller passes the list of areas in.
 */
import type { ListingType, PropertyCategory, PropertyType, RentPeriod } from "@/shared/properties/types";
import {
  COMMERCIAL_WORDS,
  NUMBER_WORDS,
  PERIOD_WORDS,
  RENT_WORDS,
  SALE_WORDS,
  SEARCH_INTENT_DEFAULTS,
  SHORTLET_WORDS,
  STOP_WORDS,
  TYPE_WORDS,
} from "./config";

/** An area as the parser needs it: slug, display name and other spellings. */
export type AreaEntry = { slug: string; name: string; aliases: string[] };

export type SearchIntent = {
  listing?: ListingType;
  period?: RentPeriod;
  category?: PropertyCategory;
  type?: PropertyType;
  beds?: number;
  minPrice?: number;
  maxPrice?: number;
  /** Area slug. */
  district?: string;
  /** Words that weren't understood, for free-text search. */
  text: string;
  /** Area names read from a misspelling: "maitma" → Maitama. */
  corrections: { typed: string; slug: string; name: string }[];
};

/** Lower case, accents removed, anything but letters, digits and spaces turned into spaces. */
export function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Typo distance (optimal string alignment): insert, delete, substitute, swap neighbours. */
export function typoDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

function allowedTypos(length: number): number {
  const c = SEARCH_INTENT_DEFAULTS;
  if (length < c.minFuzzyLength) return 0;
  return length >= c.longWordLength ? c.maxTyposLong : c.maxTyposShort;
}

/** Every spelling of every area, normalized: name, aliases and the slug with spaces. */
function areaKeys(areas: AreaEntry[]): { key: string; area: AreaEntry }[] {
  const keys: { key: string; area: AreaEntry }[] = [];
  for (const area of areas) {
    const seen = new Set<string>();
    for (const spelling of [area.name, ...area.aliases, area.slug.replace(/-/g, " ")]) {
      const key = normalize(spelling);
      // "Wuse II" is also typed "Wuse 2".
      const numbered = key.replace(/ iii$/, " 3").replace(/ ii$/, " 2");
      for (const k of [key, numbered]) {
        if (k && !seen.has(k)) {
          seen.add(k);
          keys.push({ key: k, area });
        }
      }
    }
  }
  return keys;
}

// ---------------------------------------------------------------------------
// Prices and bedrooms (read from the text before it is split into words)
// ---------------------------------------------------------------------------
const UNITS: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mil: 1e6, mn: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 };
const AMOUNT = String.raw`(₦|ngn\s*|n(?=\d))?\s*(\d+(?:[.,]\d+)*)\s*(k|thousand|million|mil|mn|m|billion|bn|b)?\b`;
const MAX_WORDS = String.raw`under|below|less than|max|maximum|up to|upto|not more than|within|budget of|budget`;
const MIN_WORDS = String.raw`above|over|from|more than|min|minimum|at least|starting at|starting from`;

type Amount = { value: number; explicit: boolean };

function amount(currency: string | undefined, digits: string, unit: string | undefined): Amount | null {
  const n = Number(digits.replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0) return null;
  const value = Math.round(n * (unit ? UNITS[unit] : 1));
  return { value, explicit: Boolean(unit || currency) };
}

function takePrices(text: string, intent: SearchIntent): string {
  // Ranges: "5-10m", "₦5m to ₦10m". A missing unit on the first figure borrows the second's.
  text = text.replace(new RegExp(String.raw`${AMOUNT}\s*(?:-|to)\s*${AMOUNT}`, "gi"), (match, c1, d1, u1, c2, d2, u2) => {
    const low = amount(c1, d1, u1 ?? u2);
    const high = amount(c2, d2, u2);
    if (!low || !high || !(low.explicit || high.explicit) || low.value >= high.value) return match;
    intent.minPrice ??= low.value;
    intent.maxPrice ??= high.value;
    return " ";
  });
  text = text.replace(new RegExp(String.raw`\b(?:${MAX_WORDS})\s+${AMOUNT}`, "gi"), (match, c, d, u) => {
    const a = amount(c, d, u);
    if (!a || (!a.explicit && a.value < 1000)) return match;
    intent.maxPrice ??= a.value;
    return " ";
  });
  text = text.replace(new RegExp(String.raw`\b(?:${MIN_WORDS})\s+${AMOUNT}`, "gi"), (match, c, d, u) => {
    const a = amount(c, d, u);
    if (!a || (!a.explicit && a.value < 1000)) return match;
    intent.minPrice ??= a.value;
    return " ";
  });
  // A lone figure with a unit or ₦ ("flat 5m") is a budget ceiling.
  text = text.replace(new RegExp(String.raw`(?:^|\s)${AMOUNT}`, "gi"), (match, c, d, u) => {
    const a = amount(c, d, u);
    if (!a || !a.explicit) return match;
    intent.maxPrice ??= a.value;
    return " ";
  });
  return text;
}

function takeBedrooms(text: string, intent: SearchIntent): string {
  const numbers = Object.keys(NUMBER_WORDS).join("|");
  const pattern = new RegExp(String.raw`\b(\d{1,2}|${numbers})\s*-?\s*(?:bedrooms?|bedroomed|beds?|bdrms?|bdr|bd|br)\b`, "i");
  return text.replace(pattern, (_, n: string) => {
    const beds = NUMBER_WORDS[n.toLowerCase()] ?? Number(n);
    if (beds >= 1 && beds <= 20) intent.beds ??= beds;
    return " ";
  });
}

// ---------------------------------------------------------------------------
// Words and phrases
// ---------------------------------------------------------------------------
const phraseSet = (words: string[]) => new Set(words.map(normalize));
const RENT = phraseSet(RENT_WORDS);
const SALE = phraseSet(SALE_WORDS);
const SHORTLET = phraseSet(SHORTLET_WORDS);
const COMMERCIAL = phraseSet(COMMERCIAL_WORDS);
const PERIODS = new Map(Object.entries(PERIOD_WORDS).map(([k, v]) => [normalize(k), v]));
const TYPES = new Map(Object.entries(TYPE_WORDS).map(([k, v]) => [normalize(k), v as PropertyType]));

/**
 * Reads filters out of free text. Only unambiguous words are used; anything
 * else stays in `text`. Area misspellings are corrected within a small typo
 * budget and reported in `corrections`, so the page can say so.
 */
export function parseSearchIntent(query: string, areas: AreaEntry[]): SearchIntent {
  const intent: SearchIntent = { text: "", corrections: [] };
  let raw = query.toLowerCase().replace(/[₦]/g, " ₦");
  raw = takeBedrooms(raw, intent);
  raw = takePrices(raw, intent);

  const words = normalize(raw).split(" ").filter(Boolean);
  const used = new Array<boolean>(words.length).fill(false);
  const keys = areaKeys(areas);
  const exactArea = new Map(keys.map((k) => [k.key, k.area]));

  // Longest phrases first, so "short let" beats "let" and "wuse 2" beats "wuse".
  for (let size = 3; size >= 1; size--) {
    for (let i = 0; i + size <= words.length; i++) {
      if (used.slice(i, i + size).some(Boolean)) continue;
      const phrase = words.slice(i, i + size).join(" ");
      let hit = true;
      if (SHORTLET.has(phrase)) {
        intent.listing ??= "rent";
        intent.period ??= "day";
      } else if (PERIODS.has(phrase)) {
        intent.period ??= PERIODS.get(phrase);
        intent.listing ??= "rent";
      } else if (RENT.has(phrase)) intent.listing ??= "rent";
      else if (SALE.has(phrase)) intent.listing ??= "sale";
      else if (COMMERCIAL.has(phrase)) intent.category ??= "commercial";
      else if (TYPES.has(phrase)) intent.type ??= TYPES.get(phrase);
      else if (exactArea.has(phrase) && !intent.district) intent.district = exactArea.get(phrase)!.slug;
      else hit = false;
      if (hit) used.fill(true, i, i + size);
    }
  }

  // Misspelt area names: two words, then one ("life camo", "maitma").
  for (let size = 2; size >= 1 && !intent.district; size--) {
    for (let i = 0; i + size <= words.length && !intent.district; i++) {
      if (used.slice(i, i + size).some(Boolean)) continue;
      const phrase = words.slice(i, i + size).join(" ");
      if (/\d/.test(phrase) || (size === 1 && STOP_WORDS.has(phrase))) continue;
      const budget = allowedTypos(phrase.replace(/ /g, "").length);
      if (budget === 0) continue;
      let best: { area: AreaEntry; distance: number } | null = null;
      for (const { key, area } of keys) {
        if (Math.abs(key.length - phrase.length) > budget) continue;
        const distance = typoDistance(phrase, key);
        if (distance <= budget && (!best || distance < best.distance)) best = { area, distance };
      }
      if (best) {
        intent.district = best.area.slug;
        intent.corrections.push({ typed: phrase, slug: best.area.slug, name: best.area.name });
        used.fill(true, i, i + size);
      }
    }
  }

  intent.text = words.filter((w, i) => !used[i] && !STOP_WORDS.has(w)).join(" ");
  return intent;
}

/** True when the parser found at least one filter. */
export function hasFilters(intent: SearchIntent): boolean {
  return (["listing", "period", "category", "type", "beds", "minPrice", "maxPrice", "district"] as const).some(
    (k) => intent[k] !== undefined
  );
}

export type AreaSuggestion = { slug: string; name: string };

/**
 * Areas to suggest while someone types: exact or starting matches first, then
 * a word inside the name, then close misspellings. Alphabetical within a rank.
 */
export function suggestAreas(input: string, areas: AreaEntry[], limit: number = SEARCH_INTENT_DEFAULTS.suggestionLimit): AreaSuggestion[] {
  const q = normalize(input);
  if (q.length < 2) return [];
  const best = new Map<string, { area: AreaEntry; rank: number }>();
  for (const { key, area } of areaKeys(areas)) {
    let rank: number | null = null;
    if (key === q) rank = 0;
    else if (key.startsWith(q)) rank = 1;
    else if (key.split(" ").some((w) => w.startsWith(q))) rank = 2;
    else {
      const budget = allowedTypos(q.length);
      // Half-typed names with a typo: compare with the start of the name too.
      const d = budget
        ? Math.min(typoDistance(q, key), typoDistance(q, key.slice(0, q.length)), typoDistance(q, key.slice(0, q.length + 1)))
        : Infinity;
      if (d <= budget) rank = 3 + d;
    }
    if (rank === null) continue;
    const current = best.get(area.slug);
    if (!current || rank < current.rank) best.set(area.slug, { area, rank });
  }
  return [...best.values()]
    .sort((a, b) => a.rank - b.rank || a.area.name.localeCompare(b.area.name))
    .slice(0, limit)
    .map(({ area }) => ({ slug: area.slug, name: area.name }));
}
