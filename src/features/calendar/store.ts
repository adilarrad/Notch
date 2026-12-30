import { askNotch } from "../../lib/tauriTransport";
import { isNotchWindow } from "../../lib/windowKind";
import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { isNative } from "../../platform/native";
import { accountDirectory } from "../accounts/store";
import { integrationEvents } from "../../lib/integrationEvents";
import { createStore } from "../../lib/store";
import { barParts } from "../../notch/row/visibility";
import { fetchCalendar, openMeetingLink, type CalendarData, type CalendarEvent } from "../../platform/services";
import { settings } from "../../settings/store";
import { dueEvent, nextChange, nextEvent } from "./model";

/** Legacy ICS/CalDAV retains its normal cache; Google is checked more often. */
const POLL_MS = 12 * 60_000;
const GOOGLE_ACTIVE_MS = 10_000;
const GOOGLE_BACKGROUND_MS = 60_000;
let activeViewers = 0;
let lastAttemptFinished = 0;
const RETRY_MS = 60_000;
const MAX_RETRIES = 3;

/** The agenda shared by the tool, the notice and the closed-row part. `error` is a code when the whole call failed. */
export const calendar = createStore<{ data: CalendarData | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: false });

/** The event announced in the closed notch, set by the scheduler; null while none is due or the notice or tool is off. */
export const calendarDue = createStore<CalendarEvent | null>(null);
/** The next event within the part's horizon (only while the part is on with the tool, or Crest's bar shows it). */
export const calendarNext = createStore<CalendarEvent | null>(null);

/** Closed notices survive a restart (stored ids are pruned to the agenda's events on each close). */
const dismissedIds = createStore<string[]>([], { persist: "calendar-dismissed" });
const dismissed = new Set(dismissedIds.get());
// A close in another window (a join in the bar's panel) arrives as a storage event, after the store's own listener (added with the
// store above) has read the new list. Its ids are added to this window's set, so the notch takes that reminder down and neither
// window's next close drops the other's. Adding keeps this window's own ids too, since each window prunes what it saves to the
// events it knows.
window.addEventListener("storage", (e) => {
  if (e.key !== "notch:calendar-dismissed") return;
  for (const id of dismissedIds.get()) dismissed.add(id);
  schedule();
});
let inFlight: Promise<void> | null = null;
let queued = false, queuedForce = false;
let retryTimer: number | undefined;
let retryCount = 0;
type EditorMoment = { date?: string; dateTime?: string; timeZone?: string };
export type CachedEditorEvent = { id: string; etag: string; summary: string; description: string; location: string; start: EditorMoment; end: EditorMoment; recurringEventId?: string; recurrence?: string[]; locked?: boolean; reminders?: {useDefault: boolean; overrides?: {method: string; minutes: number}[]} };
type EditorEntry = { calendarHash: string; eventHash: string; calendarId: string; event: CachedEditorEvent };
type GoogleData = CalendarData & { editor?: { primaryCalendar: string | null; entries: EditorEntry[] } | null };
const googleCache = new Map<string, GoogleData>();
const EDITOR_MAX_AGE = 120_000;
function editorSnapshot(id: string) {
  if (!googleCalendarAccounts().some(a => a.id === id)) return undefined;
  const data = googleCache.get(id);
  return data && Date.now() - data.fetchedAt <= EDITOR_MAX_AGE ? data.editor : undefined;
}
export function cachedPrimaryCalendar(id: string) { return editorSnapshot(id)?.primaryCalendar ?? ""; }
export function cachedEditableEvent(id: string, calendarHash: string, eventHash: string) {
  return editorSnapshot(id)?.entries.find(e => e.calendarHash === calendarHash && e.eventHash === eventHash);
}
export function invalidateCalendarEditor(id: string) {
  const data = googleCache.get(id);
  if (data) googleCache.set(id, { ...data, editor: null });
}
// Let an already running agenda refresh finish before a mutation; do not start periodic work during it.
let writes = 0;
let refreshAfterWrite = false, forceAfterWrite = false;
export async function withCalendarWrite<T>(work: () => Promise<T>): Promise<T> {
  if (writes) throw new Error("Another Calendar operation is in progress. Try again.");
  writes++;
  try { if (inFlight) await inFlight; return await work(); }
  finally {
    writes--;
    if (!writes && refreshAfterWrite) {
      const force = forceAfterWrite;
      refreshAfterWrite = false; forceAfterWrite = false;
      void refreshCalendar(force);
    }
  }
}
const transient = (error: string) => ["offline", "google-network", "google-busy", "failed", "google-calendar-rate-limit"].includes(error);
const errorCode = (e: unknown) => e instanceof Error ? e.message : String(e);

const toolOn = () => settings.get().tools.some((t) => t.id === "calendar" && t.enabled);

export const googleCalendarAccounts = () => accountDirectory.get().accounts.filter(a => a.provider === "google");
export function calendarSourcesPresent(): boolean { return settings.get().calendar.sources.length > 0 || googleCalendarAccounts().length > 0; }
async function fetchCombined(sources: Parameters<typeof fetchCalendar>[0], force: boolean): Promise<CalendarData> {
  const data = await fetchCalendar(sources, force);
  if (!isNative) return data;
  const calendars = [...data.calendars], events = [...data.events], statuses = [...data.sources];
  const accounts = googleCalendarAccounts();
  const ids = new Set(accounts.map(a => a.id));
  for (const id of googleCache.keys()) if (!ids.has(id)) googleCache.delete(id);
  for (const a of accounts) {
    const source = `google:${a.id}`;
    let error: string | null = null;
    try {
      const enabled = await invoke<boolean>("google_calendar_configured", { id: a.id });
      if (!enabled) { googleCache.delete(a.id); continue; }
      const extra = await invoke<GoogleData>("google_calendar_fetch", { id: a.id, name: a.email || a.name, color: a.color });
      error = extra.sources.find(s => s.error)?.error ?? null;
      if (!error && googleCalendarAccounts().some(current => current.id === a.id)) googleCache.set(a.id, extra);
    } catch (e) { error = errorCode(e); }
    if (!googleCalendarAccounts().some(current => current.id === a.id)) { googleCache.delete(a.id); continue; }
    if (error && !transient(error)) googleCache.delete(a.id);
    const cached = googleCache.get(a.id);
    if (cached) { calendars.push(...cached.calendars); events.push(...cached.events); }
    statuses.push({ id: source, error, fetchedAt: cached?.sources.find(s => s.id === source)?.fetchedAt ?? null });
  }
  events.sort((a,b) => a.start-b.start || a.end-b.end);
  return { calendars, events, sources: statuses, fetchedAt: Date.now() };
}

function clearRetry() { window.clearTimeout(retryTimer); retryTimer = undefined; }
function planRetry() {
  clearRetry();
  if (!calendarSourcesPresent() || retryCount >= MAX_RETRIES) return;
  const c = calendar.get();
  if (!((c.error && transient(c.error)) || c.data?.sources.some(s => s.error && transient(s.error)))) { retryCount = 0; return; }
  const delay = RETRY_MS * 2 ** retryCount++;
  retryTimer = window.setTimeout(() => { retryTimer = undefined; void refreshCalendar(); }, delay);
}

export function refreshCalendar(force = false): Promise<void> {
  if (!isNotchWindow) {
    askNotch({ kind: "refresh", what: "calendar", force });
    return Promise.resolve();
  }
  if (writes) {
    refreshAfterWrite = true; forceAfterWrite ||= force;
    return Promise.resolve();
  }
  clearRetry();
  if (force) retryCount = 0;
  queued = true; queuedForce ||= force;
  if (inFlight) return inFlight;
  // Defer work until inFlight is assigned, so synchronous store listeners cannot start a second request.
  inFlight = Promise.resolve().then(async () => {
    calendar.set(c => ({ ...c, loading: true }));
    while (queued) {
      queued = false;
      const forceNow = queuedForce; queuedForce = false;
      const sources = settings.get().calendar.sources.map(({ id, kind, url, user, name, color }) => ({ id, kind, url, user, name, color }));
      try {
        const data = await fetchCombined(sources, forceNow);
        if (!queued) calendar.set({ data, error: null, loading: true });
      } catch (e) {
        if (!queued) calendar.set(c => ({ ...c, error: errorCode(e), loading: true }));
      }
    }
  }).finally(() => {
    inFlight = null;
    lastAttemptFinished = Date.now();
    calendar.set(c => ({ ...c, loading: false }));
    planRetry();
  });
  return inFlight;
}

/** Hides the notice for this event. */
export function dismissCalendarNotice(id: string) {
  dismissed.add(id);
  const known = new Set((calendar.get().data?.events ?? []).map((e) => e.id));
  dismissedIds.set([...dismissed].filter((i) => i === id || known.has(i)));
  schedule();
}

/** Opens the event's meeting link (from meetingLink) and hides its notice once it opened: it has done its job. */
export function joinMeeting(id: string, link: string) {
  // On failure the notice stays, so the button can be pressed again.
  openMeetingLink(link).then(() => dismissCalendarNotice(id), () => {});
}

// One timeout to the next moment the notice or the part changes (at most a minute, for standby and clock changes).
let timeout: number | undefined;
function schedule() {
  // The notice and the closed part show only in the notch, so the bar's panel and the settings window keep no timer for them.
  if (!isNotchWindow) return;
  window.clearTimeout(timeout);
  const now = Date.now();
  const s = settings.get();
  const on = toolOn(), bar = barParts.get().includes("calendar");
  const events = on || bar ? (calendar.get().data?.events ?? []) : [];
  const { notice, noticeMin, horizonMin } = s.calendar;
  // The bar's widget reads the events with the tool off; the notice stays the tool's.
  const due = notice && on ? dueEvent(events, now, noticeMin, dismissed) : null;
  if (due?.id !== calendarDue.get()?.id) calendarDue.set(due);
  const next = (s.closed.parts.calendar && on) || bar ? nextEvent(events, now) : null;
  const shown = next && next.start - now <= horizonMin * 60_000 ? next : null;
  if (shown !== calendarNext.get()) calendarNext.set(shown);
  const at = nextChange(events, now, [noticeMin * 60_000, horizonMin * 60_000]);
  if (at !== null) timeout = window.setTimeout(schedule, Math.min(60_000, at - now) + 20);
}

let timer: ReturnType<typeof setInterval> | null = null;
let lastSources = "";
let timerPeriod = 0;
function pollPeriod() {
  return isNative && googleCalendarAccounts().length ? (activeViewers > 0 ? GOOGLE_ACTIVE_MS : GOOGLE_BACKGROUND_MS) : POLL_MS;
}
function pollIfDue() {
  // Never queue periodic work behind an in-flight fetch or bypass retry backoff.
  if (writes || inFlight || retryTimer !== undefined || !calendarSourcesPresent()) return;
  const state = calendar.get();
  const failed = (state.error && transient(state.error)) || state.data?.sources.some(s => s.error && transient(s.error));
  const delay = failed ? Math.max(pollPeriod(), RETRY_MS * 2 ** Math.min(retryCount, MAX_RETRIES)) : pollPeriod();
  if (Date.now() - lastAttemptFinished >= delay) void refreshCalendar();
}
function apply() {
  const s = settings.get();
  const key = JSON.stringify([s.calendar.sources, googleCalendarAccounts().map(a => [a.id,a.email,a.name,a.color])]);
  // The Day timeline draws the events too, on the bar and in the closed row.
  const wanted = (toolOn() || barParts.get().includes("calendar") || barParts.get().includes("timeline") || s.closed.parts.timeline) && calendarSourcesPresent();
  if (key !== lastSources) {
    // Added, edited or removed: fetch at once (an empty list also clears Rust's cache file).
    lastSources = key;
    retryCount = 0;
    const active = new Set(googleCalendarAccounts().map(a => a.id));
    for (const id of googleCache.keys()) if (!active.has(id)) googleCache.delete(id);
    if (wanted || !calendarSourcesPresent()) void refreshCalendar();
  }
  if (!wanted) {
    if (timer) clearInterval(timer);
    timer = null;
    timerPeriod = 0;
    clearRetry();
  } else {
    const period = pollPeriod();
    if (!timer || timerPeriod !== period) {
      if (timer) clearInterval(timer);
      timerPeriod = period;
      // Check at short intervals, but measure the actual delay from completion.
      timer = setInterval(pollIfDue, Math.min(period, 5_000));
      pollIfDue();
    }
  }
  schedule();
}

export function startCalendar() {
  apply();
  settings.subscribe(apply);
  barParts.subscribe(apply);
  accountDirectory.subscribe(apply);
  integrationEvents.subscribe("calendar.changed", () => { if (calendarSourcesPresent()) void refreshCalendar(true); });
  window.addEventListener("storage", e => { if (e.key === "notch:google-calendar-revision" && calendarSourcesPresent()) void refreshCalendar(true); });
  window.addEventListener("online", () => { if (calendarSourcesPresent()) void refreshCalendar(true); });
  calendar.subscribe(schedule);
}

/** Active Calendar views get a faster poll, without forcing legacy source refreshes. */
export function useCalendarViewer() {
  useEffect(() => {
    if (!isNotchWindow) {
      if (calendarSourcesPresent()) void refreshCalendar();
      return;
    }
    activeViewers++;
    apply();
    if (!inFlight && calendarSourcesPresent() && Date.now() - lastAttemptFinished >= (googleCalendarAccounts().length ? GOOGLE_ACTIVE_MS : 5 * 60_000)) {
      void refreshCalendar();
    }
    return () => {
      activeViewers = Math.max(0, activeViewers - 1);
      apply();
    };
  }, []);
}
