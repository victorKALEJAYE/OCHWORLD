import { z } from "zod";

/** An area slug as the area picker sends it ("" clears the choice). */
export const areaChoiceSchema = z.union([z.literal(""), z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(60)]);

/** Cookie holding the visitor's chosen area: a slug only, never coordinates. */
export const AREA_COOKIE = "ow_area";

/** Cookie with the visitor's learned taste (algorithms/preferences encodeProfile). Read on requests, never stored. */
export const PROFILE_COOKIE = "ow_prefs";

/** Session cookie with listing ids already shown on the homepage (seen-penalty). */
export const SEEN_COOKIE = "ow_seen";

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(60);

/** Parsed filters recorded with a search outcome: never the typed words. */
export const searchOutcomeFiltersSchema = z
  .object({
    listing: z.enum(["sale", "rent"]),
    category: z.enum(["residential", "commercial", "land"]),
    type: slug,
    district: slug,
    period: z.enum(["year", "month", "day"]),
    minPrice: z.number().int().min(0).max(100_000_000_000),
    maxPrice: z.number().int().min(0).max(100_000_000_000),
    beds: z.number().int().min(1).max(10),
    hasText: z.boolean(),
  })
  .partial()
  .strict();

/** A search that led to a click, save or enquiry. */
export const searchOutcomeSchema = z.object({
  action: z.enum(["click", "save", "enquiry"]),
  position: z.number().int().min(1).max(500),
  sort: z.enum(["best", "newest", "price_asc", "price_desc"]),
  filters: searchOutcomeFiltersSchema,
  propertyId: z.string().uuid(),
  rankingVersion: z.number().int().min(0).max(1_000_000).nullable(),
});

export type SearchOutcome = z.infer<typeof searchOutcomeSchema>;
