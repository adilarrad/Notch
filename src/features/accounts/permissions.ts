import type { Account, AccountProvider, AccountSession } from './model.ts';

/** Local policy, not proof of OAuth authorization. Native commands must enforce
 * their own authorization against verified provider grants. Never persist tokens here. */
export const CAPABILITIES = ['calendar.read','calendar.write','gmail.read','gmail.modify','gmail.send','notion.read','notion.write'] as const;
export type Capability = typeof CAPABILITIES[number];
const providers: Record<Capability, AccountProvider> = {
  'calendar.read':'google', 'calendar.write':'google', 'gmail.read':'google',
  'gmail.modify':'google', 'gmail.send':'google', 'notion.read':'notion', 'notion.write':'notion',
};
export interface AccountPolicy { version: 1; grants: Capability[] }
export const emptyPolicy = (): AccountPolicy => ({version:1, grants:[]});
export function normalizePolicy(provider: AccountProvider, raw: unknown): AccountPolicy {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyPolicy();
  const value = raw as Record<string, unknown>;
  if (value.version !== 1 || !Array.isArray(value.grants)) return emptyPolicy();
  const grants = value.grants;
  return {version:1, grants:CAPABILITIES.filter(c => providers[c] === provider && grants.includes(c))};
}
/** Call only after an explicit local consent decision; does not request OAuth scopes. */
export function setPermission(provider: AccountProvider, policy: AccountPolicy, capability: Capability, allow: boolean): AccountPolicy {
  if (!CAPABILITIES.includes(capability) || providers[capability] !== provider) throw new Error('invalid-capability');
  const clean = normalizePolicy(provider, policy);
  return normalizePolicy(provider, {version:1, grants:allow ? [...clean.grants, capability] : clean.grants.filter(c => c !== capability)});
}
/** Runtime evidence must come from the future native provider adapter, not restored settings.
 * No operation is authorized by this frontend preflight alone. */
export interface VerifiedSession extends AccountSession {
  accountId: string;
  provider: AccountProvider;
  subject: string;
  capabilities: readonly Capability[];
  expiresAt: number;
}
export function mayRequest(account: Account, policy: unknown, session: VerifiedSession | null, capability: Capability, now: number): boolean {
  if (!CAPABILITIES.includes(capability) || providers[capability] !== account.provider) return false;
  if (!session || session.status !== 'connected' || session.accountId !== account.id || session.provider !== account.provider || session.subject !== account.subject) return false;
  if (!Number.isFinite(now) || !Number.isFinite(session.expiresAt) || now >= session.expiresAt) return false;
  return Array.isArray(session.capabilities) && session.capabilities.includes(capability) && normalizePolicy(account.provider, policy).grants.includes(capability);
}
