/** Word lists and limits for the search-intent parser. */

/** Words that name a property type (singular or plural, common Nigerian usage). */
export const TYPE_WORDS: Record<string, string> = {
  apartment: "apartment", apartments: "apartment", flat: "apartment", flats: "apartment",
  "mini flat": "apartment", "self contain": "apartment", "self contained": "apartment",
  duplex: "duplex", duplexes: "duplex",
  "semi detached": "semi_detached_house", "semi detached house": "semi_detached_house",
  detached: "detached_house", "detached house": "detached_house",
  terrace: "terrace", terraces: "terrace", terraced: "terrace",
  bungalow: "bungalow", bungalows: "bungalow",
  penthouse: "penthouse", penthouses: "penthouse",
  land: "land", plot: "land", plots: "land",
  office: "office", offices: "office", "office space": "office",
  shop: "shop", shops: "shop",
  warehouse: "warehouse", warehouses: "warehouse",
};

export const RENT_WORDS = ["rent", "rental", "rentals", "let", "to let", "for rent", "lease"];
export const SALE_WORDS = ["buy", "sale", "for sale", "sell", "purchase"];
export const SHORTLET_WORDS = ["shortlet", "shortlets", "short let", "short lets", "short stay"];
export const PERIOD_WORDS: Record<string, "day" | "month" | "year"> = {
  "per night": "day", nightly: "day", daily: "day", "per day": "day",
  monthly: "month", "per month": "month",
  yearly: "year", "per year": "year", "per annum": "year", annually: "year",
};
export const COMMERCIAL_WORDS = ["commercial"];

/** Dropped from the free text that is left over. */
export const STOP_WORDS = new Set([
  "a", "an", "the", "in", "at", "around", "near", "close", "to", "for", "with", "and", "of", "on",
  "property", "properties", "home", "homes", "house", "houses", "abuja", "fct", "naira", "ngn",
  "cheap", "affordable", "available", "now",
]);

export const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

export const SEARCH_INTENT_DEFAULTS = {
  /** Typos allowed when matching an area name: none below 4 letters, 1 up to 6, 2 from 7. */
  maxTyposShort: 1,
  maxTyposLong: 2,
  longWordLength: 7,
  minFuzzyLength: 4,
  /** Area suggestions returned while typing. */
  suggestionLimit: 5,
} as const;
