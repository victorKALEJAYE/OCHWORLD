import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAP_SIZE, bubbleRadius, cameraForBox, fromWorldPixel, landmarkOffset, projectCentres, worldPixel, type Box } from "@/shared/explore/map";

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
