import { normalizeNotificationSchedule, type NotificationSchedule } from "./notificationSchedule.ts";
import { type SoundChoice } from "./alarmChoices.ts";
import { advanced, localDateTime, type Advanced } from "./advanced.ts";
import { firstAlert, normalizeReminder } from "./reminder.ts";
import { type RecurrenceUnit } from "./recurrence.ts";
import { buildRecurrence, type EndDraft } from "./recurrenceEnd.ts";
import type { Task } from "./model.ts";

export type TaskProgress = "pending" | "in-progress" | "completed";
export function taskProgress(task: Task): TaskProgress {
  return task.done ? "completed" : task.inProgress ? "in-progress" : "pending";
}
export function taskStatus(task: Task, now: number): string {
  const progress = taskProgress(task);
  return progress === "completed" ? "Completed" : task.due !== null && task.due <= now ? (progress === "in-progress" ? "In progress · Overdue" : "Overdue") : progress === "in-progress" ? "In progress" : "Pending";
}
export function taskDateTime(due: number | null): string {
  const minute = localDateTime(due);
  return minute && due !== null ? `${minute}:${String(new Date(due).getSeconds()).padStart(2, "0")}` : "";
}
export function taskRepeat(task: Task): { unit: RecurrenceUnit | "none"; interval: number } {
  const r = task.reminder?.recurrence;
  return r ? { unit: r.unit, interval: r.interval } : { unit: advanced(task.advanced).repeat, interval: 1 };
}
export function repeatLabel(task: Task): string {
  const {unit,interval} = taskRepeat(task);
  if (unit === "none") return "";
  const noun = {secondly:"second",minutely:"minute",hourly:"hour",daily:"day",weekly:"week",monthly:"month",yearly:"year"}[unit];
  return interval === 1 ? `Every ${noun}` : `Every ${interval} ${noun}s`;
}
export interface TaskEdit { text: string; details: Advanced; due: number | null; unit: RecurrenceUnit | "none"; interval: number; progress: TaskProgress; alarmSound?: SoundChoice; end?: EndDraft; notificationSchedule?: NotificationSchedule | null }
/** Prepare one atomic edit; the store handles completion/history using its existing path. */
export function prepareTaskEdit(task: Task, edit: TaskEdit, now: number): Task | null {
  const {text,details,due,unit,interval,progress} = edit;
  if (!text.trim() || (due !== null && !Number.isFinite(new Date(due).getTime()))) return null;
  const previous = task.reminder?.recurrence;
  const recurrence = unit === "none" || due === null ? undefined : buildRecurrence(unit,interval,previous && previous.unit===unit && previous.interval===interval && due===task.due ? previous.anchor : due,due,edit.end,previous);
  if (unit !== "none" && !recurrence) return null;
  let notificationSchedule = edit.notificationSchedule === undefined ? task.reminder?.notificationSchedule : edit.notificationSchedule === null ? undefined : normalizeNotificationSchedule(edit.notificationSchedule);
  if (edit.notificationSchedule && !notificationSchedule || notificationSchedule?.cadence.kind === "before-deadline" && due === null) return null;
  if(notificationSchedule?.cadence.kind==="single" && recurrence && due!==null && notificationSchedule.referenceDue===undefined) notificationSchedule={...notificationSchedule,referenceDue:due};
  const reminder = task.reminder || recurrence || notificationSchedule || (edit.alarmSound && edit.alarmSound !== "default") ? normalizeReminder({...task.reminder,...(edit.alarmSound !== undefined ? {alarmSound:edit.alarmSound} : {}),kind:task.reminder?.kind ?? "task",recurrence,notificationSchedule}) : undefined;
  const reopened = task.done && progress !== "completed";
  const done = task.done && !reopened;
  const result: Task = {...task,text:text.trim(),advanced:{...advanced(details),repeat:"none"},due,alertAt:done || notificationSchedule ? null : reopened || due!==task.due || !!task.reminder?.notificationSchedule ? firstAlert(due,reminder,now) : task.alertAt,done,doneAt:done ? task.doneAt : null};
  if (reminder) result.reminder=reminder; else delete result.reminder;
  if (!done && progress === "in-progress") result.inProgress=true; else delete result.inProgress;
  return result;
}
