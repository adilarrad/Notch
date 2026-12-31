import type { Task, TodoState } from "./model.ts";
import type { SubtaskAlert } from "./subtaskAlerts.ts";
export function isSubtaskAlert(task: Task): task is SubtaskAlert {
  return "parentId" in task && "subtaskId" in task && typeof task.parentId === "string" && typeof task.subtaskId === "string";
}
export function reminderTitle(task: Task, state: Pick<TodoState, "projects" | "tasks">): string {
  const child = isSubtaskAlert(task);
  const parent = child ? state.tasks.find(t => t.id === task.parentId) : undefined;
  const project = task.reminder?.kind === "standalone" ? undefined : state.projects.find(p=>p.id===task.projectId)?.name;
  return [project, parent?.text, task.text].map(s=>s?.trim()).filter(Boolean).join(" · ");
}
