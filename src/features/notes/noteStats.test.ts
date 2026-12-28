import { test } from "node:test";
import assert from "node:assert/strict";
import { noteStats } from "./noteStats.ts";

test("empty note has no characters or checkboxes", () => {
  assert.deepEqual(noteStats(""), { characters: 0, checkboxes: 0, completed: 0 });
});

test("counts nested checklist items but not inline markers or bullets", () => {
  const stats = noteStats("- [x] first\n  - [ ] second\n- normal\ntext - [x] inline\n- [x] third");
  assert.equal(stats.checkboxes, 3);
  assert.equal(stats.completed, 2);
});

test("counts Unicode code points rather than UTF-16 units", () => {
  assert.equal(noteStats("a😀").characters, 2);
});
