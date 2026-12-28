import { test } from "node:test";
import assert from "node:assert/strict";
import { playbackTime, seekTarget } from "./playback.ts";

test("a song under an hour reads m:ss, one of an hour or more h:mm:ss on both sides (#192)", () => {
  assert.equal(playbackTime(0, 200), "0:00");
  assert.equal(playbackTime(75.9, 200), "1:15");
  assert.equal(playbackTime(3599, 3599), "59:59");
  // An hour long: every time of it with hours, so the two sides read alike.
  assert.equal(playbackTime(75, 5400), "0:01:15");
  assert.equal(playbackTime(5400, 5400), "1:30:00");
  assert.equal(playbackTime(36000 + 61, 40000), "10:01:01");
  // A position past the end or below zero, as a stream can report, is clamped.
  assert.equal(playbackTime(-3, 200), "0:00");
});

test("relative seek clamps to the track and skips unavailable timelines", () => {
  assert.equal(seekTarget(30, 10, 100, true), 40);
  assert.equal(seekTarget(4, -10, 100, true), 0);
  assert.equal(seekTarget(95, 10, 100, true), 100);
  assert.equal(seekTarget(30, 10, 100, false), null);
  assert.equal(seekTarget(30, 10, 0, true), null);
  assert.equal(seekTarget(NaN, 10, 100, true), null);
});
