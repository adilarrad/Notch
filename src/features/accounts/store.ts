import { createStore } from "../../lib/store";
import {
  emptyDirectory, normalizeDirectory, upsertAccount, editAccount, removeAccount, chooseDefault,
  type Account, type AccountDirectory, type AccountPreferences, type AccountProvider, type AccountSession,
} from "./model";

// This store is metadata only. It may be included in normal Notch backups.
// No tokens, granted OAuth scopes, passwords, or live authentication state belong here.
const directory = createStore<AccountDirectory>(emptyDirectory(), { persist: "account-directory-v1" });
const sessions = createStore<Record<string, AccountSession>>({});

// Repair persisted data on startup. On cross-window writes read a projected snapshot.
const initial = normalizeDirectory(directory.get());
if (JSON.stringify(initial) !== JSON.stringify(directory.get())) directory.set(initial);
let raw = directory.get(), snapshot = initial;
function getDirectory(): AccountDirectory {
  const next = directory.get();
  if (next !== raw) { raw = next; snapshot = normalizeDirectory(next); }
  return snapshot;
}
export const accountDirectory = {
  get: getDirectory,
  subscribe: directory.subscribe,
  add(account: Account) { directory.set(previous => upsertAccount(previous, account)); },
  edit(id: string, patch: AccountPreferences) { directory.set(previous => editAccount(previous, id, patch)); },
  setDefault(provider: AccountProvider, id: string) { directory.set(previous => chooseDefault(previous, provider, id)); },
  removeMetadata(id: string) {
    directory.set(previous => removeAccount(previous, id));
    sessions.set(previous => { const next = { ...previous }; delete next[id]; return next; });
  },
};
/** No persistent connected flag: a future backend must confirm each session. */
export const accountSessions = {
  get(id: string): AccountSession { return sessions.get()[id] ?? { status: "disconnected" }; },
  subscribe: sessions.subscribe,
  // In-memory UI status only; never an authorization grant.
  setStatus(id: string, status: AccountSession["status"]) {
    if (!getDirectory().accounts.some(a => a.id === id)) return;
    sessions.set(previous => ({ ...previous, [id]: { status } }));
  },
};
