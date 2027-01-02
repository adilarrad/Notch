// Notification cadence is independent of the task deadline and task recurrence.
// Times of day are local wall-clock minutes (0..1439); durations are minutes.
export type NotificationCadence =
  | { kind: "none" }
  | { kind: "single"; at: number }
  | { kind: "daily-fixed"; times: number[] }
  | { kind: "interval"; minutes: number }
  | { kind: "daily-random"; count: number; minGap: number }
  | { kind: "before-deadline"; leadMinutes: number; intervalMinutes: number };
export interface NotificationSchedule {
  version: 1;
  startAt: number;
  endAt?: number;
  cadence: NotificationCadence;
  window?: { from: number; to: number };
  recoverMissed: boolean;
  minGapMinutes?: number;
  /** Optional follow-up after acknowledgment, while the task remains unfinished. */
  repeatUntilDoneMinutes?: number;
  /** Habit mode: Done resolves the alert rather than the whole task. */
  completion?: "notification";
  /** Deadline at which an independent single alarm was configured for a recurring task. */
  referenceDue?: number;
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const integer = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const date = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && Number.isFinite(new Date(v).getTime());
export function normalizeNotificationSchedule(raw: unknown): NotificationSchedule | undefined {
  if (!object(raw) || raw.version !== 1 || !date(raw.startAt) || !object(raw.cadence)) return;
  const startAt = raw.startAt;
  const endAt = raw.endAt;
  if (endAt !== undefined && (!date(endAt) || endAt < startAt)) return;
  let window: NotificationSchedule["window"];
  if (raw.window !== undefined) {
    if (!object(raw.window) || !integer(raw.window.from,0,1439) || !integer(raw.window.to,0,1439) || raw.window.from > raw.window.to) return;
    window = {from:raw.window.from,to:raw.window.to};
  }
  const minGapMinutes = raw.minGapMinutes;
  if (minGapMinutes !== undefined && !integer(minGapMinutes,0,1440)) return;
  const repeatUntilDoneMinutes = raw.repeatUntilDoneMinutes;
  if (repeatUntilDoneMinutes !== undefined && !integer(repeatUntilDoneMinutes,1,525600)) return;
  const c = raw.cadence;
  let cadence: NotificationCadence;
  switch(c.kind) {
    case "none": return {version:1,startAt:0,cadence:{kind:"none"},recoverMissed:false};
    case "single":
      if (!date(c.at) || c.at < startAt || (endAt !== undefined && c.at > endAt)) return;
      cadence = {kind:c.kind,at:c.at}; break;
    case "daily-fixed": {
      if (!Array.isArray(c.times) || !c.times.length || c.times.length>1440 || !c.times.every(v=>integer(v,0,1439))) return;
      const times = [...new Set<number>(c.times)].sort((a,b)=>a-b);
      if (window && times.some(v=>v<window.from||v>window.to)) return;
      const gap = minGapMinutes ?? 0;
      if (times.some((v,i)=>i>0&&v-times[i-1]<gap) || 1440+times[0]-times[times.length-1]<gap) return;
      cadence = {kind:c.kind,times}; break;
    }
    case "interval":
      if (!integer(c.minutes,1,525600) || c.minutes < (minGapMinutes??0)) return;
      cadence = {kind:c.kind,minutes:c.minutes}; break;
    case "daily-random": {
      if (!integer(c.count,1,1440) || !integer(c.minGap,1,1440)) return;
      const gap = Math.max(c.minGap,minGapMinutes??0);
      if ((c.count-1)*gap > (window?.to??1439)-(window?.from??0) || c.count*gap>1440) return;
      cadence = {kind:c.kind,count:c.count,minGap:c.minGap}; break;
    }
    case "before-deadline":
      if (!integer(c.leadMinutes,1,525600) || !integer(c.intervalMinutes,1,525600) || c.intervalMinutes<(minGapMinutes??0)) return;
      cadence = {kind:c.kind,leadMinutes:c.leadMinutes,intervalMinutes:c.intervalMinutes}; break;
    default: return;
  }
  const effectiveGap = Math.max(minGapMinutes??0,cadence.kind==="daily-random"?cadence.minGap:0);
  if (repeatUntilDoneMinutes !== undefined && repeatUntilDoneMinutes < effectiveGap) return;
  return {version:1,startAt,...(endAt!==undefined?{endAt}:{}),cadence,...(window?{window}:{}),recoverMissed:raw.recoverMissed!==false,...(minGapMinutes!==undefined?{minGapMinutes}:{}),...(repeatUntilDoneMinutes!==undefined?{repeatUntilDoneMinutes}:{}),...(raw.completion==="notification"?{completion:"notification" as const}:{}),...(date(raw.referenceDue)?{referenceDue:raw.referenceDue}:{})};
}
// Occurrence IDs remain unchanged after snooze, so a notification cannot become a duplicate.
export interface NotificationOccurrence {
  id: string;
  taskId: string;
  scheduledAt: number;
  alertAt: number;
  status: "pending" | "acknowledged" | "completed";
}
export function makeNotificationOccurrence(taskId: string, scheduleId: string, at: number): NotificationOccurrence {
  return {id:JSON.stringify([taskId,scheduleId,at]),taskId,scheduledAt:at,alertAt:at,status:"pending"};
}
export function snoozeNotificationOccurrence(o: NotificationOccurrence, until: number, now: number): NotificationOccurrence {
  return o.status === "pending" && date(until) && until > now ? {...o,alertAt:until} : o;
}
export function resolveNotificationOccurrence(o: NotificationOccurrence, status: "acknowledged" | "completed"): NotificationOccurrence {
  return o.status === "pending" ? {...o,status} : o;
}
