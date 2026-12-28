import { askNotch } from "./tauriTransport";
import { isNotchWindow } from "./windowKind";
import { createStore } from "./store";
import { settings } from "../settings/store";
import { build, fetchChangelog, updater, type ChangelogEntry, type UpdateHandle } from "../platform/services";
import { isLinux, isNative } from "../platform/native";

/* Notch release checks; manual downloads only. No usage telemetry. */

type Phase = "idle" | "checking" | "current" | "available" | "downloading" | "error";

export const update = createStore<{
  current: string | null;
  phase: Phase;
  /** New version, if available. */
  version: string | null;
  progress: number;
  checkedAt: number | null;
  /** Changelog of the new version (all versions, filtered in the UI); null = not loaded. */
  notes: ChangelogEntry[] | null;
  /** The Microsoft Store build: the Store updates it, so there is nothing to check here. */
  store: boolean;
  /** Something else updates it: the Store, or on Linux the package manager or whatever built it (latest.json has no Linux entry). */
  external: boolean;
  /** The last download or install failed; the update stays on offer. */
  installFailed: boolean;
}>({ current: null, phase: "idle", version: null, progress: 0, checkedAt: null, notes: null, store: false, external: isLinux, installFailed: false });

let found: UpdateHandle | null = null;

export async function checkForUpdate() {
  // The notch keeps what it found, to install it later: the settings window asks it.
  if (!isNotchWindow) return askNotch({ kind: "checkUpdate" });
  // Store policy: the Store build never looks for updates anywhere else, not even on the automatic check.
  if (isLinux || update.get().store) return;
  const phase = update.get().phase;
  if (phase === "checking" || phase === "downloading") return;
  update.set((s) => ({ ...s, phase: "checking" }));
  try {
    if ((await build.info()).store) { update.set((s) => ({ ...s, store: true, external: true, phase: "idle" })); return; }
    found = await updater.check();
    const version = found?.version ?? null;
    const known = update.get();
    update.set((s) => ({ ...s, phase: found ? "available" : "current", installFailed: false, version, checkedAt: Date.now(), notes: version === known.version ? s.notes : null }));
    if (version && (version !== known.version || !known.notes)) {
      void fetchChangelog(version).then((notes) => update.get().version === version && update.set((s) => ({ ...s, notes })));
    }
  } catch {
    found = null;
    update.set((s) => ({ ...s, phase: "error", version: null, notes: null, checkedAt: Date.now() }));
  }
}

export async function installUpdate() {
  if (!isNotchWindow) return askNotch({ kind: "installUpdate" });
  if (!found || update.get().phase !== "available") return;
  update.set((s) => ({ ...s, phase: "downloading", progress: 0, installFailed: false }));
  try {
    // A portable copy in a folder it can't write only opened the download page: the update stays on offer.
    if ((await found.install((progress) => update.set((s) => ({ ...s, progress })))) === "page") update.set((s) => ({ ...s, phase: "available" }));
  } catch {
    update.set((s) => ({ ...s, phase: "available", installFailed: true }));
  }
}

const EVERY = 4 * 60 * 60 * 1000;
let started = false;
/** Opt-in checks, with no Crest updater or daily count. */
export function startUpdateWatch() {
  if (started) return;
  started = true;
  void updater.current().then((current) => update.set((s) => ({ ...s, current }))).catch(() => {});
  void build.info().then(({ store }) => update.set((s) => ({ ...s, store, external: store || isLinux }))).catch(() => {});
  if (!isNative || isLinux) return;
  const auto = () => { if (settings.get().updates.auto) void checkForUpdate(); };
  setTimeout(auto, 15_000);
  setInterval(auto, EVERY);
}
