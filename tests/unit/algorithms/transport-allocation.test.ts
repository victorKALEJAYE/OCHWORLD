import { test } from "node:test";
import assert from "node:assert/strict";
import { prioritiseTrips, vehicleChoices, type Trip, type VehicleType } from "@/algorithms/transport-allocation";

const car: VehicleType = { id: "car", name: "Car", seats: 4, priceNaira: 5000, isActive: true, sortOrder: 1 };
const suv: VehicleType = { id: "suv", name: "SUV", seats: 6, priceNaira: 9000, isActive: true, sortOrder: 2 };
const bus: VehicleType = { id: "bus", name: "Minibus", seats: 12, priceNaira: 15000, isActive: true, sortOrder: 3 };
const off: VehicleType = { id: "off", name: "Old van", seats: 20, priceNaira: 1000, isActive: false };

test("the cheapest type that fits the group is recommended", () => {
  const two = vehicleChoices([bus, car, suv, off], 2);
  assert.deepEqual(two.map((c) => c.type.id), ["car", "suv", "bus"], "switched-off types are left out, team order kept");
  assert.equal(two.find((c) => c.recommended)?.type.id, "car");
  const five = vehicleChoices([car, suv, bus], 5);
  assert.equal(five.find((c) => c.recommended)?.type.id, "suv");
  assert.equal(five.find((c) => c.type.id === "car")?.fits, false);
  assert.match(five.find((c) => c.type.id === "car")!.reason, /Seats 4/);
});

test("nothing is recommended when no type is big enough", () => {
  assert.equal(vehicleChoices([car], 9).some((c) => c.recommended), false);
});

const now = new Date("2026-12-14T08:00:00Z");
const h = (n: number) => new Date(now.getTime() + n * 3_600_000);
const trip = (id: string, over: Partial<Trip>): Trip => ({ id, status: "requested", startsAt: h(72), bookingConfirmed: true, refundDue: false, ...over });

test("the work list puts refunds and overdue trips first, then urgent ones", () => {
  const list = prioritiseTrips(
    [
      trip("later", {}),
      trip("urgent", { startsAt: h(5) }),
      trip("refund", { status: "unavailable", refundDue: true }),
      trip("overdue", { startsAt: h(0.5) }), // pickup was 15 min ago (45 min lead)
      trip("enroute", { status: "en_route", startsAt: h(1) }),
      trip("held", { bookingConfirmed: false, startsAt: h(3) }),
      trip("done", { status: "completed", startsAt: h(-5) }),
    ],
    now
  );
  assert.deepEqual(list.map((p) => p.trip.id), ["refund", "overdue", "urgent", "enroute", "held", "later", "done"]);
  assert.equal(list.find((p) => p.trip.id === "urgent")!.urgency, "urgent");
  assert.equal(list.find((p) => p.trip.id === "held")!.urgency, "later");
  assert.equal(list[0].pickupAt.getTime(), h(72).getTime() - 45 * 60_000);
});

test("within a group, the earliest pickup comes first", () => {
  const list = prioritiseTrips([trip("b", { startsAt: h(10) }), trip("a", { startsAt: h(4) })], now);
  assert.deepEqual(list.map((p) => p.trip.id), ["a", "b"]);
});
