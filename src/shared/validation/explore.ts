import { z } from "zod";

const lat = z.number().finite().min(-90).max(90);
const lng = z.number().finite().min(-180).max(180);

/** A part of SnapMap (degrees). Kept small: Abuja and its satellite towns fit in about 1.2 by 1.1 degrees. */
export const mapBoundsSchema = z
  .object({ west: lng, south: lat, east: lng, north: lat })
  .refine((b) => b.east > b.west && b.north > b.south && b.east - b.west <= 3 && b.north - b.south <= 3, "Map view too large");
