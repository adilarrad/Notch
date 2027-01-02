import { normalizeNotificationSchedule, type NotificationSchedule } from "./notificationSchedule.ts";
import { normalizeSound, type SoundChoice } from "./alarmChoices.ts";
import { normalizeCalendarOrigin, type CalendarOrigin } from "./calendarReminder.ts";
import { normalizeRecurrence, type Recurrence } from "./recurrence.ts";
// Optional metadata on the existing Task. Scheduling still uses Task.due/alertAt.
export const DEFAULT_SNOOZE_MINUTES = 10;
export type ReminderKind = "task" | "standalone";
export interface ReminderMeta {
  kind: ReminderKind;
  category: string;
  snoozeMinutes: number;
  recurrence?: Recurrence;
  notificationSchedule?: NotificationSchedule;
  repeatPaused?: boolean;
  alarmSound?: SoundChoice;
  advanceMinutes?: number[];
  calendarOrigin?: CalendarOrigin;
}

/** Repair saved metadata without changing existing task scheduling or recurrence. */
export function normalizeReminder(raw: unknown): ReminderMeta | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Partial<ReminderMeta>;
  const recurrence = normalizeRecurrence(r.recurrence);
  const calendarOrigin = normalizeCalendarOrigin(r.calendarOrigin);
  const notificationSchedule = normalizeNotificationSchedule(r.notificationSchedule);
  return {
    ...(notificationSchedule ? { notificationSchedule } : {}),
    ...(recurrence ? { recurrence } : {}),
    ...((recurrence || notificationSchedule) && r.repeatPaused === true ? { repeatPaused: true } : {}),
    ...(calendarOrigin ? { calendarOrigin } : {}),
    ...(normalizeSound(r.alarmSound) !== "default" ? {alarmSound:normalizeSound(r.alarmSound)} : {}),
    ...(Array.isArray(r.advanceMinutes) ? { advanceMinutes: normalizeOffsets(r.advanceMinutes) } : {}),
    kind: r.kind === "standalone" ? "standalone" : "task",
    category: typeof r.category === "string" ? r.category.trim().slice(0, 80) : "",
    snoozeMinutes: typeof r.snoozeMinutes === "number" && Number.isInteger(r.snoozeMinutes) && r.snoozeMinutes >= 1 && r.snoozeMinutes <= 1440 ? r.snoozeMinutes : DEFAULT_SNOOZE_MINUTES,
  };
}

export function normalizeOffsets(raw: unknown): number[] {
  return Array.isArray(raw) ? [...new Set(raw.filter((n): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 40320))].sort((a,b)=>b-a).slice(0,5) : [];
}
export function firstAlert(due: number | null, meta: ReminderMeta | undefined, now: number): number | null {
  if (due === null || meta?.notificationSchedule) return null;
  return normalizeOffsets(meta?.advanceMinutes).map(n=>due-n*60000).find(at=>at>=now) ?? due;
}
export function nextAdvance(due: number | null, alertAt: number | null, meta: ReminderMeta | undefined, now: number): number | null {
  if (due === null || alertAt === null || alertAt >= due) return null;
  return normalizeOffsets(meta?.advanceMinutes).map(n=>due-n*60000).find(at=>at>Math.max(now,alertAt)) ?? due;
}
export function reminderSnooze(due: number | null, alertAt: number | null, now: number, minutes: number): number {
  const n = Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440 ? minutes : DEFAULT_SNOOZE_MINUTES;
  const target = now+n*60000;
  return due !== null && alertAt !== null && alertAt<due && now<due ? Math.min(due,target) : target;
}
