/** Account directory metadata only. Never put credentials or OAuth tokens here. */
export const PROVIDERS = ["google", "notion"] as const;
export type AccountProvider = typeof PROVIDERS[number];
export const CATEGORIES = ["personal", "professional", "other"] as const;
export type AccountCategory = typeof CATEGORIES[number];
export const ACCOUNT_COLORS = ["#419cff", "#30d158", "#ff9f0a", "#bf5af2", "#ff453a", "#64d2ff"] as const;
export const ACCOUNT_LIMIT = 50;
export interface Account {
  id: string;
  provider: AccountProvider;
  /** Stable identity returned by the provider, not an email address. */
  subject: string;
  name: string;
  email: string;
  color: string;
  category: AccountCategory;
  notifications: boolean;
}
export interface AccountDirectory {
  version: 1;
  accounts: Account[];
  defaults: Partial<Record<AccountProvider, string>>;
}
export type ConnectionStatus = "disconnected" | "connecting" | "connected" | "reauth-required" | "error";
/** Actual authentication state is transient, established only by the backend. */
export interface AccountSession {
  status: ConnectionStatus;
}
export const emptyDirectory = (): AccountDirectory => ({ version: 1, accounts: [], defaults: {} });
const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";
const providerOf = (v: unknown): v is AccountProvider => v === "google" || v === "notion";
const validId = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{32}$/.test(v);

/** Explicit field projection prevents unknown properties (including secrets) from being retained. */
export function normalizeAccount(value: unknown): Account | null {
  if (!object(value) || !validId(value.id) || !providerOf(value.provider)) return null;
  // Reject rather than truncate identity strings: distinct provider IDs must stay distinct.
  if (typeof value.subject !== "string" || !value.subject.trim() || value.subject.length > 256 || value.subject !== value.subject.trim()) return null;
  return {
    id: value.id, provider: value.provider, subject: value.subject,
    name: text(value.name, 120), email: text(value.email, 254),
    color: typeof value.color === "string" && /^#[0-9a-f]{6}$/i.test(value.color) ? value.color.toLowerCase() : ACCOUNT_COLORS[0],
    category: value.category === "personal" || value.category === "professional" ? value.category : "other",
    notifications: value.notifications === true,
  };
}

export function normalizeDirectory(value: unknown): AccountDirectory {
  if (!object(value) || value.version !== 1) return emptyDirectory();
  const accounts: Account[] = [];
  const ids = new Set<string>(), identities = new Set<string>();
  for (const raw of Array.isArray(value.accounts) ? value.accounts : []) {
    const a = normalizeAccount(raw);
    if (!a) continue;
    const identity = JSON.stringify([a.provider, a.subject]);
    if (ids.has(a.id) || identities.has(identity)) continue;
    accounts.push(a); ids.add(a.id); identities.add(identity);
    if (accounts.length >= ACCOUNT_LIMIT) break;
  }
  const defaults: AccountDirectory["defaults"] = {};
  const saved = object(value.defaults) ? value.defaults : {};
  for (const provider of PROVIDERS) {
    const own = accounts.filter(a => a.provider === provider);
    const selected = own.find(a => a.id === saved[provider]) ?? own[0];
    if (selected) defaults[provider] = selected.id;
  }
  return { version: 1, accounts, defaults };
}

/** Add metadata after a future authorized provider connection. Reconnect by stable identity. */
export function upsertAccount(directory: AccountDirectory, candidate: Account): AccountDirectory {
  const current = normalizeDirectory(directory);
  const a = normalizeAccount(candidate);
  if (!a) throw new Error("invalid-account");
  const existing = current.accounts.find(x => x.provider === a.provider && x.subject === a.subject);
  if (existing) {
    return normalizeDirectory({ ...current, accounts: current.accounts.map(x => x.id === existing.id ? { ...x, name: a.name, email: a.email } : x) });
  }
  if (current.accounts.some(x => x.id === a.id)) throw new Error("duplicate-account-id");
  if (current.accounts.length >= ACCOUNT_LIMIT) throw new Error("account-limit");
  return normalizeDirectory({ ...current, accounts: [...current.accounts, a] });
}
export type AccountPreferences = Partial<Pick<Account, "color" | "category" | "notifications">>;
export function editAccount(directory: AccountDirectory, id: string, patch: AccountPreferences): AccountDirectory {
  const current = normalizeDirectory(directory);
  return normalizeDirectory({ ...current, accounts: current.accounts.map(a => a.id === id ? {
    ...a, color: patch.color ?? a.color, category: patch.category ?? a.category, notifications: patch.notifications ?? a.notifications,
  } : a) });
}
/** Removes directory metadata only. Future disconnect flow must revoke and delete tokens separately. */
export function removeAccount(directory: AccountDirectory, id: string): AccountDirectory {
  const current = normalizeDirectory(directory);
  return normalizeDirectory({ ...current, accounts: current.accounts.filter(a => a.id !== id) });
}
export function chooseDefault(directory: AccountDirectory, provider: AccountProvider, id: string): AccountDirectory {
  const current = normalizeDirectory(directory);
  if (!current.accounts.some(a => a.id === id && a.provider === provider)) throw new Error("invalid-default-account");
  return { ...current, defaults: { ...current.defaults, [provider]: id } };
}
export function searchAccounts(directory: AccountDirectory, query: string): Account[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return normalizeDirectory(directory).accounts.filter(a => {
    const haystack = [a.name, a.email, a.provider, a.category].join(" ").toLowerCase();
    return words.every(w => haystack.includes(w));
  });
}
export function newAccountId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
}
