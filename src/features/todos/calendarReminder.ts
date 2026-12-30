// A local reminder copied from a synchronized Google event. Never writes to Google.
export interface CalendarOrigin { source: string; calendarId: string; eventId: string; start: number }
export interface CalendarReminderEvent { id: string; calendar: string; title: string; start: number; allDay: boolean }
export interface CalendarReminderData {
  calendars: { id: string; source: string; name: string }[];
  events: CalendarReminderEvent[];
  sources: { id: string; error: string | null; fetchedAt: number | null }[];
}
export function normalizeCalendarOrigin(raw: unknown): CalendarOrigin | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Partial<CalendarOrigin>;
  const validId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 1024;
  if (!validId(r.source) || !r.source.startsWith("google:") || !validId(r.calendarId) || !validId(r.eventId) || typeof r.start !== "number" || !Number.isFinite(new Date(r.start).getTime())) return undefined;
  return {source:r.source,calendarId:r.calendarId,eventId:r.eventId,start:r.start};
}
export function originKey(o: CalendarOrigin): string { return JSON.stringify([o.source,o.calendarId,o.eventId,o.start]); }
export function upcomingGoogleEvents(data: CalendarReminderData | null, now: number) {
  if (!data) return [];
  const healthy = new Set(data.sources.filter(s=>!s.error && s.fetchedAt!==null).map(s=>s.id));
  const calendars = new Map(data.calendars.filter(c=>c.source.startsWith("google:") && healthy.has(c.source)).map(c=>[c.id,c]));
  const rows = data.events.flatMap(e=>{
    const c=calendars.get(e.calendar);
    if (!c || e.allDay || !Number.isFinite(new Date(e.start).getTime()) || e.start<=now) return [];
    const origin=normalizeCalendarOrigin({source:c.source,calendarId:c.id,eventId:e.id,start:e.start});
    return origin ? [{key:originKey(origin),origin,title:e.title.trim()||"Untitled calendar event",calendarName:c.name}] : [];
  }).sort((a,b)=>a.origin.start-b.origin.start);
  return [...new Map(rows.map(row=>[row.key,row])).values()];
}
export function calendarReminderDue(start: number, minutes: number, now: number): number | null {
  if (!Number.isInteger(minutes) || minutes<0 || minutes>40320) return null;
  const due=start-minutes*60000;
  return Number.isFinite(new Date(due).getTime()) && due>now ? due : null;
}
export function hasCalendarReminder(tasks: {done:boolean;reminder?:{calendarOrigin?:CalendarOrigin}}[], origin: CalendarOrigin): boolean {
  return tasks.some(t=>!t.done && t.reminder?.calendarOrigin && originKey(t.reminder.calendarOrigin)===originKey(origin));
}
