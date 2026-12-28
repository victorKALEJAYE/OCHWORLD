/** The booking map's route: what we ask Google, and how we read its answer. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { boxOfPoints, directionsUrl, formatRoute, readRoute, routeRequest } from "@/shared/inspections/route";

test("asks for one drive, with only the fields we show", () => {
  const [url, init] = routeRequest("test-key", [9.07, 7.42], [9.04, 7.52]);
  assert.equal(new URL(url).search, "", "the key and places stay out of the address");
  const headers = init.headers as Record<string, string>;
  assert.equal(headers["X-Goog-Api-Key"], "test-key");
  assert.ok(!headers["X-Goog-FieldMask"].includes("*"));
  const body = JSON.parse(init.body as string);
  assert.deepEqual(body.origin.location.latLng, { latitude: 9.07, longitude: 7.42 });
  assert.equal(body.routingPreference, undefined, "live traffic is billed at a dearer price");
});

test("reads a route, and gives nothing for an empty or broken answer", () => {
  const path = [[7.42, 9.07], [7.45, 9.05], [7.52, 9.04]];
  const route = readRoute({ routes: [{ distanceMeters: 14200, duration: "1260s", polyline: { geoJsonLinestring: { coordinates: path } } }] });
  assert.deepEqual(route, { path, km: 14.2, minutes: 21 });
  for (const bad of [null, {}, { routes: [] }, { routes: [{ duration: "5s" }] }]) assert.equal(readRoute(bad), null);
});

test("words the distance and time", () => {
  assert.equal(formatRoute({ km: 8.44, minutes: 16.6 }), "8.4 km, about 17 min");
  assert.equal(formatRoute({ km: 34.2, minutes: 60 }), "34 km, about 1 hr");
  assert.equal(formatRoute({ km: 0.2, minutes: 0.3 }), "0.2 km, about 1 min");
});

test("frames one point or several, and links to directions", () => {
  const [w, s, e, n] = boxOfPoints([[9.07, 7.42], [9.04, 7.52]]);
  assert.ok(w < 7.42 && e > 7.52 && s < 9.04 && n > 9.07);
  const one = boxOfPoints([[9.07, 7.42]]);
  assert.ok(one[2] > one[0] && one[3] > one[1]);
  assert.equal(new URL(directionsUrl([9.07, 7.42])).searchParams.get("destination"), "9.07,7.42");
});
