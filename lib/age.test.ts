import test from "node:test";
import assert from "node:assert/strict";
import { ageLabel, isOlderThanDays } from "./age.ts";

const now = new Date("2026-12-05T12:00:00Z");
const sec = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

test("returns null when there is no time", () => {
  assert.equal(ageLabel(null, now), null);
  assert.equal(ageLabel(Number.NaN, now), null);
});

test("short ages", () => {
  assert.equal(ageLabel(sec("2026-12-05T11:59:30Z"), now), "just now");
  assert.equal(ageLabel(sec("2026-12-05T11:59:00Z"), now), "1 minute ago");
  assert.equal(ageLabel(sec("2026-12-05T10:00:00Z"), now), "2 hours ago");
  assert.equal(ageLabel(sec("2026-12-04T12:00:00Z"), now), "1 day ago");
});

test("long ages", () => {
  assert.equal(ageLabel(sec("2026-07-24T02:36:00Z"), now), "about 4 months ago");
  assert.equal(ageLabel(sec("2025-11-01T00:00:00Z"), now), "about 1 year ago");
  assert.equal(ageLabel(sec("2024-01-01T00:00:00Z"), now), "about 2 years ago");
});

test("a time in the future reads as just now", () => {
  assert.equal(ageLabel(sec("2026-12-06T00:00:00Z"), now), "just now");
});

test("isOlderThanDays", () => {
  assert.equal(isOlderThanDays(sec("2026-12-01T00:00:00Z"), 7, now), false);
  assert.equal(isOlderThanDays(sec("2026-11-01T00:00:00Z"), 7, now), true);
  assert.equal(isOlderThanDays(null, 7, now), false);
});
