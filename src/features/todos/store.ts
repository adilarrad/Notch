import { createStore } from "../../lib/store";
import { alarmRinging, playAlarm } from "../../lib/sound";
import { settings } from "../../settings/store";
import { DEFAULT_PROJECT, completeNextTask, completeTask, makeReminder, migrate, type Task, type TodoState } from "./model";
import { firstAlert, nextAdvance, reminderSnooze, normalizeReminder, type ReminderMeta } from "./reminder";
import { normalizeRecurrence, type RecurrenceUnit } from "./recurrence";
import { advanced, type Advanced } from "./advanced";
import { MAX_WAIT_MS, dueReminders, nextAlert, wait } from "./schedule";
const KEY = "notch:todo-projects";
const LEGACY_KEY = "notch:todos";
function readRaw(key: string): unknown {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
const hadState = readRaw(KEY) !== null;
export const todos = createStore<TodoState>({ projects: [DEFAULT_PROJECT], active: DEFAULT_PROJECT.id, tasks: [] }, { persist: "todo-projects" });
todos.set((s) => migrate(hadState ? s : null, hadState ? null : readRaw(LEGACY_KEY), Date.now()));
export const dueTasks = createStore<Task[]>([]);
const patchTask = (id: string, p: Partial<Task> | ((t: Task) => Partial<Task>)) =>
  todos.set((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...(typeof p === "function" ? p(t) : p) } : t)) }));
export const todoActions = {
  add(text: string, due: number | null = null) {
    const now = Date.now();
    todos.set((s) => ({ ...s, tasks: [{ id: crypto.randomUUID(), projectId: s.active, text, done: false, starred: false, color: null, due, alertAt: due, createdAt: now, doneAt: null }, ...s.tasks] }));
  },
  addReminder(text: string, due: number, meta?: Partial<ReminderMeta>): string | null {
    const state = todos.get();
    const task = makeReminder(crypto.randomUUID(), state.active, text, due, Date.now(), meta);
    if (!task) return null;
    todos.set(s => ({ ...s, tasks: [task, ...s.tasks] }));
    return task.id;
  },
  saveReminder(id: string, text: string, due: number, meta: Partial<ReminderMeta>) {
    if (!text.trim() || !Number.isFinite(new Date(due).getTime())) return;
    patchTask(id, t => {
      const reminder = normalizeReminder({ ...t.reminder, ...meta, kind: t.reminder?.kind ?? "task" });
      const changed = t.due !== due || JSON.stringify(t.reminder?.advanceMinutes ?? []) !== JSON.stringify(reminder?.advanceMinutes ?? []);
      return { text: text.trim(), due, alertAt: t.done ? null : changed ? firstAlert(due, reminder, Date.now()) : t.alertAt, reminder, advanced: { ...advanced(t.advanced), repeat: "none" } };
    });
  },
  setReminderOptions: (id: string, options: Partial<Omit<ReminderMeta, "kind" | "recurrence">>) => patchTask(id, t => {
    const reminder = normalizeReminder({ ...t.reminder, ...options, kind: t.reminder?.kind ?? "task" });
    const changed = JSON.stringify(t.reminder?.advanceMinutes ?? []) !== JSON.stringify(reminder?.advanceMinutes ?? []);
    return { reminder, ...(changed ? { alertAt: t.done ? null : firstAlert(t.due, reminder, Date.now()) } : {}) };
  }),
  setRecurrence: (id: string, unit: RecurrenceUnit | "none", interval = 1) => patchTask(id, t => {
    const recurrence = unit === "none" || t.due === null ? undefined : normalizeRecurrence({ unit, interval, anchor: t.due });
    if (unit !== "none" && !recurrence) return {};
    return { reminder: normalizeReminder({ ...t.reminder, recurrence }), advanced: { ...advanced(t.advanced), repeat: "none" } };
  }),
  patch: (id: string, p: Partial<Pick<Task, "text" | "starred" | "color">>) => patchTask(id, p),
  remove: (id: string) => todos.set((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== id) })),
  setDue: (id: string, due: number | null) => patchTask(id, (t) => ({ due, alertAt: t.done ? null : firstAlert(due, t.reminder, Date.now()), ...(t.reminder?.recurrence ? { reminder: normalizeReminder({ ...t.reminder, recurrence: due === null ? undefined : { ...t.reminder.recurrence, anchor: due === t.due ? t.reminder.recurrence.anchor : due } }) } : {}), ...(due === null && t.advanced ? { advanced: { ...t.advanced, repeat: "none" as const } } : {}) })),
  saveAdvanced: (id: string, text: string, a: Advanced, due: number | null) => {
    if (!text.trim() || (due !== null && !Number.isFinite(due))) return;
    patchTask(id, (t) => ({ text: text.trim(), advanced: { ...advanced(a), ...(due === null ? { repeat: "none" as const } : {}) }, due, alertAt: t.done ? null : t.due === due ? t.alertAt : firstAlert(due, t.reminder, Date.now()), ...(t.reminder?.recurrence ? { reminder: normalizeReminder({ ...t.reminder, recurrence: due === null || a.repeat !== "none" ? undefined : { ...t.reminder.recurrence, anchor: due === t.due ? t.reminder.recurrence.anchor : due } }) } : {}) }));
  },
  toggleDone: (id: string) => patchTask(id, (t) => t.done ? { done: false, doneAt: null, alertAt: t.due !== null && t.due > Date.now() ? firstAlert(t.due, t.reminder, Date.now()) : null } : completeTask(t, Date.now())),
  done: (id: string) => patchTask(id, (t) => completeTask(t, Date.now())),
  doneNext: () => todos.set((s) => { const tasks = completeNextTask(s.tasks, s.active, Date.now()); return tasks === s.tasks ? s : { ...s, tasks }; }),
  snooze: (id: string, minutes?: number) => patchTask(id, t => t.done ? {} : { alertAt: reminderSnooze(t.due, t.alertAt, Date.now(), minutes ?? t.reminder?.snoozeMinutes ?? 10) }),
  acknowledgeAdvance: (id: string) => patchTask(id, t => {
    const next = nextAdvance(t.due, t.alertAt, t.reminder, Date.now());
    return t.done || next === null ? {} : { alertAt: next };
  }),
  clearDone: (projectId: string) => todos.set((s) => ({ ...s, tasks: s.tasks.filter((t) => !(t.projectId === projectId && t.done)) })),
  addProject(name: string) { const id = crypto.randomUUID(); todos.set((s) => ({ ...s, projects: [...s.projects, { id, name }], active: id })); },
  renameProject: (id: string, name: string) => todos.set((s) => ({ ...s, projects: s.projects.map((p) => (p.id === id ? { ...p, name } : p)) })),
  removeProject: (id: string) => todos.set((s) => { if (s.projects.length <= 1) return s; const projects = s.projects.filter((p) => p.id !== id); return { projects, active: s.active === id ? projects[0].id : s.active, tasks: s.tasks.filter((t) => t.projectId !== id) }; }),
  setActive: (id: string) => todos.set((s) => ({ ...s, active: id })),
};
// Existing single reminder scheduler.
let timeout: number | undefined;
let lastKey = "";
const rung = new Set<string>();
function check() {
  window.clearTimeout(timeout);
  const now = Date.now();
  const { tasks } = todos.get();
  const s = settings.get();
  const on = s.tools.some((t) => (t.id === "todos" || t.id === "surreminders") && t.enabled);
  const due = on ? dueReminders(tasks, now) : [];
  let fresh = false;
  for (const t of due) {
    const k = `${t.id}:${t.alertAt}`;
    if (!rung.has(k)) { rung.add(k); if (t.alertAt! > now - 2 * MAX_WAIT_MS) fresh = true; }
  }
  if (fresh && s.productivity.reminderSound && !alarmRinging()) playAlarm(s.alarm.sound, s.alarm.volume, 0);
  const key = due.map((t) => `${t.id}:${t.alertAt}:${t.text}:${t.color}`).join("|");
  if (key !== lastKey) { lastKey = key; dueTasks.set(due); }
  const delay = on ? wait(nextAlert(tasks, now), now) : null;
  if (delay !== null) timeout = window.setTimeout(check, delay + 20);
}
export function startTodoReminders() { todos.subscribe(check); settings.subscribe(check); check(); }
