import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button, Group, Row, Select, Switch, TextField } from "../../ui/controls";
import { ACCOUNT_LIMIT, ACCOUNT_COLORS, CATEGORIES, PROVIDERS, searchAccounts, type Account, type AccountCategory, type AccountProvider } from "./model";
import { accountDirectory, accountSessions, accountPersistence } from "./store";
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
  "google-reauth-required": "Google authorization has expired or is missing. Reconnect this account.",
  "google-wrong-account": "The selected Google identity does not match this account.",
  "google-no-stored-credential": "No stored credential could be read. Reconnect or revoke access in Google account settings.",
  "google-invalid-account": "Invalid account identifier.",
  "google-calendar-scope-denied": "Calendar permission was not granted. Select the Calendar permission and try again.",
  "account-directory-write": "Could not persist account metadata. Retry storage before continuing.",
  "account-directory-invalid": "Account storage is invalid. Existing data was not overwritten.",
  "account-directory-read": "Could not read persistent account storage.",
  "account-directory-conflict": "Another window changed accounts. Try again.",
  "google-revoke-failed": "Google did not confirm revocation. The account was kept so you can retry.",
};

const providerNames: Record<AccountProvider, string> = { google: "Google", notion: "Notion" };
const categoryNames: Record<AccountCategory, string> = { personal: "Personal", professional: "Professional", other: "Other" };
const categoryOptions = CATEGORIES.map(value => ({ value, label: categoryNames[value] }));
const statusNames = { disconnected: "Saved — not verified", connecting: "Connecting", connected: "Session verified", "reauth-required": "Reconnect required", error: "Connection error" };

/** Native Google session checks; the directory never stores credentials. */
export function AccountsView() {
  const directory = useSyncExternalStore(accountDirectory.subscribe, accountDirectory.get);
  const persistence = useSyncExternalStore(accountPersistence.subscribe, accountPersistence.get);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [configured, setConfigured] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const operation = useRef(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [calendarReady, setCalendarReady] = useState<Record<string, boolean>>({});
  function errorCode(error: unknown): string {
    return typeof error === "string" ? error : error instanceof Error ? error.message : "";
  }
  async function acceptProfile(profile: GoogleProfile) {
    await accountDirectory.add({ id: profile.id, provider: "google", subject: profile.subject, name: profile.name, email: profile.email, color: ACCOUNT_COLORS[0], category: "other", notifications: false });
    const saved = accountDirectory.get().accounts.find(a => a.provider === "google" && a.subject === profile.subject);
    if (saved) accountSessions.setStatus(saved.id, "connected");
    integrationEvents.publish("account.changed");
  }
  async function googleAction(action: "import" | "connect" | "refresh" | "disconnect" | "calendar", id?: string) {
    if (!isNative || operation.current) return;
    operation.current = true; setBusy(true); setMessage("");
    if (id) accountSessions.setStatus(id, "connecting");
    try {
      await accountDirectory.ready();
      if (action === "import") {
        const imported = await invoke<boolean>("google_import");
        if (imported) { setConfigured(true); setMessage("Configuration saved securely."); }
      } else if (action === "disconnect" && id) {
        await invoke("google_disconnect", { id });
        await accountDirectory.removeMetadata(id);
        integrationEvents.publish("account.changed");
        setConfirmId(null);
        setMessage("Google authorization revoked and account removed.");
      } else if (action === "calendar" && id) {
        await acceptProfile(await invoke<GoogleProfile>("google_calendar_write_authorize", { id }));
        setCalendarReady(previous => ({ ...previous, [id]: true }));
        integrationEvents.publish("calendar.changed");
        try { localStorage.setItem("notch:google-calendar-revision", String(Date.now())); } catch { /* next poll refreshes */ }
        setMessage("Calendar viewing and editing authorized.");
      } else if (action === "refresh" && id) {
        await acceptProfile(await invoke<GoogleProfile>("google_refresh", { id }));
        setMessage("Google session verified.");
      } else if (action === "connect") {
        if (!id && accountDirectory.get().accounts.length >= ACCOUNT_LIMIT) throw new Error("account-limit");
        await acceptProfile(await invoke<GoogleProfile>("google_connect", { expectedId: id ?? null }));
        setMessage("Google profile authorized and saved. Calendar access is available in account preferences. Gmail will follow.");
      }
    } catch (error) {
      const code = errorCode(error);
      if (id) accountSessions.setStatus(id, code === "google-reauth-required" ? "reauth-required" : "error");
      setMessage(errors[code] ?? "Google operation failed. Try again.");
    } finally { operation.current = false; setBusy(false); }
  }
  // Check saved sessions when Connections opens, then every five minutes while open.
  // No remote requests in the browser demo. Native code serializes credential operations.
  useEffect(() => {
    if (!isNative) return;
    let active = true;
    async function check() {
      if (operation.current || !active) return;
      operation.current = true; setBusy(true);
      try {
        await accountDirectory.ready();
        const ready = await invoke<boolean>("google_configured");
        if (!active) return;
        setConfigured(ready);
        if (!ready) return;
        for (const account of accountDirectory.get().accounts.filter(a => a.provider === "google")) {
          if (!active) break;
          const enabled = await invoke<boolean>("google_calendar_write_configured", { id: account.id }).catch(() => false);
          if (active) setCalendarReady(previous => ({ ...previous, [account.id]: enabled }));
          accountSessions.setStatus(account.id, "connecting");
          try {
            const profile = await invoke<GoogleProfile>("google_refresh", { id: account.id });
            if (accountDirectory.get().accounts.some(a => a.id === account.id)) await acceptProfile(profile);
          } catch (error) {
            const code = errorCode(error);
            accountSessions.setStatus(account.id, code === "google-reauth-required" ? "reauth-required" : "error");
          }
        }
      } catch { if (active) setConfigured(false); }
      finally { operation.current = false; if (active) setBusy(false); }
    }
    const initial = window.setTimeout(() => void check(), 0);
    const timer = window.setInterval(() => void check(), 300_000);
    return () => { active = false; window.clearTimeout(initial); window.clearInterval(timer); };
  }, []);
  const matches = searchAccounts(directory, query);
  return (
    <Group title="Multi-account Manager — 62.6.10" id="settings-multi-account">
      <Row label="Connected accounts" hint={persistence === "error" ? "Account storage unavailable. No saved accounts were overwritten. Retry storage before changing accounts." : persistence === "loading" ? "Loading persistent accounts…" : "Persistent account directory · Google identity and Calendar access."}>
        <span className="text-footnote text-label-3">{persistence === "loading" ? "Loading…" : `${directory.accounts.length} saved`}</span>
        {persistence === "error" && <Button onClick={() => void accountDirectory.ready().catch(() => undefined)}>Retry storage</Button>}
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
              <Button disabled={provider !== "google" || !configured || busy || !isNative || persistence !== "ready"} onClick={() => void googleAction("connect")}>{provider === "google" && busy ? "Working…" : `Connect ${providerNames[provider]}`}</Button>
            </Row>
            {total > 0 && accounts.length === 0 && <p className="px-3 py-2 text-footnote text-label-3">No matching accounts.</p>}
            {accounts.map(account => (
              <AccountRow key={account.id} account={account} isDefault={directory.defaults[provider] === account.id} expanded={expanded === account.id} toggle={() => setExpanded(previous => previous === account.id ? null : account.id)}
                busy={busy || !configured || !isNative || persistence !== "ready"} confirming={confirmId === account.id}
                confirm={() => setConfirmId(account.id)} cancel={() => setConfirmId(null)}
                calendarReady={calendarReady[account.id] === true} authorizeCalendar={() => void googleAction("calendar", account.id)}
                refresh={() => void googleAction("refresh", account.id)} reconnect={() => void googleAction("connect", account.id)} disconnect={() => void googleAction("disconnect", account.id)} />
            ))}
          </div>
        );
      })}
    </Group>
  );
}

function AccountRow({ account, isDefault, expanded, toggle, busy, confirming, confirm, cancel, refresh, reconnect, disconnect, calendarReady, authorizeCalendar }: {
  account: Account; isDefault: boolean; expanded: boolean; toggle: () => void; busy: boolean; confirming: boolean;
  calendarReady: boolean; authorizeCalendar: () => void;
  confirm: () => void; cancel: () => void; refresh: () => void; reconnect: () => void; disconnect: () => void;
}) {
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
          {account.provider === "google" && <>
            <Row label="Google Calendar" hint={calendarReady ? "Viewing and editing permission saved. Renew if Calendar reports an authorization error." : "Enable viewing and editing here, once per account."}><Button disabled={busy} onClick={authorizeCalendar}>{calendarReady ? "Renew Calendar access" : "Enable Calendar editing"}</Button></Row>
            <Row label="Verify session"><Button disabled={busy} onClick={refresh}>Refresh</Button></Row>
            <Row label="Reconnect" hint="Choose the same Google account in your browser."><Button disabled={busy} onClick={reconnect}>Reconnect</Button></Row>
            <Row label="Disconnect" hint="Revokes this app's Google authorization and removes the saved account after confirmation.">
              {confirming ? <div className="flex gap-2"><Button disabled={busy} onClick={cancel}>Cancel</Button><Button disabled={busy} onClick={disconnect}>Confirm revoke</Button></div> : <Button disabled={busy} onClick={confirm}>Disconnect</Button>}
            </Row>
          </>}
          <Row label="Account category">
            <Select value={account.category} options={categoryOptions} onChange={category => { void accountDirectory.edit(account.id, { category }).catch(() => undefined); }} width="w-32" />
          </Row>
          <Row label="Account color">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Account color">
              {ACCOUNT_COLORS.map(color => <button key={color} type="button" aria-label={`Select color ${color}`} aria-pressed={color === account.color} onClick={() => void accountDirectory.edit(account.id, { color }).catch(() => undefined)} className="size-5 rounded-full border-2" style={{ background: color, borderColor: color === account.color ? "var(--color-label)" : "transparent" }} />)}
            </div>
          </Row>
          <Row label="Account notifications" hint="Preference saved; notifications require a connected provider.">
            <Switch label="Account notifications" checked={account.notifications} onChange={notifications => { void accountDirectory.edit(account.id, { notifications }).catch(() => undefined); }} />
          </Row>
          <Row label="Default account" hint={`Default for ${providerNames[account.provider]} integrations`}>
            <Button disabled={isDefault} onClick={() => void accountDirectory.setDefault(account.provider, account.id).catch(() => undefined)}>{isDefault ? "Default" : "Make default"}</Button>
          </Row>
        </>
      )}
    </div>
  );
}
