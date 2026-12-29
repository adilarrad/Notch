import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyDirectory, normalizeDirectory, upsertAccount, removeAccount, chooseDefault, type Account } from "./model.ts";
import { emptyPolicy, setPermission, mayRequest, type VerifiedSession } from "./permissions.ts";
import { createIntegrationEvents } from "../../lib/integrationEvents.ts";

const account = (n: number, provider: Account["provider"] = "google"): Account => ({
  id: n.toString(16).padStart(32, "0"), provider, subject: `subject-${n}`,
  name: `Account ${n}`, email: `account${n}@example.test`, color: "#419cff", category: "personal", notifications: false,
});
const session = (a: Account): VerifiedSession => ({accountId: a.id, provider: a.provider, subject: a.subject, status: "connected", capabilities: ["gmail.read"], expiresAt: 2000});
const policy = () => setPermission("google", emptyPolicy(), "gmail.read", true);

test("switching default account never transfers authorization", () => {
  const a = account(1), b = account(2);
  const d = chooseDefault([a,b].reduce(upsertAccount, emptyDirectory()), "google", b.id);
  assert.equal(d.defaults.google, b.id);
  assert.equal(mayRequest(a, policy(), session(a), "gmail.read", 1000), true);
  assert.equal(mayRequest(b, policy(), session(a), "gmail.read", 1000), false);
});
test("restored metadata and forged connection fields cannot establish a session", () => {
  const a = account(1);
  const d = normalizeDirectory({version:1, accounts:[{...a, connected:true, token:"private-token", session:session(a)}]});
  assert.deepEqual(d.accounts, [a]);
  assert.equal(mayRequest(d.accounts[0]!, policy(), null, "gmail.read", 1000), false);
});
test("reusing a removed account ID for a different identity rejects its old session", () => {
  const a = account(1), b = {...a, subject:"different-subject"};
  const d = upsertAccount(removeAccount(upsertAccount(emptyDirectory(), a), a.id), b);
  assert.equal(mayRequest(d.accounts[0]!, policy(), session(a), "gmail.read", 1000), false);
});
test("permission revocation takes effect without reconnecting", () => {
  const a = account(1), p = policy(), s = session(a);
  assert.equal(mayRequest(a,p,s,"gmail.read",1000), true);
  assert.equal(mayRequest(a,setPermission("google",p,"gmail.read",false),s,"gmail.read",1000), false);
});
test("event notification conveys no authorization or account data", () => {
  const a = account(1), bus = createIntegrationEvents(() => 1000);
  let calls = 0;
  bus.subscribe("account.changed", event => {
    calls++;
    assert.deepEqual(Object.keys(event).sort(), ["at","kind"]);
    assert.equal(mayRequest(a,policy(),null,"gmail.read",event.at), false);
  });
  assert.equal(bus.publish("account.changed"),0);
  assert.equal(calls,1);
});
test("notification listener failure does not prevent other consumers or grant access", () => {
  const bus = createIntegrationEvents(() => 2000), a = account(1);
  let calls = 0;
  bus.subscribe("mail.changed", () => { throw new Error("private"); });
  bus.subscribe("mail.changed", event => { calls++; assert.equal(mayRequest(a,policy(),session(a),"gmail.read",event.at),false); });
  assert.equal(bus.publish("mail.changed"),1);
  assert.equal(calls,1);
});
