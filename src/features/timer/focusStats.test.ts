import { test } from "node:test";
import assert from "node:assert/strict";
import { dayKey, focusDuration, focusSummary, goalMinutes, focusHistory, focusGoalDays } from "./focusStats.ts";
const now = new Date(2026, 11, 28, 12).getTime();
const at = (d: number, h = 9) => new Date(2026, 11, d, h).getTime();
test("daily and weekly totals group completed rounds by local date", () => {
  const s = focusSummary([{end:at(28),secs:1500},{end:at(27),secs:2700},{end:at(21),secs:3000}], now);
  assert.equal(s.today.count, 1); assert.equal(s.today.seconds, 1500);
  assert.equal(s.weekCount, 2); assert.equal(s.weekSeconds, 4200);
  assert.equal(s.recent.length,3); assert.equal(s.days.length,7); assert.equal(s.days[0].key,"2026-12-22");
});
test("duplicates, invalid values, future and expired records are excluded", () => {
  const r = {end:at(28),secs:1500};
  const s = focusSummary([r,r,{end:now+1000,secs:60},{end:now-31*86400000,secs:60},{end:at(26),secs:NaN},{end:at(25),secs:0}], now);
  assert.deepEqual(s.recent,[r]);
});
test("empty history and bounded daily goal", () => {
  assert.equal(focusSummary([], now).weekSeconds,0);
  assert.equal(goalMinutes(null),60); assert.equal(goalMinutes(Infinity),60); assert.equal(goalMinutes(0),5); assert.equal(goalMinutes(999),720);
});
test("calendar labels and duration formatting", () => {
  assert.equal(dayKey(at(28)),"2026-12-28"); assert.equal(focusDuration(25),"<1 min"); assert.equal(focusDuration(3660),"1h 1m"); assert.equal(focusDuration(0),"0 min");
});

test("history ranges include today and local calendar boundaries", () => {
  const rounds = [{end:at(28),secs:60},{end:at(22,0),secs:60},{end:at(21),secs:60},{end:now+1,secs:60}];
  assert.deepEqual(focusHistory(rounds, now, 7), rounds.slice(0,2));
  assert.deepEqual(focusHistory(rounds, now, 30), rounds.slice(0,3));
});
test("goal days use the current goal and include exact matches", () => {
  assert.equal(focusGoalDays([{seconds:0},{seconds:1799},{seconds:1800},{seconds:3600}],30),2);
  assert.equal(focusGoalDays([],30),0);
});

test("summary and 30-day history share the same local calendar cutoff", () => {
  const boundary = new Date(2026, 10, 29, 0).getTime();
  const rounds = [{ end: boundary - 1, secs: 60 }, { end: boundary, secs: 120 }];
  const summary = focusSummary(rounds, now);
  assert.deepEqual(summary.recent, [rounds[1]]);
  assert.deepEqual(focusHistory(summary.recent, now, 30), summary.recent);
});
