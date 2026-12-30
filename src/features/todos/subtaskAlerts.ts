import type { Task } from "./model.ts";
import { normalizeSubtaskSchedule } from "./subtaskSchedule.ts";

/** Read-only scheduler projection; never insert these rows into the persisted task list. */
export interface SubtaskAlert extends Task { parentId: string; subtaskId: string }
export function subtaskAlerts(tasks: readonly Task[]): SubtaskAlert[] {
  const used = new Set(tasks.map(t => t.id));
  const rows: SubtaskAlert[] = [];
  for (const parent of tasks) {
    if (parent.done) continue;
    for (const sub of parent.advanced?.subtasks ?? []) {
      if (sub.done) continue;
      const schedule = normalizeSubtaskSchedule(sub.schedule);
      if (!schedule || schedule.alertAt === null) continue;
      let id = `subtask:${JSON.stringify([parent.id, sub.id])}`;
      while (used.has(id)) id = `:${id}`;
      used.add(id);
      rows.push({ id, parentId: parent.id, subtaskId: sub.id, projectId: parent.projectId,
        text: sub.text, done: false, starred: false, color: null, due: schedule.due,
        alertAt: schedule.alertAt, createdAt: parent.createdAt, doneAt: null,
        reminder: { kind: "task", category: "", snoozeMinutes: schedule.snoozeMinutes,
          recurrence: schedule.recurrence, repeatPaused: schedule.repeatPaused, alarmSound: schedule.alarmSound } });
    }
  }
  return rows;
}
