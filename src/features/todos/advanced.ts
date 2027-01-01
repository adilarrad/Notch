import { normalizeAttachments, normalizeLinks, normalizeDependencies, type Attachment, type TaskLink } from "./taskResources.ts";
import { normalizeTags } from "./taskTags.ts";
import { normalizeSubtaskSchedule, type SubtaskSchedule } from "./subtaskSchedule.ts";
export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type Priority = typeof PRIORITIES[number];
export const REPEATS = ["none", "daily", "weekly", "monthly"] as const;
export type Repeat = typeof REPEATS[number];
export interface Subtask { id: string; text: string; done: boolean; inProgress?: true; schedule?: SubtaskSchedule }
export interface Advanced { priority: Priority; description: string; subtasks: Subtask[]; repeat: Repeat; tags?: string[]; dependencies?: string[]; attachments?: Attachment[]; links?: TaskLink[] }
export function advanced(raw: unknown): Advanced {
  const a = raw && typeof raw === "object" ? raw as Partial<Advanced> : {};
  const subtasks: Subtask[] = [];
  const ids = new Set<string>();
  if (Array.isArray(a.subtasks)) for (const s of a.subtasks) {
    if (!s || typeof s.id !== "string" || !s.id || ids.has(s.id) || typeof s.text !== "string" || !s.text.trim()) continue;
    ids.add(s.id);
    const done = s.done === true;
    const schedule = normalizeSubtaskSchedule(s.schedule, done);
    subtasks.push({ id: s.id, text: s.text.slice(0, 300), done,
      ...(!done && s.inProgress === true ? { inProgress: true as const } : {}),
      ...(schedule ? { schedule } : {}) });
    if (subtasks.length === 50) break;
  }
  const tags = normalizeTags(a.tags);
  const dependencies=normalizeDependencies(a.dependencies),attachments=normalizeAttachments(a.attachments),links=normalizeLinks(a.links);
  return { ...(dependencies.length?{dependencies}:{}),...(attachments.length?{attachments}:{}),...(links.length?{links}:{}), ...(tags.length ? { tags } : {}), priority: PRIORITIES.includes(a.priority as Priority) ? a.priority! : "normal", description: typeof a.description === "string" ? a.description.slice(0, 8000) : "", subtasks, repeat: REPEATS.includes(a.repeat as Repeat) ? a.repeat! : "none" };
}
export function nextOccurrence(due: number | null, repeat: Repeat, now: number): number | null {
  if (due === null || repeat === "none" || !Number.isFinite(due) || !Number.isFinite(now)) return null;
  const d = new Date(due), n = new Date(now);
  if (!Number.isFinite(d.getTime()) || !Number.isFinite(n.getTime())) return null;
  if (repeat === "monthly") {
    let step = Math.max(1, (n.getFullYear() - d.getFullYear()) * 12 + n.getMonth() - d.getMonth());
    const at = (k: number) => {
      const x = new Date(d); x.setDate(1); x.setMonth(d.getMonth() + k);
      const end = new Date(x); end.setMonth(end.getMonth() + 1, 0);
      x.setDate(Math.min(d.getDate(), end.getDate())); return x.getTime();
    };
    let result = at(step); if (result <= now) result = at(++step);
    return Number.isFinite(result) && result > now ? result : null;
  }
  const stride = repeat === "weekly" ? 7 : 1;
  const days = Math.floor((Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) - Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  let step = Math.max(1, Math.floor(days / stride));
  const at = (k: number) => { const x = new Date(d); x.setDate(d.getDate() + k * stride); return x.getTime(); };
  let result = at(step); if (result <= now) result = at(++step);
  return Number.isFinite(result) && result > now ? result : null;
}
export function localDateTime(at: number | null): string {
  if (at === null) return "";
  const d = new Date(at); if (!Number.isFinite(d.getTime())) return "";
  const p = (v: number) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
