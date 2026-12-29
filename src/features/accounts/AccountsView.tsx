import { useState, useSyncExternalStore } from "react";
import { Button, Group, Row, Select, Switch, TextField } from "../../ui/controls";
import { ACCOUNT_COLORS, CATEGORIES, PROVIDERS, searchAccounts, type Account, type AccountCategory, type AccountProvider } from "./model";
import { accountDirectory, accountSessions } from "./store";

const providerNames: Record<AccountProvider, string> = { google: "Google", notion: "Notion" };
const categoryNames: Record<AccountCategory, string> = { personal: "Personal", professional: "Professional", other: "Other" };
const categoryOptions = CATEGORIES.map(value => ({ value, label: categoryNames[value] }));
const statusNames = { disconnected: "Disconnected", connecting: "Connecting", connected: "Connected", "reauth-required": "Reconnect required", error: "Connection error" };

/** A directory interface only. Connection and revocation require a native provider adapter. */
export function AccountsView() {
  const directory = useSyncExternalStore(accountDirectory.subscribe, accountDirectory.get);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const matches = searchAccounts(directory, query);
  return (
    <Group title="Multi-account Manager" id="settings-multi-account">
      <Row label="Connected accounts" hint="Sign-in is not available in this build. No passwords or tokens are requested here.">
        <span className="text-footnote text-label-3">{directory.accounts.length} saved</span>
      </Row>
      {directory.accounts.length > 0 && (
        <Row label="Search accounts">
          <TextField value={query} onChange={setQuery} placeholder="Name, email or category" width="w-44" />
        </Row>
      )}
      {PROVIDERS.map(provider => {
        const accounts = matches.filter(a => a.provider === provider);
        const total = directory.accounts.filter(a => a.provider === provider).length;
        return (
          <div key={provider}>
            <Row label={providerNames[provider]} hint={total ? `${total} saved account${total === 1 ? "" : "s"}` : "No accounts added"}>
              <Button disabled>Connect {providerNames[provider]}</Button>
            </Row>
            {total > 0 && accounts.length === 0 && <p className="px-3 py-2 text-footnote text-label-3">No matching accounts.</p>}
            {accounts.map(account => (
              <AccountRow key={account.id} account={account} isDefault={directory.defaults[provider] === account.id} expanded={expanded === account.id} toggle={() => setExpanded(previous => previous === account.id ? null : account.id)} />
            ))}
          </div>
        );
      })}
    </Group>
  );
}

function AccountRow({ account, isDefault, expanded, toggle }: { account: Account; isDefault: boolean; expanded: boolean; toggle: () => void }) {
  const status = useSyncExternalStore(accountSessions.subscribe, () => accountSessions.get(account.id).status);
  const displayName = account.name || account.email || providerNames[account.provider];
  const initial = Array.from(displayName)[0]?.toUpperCase() || "?";
  return (
    <div className="bg-fill-1">
      <Row label={<span className="flex min-w-0 items-center gap-2"><span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-fill-3 font-semibold" style={{ border: `2px solid ${account.color}` }}>{initial}</span><span className="min-w-0 break-all">{displayName}</span></span>}
        hint={`${account.email || providerNames[account.provider]} · ${statusNames[status]}${isDefault ? " · Default" : ""}`}>
        <Button onClick={toggle}>{expanded ? "Done" : "Preferences"}</Button>
      </Row>
      {expanded && (
        <>
          <Row label="Account category">
            <Select value={account.category} options={categoryOptions} onChange={category => accountDirectory.edit(account.id, { category })} width="w-32" />
          </Row>
          <Row label="Account color">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Account color">
              {ACCOUNT_COLORS.map(color => <button key={color} type="button" aria-label={`Select color ${color}`} aria-pressed={color === account.color} onClick={() => accountDirectory.edit(account.id, { color })} className="size-5 rounded-full border-2" style={{ background: color, borderColor: color === account.color ? "var(--color-label)" : "transparent" }} />)}
            </div>
          </Row>
          <Row label="Account notifications" hint="Preference saved; notifications require a connected provider.">
            <Switch label="Account notifications" checked={account.notifications} onChange={notifications => accountDirectory.edit(account.id, { notifications })} />
          </Row>
          <Row label="Default account" hint={`Default for ${providerNames[account.provider]} integrations`}>
            <Button disabled={isDefault} onClick={() => accountDirectory.setDefault(account.provider, account.id)}>{isDefault ? "Default" : "Make default"}</Button>
          </Row>
        </>
      )}
    </div>
  );
}
