import { test } from "node:test";
import assert from "node:assert/strict";
import { createIntegrationEvents, type IntegrationEvent, type IntegrationEventKind } from "./integrationEvents.ts";

test("routes only to the subscribed event kind", () => {
  const bus = createIntegrationEvents(() => 42);
  const events: IntegrationEvent[] = [];
  bus.subscribe("mail.changed", e => events.push(e));
  bus.publish("calendar.changed"); bus.publish("mail.changed");
  assert.deepEqual(events, [{kind: "mail.changed", at: 42}]);
});
test("unsubscribe is idempotent and isolated", () => {
  const bus = createIntegrationEvents(); let count = 0;
  const fn = () => { count++; };
  const off = bus.subscribe("account.changed", fn);
  bus.subscribe("account.changed", fn); off(); off();
  bus.publish("account.changed"); assert.equal(count, 1);
});
test("old cleanup cannot remove a newer subscription", () => {
  const bus = createIntegrationEvents(); let count = 0;
  const off = bus.subscribe("device.changed", () => {}); off();
  bus.subscribe("device.changed", () => { count++; }); off();
  bus.publish("device.changed"); assert.equal(count, 1);
});
test("listener failures do not prevent delivery", () => {
  const bus = createIntegrationEvents(); let count = 0;
  bus.subscribe("notion.changed", () => { throw new Error("private"); });
  bus.subscribe("notion.changed", () => { count++; });
  assert.equal(bus.publish("notion.changed"), 1); assert.equal(count, 1);
});
test("unknown kinds are rejected", () => {
  const bus = createIntegrationEvents(); const kind = "password" as IntegrationEventKind;
  assert.throws(() => bus.publish(kind), /invalid-event-kind/);
  assert.throws(() => bus.subscribe(kind, () => {}), /invalid-event-subscription/);
});
test("events are frozen and have no payload", () => {
  const bus = createIntegrationEvents(() => 1);
  bus.subscribe("clipboard.changed", e => { assert.ok(Object.isFrozen(e)); assert.deepEqual(Object.keys(e), ["kind", "at"]); });
  assert.equal(bus.publish("clipboard.changed"), 0);
});
test("listeners added during dispatch wait until the next event", () => {
  const bus = createIntegrationEvents(); let count = 0;
  bus.subscribe("reminder.changed", () => { bus.subscribe("reminder.changed", () => { count++; }); });
  bus.publish("reminder.changed"); assert.equal(count, 0);
  bus.publish("reminder.changed"); assert.equal(count, 1);
});
test("removed listeners are skipped during dispatch", () => {
  const bus = createIntegrationEvents(); let count = 0;
  let off = () => {};
  bus.subscribe("mail.changed", () => off());
  off = bus.subscribe("mail.changed", () => { count++; });
  bus.publish("mail.changed"); assert.equal(count, 0);
});
