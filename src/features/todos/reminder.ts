import { normalizeRecurrence, type Recurrence } from "./recurrence.ts";
// Optional metadata on the existing Task. Scheduling still uses Task.due/alertAt.
export const DEFAULT_SNOOZE_MINUTES = 10;
export type ReminderKind = "task" | "standalone";
export interface ReminderMeta {
  kind: ReminderKind;
  category: string;
  snoozeMinutes: number;
  recurrence?: Recurrence;
}

/** Repair saved metadata without changing existing task scheduling or recurrence. */
export function normalizeReminder(raw: unknown): ReminderMeta | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Partial<ReminderMeta>;
  const recurrence = normalizeRecurrence(r.recurrence);
  return {
    ...(recurrence ? { recurrence } : {}),
    kind: r.kind === "standalone" ? "standalone" : "task",
    category: typeof r.category === "string" ? r.category.trim().slice(0, 80) : "",
    snoozeMinutes: typeof r.snoozeMinutes === "number" && Number.isInteger(r.snoozeMinutes) && r.snoozeMinutes >= 1 && r.snoozeMinutes <= 1440 ? r.snoozeMinutes : DEFAULT_SNOOZE_MINUTES,
  };
}
