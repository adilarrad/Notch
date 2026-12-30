import { test } from "node:test";
import assert from "node:assert/strict";
import { recoverFinalAlerts, recordDeliveries, nextFinalDeadline } from "./recovery.ts";
const early = { id: "a", done: false, due: 100, alertAt: 50 };
test("unacknowledged advance is promoted at final deadline", () => {
  const tasks = [early];
  assert.equal(recoverFinalAlerts(tasks, 99), tasks);
  assert.deepEqual(recoverFinalAlerts(tasks, 100), [{ ...early, alertAt: 100 }]);
  assert.equal(recoverFinalAlerts(tasks, 500)[0].done, false);
});
test("completed reminders and intentional post-due snoozes are untouched", () => {
  const tasks = [{ ...early, done: true }, { ...early, alertAt: 150 }, { ...early, alertAt: null }];
  assert.equal(recoverFinalAlerts(tasks, 200), tasks);
});
test("scheduler wakes for final deadline even if advance alert is due", () => {
  assert.equal(nextFinalDeadline([early], 50), 100);
  assert.equal(nextFinalDeadline([early], 100), null);
});
test("recovered batch is new once, and remains silent after restart", () => {
  const batch = [early, { ...early, id: "b" }];
  const result = recordDeliveries(batch, batch, null);
  assert.equal(result.fresh, true);
  assert.equal(result.keys.length, 2);
  assert.deepEqual(recordDeliveries(batch, batch, JSON.parse(JSON.stringify(result.keys))), { keys: result.keys, fresh: false });
});
test("new final notification can sound after advance", () => {
  const saved = recordDeliveries([early], [early], []).keys;
  const tasks = recoverFinalAlerts([early], 101);
  const result = recordDeliveries(tasks, tasks, saved);
  assert.equal(result.fresh, true);
  assert.equal(result.keys.length, 1);
});
test("deleted or completed records and old occurrences are pruned", () => {
  const saved = recordDeliveries([early], [early], []).keys;
  assert.deepEqual(recordDeliveries([], [], saved), { keys: [], fresh: false });
  assert.deepEqual(recordDeliveries([{...early, done:true}], [], saved), { keys: [], fresh: false });
  assert.deepEqual(recordDeliveries([{...early, due:200, alertAt:150}], [], saved), { keys: [], fresh: false });
});
test("malformed delivery storage is repaired", () => {
  assert.deepEqual(recordDeliveries([early], [], {bad: true}), {keys: [], fresh: false});
  assert.deepEqual(recordDeliveries([early], [], [null, 3, "bad"]), {keys: [], fresh: false});
});
