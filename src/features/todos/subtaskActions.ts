import type { Subtask } from "./advanced.ts";
import { nextReminderOccurrence } from "./recurrence.ts";
import { reminderSnooze } from "./reminder.ts";

export type SubtaskAction = "complete" | "skip" | "reopen" | "snooze" | "pause" | "resume";
/** Shared by the editor and notification controls; never changes a parent task. */
export function applySubtaskAction(sub: Subtask, action: SubtaskAction, now: number, minutes?: number): Subtask {
  if (!Number.isFinite(now)) return sub;
  const schedule = sub.schedule;
  if (action === "skip") {
    if(sub.done || !schedule?.recurrence) return sub;
    const due=nextReminderOccurrence(schedule.recurrence,schedule.due,now);
    if(due===null){const {schedule:_,...base}=sub;return base;}
    return {...sub,schedule:{...schedule,due,alertAt:due}};
  }
  if (action === "complete") {
    if (sub.done) return sub;
    const next = schedule?.recurrence ? nextReminderOccurrence(schedule.recurrence, schedule.due, now) : null;
    const { inProgress: _, ...base } = sub;
    if (schedule && next !== null) return { ...base, done: false, schedule: { ...schedule, due: next, alertAt: next } };
    return { ...base, done: true, ...(schedule ? { schedule: { ...schedule, alertAt: null } } : {}) };
  }
  if (action === "reopen") {
    if (!sub.done) return sub;
    const { inProgress: _, ...base } = sub;
    return { ...base, done: false, ...(schedule ? { schedule: { ...schedule, alertAt: schedule.due } } : {}) };
  }
  if (sub.done || !schedule) return sub;
  if (action === "snooze") {
    if (schedule.repeatPaused || schedule.alertAt === null || schedule.alertAt > now) return sub;
    return { ...sub, schedule: { ...schedule, alertAt: reminderSnooze(schedule.due, schedule.alertAt, now, minutes ?? schedule.snoozeMinutes) } };
  }
  if (!schedule.recurrence) return sub;
  if (action === "pause") return schedule.repeatPaused ? sub : { ...sub, schedule: { ...schedule, repeatPaused: true } };
  if (!schedule.repeatPaused) return sub;
  const { repeatPaused: _, ...resumed } = schedule;
  // Resume at the next cadence, not a burst of missed alarms.
  const alertAt = schedule.alertAt !== null && schedule.alertAt > now ? schedule.alertAt : nextReminderOccurrence(schedule.recurrence, schedule.due, now);
  return { ...sub, schedule: { ...resumed, alertAt } };
}
