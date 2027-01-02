import { makeNotificationOccurrence, type NotificationOccurrence, type NotificationSchedule } from "./notificationSchedule.ts";

/** Fixed daily times are local wall-clock times, not elapsed 24-hour intervals.
 * A nonexistent time on a spring-forward day is skipped; an ambiguous time
 * on a fall-back day uses the earlier instant, once only. */
export function fixedDailyTimes(schedule: NotificationSchedule, day: number): number[] {
  if (schedule.cadence.kind !== "daily-fixed" || !Number.isFinite(new Date(day).getTime())) return [];
  const local = new Date(day);
  const result: number[] = [];
  for (const minute of schedule.cadence.times) {
    const at = new Date(local);
    at.setHours(Math.floor(minute / 60), minute % 60, 0, 0);
    const value = at.getTime();
    if (!Number.isFinite(value) || at.getDate() !== local.getDate() || at.getHours() * 60 + at.getMinutes() !== minute) continue;
    if (value < schedule.startAt || (schedule.endAt !== undefined && value > schedule.endAt)) continue;
    result.push(value);
  }
  return [...new Set(result)].sort((a,b)=>a-b);
}

/** First fixed daily instant strictly after the cursor. No task mutation.
 * Callers can page through occurrences by passing the previous scheduledAt. */
export function nextFixedDailyTime(schedule: NotificationSchedule, after: number): number | null {
  if (schedule.cadence.kind !== "daily-fixed" || !schedule.cadence.times.length || !Number.isFinite(new Date(after).getTime())) return null;
  if (schedule.endAt !== undefined && after >= schedule.endAt) return null;
  const day = new Date(Math.max(after, schedule.startAt));
  // A DST transition can remove a local time for one day. Searching a week
  // covers ordinary clock changes without an unbounded search on malformed input.
  for (let i=0; i<8; i++) {
    const found = fixedDailyTimes(schedule, day.getTime()).find(at=>at>after);
    if (found !== undefined) return found;
    day.setDate(day.getDate()+1);
    if (!Number.isFinite(day.getTime())) return null;
  }
  return null;
}

export function nextFixedDailyOccurrence(schedule: NotificationSchedule, taskId: string, scheduleId: string, after: number): NotificationOccurrence | null {
  const at = nextFixedDailyTime(schedule, after);
  return at === null ? null : makeNotificationOccurrence(taskId, scheduleId, at);
}
