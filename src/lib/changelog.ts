import bundled from "../notch-changelog.json";
import { firstRun } from "../settings/store";
import type { ChangelogEntry } from "../platform/services";
import { createStore } from "./store";
import { update } from "./update";

export const changelog: ChangelogEntry[] = bundled;
// Separate from the inherited Crest version history.
const seen = createStore<string | null>(null, { persist: "notch-changelog-seen" });

/** -1 / 0 / 1, numeric per part. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}
export function between(entries: ChangelogEntry[], from: string | null, to: string): ChangelogEntry[] {
  return entries.filter((e) => compareVersions(e.version, to) <= 0 && (!from || compareVersions(e.version, from) > 0));
}
function initSeen() {
  const current = update.get().current;
  if (!current || seen.get() !== null) return;
  seen.set(firstRun ? current : (changelog.find((e) => compareVersions(e.version, current) < 0)?.version ?? "0.0.0"));
}
update.subscribe(initSeen);
initSeen();
export function useUnseen(): ChangelogEntry[] {
  const from = seen.use();
  const current = update.use().current;
  if (!current || from === null) return [];
  return between(changelog, from, current);
}
export function markSeen() {
  const current = update.get().current;
  if (current) seen.set(current);
}
