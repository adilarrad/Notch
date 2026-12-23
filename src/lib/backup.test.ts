import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPendingRestore, collectBackup, PENDING_KEY, readBackup, scheduleRestore, type StorageLike } from "./backup.ts";

/** An in-memory storage; `full` says which writes a full localStorage would refuse. */
function memory(entries: Record<string, string> = {}, full: (key: string, value: string) => boolean = () => false): StorageLike & { dump(): Record<string, string> } {
  const map = new Map(Object.entries(entries));
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem(k: string, v: string) {
      if (full(k, v)) throw new DOMException("full", "QuotaExceededError");
      map.set(k, v);
    },
    removeItem: (k: string) => void map.delete(k),
    dump: () => Object.fromEntries(map),
  };
}

const now = new Date("2026-11-10T14:05:01Z");

test("a backup holds Notch's own entries, parsed, and nothing else", () => {
  const storage = memory({
    "io.github.adilarrad.notch:settings": '{"lang":"it"}',
    "io.github.adilarrad.notch:note": '"Buy milk"',
    "io.github.adilarrad.notch:settings.bad": "{broken",
    "io.github.adilarrad.notch:weird": "not json",
    "other-app": "1",
    [PENDING_KEY]: "{}",
  });
  assert.deepEqual(collectBackup(storage, "1.1.0", now), {
    app: "Notch",
    format: 1,
    version: "1.1.0",
    created: "2026-11-10T14:05:01.000Z",
    data: { "io.github.adilarrad.notch:note": "Buy milk", "io.github.adilarrad.notch:settings": { lang: "it" } },
  });
});

test("reading a file: only a Notch backup of a known format with something in it", () => {
  const backup = collectBackup(memory({ "io.github.adilarrad.notch:note": '"x"' }), "1.1.0", now);
  assert.deepEqual(readBackup(JSON.stringify(backup)), { backup });
  assert.deepEqual(readBackup("not json"), { error: "not-backup" });
  assert.deepEqual(readBackup("null"), { error: "not-backup" });
  assert.deepEqual(readBackup(JSON.stringify({ ...backup, app: "Other" })), { error: "not-backup" });
  assert.deepEqual(readBackup(JSON.stringify({ ...backup, data: [] })), { error: "not-backup" });
  assert.deepEqual(readBackup(JSON.stringify({ ...backup, format: 2 })), { error: "newer" });
  // Keys that are not Notch's are dropped; with none left there is nothing to restore.
  assert.deepEqual(readBackup(JSON.stringify({ ...backup, data: { "other-app": 1, "io.github.adilarrad.notch:x.bad": "y" } })), { error: "empty" });
  const read = readBackup(JSON.stringify({ ...backup, version: 3, data: { "io.github.adilarrad.notch:note": "x", evil: 1 } }));
  assert.deepEqual(read, { backup: { ...backup, version: "", data: { "io.github.adilarrad.notch:note": "x" } } });
});

test("a pending restore replaces all of Notch's entries at the next start, once", () => {
  const storage = memory({ "io.github.adilarrad.notch:settings": '{"lang":"de"}', "io.github.adilarrad.notch:todo-projects": '{"tasks":[]}', "io.github.adilarrad.notch:settings.bad": "{x", "other-app": "1" });
  const backup = collectBackup(memory({ "io.github.adilarrad.notch:settings": '{"lang":"it"}', "io.github.adilarrad.notch:note": '"From the backup"' }), "1.1.0", now);
  scheduleRestore(storage, backup);
  assert.deepEqual(applyPendingRestore(storage), { restored: backup });
  // Entries the backup lacks are gone; set-aside copies and other apps' entries stay.
  assert.deepEqual(storage.dump(), {
    "io.github.adilarrad.notch:settings.bad": "{x",
    "other-app": "1",
    "io.github.adilarrad.notch:settings": '{"lang":"it"}',
    "io.github.adilarrad.notch:note": '"From the backup"',
  });
  assert.equal(applyPendingRestore(storage), null);
});

test("a restore that does not fit leaves the old data, and does not try again", () => {
  const old = { "io.github.adilarrad.notch:settings": '{"lang":"de"}', "io.github.adilarrad.notch:note": '"Old note"' };
  const backup = collectBackup(memory({ "io.github.adilarrad.notch:settings": '{"lang":"it"}', "io.github.adilarrad.notch:note": '"New note"' }), "1.1.0", now);
  // The second restored entry finds the storage full.
  const storage = memory(old, (key, value) => key === "io.github.adilarrad.notch:note" && value === '"New note"');
  scheduleRestore(storage, backup);
  assert.deepEqual(applyPendingRestore(storage), { failed: true });
  assert.deepEqual(storage.dump(), old);
  assert.equal(applyPendingRestore(storage), null);
  // A broken pending entry is dropped too, and nothing else changes.
  storage.setItem(PENDING_KEY, "{");
  assert.deepEqual(applyPendingRestore(storage), { failed: true });
  assert.deepEqual(storage.dump(), old);
});

test("scheduling into a full storage throws and changes nothing", () => {
  const storage = memory({ "io.github.adilarrad.notch:note": '"Old"' }, (key) => key === PENDING_KEY);
  const backup = collectBackup(memory({ "io.github.adilarrad.notch:note": '"New"' }), "1.1.0", now);
  assert.throws(() => scheduleRestore(storage, backup));
  assert.deepEqual(storage.dump(), { "io.github.adilarrad.notch:note": '"Old"' });
});
