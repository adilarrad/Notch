import { createStore } from "../../lib/store";
import { invoke } from "@tauri-apps/api/core";
import { isNative } from "../../platform/native";
import { windowKind } from "../../lib/windowKind";
import {
  emptyDirectory, normalizeDirectory, upsertAccount, editAccount, removeAccount, chooseDefault,
  type Account, type AccountDirectory, type AccountPreferences, type AccountProvider, type AccountSession,
} from "./model";

// The original profile is a migration source and metadata-only backup mirror. Never a native authorization source.
const legacy = createStore<AccountDirectory>(emptyDirectory(), { persist: "account-directory-v1" });
const shared = isNative && (windowKind === "notch" || windowKind === "settings");
const directory = shared ? createStore<AccountDirectory>(emptyDirectory()) : legacy;
const sessions = createStore<Record<string, AccountSession>>({});
export const accountPersistence = createStore<"loading" | "ready" | "error">(shared ? "loading" : "ready");
const initial = normalizeDirectory(directory.get());
if (JSON.stringify(initial) !== JSON.stringify(directory.get())) directory.set(initial);
let raw = directory.get(), snapshot = initial;
function getDirectory(): AccountDirectory {
  const next = directory.get();
  if (next !== raw) { raw = next; snapshot = normalizeDirectory(next); }
  return snapshot;
}
function publish(next: AccountDirectory) {
  const value = normalizeDirectory(next);
  if (JSON.stringify(value) !== JSON.stringify(getDirectory())) directory.set(value);
  if (shared && JSON.stringify(value) !== JSON.stringify(legacy.get())) legacy.set(value);
}

// Serialize this window's operations. Rust additionally compares the expected snapshot under a process-wide lock.
let tail: Promise<unknown> = Promise.resolve();
let migrated = false;
function enqueue<T>(work: () => Promise<T>): Promise<T> {
  const result = tail.then(work).then(value => { accountPersistence.set("ready"); return value; }, error => {
    accountPersistence.set("error"); throw error;
  });
  tail = result.catch(() => undefined);
  return result;
}
async function load(): Promise<AccountDirectory> {
  const value = await invoke<AccountDirectory>("account_directory_load", { legacy: migrated ? null : normalizeDirectory(legacy.get()) });
  migrated = true;
  publish(value);
  return getDirectory();
}
function sync(): Promise<void> {
  if (!shared) return Promise.resolve();
  return enqueue(async () => { await load(); });
}
function mutate(change: (previous: AccountDirectory) => AccountDirectory): Promise<void> {
  if (!shared) { try { directory.set(previous => change(previous)); return Promise.resolve(); } catch (error) { return Promise.reject(error); } }
  return enqueue(async () => {
    for (let i = 0; i < 5; i++) {
      const previous = await load();
      const next = normalizeDirectory(change(previous));
      if (JSON.stringify(previous) === JSON.stringify(next)) return;
      if (await invoke<boolean>("account_directory_save", { expected: previous, next })) {
        publish(next); return;
      }
    }
    throw new Error("account-directory-conflict");
  });
}
if (shared) {
  const refresh = () => { void sync().catch(() => undefined); };
  refresh();
  // Other Notch windows share this profile; the storage event is a notification, never a native write.
  legacy.subscribe(refresh);
  // Also catch a missed storage event; avoid a new request on every render.
  window.setInterval(refresh, 15_000);
}
export const accountDirectory = {
  get: getDirectory,
  subscribe: directory.subscribe,
  ready: sync,
  add(account: Account) { return mutate(previous => upsertAccount(previous, account)); },
  edit(id: string, patch: AccountPreferences) { return mutate(previous => editAccount(previous, id, patch)); },
  setDefault(provider: AccountProvider, id: string) { return mutate(previous => chooseDefault(previous, provider, id)); },
  async removeMetadata(id: string) {
    await mutate(previous => removeAccount(previous, id));
    sessions.set(previous => { const next = { ...previous }; delete next[id]; return next; });
  },
};
/** In-memory UI status only; never an authorization grant. */
export const accountSessions = {
  get(id: string): AccountSession { return sessions.get()[id] ?? { status: "disconnected" }; },
  subscribe: sessions.subscribe,
  setStatus(id: string, status: AccountSession["status"]) {
    if (!getDirectory().accounts.some(a => a.id === id)) return;
    sessions.set(previous => ({ ...previous, [id]: { status } }));
  },
};
