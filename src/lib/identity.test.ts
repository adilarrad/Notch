import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("Notch uses its own executable, data identity and package resources", () => {
  const config = JSON.parse(read("src-tauri/tauri.conf.json"));
  assert.equal(config.productName, "Notch");
  assert.equal(config.identifier, "io.github.adilarrad.notch");
  assert.equal(config.bundle.createUpdaterArtifacts, false);
  assert.equal(config.plugins.updater, undefined);
  assert.equal(config.bundle.resources["../LICENSE"], "LICENSE");
  assert.equal(config.bundle.resources["../UPSTREAM.md"], "UPSTREAM.md");
  assert.match(read("src-tauri/Cargo.toml"), /default-run = "notch"/);
  assert.match(read("scripts/portable-package.ps1"), /notch-notify\.exe/);
  assert.match(read("scripts/portable-package.ps1"), /Notch\.portable/);
});

test("Notch cannot use the updater capability, legacy credentials or license deep links", () => {
  const capabilities = JSON.parse(read("src-tauri/capabilities/default.json"));
  assert.ok(!capabilities.permissions.some((p: string) => p.startsWith("updater:")));
  assert.ok(!read("src-tauri/src/lib.rs").includes("tauri_plugin_updater::Builder"));
  assert.ok(!read("src/lib/update.ts").includes("setInterval"));
  assert.ok(!read("src/lib/update.ts").includes("updater.check"));
  assert.match(read("src-tauri/src/secrets.rs"), /const PREFIX: &str = "io.github.adilarrad.notch\/"/);
  assert.ok(!read("src-tauri/src/shell.rs").includes("migrate_legacy"));
  assert.deepEqual(JSON.parse(read("src-tauri/tauri.windows.conf.json")), { plugins: {} });
});
