// Pure helpers for recovering outstanding reminders after suspension or restart.
export interface RecoverableAlert { id: string; done: boolean; due: number | null; alertAt: number | null }
export function recoverFinalAlerts<T extends RecoverableAlert>(tasks: T[], now: number): T[] {
  let changed = false;
  const result = tasks.map(t => {
    // An unacknowledged advance alert must become the final alert at the due time.
    // A snooze after the due time is intentional and is never shortened.
    if (!t.done && t.due !== null && t.alertAt !== null && t.alertAt < t.due && t.due <= now) {
      changed = true;
      return { ...t, alertAt: t.due };
    }
    return t;
  });
  return changed ? result : tasks;
}
export function deliveryKey(t: RecoverableAlert): string {
  return JSON.stringify([t.id, t.due, t.alertAt]);
}
/** Keep only current, outstanding delivery keys. Old occurrences and deleted tasks cannot accumulate. */
export function recordDeliveries(tasks: RecoverableAlert[], due: RecoverableAlert[], saved: unknown): { keys: string[]; fresh: boolean } {
  const active = new Set(tasks.filter(t => !t.done && t.alertAt !== null).map(deliveryKey));
  const keys = new Set<string>(Array.isArray(saved) ? saved.filter((k): k is string => typeof k === "string" && active.has(k)) : []);
  let fresh = false;
  for (const t of due) {
    const key = deliveryKey(t);
    if (active.has(key) && !keys.has(key)) { keys.add(key); fresh = true; }
  }
  return { keys: [...keys], fresh };
}
/** Wake at the final deadline even while an early alert is still awaiting acknowledgment. */
export function nextFinalDeadline(tasks: RecoverableAlert[], now: number): number | null {
  let next: number | null = null;
  for (const t of tasks) {
    if (!t.done && t.due !== null && t.alertAt !== null && t.alertAt < t.due && t.due > now && (next === null || t.due < next)) next = t.due;
  }
  return next;
}
