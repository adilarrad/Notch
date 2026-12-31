import type { Task } from "./model.ts";
/** Stable ordering and identity shared by both reminder views. */
export function orderedAlerts(parents: readonly Task[], children: readonly Task[]): Task[] {
  const unique = new Map<string, Task>();
  for (const row of [...parents, ...children]) unique.set(row.id, row);
  return [...unique.values()].sort((a,b)=>(a.alertAt ?? Infinity)-(b.alertAt ?? Infinity)||a.id.localeCompare(b.id));
}
/** A new occurrence rings the group sound if other alerts are still active. */
export function alarmBatch(due: readonly Task[], pending: ReadonlySet<string>): Task[] {
  const active = orderedAlerts(due, []);
  return active.some(t=>pending.has(t.id)) ? active : [];
}
export function isAdvanceAlert(task: Task, now: number): boolean {
  return task.due !== null && task.alertAt !== null && task.alertAt < task.due && now < task.due;
}
