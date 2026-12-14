import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatCountdown,
  formatInspectionDay,
  formatInspectionTime,
  inspectionToday,
} from "@/shared/inspections/format";

test("times are shown in Abuja time whatever the input zone", () => {
  // 09:00 UTC is 10:00 in Abuja (WAT, UTC+1, no daylight saving).
  assert.equal(formatInspectionTime("2026-12-14T09:00:00Z"), "10:00 am");
  assert.equal(formatInspectionTime("2026-12-14T15:30:00+01:00"), "3:30 pm");
});

test("calendar days stay on the same day", () => {
  assert.match(formatInspectionDay("2026-12-14"), /14 Dec/);
});

test("today follows Abuja's date, not UTC's", () => {
  // 23:30 UTC on the 13th is already 00:30 on the 14th in Abuja.
  assert.equal(inspectionToday(new Date("2026-12-13T23:30:00Z")), "2026-12-14");
});

test("countdown never goes negative", () => {
  const now = Date.parse("2026-12-14T10:00:00Z");
  assert.equal(formatCountdown("2026-12-14T10:09:05Z", now), "9:05");
  assert.equal(formatCountdown("2026-12-14T09:00:00Z", now), "0:00");
});
