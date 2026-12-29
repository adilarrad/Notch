import { useEffect, useState, useSyncExternalStore } from "react";
import { Button, Group, Row, Select, Switch, TextField } from "../../ui/controls";
import { ACCOUNT_COLORS, CATEGORIES, PROVIDERS, searchAccounts, type Account, type AccountCategory, type AccountProvider } from "./model";
import { accountDirectory, accountSessions } from "./store";
import { invoke } from "@tauri-apps/api/core";
import { isNative } from "../../platform/native";
import { integrationEvents } from "../../lib/integrationEvents";

type GoogleProfile = { id: string; subject: string; name: string; email: string; expiresIn: number };
const errors: Record<string, string> = {
  "google-busy": "Another Google operation is running.", "google-invalid-config": "Select the downloaded Desktop app OAuth JSON.",
  "google-config-read": "Cannot read the configuration file.", "google-client-change-not-supported": "Changing the OAuth client is not supported yet.",
  "google-not-configured": "Import the Google OAuth JSON first.", "google-consent-denied": "Sign-in was declined.",
  "google-timeout": "Sign-in timed out. Try again.", "google-browser-failed": "Could not open your browser.",
  "google-token-exchange": "Google rejected the token exchange. Check your OAuth client and try again.",
  "google-profile": "Could not verify your Google profile.", "google-no-refresh-token": "Google did not return a refresh token. Try again.",
  "google-network": "Google could not be reached.", "google-credential-store": "Could not save the credential securely.",
  "account-limit": "Account limit reached.",
};

const providerNames: Record<AccountProvider, string> = { google: "Google", notion: "Notion" };
const categoryNames: Record<AccountCategory, string> = { personal: "Personal", professional: "Professional", other: "Other" };
const categoryOptions = CATEGORIES.map(value => ({ value, label: categoryNames[value] }));
const statusNames = { disconnected: "Saved — session not active", connecting: "Connecting", connected: "Connected", "reauth-required": "Reconnect required", error: "Connection error" };

/** A directory interface only. Connection and revocation require a native provider adapter. */
export function AccountsView() {
  const directory = useSyncExternalStore(accountDirectory.subscribe, accountDirectory.get);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [configured, setConfigured] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => { if (isNative) void invoke<boolean>("google_configured").then(setConfigured, () => setConfigured(false)); }, []);
  async function googleAction(action: "import" | "connect") {
    if (!isNative || busy) return;
    setBusy(true); setMessage("");
    try {
      if (action === "import") {
        const imported = await invoke<boolean>("google_import");
        if (imported) { setConfigured(true); setMessage("Configuration saved securely."); }
      } else {
        const profile = await invoke<GoogleProfile>("google_connect");
        accountDirectory.add({ id: profile.id, provider: "google", subject: profile.subject, name: profile.name, email: profile.email, color: ACCOUNT_COLORS[0], category: "other", notifications: false });
        integrationEvents.publish("account.changed");
        setMessage("Google profile authorized and saved. Calendar and Gmail permissions will be added separately.");
      }
    } catch (error) {
      setMessage(errors[typeof error === "string" ? error : error instanceof Error ? error.message : ""] ?? "Google operation failed. Try again.");
    } finally { setBusy(false); }
  }
  const matches = searchAccounts(directory, query);
  return (
    <Group title="Multi-account Manager" id="settings-multi-account">
      <Row label="Connected accounts" hint="Google identity sign-in only. Gmail and Calendar access will be added separately.">
        <span className="text-footnote text-label-3">{directory.accounts.length} saved</span>
      </Row>
      <Row label="Google OAuth configuration" hint={configured ? "Configuration saved in secure storage" : "Import your Desktop app OAuth JSON locally"}>
        <Button disabled={!isNative || busy} onClick={() => void googleAction("import")}>{configured ? "Re-import" : "Import JSON"}</Button>
      </Row>
      {message && <Row label="Google sign-in" hint={message}><span role="status" className="text-footnote">{message}</span></Row>}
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
              <Button disabled={provider !== "google" || !configured || busy || !isNative} onClick={() => void googleAction("connect")}>{provider === "google" && busy ? "Working…" : `Connect ${providerNames[provider]}`}</Button>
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
