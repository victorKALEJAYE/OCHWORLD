import { z } from "zod";
import { TITLE_DOCUMENTS } from "@/shared/properties/constants";
import type { PropertyCategory, PropertyType } from "@/shared/properties/types";

/** The category follows from the property type, so agents pick one thing, not two. */
export const PROPERTY_TYPE_CATEGORY: Record<PropertyType, PropertyCategory> = {
  apartment: "residential",
  duplex: "residential",
  detached_house: "residential",
  semi_detached_house: "residential",
  terrace: "residential",
  bungalow: "residential",
  penthouse: "residential",
  land: "land",
  office: "commercial",
  shop: "commercial",
  warehouse: "commercial",
};

const PROPERTY_TYPES = Object.keys(PROPERTY_TYPE_CATEGORY) as [PropertyType, ...PropertyType[]];

/** Empty form fields arrive as "", which means "not given". */
const optionalCount = z.preprocess(
  (v) => (v === "" || v == null ? undefined : v),
  z.coerce.number({ invalid_type_error: "Enter a number" }).int("Whole numbers only").min(0).max(50).optional()
);

/** Accepts "650,000,000" or "650000000". */
const naira = z.preprocess(
  (v) => (typeof v === "string" ? v.replace(/[,\s₦]/g, "") : v),
  z.coerce
    .number({ invalid_type_error: "Enter the price in naira" })
    .int("Whole naira only")
    .positive("Enter the price in naira")
    .max(1_000_000_000_000, "That price looks too high")
);

/** Abuja and its satellite towns: the bounds SnapMap shows and the database accepts for a pin (migration 29). */
export const PIN_BOUNDS = { south: 8.5, west: 6.75, north: 9.55, east: 7.9 } as const;

const coordinate = z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().finite().optional());

/** The exact pin from the listing form's map: both numbers or neither, inside Abuja. */
export const listingPinSchema = z
  .object({ lat: coordinate, lng: coordinate })
  .refine((p) => (p.lat === undefined) === (p.lng === undefined), { message: "Place the pin again" })
  .refine(
    (p) =>
      p.lat === undefined ||
      (p.lat >= PIN_BOUNDS.south && p.lat <= PIN_BOUNDS.north && p.lng! >= PIN_BOUNDS.west && p.lng! <= PIN_BOUNDS.east),
    { message: "The pin must be in Abuja" }
  )
  .transform((p) => (p.lat === undefined ? null : { lat: p.lat, lng: p.lng! }));

/** Shared by the listing form and the server action. Mirrors the database checks. */
export const listingSchema = z
  .object({
    organizationId: z.string().uuid(),
    title: z.string().trim().min(5, "Give the listing a title (at least 5 characters)").max(120),
    description: z.string().trim().max(5000, "Keep the description under 5,000 characters").optional(),
    listingType: z.enum(["sale", "rent"], { message: "Choose sale or rent" }),
    propertyType: z.enum(PROPERTY_TYPES, { message: "Choose a property type" }),
    districtId: z.coerce.number({ invalid_type_error: "Choose a district" }).int().positive("Choose a district"),
    price: naira,
    rentPeriod: z.enum(["year", "month", "day"]).optional(),
    address: z.string().trim().max(200).optional(),
    bedrooms: optionalCount,
    bathrooms: optionalCount,
    areaSqm: z.preprocess(
      (v) => (v === "" || v == null ? undefined : typeof v === "string" ? v.replace(/,/g, "") : v),
      z.coerce.number({ invalid_type_error: "Enter a number" }).int().positive().max(10_000_000).optional()
    ),
    isFurnished: z.boolean(),
    /** Migration 28: optional details the agency states. */
    landSizeSqm: z.preprocess(
      (v) => (v === "" || v == null ? undefined : typeof v === "string" ? v.replace(/,/g, "") : v),
      z.coerce.number({ invalid_type_error: "Enter a number" }).int().positive().max(10_000_000).optional()
    ),
    titleDocument: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.enum(TITLE_DOCUMENTS).optional()),
    completionPercent: z.preprocess(
      (v) => (v === "" || v == null ? undefined : typeof v === "string" ? v.replace(/%/g, "").trim() : v),
      z.coerce.number({ invalid_type_error: "Enter a percentage" }).int("Whole numbers only").min(0).max(100, "Up to 100%").optional()
    ),
    developmentNote: z.string().trim().max(200, "Keep the note under 200 characters").optional(),
    /** One feature per line or comma-separated. */
    features: z
      .string()
      .optional()
      .transform((v) =>
        Array.from(
          new Set(
            (v ?? "")
              .split(/[\n,]/)
              .map((f) => f.trim())
              .filter(Boolean)
          )
        )
      )
      .pipe(
        z
          .array(z.string().max(40, "Keep each feature under 40 characters"))
          .max(20, "List up to 20 features")
      ),
  })
  .refine((v) => v.listingType === "sale" || v.rentPeriod, {
    path: ["rentPeriod"],
    message: "Choose per year, per month or per night",
  });

export type ListingValues = z.infer<typeof listingSchema>;

export const LISTING_PHOTO_RULES = {
  maxBytes: 5 * 1024 * 1024,
  types: ["image/jpeg", "image/png", "image/webp"],
  /** Needed to publish; the database enforces it (migration 38, listing_min_photos()). */
  minPhotos: 5,
  maxPhotos: 20,
} as const;
