import { advanced } from "./advanced.ts";
import { migrate, type Task } from "./model.ts";
import { duplicateTask } from "./taskBatch.ts";
import { normalizeNotificationSchedule } from "./notificationSchedule.ts";
import { firstAlert, normalizeReminder } from "./reminder.ts";
export interface TaskTemplate { id: string; name: string; task: Task }
const validDate = (n: unknown): n is number => typeof n === "number" && Number.isFinite(new Date(n).getTime());
export function templateAnchor(task: Task): number | null {
  const notification=task.reminder?.notificationSchedule;
  const dates = [task.due,notification?.cadence.kind!=="none"?notification?.startAt:undefined,notification?.cadence.kind==="single"?notification.cadence.at:undefined, ...(task.advanced?.subtasks ?? []).map(s=>s.schedule?.due)].filter(validDate);
  return dates.length ? Math.min(...dates) : null;
}
export function makeTemplate(task: Task, id: string, name: string): TaskTemplate | null {
  if (!id || !name.trim() || !task.text.trim()) return null;
  const copy: Task = {...task, advanced:advanced(task.advanced)};
  const reminder = normalizeReminder(task.reminder);
  if (reminder) {delete reminder.calendarOrigin; copy.reminder=reminder;}
  return {id,name:name.trim().slice(0,80),task:copy};
}
export function normalizeTemplates(raw: unknown): TaskTemplate[] {
  if (!Array.isArray(raw)) return [];
  const result: TaskTemplate[] = [], seen=new Set<string>();
  for (const value of raw) {
    if (!value || typeof value.id!=="string" || typeof value.name!=="string" || seen.has(value.id)) continue;
    const task=migrate(null,[value.task],0).tasks[0];
    if (!task) continue;
    const template=makeTemplate(task,value.id,value.name);
    if (template) {seen.add(template.id);result.push(template);}
    if (result.length>=100) break;
  }
  return result;
}
/** Create an independent pending task. Scheduled dates are offset from a newly selected earliest deadline. */
export function instantiateTemplate(template: TaskTemplate, projectId: string, start: number | null, now: number, newId:()=>string): Task | null {
  const anchor=templateAnchor(template.task);
  if (!projectId || (anchor!==null && (!validDate(start) || start<=now))) return null;
  const delta=anchor===null?0:start!-anchor;
  const copy=duplicateTask(template.task,now,newId);
  copy.text=template.task.text; copy.projectId=projectId;
  if (copy.due!==null) {
    copy.due+=delta;
    if (!validDate(copy.due)) return null;
  }
  if (copy.reminder) {
    delete copy.reminder.repeatPaused;
    const schedule=copy.reminder.notificationSchedule;
    if(schedule){
      const shifted=normalizeNotificationSchedule({...schedule,startAt:schedule.startAt+delta,endAt:schedule.endAt===undefined?undefined:schedule.endAt+delta,referenceDue:schedule.referenceDue===undefined?undefined:schedule.referenceDue+delta,cadence:schedule.cadence.kind==="single"?{kind:"single",at:schedule.cadence.at+delta}:schedule.cadence});
      if(!shifted)return null;
      copy.reminder.notificationSchedule=shifted;
    }
    if (copy.reminder.recurrence && copy.due!==null) copy.reminder.recurrence={...copy.reminder.recurrence,anchor:copy.due,...(copy.reminder.recurrence.until!==undefined?{until:copy.reminder.recurrence.until+delta}:{})};
  }
  copy.alertAt=firstAlert(copy.due,copy.reminder,now);
  for (const sub of copy.advanced?.subtasks ?? []) {
    if (!sub.schedule) continue;
    const due=sub.schedule.due+delta;
    if (!validDate(due)) return null;
    sub.schedule={...sub.schedule,due,alertAt:due};
    delete sub.schedule.repeatPaused;
    if (sub.schedule.recurrence) sub.schedule.recurrence={...sub.schedule.recurrence,anchor:due,...(sub.schedule.recurrence.until!==undefined?{until:sub.schedule.recurrence.until+delta}:{})};
  }
  return copy;
}
