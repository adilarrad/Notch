import { applySubtaskAction } from "./subtaskActions.ts";
import type { Subtask } from "./advanced.ts";
import { normalizeRecurrence, type RecurrenceUnit } from "./recurrence.ts";
import { normalizeSubtaskSchedule } from "./subtaskSchedule.ts";
import { parseDateTime24 } from "./dateTime24.ts";
import type { SoundChoice } from "./alarmChoices.ts";
export type SubtaskProgress = "pending" | "in-progress" | "completed";
export interface SubtaskDraft { text: string; progress: SubtaskProgress; scheduled: boolean; date: string; unit: RecurrenceUnit | "none"; interval: number; sound: SoundChoice; snooze: number }
export function subtaskProgress(s: Subtask): SubtaskProgress { return s.done ? "completed" : s.inProgress ? "in-progress" : "pending"; }
export function editSubtask(s: Subtask, d: SubtaskDraft, now = Date.now()): Subtask | null {
  if (!d.text.trim()) return null;
  const done = d.progress === "completed";
  const result: Subtask = {id:s.id,text:d.text.trim().slice(0,300),done,...(!done && d.progress === "in-progress" ? {inProgress:true as const}: {})};
  if (!d.scheduled) return result;
  const old=s.schedule, due=parseDateTime24(d.date,old?.due ?? null);
  if (!Number.isFinite(due) || !Number.isInteger(d.snooze) || d.snooze<1 || d.snooze>1440) return null;
  const same=old?.due===due;
  const sameRule=same && old?.recurrence?.unit===d.unit && old?.recurrence?.interval===d.interval;
  const recurrence=d.unit==="none"?undefined:normalizeRecurrence({unit:d.unit,interval:d.interval,anchor:sameRule?old!.recurrence!.anchor:due});
  if(d.unit!=="none"&&!recurrence)return null;
  result.schedule=normalizeSubtaskSchedule({due,alertAt:done?null:same&&!s.done?old!.alertAt:due,recurrence,repeatPaused:sameRule&&old?.repeatPaused,alarmSound:d.sound,snoozeMinutes:d.snooze},done);
  if (done && !s.done && result.schedule?.recurrence) return applySubtaskAction({ ...result, done: false, schedule: { ...result.schedule, alertAt: due } }, "complete", now);
  return result;
}
