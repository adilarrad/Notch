import { createPersistentAlarm } from "./persistentAlarm";
import { tickNotificationQueue, resolveNotificationBatch, snoozeNotificationBatch, type NotificationQueues } from "./notificationRuntime";
import { toggleTracking, addWorkTime, estimateTime } from "./timeTracking";
import { blockedBy, hasDependencyCycle } from "./taskResources";
import { skipOccurrence } from "./skipOccurrence";
import { shelveTasks, restoreShelved, purgeTrash, rememberUndo, undoTaskAction } from "./taskLifecycle";
import { duplicateTask, moveTasks, type BatchAction } from "./taskBatch";
import { reorderItems } from "./manualOrder";
import { applySubtaskAction, type SubtaskAction } from "./subtaskActions";
import { createStore } from "../../lib/store";
import { alarmRinging } from "../../lib/sound";
import { settings } from "../../settings/store";
import { NO_PROJECT_ID, DEFAULT_PROJECT, nextTask, completeTask, makeReminder, migrate, type Task, type TodoState } from "./model";
import { firstAlert, nextAdvance, reminderSnooze, normalizeReminder, type ReminderMeta } from "./reminder";
import { normalizeRecurrence, type RecurrenceUnit } from "./recurrence";
import { advanced, type Advanced } from "./advanced";
import { dueReminders, nextAlert, wait } from "./schedule";
import { recoverFinalAlerts, recordDeliveries, nextFinalDeadline, deliveryKey } from "./recovery";
import { recordCompletion } from "./history";
import { prepareTaskEdit, type TaskEdit } from "./taskEditor";
import { playReminderSound, preloadReminderSounds, audibleReminderChoices, reminderAlarmPrefs } from "./reminderAudio";
import { tickRepeats, repeatingRule, type RepeatLedger } from "./automaticRepeat";
import { subtaskAlerts, type SubtaskAlert } from "./subtaskAlerts";
const KEY = "notch:todo-projects";
const LEGACY_KEY = "notch:todos";
function readRaw(key: string): unknown {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
const hadState = readRaw(KEY) !== null;
export const todos = createStore<TodoState>({ projects: [DEFAULT_PROJECT], active: DEFAULT_PROJECT.id, tasks: [] }, { persist: "todo-projects" });
todos.set((s) => migrate(hadState ? s : null, hadState ? null : readRaw(LEGACY_KEY), Date.now()));
export const dueTasks = createStore<Task[]>([]);
// Kept separate until the notice actions support nested subtask identities.
export const dueSubtasks = createStore<SubtaskAlert[]>([]);
// Derived display times are separate from the task so a scheduler tick cannot invalidate an editor draft.
export const notificationTimes = createStore<Record<string, number>>({});
const notificationQueues = createStore<NotificationQueues>({}, {persist:"notification-queues-v1"});
function updateNotificationQueue(id:string, update:(raw:unknown)=>NotificationQueues[string]|undefined):boolean {
  const next=update(notificationQueues.get()?.[id]);
  if(!next)return false;
  notificationQueues.set(q=>({...q,[id]:next}));
  check();
  return true;
}
const patchTask = (id: string, p: Partial<Task> | ((t: Task) => Partial<Task>)) =>
  todos.set((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...(typeof p === "function" ? p(t) : p) } : t)) }));
function completeInState(s: TodoState, id: string, now: number): TodoState {
  const task = s.tasks.find(t => t.id === id);
  if (!task || task.done || blockedBy(task,s.tasks).length) return s;
  const history = recordCompletion(s.history, task, now);
  return { ...s, tasks: s.tasks.map(t=>t.id===id?completeTask(t,now):t), ...(history ? { history } : {}) };
}
export const todoActions = {
  toggleTracking: (id:string) => todos.set(s=>({...s,tasks:toggleTracking(s.tasks,id,Date.now())})),
  addWorkTime: (id:string,minutes:number) => patchTask(id,t=>addWorkTime(t,minutes,Date.now())),
  estimateTime: (id:string,minutes:number) => patchTask(id,t=>estimateTime(t,minutes)),
  skipOccurrence: (id:string) => todos.set(s=>{const task=s.tasks.find(t=>t.id===id);if(!task)return s;const next=skipOccurrence(task,Date.now());return next===task?s:{...s,tasks:s.tasks.map(t=>t.id===id?next:t)};}),
  archive: (ids: readonly string[]) => todos.set(s=>rememberUndo(s,shelveTasks(s,ids,"archive",Date.now()),ids,"archive")),
  restore: (id: string) => todos.set(s=>restoreShelved(s,id)),
  purgeTrash: (id?: string) => todos.set(s=>purgeTrash(s,id)),
  undo: () => todos.set(undoTaskAction),
  batch: (ids: readonly string[], action: BatchAction, projectId?: string) => todos.set(s => {
    const selected = new Set(ids);
    const existing = s.tasks.filter(t => selected.has(t.id));
    if (!existing.length) return s;
    const now = Date.now();
    if (action === "done") return rememberUndo(s, existing.reduce((state, task) => completeInState(state, task.id, now), s), ids, "completion");
    if (action === "move") return projectId ? moveTasks(s, ids, projectId) : s;
    if (action === "delete") return rememberUndo(s,shelveTasks(s,ids,"trash",now),ids,"deletion");
    return { ...s, tasks: [...existing.map(t => duplicateTask(t, now, () => crypto.randomUUID())), ...s.tasks] };
  }),
  reorderTasks: (source: string, target: string, visible: readonly string[]) => todos.set(s => {
    const tasks = reorderItems(s.tasks, source, target, visible);
    return tasks === s.tasks ? s : { ...s, tasks };
  }),
  reorderSubtasks: (parentId: string, source: string, target: string) => patchTask(parentId, t => {
    if (!t.advanced) return {};
    const subtasks = reorderItems(t.advanced.subtasks, source, target);
    return subtasks === t.advanced.subtasks ? {} : { advanced: { ...t.advanced, subtasks } };
  }),
  actOnSubtask: (parentId: string, subtaskId: string, action: SubtaskAction, minutes?: number) => patchTask(parentId, t => {
    if (t.done || !t.advanced) return {};
    return { advanced: { ...t.advanced, subtasks: t.advanced.subtasks.map(sub => sub.id === subtaskId ? applySubtaskAction(sub, action, Date.now(), minutes) : sub) } };
  }),
  clearReminderHistory: () => todos.set(s=>({...s,history:[]})),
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
      const changed = t.due !== due || JSON.stringify(t.reminder?.advanceMinutes ?? []) !== JSON.stringify(reminder?.advanceMinutes ?? []) || JSON.stringify(t.reminder?.notificationSchedule) !== JSON.stringify(reminder?.notificationSchedule);
      return { text: text.trim(), due, alertAt: t.done || reminder?.notificationSchedule ? null : changed ? firstAlert(due, reminder, Date.now()) : t.alertAt, reminder, advanced: { ...advanced(t.advanced), repeat: "none" } };
    });
  },
  setReminderOptions: (id: string, options: Partial<Omit<ReminderMeta, "kind" | "recurrence">>) => patchTask(id, t => {
    const reminder = normalizeReminder({ ...t.reminder, ...options, kind: t.reminder?.kind ?? "task" });
    const changed = JSON.stringify(t.reminder?.advanceMinutes ?? []) !== JSON.stringify(reminder?.advanceMinutes ?? []) || JSON.stringify(t.reminder?.notificationSchedule) !== JSON.stringify(reminder?.notificationSchedule);
    return { reminder, ...(changed ? { alertAt: t.done ? null : firstAlert(t.due, reminder, Date.now()) } : {}) };
  }),
  setRecurrence: (id: string, unit: RecurrenceUnit | "none", interval = 1) => patchTask(id, t => {
    const recurrence = unit === "none" || t.due === null ? undefined : normalizeRecurrence({ unit, interval, anchor: t.due });
    if (unit !== "none" && !recurrence) return {};
    return { reminder: normalizeReminder({ ...t.reminder, recurrence }), advanced: { ...advanced(t.advanced), repeat: "none" } };
  }),
  pauseRepeat: (id: string, paused: boolean) => patchTask(id, t => {
    const recurrence = repeatingRule(t);
    if ((!recurrence && !t.reminder?.notificationSchedule) || t.done) return {};
    return { reminder: normalizeReminder({ ...t.reminder, recurrence, repeatPaused: paused }), advanced: { ...advanced(t.advanced), repeat: "none" } };
  }),
  patch: (id: string, p: Partial<Pick<Task, "text" | "starred" | "color">>) => patchTask(id, p),
  remove: (id: string) => todos.set(s=>rememberUndo(s,shelveTasks(s,[id],"trash",Date.now()),[id],"deletion")),
  setDue: (id: string, due: number | null) => patchTask(id, (t) => ({ due, alertAt: t.done ? null : firstAlert(due, t.reminder, Date.now()), ...(t.reminder?.recurrence ? { reminder: normalizeReminder({ ...t.reminder, recurrence: due === null ? undefined : { ...t.reminder.recurrence, anchor: due === t.due ? t.reminder.recurrence.anchor : due } }) } : {}), ...(due === null && t.advanced ? { advanced: { ...t.advanced, repeat: "none" as const } } : {}) })),
  /** Commit a new task only after the full editor validates. No placeholder enters the scheduler. */
  createTaskEditor(id: string, projectId: string, edit: TaskEdit): boolean {
    const now=Date.now();
    let created=false;
    todos.set(s=>{
      if (projectId !== NO_PROJECT_ID && !s.projects.some(p=>p.id===projectId) || s.tasks.some(t=>t.id===id) || (s.shelved??[]).some(e=>e.task.id===id)) return s;
      const draft: Task={id,projectId,text:"",done:false,starred:false,color:null,due:null,alertAt:null,createdAt:now,doneAt:null};
      const updated=prepareTaskEdit(draft,edit,now);
      if (!updated || hasDependencyCycle(id,updated.advanced?.dependencies??[],[...s.tasks,...(s.shelved??[]).map(e=>e.task)]) || (edit.progress==="completed" && blockedBy(updated,s.tasks).length)) return s;
      created=true;
      const next={...s,tasks:[updated,...s.tasks]};
      return edit.progress==="completed" ? rememberUndo(next,completeInState(next,id,now),[id],"completion") : next;
    });
    return created;
  },
  saveTaskEditor(id: string, edit: TaskEdit, projectId?: string): boolean {
    const now=Date.now();
    let saved=false;
    todos.set(s=>{
      const original=s.tasks.find(t=>t.id===id);
      if (!original || (projectId!==undefined && projectId !== NO_PROJECT_ID && !s.projects.some(p=>p.id===projectId))) return s;
      const updated=prepareTaskEdit(projectId===undefined?original:{...original,projectId},edit,now);
      if (!updated || hasDependencyCycle(id,updated.advanced?.dependencies??[],[...s.tasks,...(s.shelved??[]).map(e=>e.task)]) || (edit.progress==="completed" && !original.done && blockedBy(updated,s.tasks).length)) return s;
      saved=true;
      const next={...s,tasks:s.tasks.map(t=>t.id===id?updated:t)};
      return edit.progress==="completed" && !updated.done ? rememberUndo(next,completeInState(next,id,now),[id],"completion") : next;
    });
    return saved;
  },
  saveAdvanced: (id: string, text: string, a: Advanced, due: number | null) => {
    if (!text.trim() || (due !== null && !Number.isFinite(due))) return;
    patchTask(id, (t) => ({ text: text.trim(), advanced: { ...advanced(a), ...(due === null ? { repeat: "none" as const } : {}) }, due, alertAt: t.done ? null : t.due === due ? t.alertAt : firstAlert(due, t.reminder, Date.now()), ...(t.reminder?.recurrence ? { reminder: normalizeReminder({ ...t.reminder, recurrence: due === null || a.repeat !== "none" ? undefined : { ...t.reminder.recurrence, anchor: due === t.due ? t.reminder.recurrence.anchor : due } }) } : {}) }));
  },
  toggleDone: (id: string) => todos.set(s=>{
    const t=s.tasks.find(t=>t.id===id);
    if(!t) return s;
    const now=Date.now();
    if(!t.done) return rememberUndo(s,completeInState(s,id,now),[id],"completion");
    return {...s,tasks:s.tasks.map(x=>x.id===id?{...x,done:false,doneAt:null,alertAt:x.due!==null&&x.due>now?firstAlert(x.due,x.reminder,now):null}:x)};
  }),
  done: (id: string) => todos.set(s=>rememberUndo(s,completeInState(s,id,Date.now()),[id],"completion")),
  doneNext: () => todos.set(s=>{const next=nextTask(s.tasks,s.active);return next?rememberUndo(s,completeInState(s,next.id,Date.now()),[next.id],"completion"):s;}),
  snooze: (id: string, minutes?: number): boolean => {
    const task=todos.get().tasks.find(t=>t.id===id);
    if(!task||task.done)return false;
    if(task.reminder?.notificationSchedule)return updateNotificationQueue(id,q=>snoozeNotificationBatch(task,q,Date.now(),minutes??task.reminder?.snoozeMinutes??10));
    patchTask(id,t=>({alertAt:reminderSnooze(t.due,t.alertAt,Date.now(),minutes??t.reminder?.snoozeMinutes??10)}));
    return true;
  },
  // The habit option affects only the notification's Done button, not completing a task from its task list.
  completeAlert: (id:string):void => {
    const task=todos.get().tasks.find(t=>t.id===id);
    if(!task||task.done||blockedBy(task,todos.get().tasks).length)return;
    if(task.reminder?.notificationSchedule?.completion==="notification") {
      updateNotificationQueue(id,q=>resolveNotificationBatch(task,q,Date.now(),false));
    } else todoActions.done(id);
  },
  acknowledgeAlert: (id: string): void => {
    const alert=[...dueTasks.get(),...dueSubtasks.get()].find(t=>t.id===id);
    if(!alert) return;
    const task=todos.get().tasks.find(t=>t.id===id);
    if(task?.reminder?.notificationSchedule){updateNotificationQueue(id,q=>resolveNotificationBatch(task,q,Date.now(),true));return;}
    // Advance reminders retain their existing next-deadline behavior.
    if(!("parentId" in alert) && nextAdvance(alert.due,alert.alertAt,alert.reminder,Date.now())!==null) {
      todoActions.acknowledgeAdvance(id); return;
    }
    acknowledged.set(keys=>[...new Set([...keys,deliveryKey(alert)])]);
    check();
  },
  acknowledgeAdvance: (id: string) => patchTask(id, t => {
    const next = nextAdvance(t.due, t.alertAt, t.reminder, Date.now());
    return t.done || next === null ? {} : { alertAt: next };
  }),
  clearDone: (projectId: string) => todos.set(s=>{const ids=s.tasks.filter(t=>t.projectId===projectId&&t.done).map(t=>t.id);return rememberUndo(s,shelveTasks(s,ids,"trash",Date.now()),ids,"deletion");}),
  addProject(name: string) { const id = crypto.randomUUID(); todos.set((s) => ({ ...s, projects: [...s.projects, { id, name }], active: id })); },
  renameProject: (id: string, name: string) => todos.set((s) => ({ ...s, projects: s.projects.map((p) => (p.id === id ? { ...p, name } : p)) })),
  removeProject: (id: string) => todos.set((s) => { if (!s.projects.some(p=>p.id===id)) return s; const projects = s.projects.filter((p) => p.id !== id); const ids=s.tasks.filter(t=>t.projectId===id).map(t=>t.id); return { ...shelveTasks(s,ids,"trash",Date.now()), projects, active: s.active === id ? (projects[0]?.id ?? NO_PROJECT_ID) : s.active }; }),
  setActive: (id: string) => todos.set((s) => ({ ...s, active: id })),
};
// One scheduler. Outstanding alerts remain on the task; the separate delivery ledger
// remembers only which current notifications were presented, not their text.
const delivered = createStore<string[]>([], { persist: "reminder-delivery-v1" });
const repeatLedger = createStore<RepeatLedger>({}, { persist: "reminder-repeat-v1" });
const acknowledged = createStore<string[]>([], { persist: "reminder-acknowledged-v1" });
const persistentAlarm = createPersistentAlarm({
  busy: alarmRinging,
  play: choices=>playReminderSound(choices),
  schedule(callback,delay){ const timer=window.setTimeout(callback,delay); return ()=>window.clearTimeout(timer); },
});
let timeout: number | undefined;
let lastKey = "";
let lastSubtaskKey = "";
let started = false;
let firstNotificationCheck=true;
function check() {
  window.clearTimeout(timeout);
  const now = Date.now();
  const { tasks, shelved=[] } = todos.get();
  const s = settings.get();
  const on = s.tools.some(t => (t.id === "todos" || t.id === "surreminders") && t.enabled);
  const recovered = on ? recoverFinalAlerts(tasks, now) : tasks;
  if (recovered !== tasks) {
    // The synchronous store subscription runs check again using the recovered state.
    todos.set(state => ({ ...state, tasks: recovered }));
    return;
  }
  const nested = subtaskAlerts(tasks);
  const all = [...tasks.filter(t=>!t.reminder?.notificationSchedule), ...nested];
  const enabled = all.filter(t => !t.reminder?.repeatPaused);
  const scheduled:Task[]=[];
  let notificationNext=Infinity;
  if(on){
    const previous=notificationQueues.get();
    const queues:NotificationQueues={};
    const times:Record<string,number>={};
    for(const task of tasks){
      if(!task.reminder?.notificationSchedule)continue;
      const result=tickNotificationQueue(task,previous?.[task.id],now,firstNotificationCheck);
      if(result.queue)queues[task.id]=result.queue;
      if(result.alert)scheduled.push(result.alert);
      if(result.displayAt!==null)times[task.id]=result.displayAt;
      if(result.nextAt!==null)notificationNext=Math.min(notificationNext,result.nextAt);
    }
    // Archived/trashed tasks remain suspended. Restoring them starts at the next slot.
    for(const entry of shelved){
      const task=entry.task, prior=previous?.[task.id];
      if(prior&&task.reminder?.notificationSchedule)queues[task.id]={...prior,pending:[],active:[],suspended:true,checkedAt:now};
    }
    // Persist the generation cursor and pending batch together before presenting it.
    notificationQueues.set(queues);
    if(JSON.stringify(times)!==JSON.stringify(notificationTimes.get()))notificationTimes.set(times);
    firstNotificationCheck=false;
  }else if(Object.keys(notificationTimes.get()).length)notificationTimes.set({});
  const outstanding = on ? dueReminders(enabled, now) : [];
  const repeats = on ? tickRepeats(all, repeatLedger.get(), now) : null;
  if (repeats && JSON.stringify(repeats.ledger) !== JSON.stringify(repeatLedger.get())) repeatLedger.set(repeats.ledger);
  const activeKeys=new Set(all.filter(t=>!t.done&&t.alertAt!==null).map(deliveryKey));
  const repeated=new Set(repeats?.freshIds??[]);
  const reactivated=new Set(outstanding.filter(t=>repeated.has(t.id)).map(deliveryKey));
  const savedAck=acknowledged.get();
  const previousAck=Array.isArray(savedAck)?savedAck:[];
  const ackKeys=previousAck.filter(k=>activeKeys.has(k)&&!reactivated.has(k));
  if(JSON.stringify(ackKeys)!==JSON.stringify(savedAck)) acknowledged.set(ackKeys);
  const ackSet=new Set(ackKeys);
  const due=[...outstanding.filter(t=>!ackSet.has(deliveryKey(t))),...scheduled].sort((a,b)=>(a.alertAt??Infinity)-(b.alertAt??Infinity));
  const delivery = recordDeliveries(all, outstanding, delivered.get());
  if (JSON.stringify(delivery.keys) !== JSON.stringify(delivered.get())) delivered.set(delivery.keys);
  const choices=due.map(t=>t.reminder?.alarmSound);
  persistentAlarm.update(on&&s.productivity.reminderSound&&audibleReminderChoices(choices)?choices:[]);
  const nestedIds = new Set(nested.map(t => t.id));
  const parentDue = due.filter(t => !nestedIds.has(t.id));
  const childDue = nested.filter(t => due.some(x => x.id === t.id));
  const key = JSON.stringify(parentDue);
  if (key !== lastKey) { lastKey = key; dueTasks.set(parentDue); }
  const subtaskKey = JSON.stringify(childDue);
  if (subtaskKey !== lastSubtaskKey) { lastSubtaskKey = subtaskKey; dueSubtasks.set(childDue); }
  const next = Math.min(nextAlert(enabled, now) ?? Infinity, nextFinalDeadline(enabled, now) ?? Infinity, repeats?.next ?? Infinity, notificationNext);
  const delay = on ? wait(Number.isFinite(next) ? next : null, now) : null;
  if (delay !== null) timeout = window.setTimeout(check, delay + 20);
}
export function startTodoReminders() {
  if (started) return;
  started = true;
  preloadReminderSounds();
  todos.subscribe(check);
  settings.subscribe(check);
  reminderAlarmPrefs.subscribe(check);
  window.addEventListener("focus", check);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
  check();
}
