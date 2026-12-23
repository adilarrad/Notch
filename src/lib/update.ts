import { createStore } from "./store";
import { updater, type ChangelogEntry } from "../platform/services";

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
}>({ current: null, phase: "idle", version: null, progress: 0, checkedAt: null, notes: null, store: false, external: true, installFailed: false });

/** Updates and upstream installation telemetry are disabled for the independent app. */
export async function checkForUpdate() {}
export async function installUpdate() {}
export function startUpdateWatch() {
  void updater.current().then((current) => update.set((s) => ({ ...s, current, external: true })));
}
