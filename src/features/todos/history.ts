import type { Task } from "./model.ts";

export interface ReminderHistoryEntry {
  taskId: string;
  title: string;
  category: string;
  due: number | null;
  completedAt: number;
}
export const HISTORY_LIMIT = 1000;
const validTime = (v: unknown): v is number => typeof v === "number" && Number.isFinite(new Date(v).getTime());
export const isReminder = (t: Task) => t.reminder?.kind === "standalone" || t.due !== null || t.alertAt !== null;
export const categoryOf = (t: Task) => t.reminder?.category?.trim() ?? "";
export function normalizeHistory(raw: unknown): ReminderHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const entries: ReminderHistoryEntry[] = [];
  for (const value of raw) {
    if (!value || typeof value !== "object") continue;
    const r = value as Partial<ReminderHistoryEntry>;
    if (typeof r.taskId !== "string" || !r.taskId || typeof r.title !== "string" || !r.title.trim() || !validTime(r.completedAt)) continue;
    const entry = { taskId: r.taskId, title: r.title.trim().slice(0,1000), category: typeof r.category === "string" ? r.category.trim().slice(0,80) : "", due: validTime(r.due) ? r.due : null, completedAt: r.completedAt };
    const key = JSON.stringify([entry.taskId,entry.due,entry.completedAt]);
    if (!seen.has(key)) { seen.add(key); entries.push(entry); }
  }
  return entries.sort((a,b)=>b.completedAt-a.completedAt).slice(0,HISTORY_LIMIT);
}
export function recordCompletion(history: ReminderHistoryEntry[] | undefined, task: Task, now: number): ReminderHistoryEntry[] | undefined {
  if (task.done || !isReminder(task) || !validTime(now)) return history;
  return normalizeHistory([{ taskId: task.id, title: task.text, category: categoryOf(task), due: task.due, completedAt: now }, ...(history ?? [])]);
}
export function restoreHistory(raw: unknown, tasks: Task[]): ReminderHistoryEntry[] | undefined {
  if (Array.isArray(raw)) return normalizeHistory(raw);
  const entries = tasks.filter(t=>t.done && isReminder(t) && validTime(t.doneAt)).map(t=>({taskId:t.id,title:t.text,category:categoryOf(t),due:t.due,completedAt:t.doneAt}));
  return entries.length ? normalizeHistory(entries) : undefined;
}
export function categories(tasks: Task[], history: ReminderHistoryEntry[] = []): string[] {
  return [...new Set([...tasks.filter(isReminder).map(categoryOf), ...history.map(h=>h.category)].filter(Boolean))].sort((a,b)=>a.localeCompare(b));
}
