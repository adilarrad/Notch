import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "../../ui/controls";
import type { Account } from "../accounts/model";
import { refreshCalendar } from "./store";

type Moment = { date?: string; dateTime?: string; timeZone?: string };
type Event = { id: string; etag: string; summary: string; description: string; location: string; start: Moment; end: Moment };
type Writable = { id: string; name: string };
type Draft = { summary: string; description: string; location: string; start: string; end: string; allDay: boolean };
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
function blank(): Draft { const now = new Date(); return { summary: "", description: "", location: "", start: local(now), end: local(new Date(now.getTime() + 3600000)), allDay: false }; }
const input = "min-w-0 rounded bg-fill-2 px-2 py-1 text-label text-footnote";
const errorText = (error: unknown) => String(error instanceof Error ? error.message : error);
export function CalendarEventManager({ accounts, defaultId, onClose }: { accounts: Account[]; defaultId?: string; onClose: () => void }) {
  const [id, setId] = useState(defaultId && accounts.some(a => a.id === defaultId) ? defaultId : accounts[0]?.id ?? "");
  const [calendars, setCalendars] = useState<Writable[]>([]);
  const [calendarId, setCalendarId] = useState("");
  const [events, setEvents] = useState<Event[]>([]);
  const [editing, setEditing] = useState<Event | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [needsAuth, setNeedsAuth] = useState(false);
  const validAccount = accounts.some(a => a.id === id);
  async function run(work: () => Promise<void>) { if (busy || !validAccount) return; setBusy(true); setMessage(""); try { await work(); } catch (e) { setMessage(errorText(e)); } finally { setBusy(false); } }
  function clear() { setDraft(null); setEditing(null); setConfirm(false); }
  async function listEvents(target: string) { setEvents([]); setLoaded(false); const result = await invoke<Event[]>("google_calendar_editable_list", { id, calendarId: target }); setEvents(result); setLoaded(true); }
  async function loadCalendars(authorize = false) {
    clear(); setCalendars([]); setCalendarId(""); setEvents([]); setLoaded(false);
    if (authorize) await invoke("google_calendar_write_authorize", { id });
    const ready = await invoke<boolean>("google_calendar_write_configured", { id }); setNeedsAuth(!ready);
    if (!ready) { setMessage("Authorize event management to continue."); return; }
    const list = await invoke<Writable[]>("google_calendar_writable_list", { id }); setCalendars(list);
    if (!list.length) setMessage("No writable calendars found.");
  }
  function selectCalendar(value: string) { clear(); setCalendarId(value); setEvents([]); setLoaded(false); if (value) void run(() => listEvents(value)); }
  function edit(event: Event) { void run(async () => { const e = await invoke<Event>("google_calendar_event_get", { id, calendarId, eventId: event.id }); const allDay = !!e.start.date; const moment = (m: Moment) => allDay ? m.date ?? "" : local(new Date(m.dateTime ?? "")); setEditing(e); setConfirm(false); setDraft({ summary: e.summary, description: e.description, location: e.location, start: moment(e.start), end: moment(e.end), allDay }); }); }
  function change(patch: Partial<Draft>) { setDraft(d => d ? { ...d, ...patch } : d); }
  async function save() {
    if (!draft || !calendarId) return;
    const payload = { ...draft, summary: draft.summary.trim(), start: draft.allDay ? draft.start : new Date(draft.start).toISOString(), end: draft.allDay ? draft.end : new Date(draft.end).toISOString() };
    if (!payload.summary || !(payload.start < payload.end)) throw new Error("Enter a title and an end after the start.");
    if (editing) await invoke("google_calendar_event_update", { id, calendarId, eventId: editing.id, etag: editing.etag, draft: payload });
    else await invoke("google_calendar_event_create", { id, calendarId, draft: payload });
    clear(); setMessage("Event saved."); try { await listEvents(calendarId); } catch { setMessage("Event saved. Reload the event list to see it."); } void refreshCalendar(true);
  }
  async function remove() { if (!editing || !confirm) return; await invoke("google_calendar_event_delete", { id, calendarId, eventId: editing.id, etag: editing.etag, confirmed: true }); clear(); setMessage("Event deleted."); try { await listEvents(calendarId); } catch { setMessage("Event deleted. Reload the event list."); } void refreshCalendar(true); }
  return <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto text-footnote">
    <div className="flex flex-wrap items-center gap-2"><strong>Google event management</strong><Button disabled={busy} onClick={onClose}>Back to agenda</Button></div>
    <div className="flex flex-wrap items-center gap-2"><label htmlFor="event-account">Account</label><select id="event-account" className={input} disabled={busy} value={id} onChange={e => { setId(e.target.value); clear(); setCalendars([]); setCalendarId(""); setEvents([]); setLoaded(false); setNeedsAuth(false); setMessage(""); }}>{accounts.map(a => <option key={a.id} value={a.id}>{a.email || a.name}</option>)}</select><Button disabled={busy || !validAccount} onClick={() => void run(() => loadCalendars())}>Load calendars</Button><Button disabled={busy || !validAccount} onClick={() => void run(() => loadCalendars(true))}>{needsAuth ? "Authorize Calendar editing" : "Authorize / renew editing"}</Button></div>
    {calendars.length > 0 && <div className="flex flex-wrap items-center gap-2"><label htmlFor="event-calendar">Calendar</label><select id="event-calendar" className={input} value={calendarId} disabled={busy} onChange={e => selectCalendar(e.target.value)}><option value="">Select calendar</option>{calendars.map(c => <option key={c.id} value={c.id}>{c.name || c.id}</option>)}</select><Button disabled={busy || !calendarId} onClick={() => { clear(); setDraft(blank()); }}>New event</Button><Button disabled={busy || !calendarId} onClick={() => { clear(); void run(() => listEvents(calendarId)); }}>Reload</Button></div>}
    {busy && <span role="status">Working…</span>}{message && <span role="status" className="break-words">{message}</span>}
    {draft ? <div className="grid gap-2"><strong>{editing ? "Edit event" : "Create event"}</strong><label>Title<input className={`${input} w-full`} value={draft.summary} disabled={busy} onChange={e => change({ summary: e.target.value })} maxLength={1000}/></label><label>Location<input className={`${input} w-full`} value={draft.location} disabled={busy} onChange={e => change({ location: e.target.value })}/></label><label>Description<textarea className={`${input} w-full`} rows={2} value={draft.description} disabled={busy} onChange={e => change({ description: e.target.value })}/></label><label><input type="checkbox" checked={draft.allDay} disabled={busy} onChange={e => { const allDay = e.target.checked; change({ allDay, start: allDay ? draft.start.slice(0,10) : draft.start.slice(0,10)+"T09:00", end: allDay ? draft.end.slice(0,10) : draft.end.slice(0,10)+"T10:00" }); }}/> All-day</label><div className="flex flex-wrap gap-2"><label>Start <input className={input} type={draft.allDay ? "date" : "datetime-local"} value={draft.start} disabled={busy} onChange={e => change({ start: e.target.value })}/></label><label>{draft.allDay ? "End (exclusive)" : "End (local time)"} <input className={input} type={draft.allDay ? "date" : "datetime-local"} value={draft.end} disabled={busy} onChange={e => change({ end: e.target.value })}/></label></div><div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={() => void run(save)}>Save event</Button><Button disabled={busy} onClick={clear}>Cancel</Button>{editing && <Button disabled={busy} onClick={() => setConfirm(true)}>Delete event</Button>}{confirm && <><span>Delete this event? Google may notify guests.</span><Button disabled={busy} onClick={() => void run(remove)}>Confirm deletion</Button><Button disabled={busy} onClick={() => setConfirm(false)}>Keep event</Button></>}</div></div> : <div className="grid gap-1">{loaded && !events.length && <span>No editable single events in this date window.</span>}{events.map(e => <div key={e.id} className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate">{e.start.date || (e.start.dateTime ? new Date(e.start.dateTime).toLocaleString() : "")} · {e.summary || "Untitled"}</span><Button disabled={busy} onClick={() => edit(e)}>Edit</Button></div>)}</div>}
    <span className="text-label-3">Recurring and special events are read-only here. Changes may notify invited guests.</span>
  </div>;
}
