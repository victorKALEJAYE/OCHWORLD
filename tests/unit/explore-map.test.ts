import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAP_SIZE, bubbleRadius, landmarkOffset, projectCentres } from "@/shared/explore/map";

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
