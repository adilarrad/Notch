import { advanced } from "./advanced.ts";
import { firstAlert, normalizeReminder } from "./reminder.ts";
import { NO_PROJECT_ID, type Task, type TodoState } from "./model.ts";

export type BatchAction = "done" | "duplicate" | "move" | "delete";
export function visibleSelection(visible: readonly Task[], selected: ReadonlySet<string>): string[] {
  return [...new Set(visible.filter(t => selected.has(t.id)).map(t => t.id))];
}
/** A separate task, with fresh checklist identities, not a second imported calendar event. */
export function duplicateTask(task: Task, now: number, newId: () => string): Task {
  const reminder = normalizeReminder(task.reminder);
  if (reminder) {delete reminder.calendarOrigin; if(reminder.recurrence?.count!==undefined && task.due!==null) reminder.recurrence={...reminder.recurrence,anchor:task.due};}
  const copy: Task = { ...task, id: newId(), text: `${task.text} (copy)`, createdAt: now, done: false, doneAt: null,
    alertAt: firstAlert(task.due, reminder, now) };
  delete copy.inProgress;
  delete copy.tracking;
  if(task.tracking?.estimateMinutes)copy.tracking={sessions:[],estimateMinutes:task.tracking.estimateMinutes};
  if (reminder) copy.reminder = reminder; else delete copy.reminder;
  if (task.advanced) {
    const a = advanced(task.advanced);
    copy.advanced = { ...a, dependencies: undefined, subtasks: a.subtasks.map(s => {
      const next = { ...s, id: newId(), done: false };
      delete next.inProgress;
      if (s.schedule) next.schedule = { ...s.schedule, alertAt: s.schedule.due, ...(s.schedule.recurrence?.count!==undefined?{recurrence:{...s.schedule.recurrence,anchor:s.schedule.due}}:{}) };
      return next;
    }) };
  }
  return copy;
}
export function moveTasks(state: TodoState, ids: readonly string[], projectId: string): TodoState {
  if (projectId !== NO_PROJECT_ID && !state.projects.some(p => p.id === projectId)) return state;
  const selected = new Set(ids);
  return { ...state, tasks: state.tasks.map(t => selected.has(t.id) && t.projectId !== projectId ? { ...t, projectId } : t) };
}
