import { stopTracking } from "./timeTracking.ts";
import { NO_PROJECT_ID, type Task, type TodoState } from "./model.ts";
import type { ReminderHistoryEntry } from "./history.ts";
export type Shelf = "archive" | "trash";
export interface ShelvedTask { task: Task; shelf: Shelf; at: number; index: number }
interface UndoItem { before: Task; index: number; after?: Task; shelved?: ShelvedTask }
export interface TaskUndo { label: string; items: UndoItem[]; historyAdded: ReminderHistoryEntry[] }
const equal = (a: unknown,b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const historyKey = (h: ReminderHistoryEntry) => JSON.stringify([h.taskId,h.due,h.completedAt]);
export function shelveTasks(s: TodoState, ids: readonly string[], shelf: Shelf, now: number): TodoState {
  const selected = new Set(ids);
  const entries = s.tasks.flatMap((task,index) => selected.has(task.id) ? [{task:stopTracking(task,now),shelf,at:now,index}] : []);
  if (!entries.length) return s;
  return {...s,tasks:s.tasks.filter(t=>!selected.has(t.id)),shelved:[...entries,...(s.shelved??[])]};
}
function insertTask(tasks: Task[], task: Task, index: number, projects: TodoState["projects"]): Task[] {
  const result=[...tasks];
  result.splice(Math.min(Math.max(0,index),result.length),0,(task.projectId===NO_PROJECT_ID||projects.some(p=>p.id===task.projectId))?task:{...task,projectId:projects[0]?.id??NO_PROJECT_ID});
  return result;
}
export function restoreShelved(s: TodoState,id:string): TodoState {
  const entry=s.shelved?.find(e=>e.task.id===id);
  if(!entry || s.tasks.some(t=>t.id===id))return s;
  return {...s,tasks:insertTask(s.tasks,entry.task,entry.index,s.projects),shelved:s.shelved?.filter(e=>e.task.id!==id)};
}
export function purgeTrash(s:TodoState,id?:string):TodoState {
  return {...s,shelved:(s.shelved??[]).filter(e=>e.shelf!=="trash" || (id!==undefined&&e.task.id!==id))};
}
/** Capture only affected records, never rewind unrelated edits or alarm actions. */
export function rememberUndo(before:TodoState,after:TodoState,ids:readonly string[],label:string):TodoState {
  const selected=new Set(ids);
  const items=before.tasks.flatMap((task,index)=>{
    if(!selected.has(task.id))return [];
    const next=after.tasks.find(t=>t.id===task.id);
    const shelved=after.shelved?.find(e=>e.task.id===task.id);
    const stopped = next?.tracking ?? shelved?.task.tracking;
    const prior = task.tracking?.started !== undefined && stopped?.started === undefined ? {...task,tracking:stopped} : task;
    return equal(task,next)||(!next&&!shelved)?[]:[{before:prior,index,after:next,shelved}];
  });
  if(!items.length)return after;
  const old=new Set((before.history??[]).map(historyKey));
  const affected=new Set(items.map(i=>i.before.id));
  return {...after,undo:{label,items,historyAdded:(after.history??[]).filter(h=>affected.has(h.taskId)&&!old.has(historyKey(h)))}};
}
export function canUndo(s:TodoState):boolean {
  return !!s.undo?.items.length && s.undo.items.every(i=>equal(s.tasks.find(t=>t.id===i.before.id),i.after)&&equal(s.shelved?.find(e=>e.task.id===i.before.id),i.shelved));
}
export function undoTaskAction(s:TodoState):TodoState {
  if(!s.undo||!canUndo(s))return s;
  let tasks=[...s.tasks];
  const ids=new Set(s.undo.items.map(i=>i.before.id));
  for(const item of [...s.undo.items].sort((a,b)=>a.index-b.index)){
    if(item.after)tasks=tasks.map(t=>t.id===item.before.id?item.before:t);
    else tasks=insertTask(tasks,item.before,item.index,s.projects);
  }
  const added=new Set(s.undo.historyAdded.map(historyKey));
  const next={...s,tasks,shelved:(s.shelved??[]).filter(e=>!ids.has(e.task.id)),...(s.history?{history:s.history.filter(h=>!added.has(historyKey(h)))}:{})};
  delete next.undo;
  return next;
}
