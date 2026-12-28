import { test } from "node:test";
import assert from "node:assert/strict";
import { newerNotchRelease } from "./notchReleases.ts";
const release = (tag: string, extra = {}) => ({ tag_name: tag, draft: false, published_at: "2026-12-28T00:00:00Z", assets: [{ name: "Notch-Portable-x64.zip" }], ...extra });
test("picks the highest newer published Notch version", () => {
  assert.equal(newerNotchRelease([release("v0.3.0"), release("v0.10.0", { prerelease: true }), release("v0.2.0")], "0.2.0"), "0.10.0");
});
test("ignores old releases, drafts, nonnumeric tags and missing portable assets", () => {
  assert.equal(newerNotchRelease([release("v0.1.0"), release("v0.2.0"), release("v9.0.0", { draft: true }), release("v0.3.0-beta"), release("v1.0.0", { assets: [] })], "0.2.0"), null);
});
test("rejects malformed response or installed version", () => {
  assert.throws(() => newerNotchRelease({}, "0.2.0"));
  assert.throws(() => newerNotchRelease([], "broken"));
});
