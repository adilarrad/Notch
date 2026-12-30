
type BusyRange = [number, number];
export type Availability = { busy: BusyRange[]; incomplete: boolean };
export const overlaps = (a: number, b: number, ranges: BusyRange[]) => ranges.some(([x,y]) => a < y && b > x);
// Work-hour preferences use the device's local timezone, including DST.
export function alternatives(start: number, duration: number, horizon: number, ranges: BusyRange[], workStart: number, workEnd: number): number[] {
  const result: number[] = [];
  if (!(duration > 0) || !(workStart < workEnd)) return result;
  const step = 30 * 60_000;
  for (let t = Math.ceil(start / step) * step; t + duration <= horizon && result.length < 5; t += step) {
    const a = new Date(t), b = new Date(t + duration);
    if (a.getDay() === 0 || a.getDay() === 6 || a.toDateString() !== b.toDateString()) continue;
    if (a.getHours()*60+a.getMinutes() < workStart*60 || b.getHours()*60+b.getMinutes() > workEnd*60 || overlaps(t,t+duration,ranges)) continue;
    result.push(t); t += Math.max(0, Math.ceil(duration / step)*step-step);
  }
  return result;
}
