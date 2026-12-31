// Calendar-based repetition, anchored to the original local date to avoid month-end drift.
export const RECURRENCE_UNITS = ["secondly", "minutely", "hourly", "daily", "weekly", "monthly", "yearly"] as const;
export type RecurrenceUnit = typeof RECURRENCE_UNITS[number];
export interface Recurrence { unit: RecurrenceUnit; interval: number; anchor: number; until?: number; count?: number }
const validDate = (v: unknown): v is number => typeof v === "number" && Number.isFinite(new Date(v).getTime());
export function normalizeRecurrence(raw: unknown): Recurrence | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Partial<Recurrence>;
  if (!RECURRENCE_UNITS.includes(r.unit as RecurrenceUnit) || !Number.isInteger(r.interval) || r.interval! < 1 || r.interval! > 365 || !validDate(r.anchor)) return undefined;
  if (r.until !== undefined && (!validDate(r.until) || r.until < r.anchor)) return undefined;
  if (r.count !== undefined && (!Number.isSafeInteger(r.count) || r.count < 1)) return undefined;
  return { unit: r.unit!, interval: r.interval!, anchor: r.anchor, ...(r.until !== undefined ? {until:r.until} : {}), ...(r.count !== undefined ? {count:r.count} : {}) };
}
/** First occurrence strictly after both the current due time and now. No catch-up storms. */
export function nextReminderOccurrence(raw: Recurrence, due: number, now: number): number | null {
  const r = normalizeRecurrence(raw);
  if (!r || !validDate(due) || !validDate(now)) return null;
  const allowed = (at:number, index:number) => validDate(at) && (r.until===undefined || at<=r.until) && (r.count===undefined || index<r.count);
  if (r.unit === "secondly" || r.unit === "minutely" || r.unit === "hourly") {
    const stride = r.interval * (r.unit === "secondly" ? 1_000 : r.unit === "hourly" ? 3_600_000 : 60_000);
    const after = Math.max(due, now);
    const step = Math.max(0, Math.floor((after - r.anchor) / stride) + 1);
    const result = r.anchor + step * stride;
    return allowed(result,step) && result > after ? result : null;
  }
  const a = new Date(r.anchor), after = Math.max(due, now), b = new Date(after);
  const dayNumber = (d: Date) => { const x = new Date(0); x.setUTCFullYear(d.getFullYear(), d.getMonth(), d.getDate()); x.setUTCHours(0,0,0,0); return x.getTime()/86400000; };
  const months = r.unit === "monthly" || r.unit === "yearly";
  const stride = r.interval * (r.unit === "weekly" ? 7 : r.unit === "yearly" ? 12 : 1);
  const distance = months ? (b.getFullYear()-a.getFullYear())*12+b.getMonth()-a.getMonth() : dayNumber(b)-dayNumber(a);
  let k = Math.max(0, Math.floor(distance/stride));
  const at = (step: number) => {
    const d = new Date(a);
    if (months) { d.setDate(1); d.setMonth(a.getMonth()+step*stride); const last = new Date(d); last.setMonth(last.getMonth()+1,0); d.setDate(Math.min(a.getDate(),last.getDate())); }
    else d.setDate(a.getDate()+step*stride);
    return d.getTime();
  };
  let result = at(k);
  if (result <= after) result = at(++k);
  return allowed(result,k) && result > after ? result : null;
}
