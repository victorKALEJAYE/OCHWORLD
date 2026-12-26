/** The Google route map on the booking form: only area centres, only with a key. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { routeMapUrl, type RoutePoint } from "@/shared/inspections/route-map";

const jabi: RoutePoint = { slug: "jabi", name: "Jabi", centre: [9.067, 7.427] };
const maitama: RoutePoint = { slug: "maitama", name: "Maitama", centre: [9.089, 7.493] };

test("the route goes from area centre to area centre, by car", () => {
  const url = new URL(routeMapUrl("test-key", jabi, maitama)!);
  assert.equal(url.origin + url.pathname, "https://www.google.com/maps/embed/v1/directions");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    key: "test-key", origin: "9.067,7.427", destination: "9.089,7.493", mode: "driving", units: "metric", region: "ng",
  });
});

test("no map without a key, an area, a centre, or a trip", () => {
  assert.equal(routeMapUrl(undefined, jabi, maitama), null);
  assert.equal(routeMapUrl("k", undefined, maitama), null);
  assert.equal(routeMapUrl("k", { ...jabi, centre: null }, maitama), null);
  assert.equal(routeMapUrl("k", jabi, jabi), null);
});
