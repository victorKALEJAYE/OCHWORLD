/**
 * Inspection booking view-models. The database (migration 13) decides
 * availability and enforces every rule; these types only describe what the
 * pages show. See docs/inspection-scheduling.md.
 */

export type InspectionStatus = "held" | "confirmed" | "completed" | "no_show" | "cancelled" | "expired";
export type InspectionPaymentStatus = "unpaid" | "pending" | "paid" | "refund_due" | "refunded" | "not_required";

export type InspectionType = {
  id: string;
  slug: string;
  name: string;
  description?: string;
  durationMinutes: number;
  prepMinutes: number;
  price: number;
  isActive: boolean;
  sortOrder: number;
  /** Physical: the customer visits. Virtual: a live video call with an assistant (migration 31). */
  mode: InspectionMode;
};

export type InspectionMode = "physical" | "virtual";

export type InspectionSettings = {
  timeZone: string;
  slotStepMinutes: number;
  holdMinutes: number;
  minNoticeHours: number;
  maxAdvanceDays: number;
  travelBufferMinutes: number;
  sameDistrictTravelMinutes: number;
  transportPrice: number;
  transportLeadMinutes: number;
  transportReturnMinutes: number;
  cancellationCutoffHours: number;
  allowGroupInspections: boolean;
  /** Off: customers confirm now and pay the OCHWORLD team directly (while Paystack isn't live). */
  onlinePaymentRequired: boolean;
  /** Several homes in one trip (migration 40), set by the super admin; "off" hides it. */
  extraHomesPricing: ExtraHomesPricing;
  /** Naira for each extra home when the rule is "extra_fee". */
  extraHomePrice: number;
  /** Homes per trip, the first included (2 to 5). */
  maxHomes: number;
};

export type ExtraHomesPricing = "off" | "extra_fee" | "full_fee" | "one_fee";

/** Another home seen on the same trip. The listing can be gone since. */
export type ExtraHome = { id: string; title?: string; slug?: string; address?: string; startsAt: string; endsAt: string };

/** Read by the OCHWORLD team only (and its author). */
export type AgentRating = { bookingId: string; reference: string; agent: string; stars: number; comment?: string; createdAt: string };

export type InspectionSlot = {
  startsAt: string;
  endsAt: string;
  transportAvailable: boolean;
};

export type InspectionDay = { day: string; slots: number };

export type InspectionBooking = {
  id: string;
  reference: string;
  customerId: string;
  status: InspectionStatus;
  paymentStatus: InspectionPaymentStatus;
  startsAt: string;
  endsAt: string;
  holdExpiresAt?: string;
  needsTransport: boolean;
  pickupDetails?: string;
  contactName: string;
  contactPhone: string;
  contactEmail?: string;
  inspectionPrice: number;
  transportPrice: number;
  totalPrice: number;
  needsAttention?: string;
  cancelReason?: string;
  /** The customer's "special request" (migration 27): customer, team and assistants only. */
  customerNote?: string;
  createdAt: string;
  /** Homes after the first, in order (migration 40). */
  extraHomes: ExtraHome[];
  /** Part of inspectionPrice. */
  extraHomesPrice: number;
  /** When the agent pressed Start and End. */
  startedAt?: string;
  endedAt?: string;
  type: { id: string; name: string } | null;
  property: {
    id: string;
    title: string;
    slug: string;
    address?: string;
    district?: string;
    organizationName?: string;
    /** First photo, for the booking card. */
    image?: { url: string; alt: string };
  } | null;
  assistant: { id: string; name: string; phone?: string } | null;
  vehicle: { id: string; name: string } | null;
};

export type InspectionEvent = {
  id: number;
  event: string;
  details: Record<string, unknown>;
  createdAt: string;
};

export type InspectionAssistant = {
  id: string;
  name: string;
  phone?: string;
  baseDistrictId?: number;
  /** Districts this assistant looks after (migration 24); empty = no fixed areas. */
  areaIds: number[];
  workDays: number[];
  startsAt: string;
  endsAt: string;
  isActive: boolean;
};

/** What a listing's organization sees of an inspection: no customer details (migration 25). */
export type OrganizationInspection = {
  reference: string;
  propertyTitle: string;
  propertySlug: string;
  typeName?: string;
  startsAt: string;
  endsAt: string;
  status: InspectionStatus;
};

export type InspectionVehicle = { id: string; name: string; seats: number; isActive: boolean };

export type OperatingHours = { weekday: number; opensAt?: string; closesAt?: string };

export type TimeOff = { id: string; resource: "assistant" | "vehicle"; resourceId: string; from: string; to: string; reason?: string };

export const STATUS_LABELS: Record<InspectionStatus, string> = {
  held: "Held, awaiting payment",
  confirmed: "Confirmed",
  completed: "Completed",
  no_show: "No-show",
  cancelled: "Cancelled",
  expired: "Hold expired",
};

export const PAYMENT_LABELS: Record<InspectionPaymentStatus, string> = {
  unpaid: "Not paid",
  pending: "Payment started",
  paid: "Paid",
  refund_due: "Refund due",
  refunded: "Refunded",
  not_required: "Free",
};

export const ATTENTION_LABELS: Record<string, string> = {
  paid_needs_new_time: "Paid after the hold ran out and the time was taken: agree a new time",
  paid_twice: "Paid twice: refund one payment",
  underpaid: "Paid less than the total: check the payment",
  paid_after_cancel: "Paid after cancelling: refund",
  refund_due: "Cancelled after paying: refund",
  late_cancellation_refund_check: "Cancelled inside the cut-off: decide on the refund",
  transport_refund_due: "Transport couldn't be arranged after payment: refund the transport part",
  listing_withdrawn: "The listing was taken off the marketplace: OCHWORLD will confirm whether this inspection still goes ahead",
};

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
