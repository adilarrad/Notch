import type { NotificationSchedule, NotificationOccurrence } from "./notificationSchedule.ts";

/** The same elapsed-time constraint applies to fixed and random notifications. */
export function minimumNotificationGap(schedule: NotificationSchedule): number {
  return Math.max(schedule.minGapMinutes ?? 0, schedule.cadence.kind === "daily-random" ? schedule.cadence.minGap : 0) * 60000;
}

/** Delay delivery, never alter the occurrence ID or the original scheduled time.
 * lastDeliveredAt must be the actual delivery time, not the original due time.
 * All callers must persist that cursor and update it after each actual delivery.
 * An expired schedule has no new delivery slot; missed-alert recovery is separate.
 */
export function earliestNotificationDelivery(schedule: NotificationSchedule, requestedAt: number, lastDeliveredAt: number | null): number | null {
  if (!Number.isFinite(new Date(requestedAt).getTime()) || (lastDeliveredAt !== null && !Number.isFinite(new Date(lastDeliveredAt).getTime()))) return null;
  let at = Math.max(schedule.startAt, requestedAt, lastDeliveredAt === null ? -Infinity : lastDeliveredAt + minimumNotificationGap(schedule));
  // Advance to the next valid local notification window. Iterate over DST gaps.
  for (let i = 0; i < 8; i++) {
    if (!Number.isFinite(new Date(at).getTime()) || (schedule.endAt !== undefined && at > schedule.endAt)) return null;
    const window = schedule.window;
    if (!window) return at;
    const d = new Date(at);
    const minute = d.getHours() * 60 + d.getMinutes();
    if (minute >= window.from && minute <= window.to) return at;
    if (minute > window.to) d.setDate(d.getDate() + 1);
    d.setHours(Math.floor(window.from / 60), window.from % 60, 0, 0);
    const next = d.getTime();
    if (next <= at) return null;
    at = next;
  }
  return null;
}

/** Plan pending occurrences in current delivery order (including snoozes).
 * Resolved occurrences are not changed. If no allowed slot remains, omit that
 * pending occurrence from the delivery plan; caller retains its original record.
 * This is a forecast: recheck against actual delivery time before ringing.
 */
export function planNotificationDeliveries(schedule: NotificationSchedule, occurrences: readonly NotificationOccurrence[], lastDeliveredAt: number | null): NotificationOccurrence[] {
  const ordered = occurrences.filter(o => o.status === "pending").slice().sort((a,b) => a.alertAt-b.alertAt || a.scheduledAt-b.scheduledAt || a.id.localeCompare(b.id));
  const result: NotificationOccurrence[] = [];
  let cursor = lastDeliveredAt;
  for (const o of ordered) {
    const at = earliestNotificationDelivery(schedule, o.alertAt, cursor);
    if (at === null) continue;
    result.push({...o, alertAt: at});
    cursor = at;
  }
  return result;
}
