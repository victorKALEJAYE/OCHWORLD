import assert from "node:assert/strict";
import { test } from "node:test";
import { bookingForHome, canStartInspection, extraHomesFee, tripMinutes, tripTitle } from "@/shared/inspections/homes";

test("extra homes are charged by the super admin's rule", () => {
  const fee = (extraHomesPricing: "off" | "extra_fee" | "full_fee" | "one_fee", extra: number) =>
    extraHomesFee({ extraHomesPricing, extraHomePrice: 4000 }, 10_000, extra);
  assert.equal(fee("extra_fee", 2), 8000);
  assert.equal(fee("full_fee", 2), 20_000);
  assert.equal(fee("one_fee", 4), 0);
  assert.equal(fee("off", 4), 0);
  assert.equal(fee("extra_fee", 0), 0);
});

test("a trip is each home plus the drives between them, as in the database", () => {
  assert.equal(tripMinutes(45, 15, 0), 45);
  assert.equal(tripMinutes(45, 15, 2), 165);
});

test("trip titles", () => {
  assert.equal(tripTitle("Jabi flat", 0), "Jabi flat");
  assert.equal(tripTitle("Jabi flat", 1), "Jabi flat and 1 more home");
  assert.equal(tripTitle("Jabi flat", 4), "Jabi flat and 4 more homes");
});

test("Start opens an hour before", () => {
  const [from, to] = ["2027-01-10T09:00:00Z", "2027-01-10T09:45:00Z"];
  assert.equal(canStartInspection(from, to, Date.parse("2027-01-10T07:59:00Z")), false);
  assert.equal(canStartInspection(from, to, Date.parse("2027-01-10T08:00:00Z")), true);
  assert.equal(canStartInspection(from, to, Date.parse("2027-01-10T21:46:00Z")), false);
});

test("a home can't be booked again while a booking for it is still to come", () => {
  const now = Date.parse("2027-01-10T09:00:00Z");
  const b = { status: "confirmed" as const, paymentStatus: "unpaid" as const, endsAt: "2027-01-12T09:45:00Z", property: { id: "a" }, extraHomes: [{ id: "b" }] };
  assert.equal(bookingForHome([b], "a", now), b);
  assert.equal(bookingForHome([b], "b", now), b);
  assert.equal(bookingForHome([b], "c", now), undefined);
  assert.equal(bookingForHome([{ ...b, status: "cancelled" as const }], "a", now), undefined);
  assert.equal(bookingForHome([{ ...b, endsAt: "2027-01-09T09:45:00Z" }], "a", now), undefined);
});
