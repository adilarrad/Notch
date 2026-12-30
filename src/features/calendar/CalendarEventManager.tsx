import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button, Select } from "../../ui/controls";
import type { Account } from "../accounts/model";
import { refreshCalendar, cachedPrimaryCalendar, cachedEditableEvent, invalidateCalendarEditor, withCalendarWrite } from "./store";



type Moment = { date?: string; dateTime?: string; timeZone?: string };
type Event = { id: string; etag: string; summary: string; description: string; location: string; start: Moment; end: Moment; recurringEventId?: string; recurrence?: string[]; locked?: boolean; reminders?: {useDefault: boolean; overrides?: {method: string; minutes: number}[]} };
type Writable = { id: string; name: string; primary: boolean };
type Reminder = { method: "popup" | "email"; minutes: number };
type Draft = { summary: string; description: string; location: string; start: string; end: string; allDay: boolean; frequency?: string; interval?: number; limit?: string; count?: number; until?: string; reminderMode?: string; reminders?: Reminder[] };
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
function blank(day?: number): Draft { const now = new Date(); if (day !== undefined) { const picked = new Date(day); now.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate()); } return { summary: "", description: "", location: "", start: local(now), end: local(new Date(now.getTime() + 3600000)), allDay: false }; }
const input = "min-w-0 rounded bg-fill-2 px-2 py-1 text-label text-footnote";
const errorText = (error: unknown) => {
  const code = String(error instanceof Error ? error.message : error);
  if (["auth", "google-reauth-required", "google-calendar-not-authorized", "google-calendar-scope-denied", "google-calendar-write-not-authorized"].includes(code)) return "Enable or renew Calendar editing in Settings → Connections → Preferences.";
  if (code === "google-calendar-conflict") return "This event changed in Google Calendar. Close the editor, refresh the agenda and try again.";
  return code;
};
export type AgendaAction = { kind: "create"; day: number } | { kind: "edit" | "delete"; accountId: string; calendarHash: string; eventHash: string; start: number };
// The native agenda hashes NUL-terminated UTF-8 parts with SHA-256, using the first eight bytes.
async function agendaHash(...parts: string[]): Promise<string> {
  const bytes = new TextEncoder().encode(parts.map(p => p + "\0").join(""));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return "g-" + Array.from(new Uint8Array(digest).slice(0, 8), b => b.toString(16).padStart(2, "0")).join("");
}
function eventDraft(e: Event): Draft {
  const allDay = !!e.start.date;
  const moment = (m: Moment) => allDay ? m.date ?? "" : local(new Date(m.dateTime ?? ""));
  return { summary:e.summary, description:e.description, location:e.location, start:moment(e.start), end:moment(e.end), allDay };
}
export function CalendarEventManager({ accounts, defaultId, onClose, action }: { accounts: Account[]; defaultId?: string; onClose: () => void; action: AgendaAction }) {
  const [id, setId] = useState(action.kind !== "create" ? action.accountId : defaultId && accounts.some(a => a.id === defaultId) ? defaultId : accounts[0]?.id ?? "");
  
  const [initial] = useState(() => action.kind === "create" ? undefined : cachedEditableEvent(id, action.calendarHash, action.eventHash));
  const [calendarId, setCalendarId] = useState(() => action.kind === "create" ? cachedPrimaryCalendar(id) : initial?.calendarId ?? "");
  const [editing, setEditing] = useState<Event | null>(() => initial?.event ?? null);
  const [draft, setDraft] = useState<Draft | null>(() => action.kind === "create" ? blank(action.day) : initial ? eventDraft(initial.event) : null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState(action.kind === "delete" && !!initial);
  const series = !!editing?.recurrence?.length;
  const validAccount = accounts.some(a => a.id === id);
  async function run(work: () => Promise<void>) { if (busy || !validAccount) return; setBusy(true); setMessage(""); try { await work(); } catch (e) { setMessage(errorText(e)); } finally { setBusy(false); } }
  function clear() { setDraft(null); setEditing(null); setConfirm(false); }
  async function primaryCalendar(): Promise<string> {
    const cached = cachedPrimaryCalendar(id);
    if (cached) return cached;
    const ready = await invoke<boolean>("google_calendar_write_configured", { id });
    if (!ready) throw new Error("Enable Calendar editing for this account in Settings → Connections → Preferences.");
    const list = await invoke<Writable[]>("google_calendar_writable_list", { id });
    const primary = list.find(c => c.primary);
    if (!primary) throw new Error("No writable primary calendar found for this account.");
    return primary.id;
  }
  async function loadCalendars() {
    setCalendarId("");
    const ready = await invoke<boolean>("google_calendar_write_configured", { id });
    if (!ready) { setMessage("Enable Calendar editing for this account in Settings → Connections → Preferences."); return; }
    const list = await invoke<Writable[]>("google_calendar_writable_list", { id });
    if (action.kind === "create") {
      const primary = list.find(c => c.primary);
      if (!primary) throw new Error("No writable primary calendar found for this account.");
      setCalendarId(primary.id); return;
    }
    const matched = (await Promise.all(list.map(async c => ({ c, hash: await agendaHash(id, c.id) })))).filter(x => x.hash === action.calendarHash);
    if (matched.length !== 1) throw new Error("This calendar is read-only or unavailable.");
    const target = matched[0].c.id;
    const events = await invoke<Event[]>("google_calendar_editable_list", { id, calendarId: target });
    const matches = (await Promise.all(events.map(async e => ({ e, hash: await agendaHash(action.calendarHash, e.id, String(action.start)) })))).filter(x => x.hash === action.eventHash);
    if (matches.length !== 1) throw new Error("Event is no longer available for editing. Refresh the agenda and retry.");
    const e = await invoke<Event>("google_calendar_event_get", { id, calendarId: target, eventId: matches[0].e.id });
    if (e.locked || e.etag !== matches[0].e.etag) throw new Error("Event changed or is locked. Refresh and retry.");
    const allDay = !!e.start.date;
    const moment = (m: Moment) => allDay ? m.date ?? "" : local(new Date(m.dateTime ?? ""));
    const expectedStart = allDay ? local(new Date(action.start)).slice(0,10) : new Date(action.start).toISOString();
    if (allDay ? e.start.date !== expectedStart : !e.start.dateTime || new Date(e.start.dateTime).toISOString() !== expectedStart) throw new Error("Event time changed. Refresh and retry.");
    setCalendarId(target); setEditing(e); setConfirm(action.kind === "delete");
    setDraft({ summary:e.summary, description:e.description, location:e.location, start:moment(e.start), end:moment(e.end), allDay });
  }
  const started = useRef<string | null>(null);
  useEffect(() => {
    if (started.current === id) return;
    started.current = id;
    if (action.kind === "create") { setCalendarId(cachedPrimaryCalendar(id)); return; }
    if (!initial) void run(() => withCalendarWrite(loadCalendars));
  }, [id]);
  function change(patch: Partial<Draft>) { setDraft(d => d ? { ...d, ...patch } : d); }
  async function save() {
    if (!draft) throw new Error("Event is not ready.");
    if (!draft.summary.trim()) throw new Error("Enter an event title.");
    let start: string, end: string;
    if (draft.allDay) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.start)) throw new Error("Choose an event date.");
      const date = new Date(draft.start + "T00:00:00Z");
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== draft.start) throw new Error("Choose a valid event date.");
      // Existing multi-day events retain their length; new all-day events last exactly one day.
      const oldStart = editing?.start.date, oldEnd = editing?.end.date;
      const days = oldStart && oldEnd ? Math.max(1, Math.round((Date.parse(oldEnd)-Date.parse(oldStart))/86400000)) : 1;
      start = draft.start; date.setUTCDate(date.getUTCDate() + days); end = date.toISOString().slice(0,10);
    } else {
      const a = new Date(draft.start), b = new Date(draft.end);
      if (!Number.isFinite(a.getTime())) throw new Error("Choose a valid start date and time.");
      if (!Number.isFinite(b.getTime())) throw new Error("Choose a valid end date and time.");
      if (b.getTime() <= a.getTime()) throw new Error("End time must be after start time.");
      start = a.toISOString(); end = b.toISOString();
    }
    const payload = { summary: draft.summary.trim(), description: draft.description, location: draft.location, allDay: draft.allDay, recurrence: !editing && draft.frequency ? { frequency: draft.frequency, interval: draft.interval ?? 1, count: draft.limit === "count" ? draft.count ?? 10 : null, until: draft.limit === "until" ? draft.until || "" : null, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } : null, reminders: draft.reminderMode && draft.reminderMode !== "keep" ? { useDefault: draft.reminderMode === "default", overrides: draft.reminderMode === "custom" ? draft.reminders ?? [] : [] } : null, start, end };
    if (draft.frequency && draft.limit === "until" && !draft.until) throw new Error("Choose a recurrence end date.");
    await withCalendarWrite(async () => {
      if (editing) {
        if (!calendarId) throw new Error("Event calendar is not ready.");
        await invoke("google_calendar_event_update", { id, calendarId, eventId: editing.id, etag: editing.etag, draft: payload });
      } else {
        const target = await primaryCalendar();
        await invoke("google_calendar_event_create", { id, calendarId: target, draft: payload });
      }
      invalidateCalendarEditor(id);
    });
    clear(); setMessage("Event saved."); void refreshCalendar(true); onClose();
  }
  async function remove() { if (!editing || !confirm) return; await withCalendarWrite(async () => { await invoke("google_calendar_event_delete", { id, calendarId, eventId: editing.id, etag: editing.etag, confirmed: true }); invalidateCalendarEditor(id); }); clear(); setMessage("Event deleted."); void refreshCalendar(true); onClose(); }
  if (action.kind === "delete") return <div className="ml-3 my-1 grid gap-1 rounded bg-fill-2 p-2 text-footnote">
    <span>{editing?.recurringEventId ? "Delete only this occurrence?" : "Delete this event?"}</span>
    {busy && <span role="status">Working…</span>}
    {message && <span role="status" className="break-words">{message}</span>}
    <div className="flex flex-wrap gap-2">
      <Button disabled={busy || !editing || !confirm} onClick={() => void run(remove)}>Confirm delete</Button>
      <Button disabled={busy} onClick={onClose}>Cancel</Button>
    </div>
  </div>;
  return <div className={action.kind === "edit" ? "ml-3 my-1 grid min-w-0 gap-2 rounded bg-fill-2 p-2 text-footnote" : "flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto text-footnote"}>
    <div className="flex flex-wrap items-center gap-2"><strong>{action.kind === "create" ? "Add event" : "Edit event"}</strong><Button disabled={busy} onClick={onClose}>{action.kind === "create" ? "Back to agenda" : "Close"}</Button></div>
    <div className="flex flex-wrap items-center gap-2"><span>Account</span><span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: accounts.find(a => a.id === id)?.color }} /><Select width="w-56 max-w-full min-w-0" disabled={busy || action.kind !== "create"} value={id} onChange={value => { setCalendarId(""); setMessage(""); setId(value); }} options={accounts.map(a => ({ value: a.id, label: a.email || a.name }))} /></div>
    <div className="break-all text-label-3">Calendar: {action.kind === "create" ? (accounts.find(a => a.id === id)?.email || "Primary calendar") : calendarId || "Loading event calendar…"}</div>
    {busy && <span role="status">Working…</span>}{message && <span role="status" className="break-words">{message}</span>}
    {draft ? <div className="grid gap-2"><strong>{series ? "Edit entire series" : editing?.recurringEventId ? "Edit this occurrence" : editing ? "Edit event" : "Create event"}</strong><label>Title<input className={`${input} w-full`} value={draft.summary} disabled={busy} onChange={e => change({ summary: e.target.value })} maxLength={1000}/></label><label>Location<input className={`${input} w-full`} value={draft.location} disabled={busy} onChange={e => change({ location: e.target.value })}/></label><label>Description<textarea className={`${input} w-full`} rows={2} value={draft.description} disabled={busy} onChange={e => change({ description: e.target.value })}/></label><label><input type="checkbox" checked={draft.allDay} disabled={busy || series} onChange={e => { const allDay = e.target.checked; const day = draft.start.slice(0,10); change({ allDay, start: allDay ? day : day+"T09:00", end: allDay ? "" : day+"T10:00" }); }}/> All-day</label><div className="flex flex-wrap gap-2"><label>{draft.allDay ? "Date" : "Start"} <input className={input} type={draft.allDay ? "date" : "datetime-local"} value={draft.start} disabled={busy || series} onChange={e => { const start=e.target.value; if (!draft.allDay && Number.isFinite(new Date(start).getTime()) && !(new Date(draft.end).getTime()>new Date(start).getTime())) change({start,end:local(new Date(new Date(start).getTime()+3600000))}); else change({start}); }}/></label>{!draft.allDay && <label>End <input className={input} type="datetime-local" value={draft.end} disabled={busy || series} onChange={e => change({ end: e.target.value })}/></label>}</div>
    {draft.allDay && editing?.start.date && editing?.end.date && Date.parse(editing.end.date)-Date.parse(editing.start.date)>86400000 && <span>Existing multi-day duration is preserved.</span>}
    {editing?.recurringEventId && action.kind === "edit" && <Button disabled={busy} onClick={() => void run(async () => { const e = await withCalendarWrite(() => invoke<Event>("google_calendar_event_get", { id, calendarId, eventId: editing.recurringEventId })); if (e.locked) throw new Error("This series is locked."); const allDay = !!e.start.date; const moment = (m: Moment) => allDay ? m.date ?? "" : local(new Date(m.dateTime ?? "")); setEditing(e); setConfirm(false); setDraft({summary:e.summary,description:e.description,location:e.location,start:moment(e.start),end:moment(e.end),allDay}); })}>Edit entire series</Button>}
    {series && <span>Series dates and recurrence pattern are preserved. Edit title, location, description or reminders here.</span>}
    {!editing && <div className="grid gap-1"><label>Repeat <select className={input} disabled={busy} value={draft.frequency ?? ""} onChange={e => change({frequency:e.target.value})}><option value="">Never</option>{["DAILY","WEEKLY","MONTHLY","YEARLY"].map(f => <option key={f} value={f}>{f.toLowerCase()}</option>)}</select></label>{draft.frequency && <><label>Repeat every <input className={input} type="number" min={1} max={99} value={draft.interval ?? 1} disabled={busy} onChange={e => change({interval:Number(e.target.value)})}/></label><label>Ends <select className={input} disabled={busy} value={draft.limit ?? "never"} onChange={e => change({limit:e.target.value})}><option value="never">Never</option><option value="count">After occurrences</option><option value="until">On date</option></select></label>{draft.limit === "count" && <label>Occurrences <input className={input} type="number" min={1} max={999} value={draft.count ?? 10} disabled={busy} onChange={e => change({count:Number(e.target.value)})}/></label>}{draft.limit === "until" && <label>Last date <input className={input} type="date" value={draft.until ?? ""} disabled={busy} onChange={e => change({until:e.target.value})}/></label>}</>}</div>}
    <label>Reminders <select className={input} disabled={busy} value={draft.reminderMode ?? "keep"} onChange={e => change({reminderMode:e.target.value})}><option value="keep">{editing ? "Keep existing" : "Calendar default"}</option><option value="default">Use calendar default</option><option value="none">No reminders</option><option value="custom">Custom reminders</option></select></label>
    {editing?.reminders && (draft.reminderMode ?? "keep") === "keep" && <span>{editing.reminders.useDefault ? "Calendar default reminders" : (editing.reminders.overrides ?? []).map(r => `${r.method}: ${r.minutes} min`).join(", ") || "No reminders"}</span>}
    {draft.reminderMode === "custom" && <div className="grid gap-1">{(draft.reminders ?? []).map((r,i) => <div key={i} className="flex flex-wrap gap-2"><select aria-label={`Reminder ${i+1} type`} className={input} value={r.method} disabled={busy} onChange={e => change({reminders:(draft.reminders ?? []).map((x,j) => i===j?{...x,method:e.target.value as Reminder["method"]}:x)})}><option value="popup">Notification</option><option value="email">Email</option></select><input aria-label={`Reminder ${i+1} minutes before`} className={input} type="number" min={0} max={40320} value={r.minutes} disabled={busy} onChange={e => change({reminders:(draft.reminders ?? []).map((x,j) => i===j?{...x,minutes:Number(e.target.value)}:x)})}/> min before <Button disabled={busy} onClick={() => change({reminders:(draft.reminders ?? []).filter((_,j)=>j!==i)})}>Remove</Button></div>)}<Button disabled={busy || (draft.reminders?.length ?? 0)>=5} onClick={() => change({reminders:[...(draft.reminders ?? []),{method:"popup",minutes:10}]})}>Add reminder</Button></div>}
    <div className="flex flex-wrap gap-2"><Button disabled={busy || !validAccount || (action.kind !== "create" && !calendarId)} onClick={() => void run(save)}>{action.kind === "edit" ? "Save changes" : "Save event"}</Button><Button disabled={busy} onClick={onClose}>Cancel</Button></div></div> : null}
    <span className="text-label-3">Special and locked events remain read-only. Series timing changes are deferred. Changes may notify invited guests.</span>
  </div>;
}
