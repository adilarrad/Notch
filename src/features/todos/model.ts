import { normalizeTracking, stopTracking, type Tracking } from "./timeTracking.ts";
import { blockedBy } from "./taskResources.ts";
import type { ShelvedTask, TaskUndo } from "./taskLifecycle.ts";
// Data model of the to-dos: projects, tasks, order and migration from the old flat list.
import { advanced, nextOccurrence, PRIORITIES, type Advanced } from "./advanced.ts";
import { firstAlert, normalizeReminder, type ReminderMeta } from "./reminder.ts";
import { nextReminderOccurrence } from "./recurrence.ts";
import { restoreHistory, type ReminderHistoryEntry } from "./history.ts";
export const TASK_COLORS = ["red", "orange", "yellow", "green", "blue"] as const;
export type TaskColor = (typeof TASK_COLORS)[number];
export interface Project { id: string; name: string }
export interface Task {
  id: string;
  projectId: string;
  text: string;
  done: boolean;
  starred: boolean;
  color: TaskColor | null;
  due: number | null;
  alertAt: number | null;
  createdAt: number;
  doneAt: number | null;
  advanced?: Advanced;
  reminder?: ReminderMeta;
  inProgress?: true;
  tracking?: Tracking;
}
export interface TodoState { projects: Project[]; active: string; tasks: Task[]; history?: ReminderHistoryEntry[]; shelved?: ShelvedTask[]; undo?: TaskUndo }
export const NO_PROJECT_ID = "__notch_unassigned__";
export const DEFAULT_PROJECT: Project = { id: "personal", name: "Personal" };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
function task(raw: unknown, projectId: string, i: number, now: number): Task | null {
  if (!isObj(raw) || typeof raw.text !== "string" || !raw.text.trim()) return null;
  const done = raw.done === true;
  const due = num(raw.due);
  const reminder = normalizeReminder(raw.reminder);
  const tracking = normalizeTracking(raw.tracking);
  if (reminder && due === null) delete reminder.recurrence;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : `t${now}-${i}`,
    projectId: typeof raw.projectId === "string" ? raw.projectId : projectId,
    text: raw.text, done, starred: raw.starred === true,
    color: TASK_COLORS.includes(raw.color as TaskColor) ? (raw.color as TaskColor) : null,
    due, alertAt: done || reminder?.notificationSchedule ? null : "alertAt" in raw ? num(raw.alertAt) : due,
    createdAt: num(raw.createdAt) ?? now - i,
    doneAt: done ? (num(raw.doneAt) ?? now) : null,
    ...(tracking ? { tracking: done ? {sessions:tracking.sessions, ...(tracking.estimateMinutes !== undefined ? {estimateMinutes:tracking.estimateMinutes} : {})} : tracking } : {}),
    ...(reminder ? { reminder } : {}),
    ...(!done && raw.inProgress === true ? { inProgress: true as const } : {}),
    ...(raw.advanced !== undefined ? { advanced: { ...advanced(raw.advanced), ...(due === null ? { repeat: "none" as const } : {}) } } : {}),
  };
}
export function migrate(saved: unknown, legacy: unknown, now: number): TodoState {
  if (isObj(saved) && Array.isArray(saved.projects)) {
    const projects = saved.projects.filter((p): p is Project => isObj(p) && typeof p.id === "string" && typeof p.name === "string");
    if (!projects.length && saved.active !== NO_PROJECT_ID) projects.push(DEFAULT_PROJECT);
    const fallback = projects[0]?.id ?? NO_PROJECT_ID;
    const ids = new Set(projects.map((p) => p.id));
    const tasks = (Array.isArray(saved.tasks) ? saved.tasks : []).map((t, i) => task(t, fallback, i, now)).filter((t): t is Task => !!t).map((t) => ((t.projectId === NO_PROJECT_ID || ids.has(t.projectId)) ? t : { ...t, projectId: fallback }));
    const active = typeof saved.active === "string" && (saved.active === NO_PROJECT_ID || ids.has(saved.active)) ? saved.active : fallback;
    const shelved: ShelvedTask[] = [];
    const used = new Set(tasks.map(t=>t.id));
    if (Array.isArray(saved.shelved)) for (const raw of saved.shelved) {
      if (!isObj(raw) || (raw.shelf !== "archive" && raw.shelf !== "trash")) continue;
      if (!isObj(raw.task) || typeof raw.task.id !== "string" || !raw.task.id) continue;
      const entry = task(raw.task, fallback, shelved.length, now);
      if (!entry || used.has(entry.id)) continue;
      used.add(entry.id);
      shelved.push({task:stopTracking(entry,num(raw.at)??now),shelf:raw.shelf,at:num(raw.at)??now,index:Math.max(0,Math.floor(num(raw.index)??0))});
    }
    const history = restoreHistory(saved.history, [...tasks,...shelved.map(e=>e.task)]);
    return { projects, active, tasks, ...(shelved.length ? {shelved} : {}), ...(history ? { history } : {}) };
  }
  const tasks = (Array.isArray(legacy) ? legacy : []).map((t, i) => task(t, DEFAULT_PROJECT.id, i, now)).filter((t): t is Task => !!t);
  const history = restoreHistory(undefined, tasks);
  return { projects: [DEFAULT_PROJECT], active: DEFAULT_PROJECT.id, tasks, ...(history ? { history } : {}) };
}
/** Keep starred tasks first, then priority, then the original due/newest ordering. */
export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (a.done) return (b.doneAt ?? 0) - (a.doneAt ?? 0);
    if (a.starred !== b.starred) return a.starred ? -1 : 1;
    const priority = PRIORITIES.indexOf(b.advanced?.priority ?? "normal") - PRIORITIES.indexOf(a.advanced?.priority ?? "normal");
    if (priority) return priority;
    if (a.due !== b.due) return a.due === null ? 1 : b.due === null ? -1 : a.due - b.due;
    return b.createdAt - a.createdAt;
  });
}
export function nextTask(tasks: Task[], projectId: string): Task | null {
  return sortTasks(tasks.filter((t) => t.projectId === projectId && !t.done && !blockedBy(t,tasks).length))[0] ?? null;
}
/** Shared by every completion path, including reminders and the taskbar. Recurrence advances in place. */
export function completeTask(t: Task, now: number): Task {
  if (t.done) return t;
  const a = advanced(t.advanced);
  // Completing a task or occurrence clears its in-progress status.
  const base = { ...stopTracking(t,now) }; delete base.inProgress;
  const due = t.reminder?.recurrence && t.due !== null ? nextReminderOccurrence(t.reminder.recurrence, t.due, now) : nextOccurrence(t.due, a.repeat, now);
  if (due !== null) return { ...base, due, alertAt: firstAlert(due, t.reminder, now), done: false, doneAt: null, advanced: { ...a, subtasks: a.subtasks.map((s) => s.schedule ? s : { id: s.id, text: s.text, done: false }) } };
  return { ...base, done: true, doneAt: now, alertAt: null };
}
export function completeNextTask(tasks: Task[], projectId: string, now: number): Task[] {
  const next = nextTask(tasks, projectId);
  if (!next) return tasks;
  return tasks.map((t) => t.id === next.id ? completeTask(t, now) : t);
}
export type TodoLine = { id: string; text: string; done: number; total: number };
export function todoLine(tasks: Task[], projectId: string): TodoLine | null {
  const own = tasks.filter((t) => t.projectId === projectId);
  if (!own.length) return null;
  const next = nextTask(tasks, projectId);
  return { id: next?.id ?? "", text: next?.text ?? "", done: own.filter((t) => t.done).length, total: own.length };
}

/** Create a standalone reminder as a normal scheduled task, not a second record. */
export function makeReminder(id: string, projectId: string, text: string, due: number, now: number, meta?: Partial<ReminderMeta>): Task | null {
  const title = text.trim();
  if (!id || !projectId || !title || !Number.isFinite(due) || !Number.isFinite(new Date(due).getTime()) || !Number.isFinite(now)) return null;
  const reminder = normalizeReminder({ ...meta, ...(meta?.recurrence ? { recurrence: { ...meta.recurrence, anchor: due } } : {}), kind: "standalone" })!;
  return { id, projectId, text: title, done: false, starred: false, color: null, due, alertAt: firstAlert(due, reminder, now), createdAt: now, doneAt: null, reminder };
}

/** The future reminder view can use this selector without duplicating tasks. */
export function reminderTasks(tasks: Task[]): Task[] {
  return tasks.filter(t => t.reminder?.kind === "standalone" || !!t.reminder?.notificationSchedule || t.due !== null || t.alertAt !== null);
}
