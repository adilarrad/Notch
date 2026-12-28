import { test } from "node:test";
import assert from "node:assert/strict";
import { newSticky, normalizeSticky, stickyGeometry, stickyIds, STICKY_LIMIT, STICKY_TEXT_LIMIT } from "./stickyModel.ts";

test("note content, color and geometry are validated", () => {
  assert.equal(normalizeSticky(null), null);
  assert.equal(normalizeSticky({ title: "x", text: 1 }), null);
  assert.equal(normalizeSticky({ ...newSticky(), color: "__proto__" })?.color, "yellow");
  assert.equal(newSticky("x".repeat(STICKY_TEXT_LIMIT + 1)).text.length, STICKY_TEXT_LIMIT);
  assert.deepEqual(stickyGeometry({ x: -900, y: 4, width: 300, height: 280 }), { x: -900, y: 4, width: 300, height: 280 });
  assert.equal(stickyGeometry({ x: 0, y: 0, width: Infinity, height: 280 }), null);
  assert.equal(stickyGeometry({ x: 0, y: 0, width: 40, height: 280 }), null);
});
test("index excludes invalid IDs, duplicates, and limits the number of notes", () => {
  const ids = Array.from({ length: STICKY_LIMIT + 2 }, (_, i) => i.toString(16).padStart(32, "0"));
  assert.deepEqual(stickyIds(["bad", ids[0], ...ids]), ids.slice(0, STICKY_LIMIT));
  assert.deepEqual(stickyIds(null), []);
});
