import { test } from "node:test";
import assert from "node:assert/strict";
import { rankAssistants, type AssistantOption } from "@/algorithms/assignment";

const base = (o: Partial<AssistantOption> & { name: string }): AssistantOption => ({
  assistantId: o.name,
  isCurrent: false,
  isFree: true,
  areaFit: 2,
  travelMinutes: 20,
  jobsThatDay: 0,
  ...o,
});

test("the area's assistant beats a nearer one from another area", () => {
  const r = rankAssistants([base({ name: "Other", areaFit: 0, travelMinutes: 10 }), base({ name: "Local", areaFit: 2, travelMinutes: 25 })]);
  assert.equal(r[0].name, "Local");
  assert.ok(r[0].recommended);
  assert.ok(r[0].reasons.includes("Covers this area"));
});

test("busy assistants come last and are never recommended", () => {
  const r = rankAssistants([base({ name: "Busy", isFree: false, travelMinutes: 0 }), base({ name: "Free", areaFit: 0, travelMinutes: 60 })]);
  assert.deepEqual(r.map((a) => a.name), ["Free", "Busy"]);
  assert.equal(r[1].recommended, false);
  assert.equal(r[1].reasons[0], "Busy or off at this time");
});

test("a busier day costs more, so work is shared", () => {
  const r = rankAssistants([base({ name: "Full", jobsThatDay: 4 }), base({ name: "Empty", jobsThatDay: 0, travelMinutes: 30 })]);
  assert.equal(r[0].name, "Empty");
});

test("nobody free means nothing recommended", () => {
  const r = rankAssistants([base({ name: "A", isFree: false }), base({ name: "B", isFree: false })]);
  assert.ok(r.every((a) => !a.recommended));
  assert.deepEqual(rankAssistants([]), []);
});
