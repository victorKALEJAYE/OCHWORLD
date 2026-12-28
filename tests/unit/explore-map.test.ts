import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAP_SIZE, boxAround, bubbleRadius, cameraForBox, clusterHomes, formatDistance, fromWorldPixel, hoursToday, landmarkOffset, projectCentres, worldPixel, type Box } from "@/shared/explore/map";

describe("SnapMap projection", () => {
  it("keeps north up and east right", () => {
    // Maitama (north-west of Asokoro) and Asokoro.
    const [maitama, asokoro] = projectCentres([
      [9.09, 7.49],
      [9.043, 7.524],
    ]);
    assert.ok(maitama[1] < asokoro[1], "Maitama is drawn above Asokoro");
    assert.ok(maitama[0] < asokoro[0], "Maitama is drawn left of Asokoro");
  });

  it("fits every point inside the map with padding", () => {
    const points = projectCentres(
      [
        [8.975, 7.322],
        [9.165, 7.524],
        [9.05, 7.45],
      ],
      80
    );
    for (const [x, y] of points) {
      assert.ok(x >= 80 && x <= MAP_SIZE - 80, `x ${x}`);
      assert.ok(y >= 80 && y <= MAP_SIZE - 80, `y ${y}`);
    }
  });

  it("handles one point and no points", () => {
    assert.deepEqual(projectCentres([]), []);
    assert.deepEqual(projectCentres([[9, 7.5]]), [[MAP_SIZE / 2, MAP_SIZE / 2]]);
  });
});

describe("SnapMap bubbles", () => {
  it("grows with listings and stays within limits", () => {
    assert.equal(bubbleRadius(0, 10), 18);
    assert.equal(bubbleRadius(10, 10), 70);
    assert.ok(bubbleRadius(2, 10) < bubbleRadius(5, 10));
    assert.equal(bubbleRadius(50, 10), 70);
  });

  it("spreads landmarks around an area", () => {
    const a = landmarkOffset(0, 2);
    const b = landmarkOffset(1, 2);
    assert.notDeepEqual(a, b);
    assert.deepEqual(landmarkOffset(0, 0), [0, 0]);
  });
});

describe("Google map camera", () => {
  const box: Box = [7.3, 8.95, 7.55, 9.2];

  it("turns a point into world pixels and back", () => {
    const [lng, lat] = fromWorldPixel(worldPixel([7.4913, 9.0579], 13), 13);
    assert.ok(Math.abs(lng - 7.4913) < 1e-6 && Math.abs(lat - 9.0579) < 1e-6);
  });

  it("shows the whole box inside the padding, and no zoom closer would", () => {
    const width = 1280, height = 800;
    const padding = { top: 90, bottom: 70, left: 440, right: 100 };
    const { centre, zoom } = cameraForBox(box, width, height, padding, 8, 18);
    const [cx, cy] = worldPixel(centre, zoom);
    const [x1, y1] = worldPixel([box[0], box[3]], zoom);
    const [x2, y2] = worldPixel([box[2], box[1]], zoom);
    assert.ok(x1 - cx + width / 2 >= padding.left - 0.01, "clear of the panel");
    assert.ok(x2 - cx + width / 2 <= width - padding.right + 0.01);
    assert.ok(y1 - cy + height / 2 >= padding.top - 0.01);
    assert.ok(y2 - cy + height / 2 <= height - padding.bottom + 0.01);
    assert.ok(2 * (x2 - x1) > width - 540 || 2 * (y2 - y1) > height - 160, "the closest zoom that fits");
  });

  it("stays between the zoom limits", () => {
    assert.equal(cameraForBox(box, 50, 50, 0, 8, 18).zoom, 8);
    assert.equal(cameraForBox([7.4, 9, 7.4001, 9.0001], 1280, 800, 0, 8, 14).zoom, 14);
  });
});

describe("homes that crowd together", () => {
  const home = (slug: string, lat: number, lng: number) => ({ slug, point: [lat, lng] as [number, number] });
  const street = [home("a", 9.07, 7.43), home("b", 9.0701, 7.4301), home("c", 9.0702, 7.4299)];
  const far = home("far", 9.05, 7.5);

  it("become one number until the map is close", () => {
    const wide = clusterHomes([...street, far], 14);
    assert.equal(wide.clusters.length, 1);
    assert.deepEqual(wide.clusters[0].items.map((h) => h.slug), ["a", "b", "c"]);
    assert.deepEqual(wide.singles, [far]);
    assert.ok(Math.abs(wide.clusters[0].centre[0] - 7.43) < 0.001 && Math.abs(wide.clusters[0].centre[1] - 9.0701) < 0.001);
    assert.equal(clusterHomes([...street, far], 21).clusters.length, 0);
  });

  it("stay single in twos, and no home is lost or shown twice", () => {
    assert.equal(clusterHomes(street.slice(0, 2), 14).singles.length, 2);
    const many = Array.from({ length: 300 }, (_, i) => home(`h${i}`, 9.05 + (i % 20) * 0.0007, 7.45 + Math.floor(i / 20) * 0.0009));
    const { clusters, singles } = clusterHomes(many, 15);
    const all = [...clusters.flatMap((c) => c.items), ...singles].map((h) => h.slug);
    assert.equal(all.length, 300);
    assert.equal(new Set(all).size, 300);
  });
});

describe("around a home", () => {
  it("draws a box the right size", () => {
    const [w, s, e, n] = boxAround([9.06, 7.47], 1);
    assert.ok(Math.abs((n - s) * 111.2 - 2) < 0.01);
    assert.ok(e - w > n - s);
  });

  it("rounds distances", () => {
    assert.equal(formatDistance(0.01), "about 50 m");
    assert.equal(formatDistance(0.33), "about 350 m");
    assert.equal(formatDistance(0.99), "about 1 km");
    assert.equal(formatDistance(2.44), "about 2.4 km");
  });

  it("finds today's opening hours by Abuja's calendar", () => {
    const lines = ["Monday: 9:00 AM – 5:00 PM", "Tuesday: Closed"];
    // 23:30 on Monday in London is already Tuesday in Abuja.
    assert.equal(hoursToday(lines, new Date("2026-12-28T23:30:00Z")), "Closed");
    assert.equal(hoursToday(lines, new Date("2026-12-28T12:00:00Z")), "9:00 AM – 5:00 PM");
    assert.equal(hoursToday(lines, new Date("2026-12-30T12:00:00Z")), undefined);
  });
});
