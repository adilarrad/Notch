/** Local time display independent of OS AM/PM settings. */
export function formatDateTime24(at: number): string {
  if (!Number.isFinite(new Date(at).getTime())) return "—";
  return new Date(at).toLocaleString(undefined, {year:"numeric", month:"short", day:"numeric", hour:"2-digit", minute:"2-digit", hourCycle:"h23"});
}
export function minuteDateTime(at: number | null): string {
  if (at === null || !Number.isFinite(new Date(at).getTime())) return "";
  const d = new Date(at), p = (n: number) => String(n).padStart(2,"0");
  return `${String(d.getFullYear()).padStart(4,"0")}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export function parseDateTime24(value: string, previous: number | null = null): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return NaN;
  if (previous !== null && value === minuteDateTime(previous)) return previous;
  const [y,month,day,h,min] = m.slice(1).map(Number);
  if (h>23 || min>59 || month<1 || month>12 || day<1 || day>31) return NaN;
  const d = new Date(0); d.setFullYear(y,month-1,day); d.setHours(h,min,0,0);
  return d.getFullYear()===y && d.getMonth()===month-1 && d.getDate()===day && d.getHours()===h && d.getMinutes()===min ? d.getTime() : NaN;
}
