import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button, Select } from "../../ui/controls";
import type { Account } from "../accounts/model";
import { refreshCalendar } from "./store";

import { alternatives, overlaps, type Availability } from "./availability";

type Moment = { date?: string; dateTime?: string; timeZone?: string };
type Event = { id: string; etag: string; summary: string; description: string; location: string; start: Moment; end: Moment; recurringEventId?: string; recurrence?: string[]; locked?: boolean; reminders?: {useDefault: boolean; overrides?: {method: string; minutes: number}[]} };
type Writable = { id: string; name: string };
type Reminder = { method: "popup" | "email"; minutes: number };
type Draft = { summary: string; description: string; location: string; start: string; end: string; allDay: boolean; frequency?: string; interval?: number; limit?: string; count?: number; until?: string; reminderMode?: string; reminders?: Reminder[] };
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
  const [workStart, setWorkStart] = useState(9);
  const [workEnd, setWorkEnd] = useState(17);
  const [report, setReport] = useState<{ key: string; at: number; rows: { label: string; conflict: boolean; incomplete: boolean }[]; slots: number[]; duration: number; warning: string } | null>(null);
  const [acceptRisk, setAcceptRisk] = useState(false);
  function resetReport() { setReport(null); setAcceptRisk(false); }
  function availabilityKey(d: Draft) { return JSON.stringify([id,calendarId,editing?.id,d.start,d.end,d.allDay,d.frequency,accounts.map(a=>a.id),workStart,workEnd]); }
  async function checkAvailability() {
    if (!draft) return null;
    resetReport();
    const key = availabilityKey(draft);
    const a = new Date(draft.start).getTime(), b = new Date(draft.end).getTime();
    const duration = b-a;
    if (draft.allDay || series || !Number.isFinite(a) || !Number.isFinite(b) || duration<=0 || duration>86400000) {
      const r = {key,at:Date.now(),rows:[],slots:[],duration,warning:"Availability is not checked for all-day events, entire series edits, or events longer than 24 hours."}; setReport(r); return r;
    }
    const horizon = a+7*86400000;
    const rows: {label:string;conflict:boolean;incomplete:boolean}[]=[];
    const ranges: [number,number][]=[];
    for (const account of accounts) {
      try {
        const result = await invoke<Availability>("google_calendar_availability", {id:account.id,start:new Date(a).toISOString(),end:new Date(horizon).toISOString(),excludeCalendar:account.id===id?calendarId:null,excludeEvent:account.id===id?editing?.id??null:null});
        ranges.push(...result.busy); rows.push({label:account.email||account.name,conflict:overlaps(a,b,result.busy),incomplete:result.incomplete});
      } catch { rows.push({label:account.email||account.name,conflict:false,incomplete:true}); }
    }
    const incomplete=rows.length===0||rows.some(r=>r.incomplete);
    const conflict=rows.some(r=>r.conflict);
    const warning=[conflict?"Potential scheduling conflict.":"",incomplete?"Some calendars could not be checked.":"",draft.frequency?"Only the first occurrence is checked.":""].filter(Boolean).join(" ");
    const r={key,at:Date.now(),rows,slots:incomplete?[]:alternatives(b,duration,horizon,ranges,workStart,workEnd),duration,warning}; setReport(r); return r;
  }
  const series = !!editing?.recurrence?.length;
  const validAccount = accounts.some(a => a.id === id);
  async function run(work: () => Promise<void>) { if (busy || !validAccount) return; setBusy(true); setMessage(""); try { await work(); } catch (e) { setMessage(errorText(e)); } finally { setBusy(false); } }
  function clear() { resetReport(); setDraft(null); setEditing(null); setConfirm(false); }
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
  function edit(event: Event, entireSeries = false) { void run(async () => { const e = await invoke<Event>("google_calendar_event_get", { id, calendarId, eventId: entireSeries ? event.recurringEventId : event.id }); const allDay = !!e.start.date; const moment = (m: Moment) => allDay ? m.date ?? "" : local(new Date(m.dateTime ?? "")); if (e.locked) throw new Error("This event is locked."); setEditing(e); setConfirm(false); setDraft({ summary: e.summary, description: e.description, location: e.location, start: moment(e.start), end: moment(e.end), allDay }); }); }
  function change(patch: Partial<Draft>) { resetReport(); setDraft(d => d ? { ...d, ...patch } : d); }
  async function save() {
    if (!draft || !calendarId) return;
    const payload = { summary: draft.summary.trim(), description: draft.description, location: draft.location, allDay: draft.allDay, recurrence: !editing && draft.frequency ? { frequency: draft.frequency, interval: draft.interval ?? 1, count: draft.limit === "count" ? draft.count ?? 10 : null, until: draft.limit === "until" ? draft.until || "" : null, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } : null, reminders: draft.reminderMode && draft.reminderMode !== "keep" ? { useDefault: draft.reminderMode === "default", overrides: draft.reminderMode === "custom" ? draft.reminders ?? [] : [] } : null, start: draft.allDay ? draft.start : new Date(draft.start).toISOString(), end: draft.allDay ? draft.end : new Date(draft.end).toISOString() };
    if (draft.frequency && draft.limit === "until" && !draft.until) throw new Error("Choose a recurrence end date.");
    if (!payload.summary || !(payload.start < payload.end)) throw new Error("Enter a title and an end after the start.");
    const key = availabilityKey(draft);
    let checked = report;
    if (!checked || checked.key!==key || Date.now()-checked.at>60_000) { checked=await checkAvailability(); if (!checked || checked.warning) {setMessage("Review availability before saving."); return;} }
    if (checked.warning && !acceptRisk) {setMessage("Confirm the availability warning before saving."); return;}
    if (editing) await invoke("google_calendar_event_update", { id, calendarId, eventId: editing.id, etag: editing.etag, draft: payload });
    else await invoke("google_calendar_event_create", { id, calendarId, draft: payload });
    clear(); setMessage("Event saved."); try { await listEvents(calendarId); } catch { setMessage("Event saved. Reload the event list to see it."); } void refreshCalendar(true);
  }
  async function remove() { if (!editing || !confirm) return; await invoke("google_calendar_event_delete", { id, calendarId, eventId: editing.id, etag: editing.etag, confirmed: true }); clear(); setMessage("Event deleted."); try { await listEvents(calendarId); } catch { setMessage("Event deleted. Reload the event list."); } void refreshCalendar(true); }
  return <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto text-footnote">
    <div className="flex flex-wrap items-center gap-2"><strong>Google event management</strong><Button disabled={busy} onClick={onClose}>Back to agenda</Button></div>
    <div className="flex flex-wrap items-center gap-2"><span>Account</span><span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: accounts.find(a => a.id === id)?.color }} /><Select width="w-56 max-w-full min-w-0" disabled={busy} value={id} onChange={value => { setId(value); clear(); setCalendars([]); setCalendarId(""); setEvents([]); setLoaded(false); setNeedsAuth(false); setMessage(""); }} options={accounts.map(a => ({ value: a.id, label: a.email || a.name }))} /><Button disabled={busy || !validAccount} onClick={() => void run(() => loadCalendars())}>Load calendars</Button><Button disabled={busy || !validAccount} onClick={() => void run(() => loadCalendars(true))}>{needsAuth ? "Authorize Calendar editing" : "Authorize / renew editing"}</Button></div>
    {calendars.length > 0 && <div className="flex flex-wrap items-center gap-2"><span>Calendar</span><Select width="w-56 max-w-full min-w-0" value={calendarId} disabled={busy} onChange={selectCalendar} options={[{ value: "", label: "Select calendar" }, ...calendars.map(c => ({ value: c.id, label: c.name || c.id }))]} /><Button disabled={busy || !calendarId} onClick={() => { clear(); setDraft(blank()); }}>New event</Button><Button disabled={busy || !calendarId} onClick={() => { clear(); void run(() => listEvents(calendarId)); }}>Reload</Button></div>}
    {busy && <span role="status">Working…</span>}{message && <span role="status" className="break-words">{message}</span>}
    {draft ? <div className="grid gap-2"><strong>{series ? "Edit entire series" : editing?.recurringEventId ? "Edit this occurrence" : editing ? "Edit event" : "Create event"}</strong><label>Title<input className={`${input} w-full`} value={draft.summary} disabled={busy} onChange={e => change({ summary: e.target.value })} maxLength={1000}/></label><label>Location<input className={`${input} w-full`} value={draft.location} disabled={busy} onChange={e => change({ location: e.target.value })}/></label><label>Description<textarea className={`${input} w-full`} rows={2} value={draft.description} disabled={busy} onChange={e => change({ description: e.target.value })}/></label><label><input type="checkbox" checked={draft.allDay} disabled={busy || series} onChange={e => { const allDay = e.target.checked; change({ allDay, start: allDay ? draft.start.slice(0,10) : draft.start.slice(0,10)+"T09:00", end: allDay ? draft.end.slice(0,10) : draft.end.slice(0,10)+"T10:00" }); }}/> All-day</label><div className="flex flex-wrap gap-2"><label>Start <input className={input} type={draft.allDay ? "date" : "datetime-local"} value={draft.start} disabled={busy || series} onChange={e => change({ start: e.target.value })}/></label><label>{draft.allDay ? "End (exclusive)" : "End (local time)"} <input className={input} type={draft.allDay ? "date" : "datetime-local"} value={draft.end} disabled={busy || series} onChange={e => change({ end: e.target.value })}/></label></div>
    {series && <span>Series dates and recurrence pattern are preserved. Edit title, location, description or reminders here.</span>}
    {!editing && <div className="grid gap-1"><label>Repeat <select className={input} disabled={busy} value={draft.frequency ?? ""} onChange={e => change({frequency:e.target.value})}><option value="">Never</option>{["DAILY","WEEKLY","MONTHLY","YEARLY"].map(f => <option key={f} value={f}>{f.toLowerCase()}</option>)}</select></label>{draft.frequency && <><label>Repeat every <input className={input} type="number" min={1} max={99} value={draft.interval ?? 1} disabled={busy} onChange={e => change({interval:Number(e.target.value)})}/></label><label>Ends <select className={input} disabled={busy} value={draft.limit ?? "never"} onChange={e => change({limit:e.target.value})}><option value="never">Never</option><option value="count">After occurrences</option><option value="until">On date</option></select></label>{draft.limit === "count" && <label>Occurrences <input className={input} type="number" min={1} max={999} value={draft.count ?? 10} disabled={busy} onChange={e => change({count:Number(e.target.value)})}/></label>}{draft.limit === "until" && <label>Last date <input className={input} type="date" value={draft.until ?? ""} disabled={busy} onChange={e => change({until:e.target.value})}/></label>}</>}</div>}
    <label>Reminders <select className={input} disabled={busy} value={draft.reminderMode ?? "keep"} onChange={e => change({reminderMode:e.target.value})}><option value="keep">{editing ? "Keep existing" : "Calendar default"}</option><option value="default">Use calendar default</option><option value="none">No reminders</option><option value="custom">Custom reminders</option></select></label>
    {editing?.reminders && (draft.reminderMode ?? "keep") === "keep" && <span>{editing.reminders.useDefault ? "Calendar default reminders" : (editing.reminders.overrides ?? []).map(r => `${r.method}: ${r.minutes} min`).join(", ") || "No reminders"}</span>}
    {draft.reminderMode === "custom" && <div className="grid gap-1">{(draft.reminders ?? []).map((r,i) => <div key={i} className="flex flex-wrap gap-2"><select aria-label={`Reminder ${i+1} type`} className={input} value={r.method} disabled={busy} onChange={e => change({reminders:(draft.reminders ?? []).map((x,j) => i===j?{...x,method:e.target.value as Reminder["method"]}:x)})}><option value="popup">Notification</option><option value="email">Email</option></select><input aria-label={`Reminder ${i+1} minutes before`} className={input} type="number" min={0} max={40320} value={r.minutes} disabled={busy} onChange={e => change({reminders:(draft.reminders ?? []).map((x,j) => i===j?{...x,minutes:Number(e.target.value)}:x)})}/> min before <Button disabled={busy} onClick={() => change({reminders:(draft.reminders ?? []).filter((_,j)=>j!==i)})}>Remove</Button></div>)}<Button disabled={busy || (draft.reminders?.length ?? 0)>=5} onClick={() => change({reminders:[...(draft.reminders ?? []),{method:"popup",minutes:10}]})}>Add reminder</Button></div>}
    <div className="grid gap-1 rounded bg-fill-2 p-2"><strong>Availability · all connected Google accounts</strong><span>Working hours for suggested times (weekdays, local time).</span><div className="flex flex-wrap gap-2"><label>From <input className={input} type="number" min={0} max={23} value={workStart} disabled={busy} onChange={e=>{resetReport();setWorkStart(Math.max(0,Math.min(23,Number(e.target.value))));}}/></label><label>To <input className={input} type="number" min={1} max={24} value={workEnd} disabled={busy} onChange={e=>{resetReport();setWorkEnd(Math.max(1,Math.min(24,Number(e.target.value))));}}/></label><Button disabled={busy} onClick={()=>void run(async()=>{await checkAvailability();})}>Check availability</Button></div>
    {report && <><span role="status">{report.warning || "No conflicts found in checked calendars."}</span>{report.rows.map((r,i)=><span key={i}>{r.label}: {r.conflict?"Overlap detected":r.incomplete?"Availability unknown":"No overlap found"}{r.conflict&&r.incomplete?" (partial check)":""}</span>)}{report.slots.length>0 && <><strong>Alternative times</strong>{report.slots.map(t=><Button key={t} disabled={busy} onClick={()=>change({start:local(new Date(t)),end:local(new Date(t+report.duration))})}>{new Date(t).toLocaleString()}</Button>)}</>}{report.warning && <label><input type="checkbox" checked={acceptRisk} disabled={busy} onChange={e=>setAcceptRisk(e.target.checked)}/> Save despite conflicts or incomplete availability</label>}</>}
    </div>
    <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={() => void run(save)}>Save event</Button><Button disabled={busy} onClick={clear}>Cancel</Button>{editing && <Button disabled={busy} onClick={() => setConfirm(true)}>Delete event</Button>}{confirm && <><span>{series ? "Delete the entire recurring series? All occurrences may be removed." : editing?.recurringEventId ? "Delete only this occurrence?" : "Delete this event?"} Google may notify guests.</span><Button disabled={busy} onClick={() => void run(remove)}>Confirm deletion</Button><Button disabled={busy} onClick={() => setConfirm(false)}>Keep event</Button></>}</div></div> : <div className="grid gap-1">{loaded && !events.length && <span>No editable events in this date window.</span>}{events.map(e => <div key={e.id} className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate">{e.start.date || (e.start.dateTime ? new Date(e.start.dateTime).toLocaleString() : "")} · {e.summary || "Untitled"}</span><Button disabled={busy} onClick={() => edit(e)}>{e.recurringEventId ? "Edit occurrence" : "Edit"}</Button>{e.recurringEventId && <Button disabled={busy} onClick={() => edit(e,true)}>Edit series</Button>}</div>)}</div>}
    <span className="text-label-3">Special and locked events remain read-only. Series timing changes are deferred. Changes may notify invited guests.</span>
  </div>;
}
