/**
 * Transport for inspections (migration 22): view models, labels and form
 * validation. The database decides prices and who may change a trip.
 */
import { z } from "zod";

export type TransportStatus = "requested" | "arranged" | "en_route" | "completed" | "cancelled" | "unavailable";
export type TransportRefundStatus = "none" | "due" | "refunded";

export const RIDE_VEHICLES = ["motorcycle", "tricycle", "car"] as const;
export type RideVehicle = (typeof RIDE_VEHICLES)[number];
export const RIDE_VEHICLE_LABELS: Record<RideVehicle, string> = { motorcycle: "Motorcycle", tricycle: "Tricycle (Keke)", car: "Car" };

export type TransportType = {
  id: string;
  name: string;
  description?: string;
  seats: number;
  /** Added to the inspection fee when this ride is chosen; set by the team (migration 36). */
  priceNaira: number;
  isActive: boolean;
  sortOrder: number;
  /** Regular is a motorcycle, Keke Napep a tricycle (migration 40), Comfort a car. */
  vehicle: RideVehicle;
};

export type TransportRequest = {
  id: string;
  bookingId: string;
  categoryName: string;
  passengers: number;
  pickupDetails: string;
  priceNaira: number;
  status: TransportStatus;
  driverName?: string;
  driverPhone?: string;
  vehicleDetails?: string;
  note?: string;
  arrangedAt?: string;
  refundStatus: TransportRefundStatus;
};

/** A trip with what the team needs to arrange it (team and assigned assistant only). */
export type TransportTrip = TransportRequest & {
  booking: {
    reference: string;
    status: string;
    paymentStatus: string;
    startsAt: string;
    contactName: string;
    contactPhone: string;
    propertyTitle?: string;
    propertyDistrict?: string;
    assistantName?: string;
  };
};

export const TRANSPORT_STATUS_LABELS: Record<TransportStatus, string> = {
  requested: "Being arranged",
  arranged: "Driver arranged",
  en_route: "On the way",
  completed: "Completed",
  cancelled: "Cancelled",
  unavailable: "Not available",
};

/** Customer-facing explanation of each status. */
export const TRANSPORT_STATUS_HELP: Record<TransportStatus, string> = {
  requested: "The OCHWORLD team is arranging your ride and driver. Their details will appear here.",
  arranged: "Your driver will pick you up before the inspection.",
  en_route: "Your driver is on the way.",
  completed: "Trip completed.",
  cancelled: "Transport was cancelled with the booking.",
  unavailable: "We couldn't arrange transport for this time.",
};

const uuid = z.string().uuid();

export const transportTypeSchema = z.object({
  id: uuid.optional(),
  name: z.string().trim().min(2, "At least 2 characters.").max(40),
  description: z.string().trim().max(200).optional().transform((v) => v || null),
  seats: z.coerce.number().int().min(1, "At least 1 seat.").max(60),
  /** Naira added to the inspection fee when this ride is chosen (migration 36). */
  priceNaira: z.coerce.number().int("Whole naira only.").min(0, "Can't be negative.").max(10_000_000),
  vehicle: z.enum(RIDE_VEHICLES).default("car"),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
  isActive: z.boolean(),
});

const phone = z
  .string()
  .trim()
  .min(7, "Enter a phone number")
  .max(20)
  .regex(/^[+0-9 ()-]+$/, "Use digits only");

export const arrangeTripSchema = z.object({
  requestId: uuid,
  driverName: z.string().trim().min(2, "Enter the driver's name").max(100),
  driverPhone: phone,
  vehicle: z.string().trim().max(120).optional(),
  note: z.string().trim().max(300).optional(),
});

export const tripStatusSchema = z.object({
  requestId: uuid,
  status: z.enum(["requested", "en_route", "completed", "unavailable"]),
});
