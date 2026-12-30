import { normalizeRecurrence, type Recurrence } from "./recurrence.ts";
import { normalizeSound, type SoundChoice } from "./alarmChoices.ts";

/** Optional scheduling data nested on the original subtask, not a second task. */
export interface SubtaskSchedule {
  due: number;
  alertAt: number | null;
  recurrence?: Recurrence;
  repeatPaused?: true;
  alarmSound?: SoundChoice;
  snoozeMinutes: number;
}
const validDate = (v: unknown): v is number => typeof v === "number" && Number.isFinite(new Date(v).getTime());

/** Preserve saved snoozes, acknowledged alerts and recurrence anchors on every load/edit. */
export function normalizeSubtaskSchedule(raw: unknown, done = false): SubtaskSchedule | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const s = raw as Partial<SubtaskSchedule>;
  if (!validDate(s.due)) return undefined;
  const recurrence = normalizeRecurrence(s.recurrence);
  const alarmSound = normalizeSound(s.alarmSound);
  const snoozeMinutes = typeof s.snoozeMinutes === "number" && Number.isInteger(s.snoozeMinutes) && s.snoozeMinutes >= 1 && s.snoozeMinutes <= 1440 ? s.snoozeMinutes : 10;
  return {
    due: s.due,
    alertAt: done || s.alertAt === null ? null : validDate(s.alertAt) ? s.alertAt : s.due,
    snoozeMinutes,
    ...(recurrence ? { recurrence, ...(s.repeatPaused === true ? { repeatPaused: true as const } : {}) } : {}),
    ...(alarmSound !== "default" ? { alarmSound } : {}),
  };
}
