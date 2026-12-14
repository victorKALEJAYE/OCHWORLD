import { z } from "zod";

/** An area slug as the area picker sends it ("" clears the choice). */
export const areaChoiceSchema = z.union([z.literal(""), z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(60)]);

/** Cookie holding the visitor's chosen area: a slug only, never coordinates. */
export const AREA_COOKIE = "ow_area";
