import { advanced } from "./advanced.ts";
import { normalizeRecurrence, nextReminderOccurrence, type Recurrence } from "./recurrence.ts";
import type { Task } from "./model.ts";

export type RepeatLedger = Record<string, { next: number; paused: boolean; exhausted?: true }>;
/** Legacy task repetition remains compatible with the shared alarm cadence. */
export function repeatingRule(t: Task): Recurrence | undefined {
  if (t.due === null) return undefined;
  return normalizeRecurrence(t.reminder?.recurrence) ?? normalizeRecurrence({ unit: advanced(t.advanced).repeat, interval: 1, anchor: t.due });
}
/** The original deadline remains in the task until completion. This cursor schedules additional
 * alarms independently, once per cadence, without inventing task completions or history entries. */
export function tickRepeats(tasks: readonly Task[], saved: unknown, now: number): { ledger: RepeatLedger; fresh: boolean; freshIds: string[]; next: number | null } {
  const previous = saved && typeof saved === "object" && !Array.isArray(saved) ? saved as Partial<RepeatLedger> : {};
  const ledger: RepeatLedger = {};
  let fresh = false, next: number | null = null;
  const freshIds:string[]=[];
  for (const t of tasks) {
    const r = repeatingRule(t);
    if (!r || t.done || t.due === null || t.alertAt === null) continue;
    const key = JSON.stringify([t.id,t.due,r.unit,r.interval,r.anchor,...(r.count!==undefined||r.until!==undefined?[r.count??null,r.until??null]:[])]);
    const old = previous[key];
    if(old?.exhausted===true){ledger[key]=old;continue;}
    const first = nextReminderOccurrence(r,t.due,t.due);
    if (first === null) continue;
    let at = old && Number.isFinite(old.next) && old.next >= first ? old.next : first;
    const paused = t.reminder?.repeatPaused === true;
    // A paused or just-resumed cadence skips missed repeats. An intentional snooze suppresses extra alarms until its target.
    const suppressed = paused || old?.paused === true || (t.alertAt > t.due && t.alertAt > now);
    if (at <= now) {
      if (!suppressed && (r.until===undefined || now<=r.until)) {fresh = true;freshIds.push(t.id);}
      const future = nextReminderOccurrence(r,t.due,now);
      if (future === null) {ledger[key]={next:at,paused,exhausted:true};continue;}
      at = future;
    }
    ledger[key] = { next: at, paused };
    if (!paused && (next === null || at < next)) next = at;
  }
  return { ledger, fresh, freshIds, next };
}
