import { snoozeNotificationOccurrence, type NotificationOccurrence, type NotificationSchedule } from "./notificationSchedule.ts";
import { planNotificationDeliveries } from "./notificationGap.ts";

export type NotificationSnoozeResult =
  | { ok: true; occurrences: NotificationOccurrence[] }
  | { ok: false; reason: "invalid-target" | "not-pending" | "outside-schedule" };

/** Atomic postponement of a single occurrence. Persist the returned records
 * together; the scheduler must separately persist its actual delivery cursor.
 * Never discard pending occurrences when a finite schedule runs out of room. */
export function postponeNotification(
  schedule: NotificationSchedule,
  occurrences: readonly NotificationOccurrence[],
  id: string,
  until: number,
  now: number,
  lastDeliveredAt: number | null,
): NotificationSnoozeResult {
  if (!Number.isSafeInteger(until) || !Number.isFinite(new Date(until).getTime()) || !Number.isFinite(new Date(now).getTime()) || until <= now) return {ok:false,reason:"invalid-target"};
  const current = occurrences.find(o=>o.id===id);
  if (!current || current.status!=="pending") return {ok:false,reason:"not-pending"};
  // The caller supplies occurrences of this task/schedule only. Other tasks
  // must never be shifted by a snooze.
  const own = occurrences.filter(o=>o.taskId===current.taskId);
  const updated = own.map(o=>o.id===id?snoozeNotificationOccurrence(o,until,now):o);
  // Overdue pending notifications must be planned from now, not in the past.
  const pending = updated.filter(o=>o.status==="pending").map(o=>({...o,alertAt:Math.max(o.alertAt,now)}));
  const plan = planNotificationDeliveries(schedule,pending,lastDeliveredAt);
  if (plan.length!==pending.length) return {ok:false,reason:"outside-schedule"};
  const byId = new Map(plan.map(o=>[o.id,o]));
  return {ok:true,occurrences:occurrences.map(o=>o.taskId===current.taskId?(byId.get(o.id)??o):o)};
}
