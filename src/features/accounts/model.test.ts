import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyDirectory, normalizeDirectory, upsertAccount, editAccount, removeAccount, chooseDefault, searchAccounts, newAccountId, ACCOUNT_LIMIT, type Account } from "./model.ts";
const account = (n: number, provider: Account["provider"] = "google"): Account => ({
  id: n.toString(16).padStart(32, "0"), provider, subject: `subject-${n}`, name: `Person ${n}`, email: `person${n}@example.test`, color: "#419cff", category: "personal", notifications: false,
});
test("metadata projects fields and never retains unexpected secret or session properties", () => {
  const a = { ...account(1), accessToken: "secret", refreshToken: "secret", password: "secret", connected: true, permissions: ["all"] };
  const d = normalizeDirectory({ version: 1, accounts: [a], defaults: {}, token: "secret" });
  assert.deepEqual(d.accounts, [account(1)]);
  assert.equal(JSON.stringify(d).includes("secret"), false);
});
test("malformed data and unknown versions fail closed", () => {
  assert.deepEqual(normalizeDirectory(null), emptyDirectory());
  assert.deepEqual(normalizeDirectory({ version: 2, accounts: [account(1)] }), emptyDirectory());
  assert.deepEqual(normalizeDirectory({ version: 1, accounts: [{ ...account(1), id: "../bad" }, { ...account(2), subject: " " }] }), emptyDirectory());
});
test("duplicate IDs and provider identities are removed, but accounts from distinct providers coexist", () => {
  const a = account(1), b = { ...account(2), subject: a.subject }, c = { ...account(3, "notion"), subject: a.subject };
  assert.deepEqual(normalizeDirectory({ version: 1, accounts: [a, b, c, { ...a, subject: "other" }] }).accounts, [a, c]);
});
test("reconnect updates profile without changing local identity, preferences or default", () => {
  const a = account(1), d = editAccount(upsertAccount(emptyDirectory(), a), a.id, { notifications: true, category: "professional" });
  const next = upsertAccount(d, { ...account(2), subject: a.subject, name: "Renamed" });
  assert.equal(next.accounts.length, 1);
  assert.deepEqual(next.accounts[0], { ...d.accounts[0], name: "Renamed", email: account(2).email });
  assert.equal(next.defaults.google, a.id);
});
test("defaults are provider specific and repaired on removal", () => {
  const a = account(1), b = account(2), c = account(3, "notion");
  const d = [a,b,c].reduce(upsertAccount, emptyDirectory());
  assert.throws(() => chooseDefault(d, "google", c.id), /invalid-default/);
  const next = removeAccount(chooseDefault(d, "google", b.id), b.id);
  assert.deepEqual(next.defaults, { google: a.id, notion: c.id });
  assert.deepEqual(removeAccount(next, c.id).defaults, { google: a.id });
});
test("metadata editing cannot replace account identity or inject secret fields", () => {
  const a = account(1), d = upsertAccount(emptyDirectory(), a);
  const next = editAccount(d, a.id, { ...a, id: account(2).id, color: "invalid", accessToken: "secret" } as Account);
  assert.deepEqual(next, d);
});
test("bounded directory rejects overflow and colliding local IDs", () => {
  const d = Array.from({ length: ACCOUNT_LIMIT }, (_, i) => account(i)).reduce(upsertAccount, emptyDirectory());
  assert.throws(() => upsertAccount(d, account(ACCOUNT_LIMIT)), /account-limit/);
  assert.throws(() => upsertAccount(d, { ...account(0), subject: "new" }), /duplicate-account-id/);
});
test("search matches multiple words across metadata and IDs use cryptographic randomness", () => {
  const d = [account(1), account(2, "notion")].reduce(upsertAccount, emptyDirectory());
  assert.deepEqual(searchAccounts(d, "GOOGLE person1"), [account(1)]);
  assert.deepEqual(searchAccounts(d, "missing"), []);
  assert.match(newAccountId(), /^[a-f0-9]{32}$/);
  assert.notEqual(newAccountId(), newAccountId());
});
