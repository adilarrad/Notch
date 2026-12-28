import { createStore, type Store } from "../../lib/store";
import { newSticky, normalizeSticky, stickyIds, STICKY_LIMIT, type StickyNote } from "./stickyModel";

/** Only the dashboard mutates the index. A separate record per note prevents edits to
 * different desktop notes from overwriting one another. All keys join the existing backup. */
export const stickyIndex = createStore<string[]>([], { persist: "sticky-index" });
const records = new Map<string, Store<StickyNote | null>>();
export function stickyRecord(id: string) {
  let record = records.get(id);
  if (!record) {
    record = createStore<StickyNote | null>(null, { persist: `sticky-note:${id}` });
    records.set(id, record);
  }
  return record;
}
export function addSticky(text = ""): string | null {
  const ids = stickyIds(stickyIndex.get());
  if (ids.length >= STICKY_LIMIT) return null;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  stickyRecord(id).set(newSticky(text));
  stickyIndex.set([id, ...ids]);
  return id;
}
export function editSticky(id: string, change: Partial<StickyNote>) {
  // A deleted record cannot be recreated by a late move/resize event.
  stickyRecord(id).set((previous) => {
    const n = normalizeSticky(previous);
    return n ? normalizeSticky({ ...n, ...change }) : previous;
  });
}
export function removeSticky(id: string) {
  stickyRecord(id).set(null);
  stickyIndex.set((ids) => stickyIds(ids).filter((other) => other !== id));
}
