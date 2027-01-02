import type { Task } from "./model.ts";
import { normalizeNotificationSchedule, makeNotificationOccurrence, type NotificationOccurrence, type NotificationSchedule } from "./notificationSchedule.ts";
import { nextScheduledNotification } from "./notificationRecovery.ts";
import { earliestNotificationDelivery, minimumNotificationGap } from "./notificationGap.ts";

/** One durable queue per task and schedule cycle. Persist before showing or sounding alerts.
 * Cursor identifies the last original generated time; the queue contains only unresolved alerts. */
export interface NotificationQueue {
  key: string;
  cursor: number;
  pending: NotificationOccurrence[];
  active: string[];
  lastDeliveredAt: number | null;
  lastDeliveredIds: string[];
  priorDeliveredAt: number | null;
  checkedAt: number;
  suspended?: true;
}
export type NotificationQueues = Record<string, NotificationQueue>;
const validDate = (n: unknown): n is number => typeof n==="number" && Number.isFinite(new Date(n).getTime());
export function effectiveNotificationSchedule(task:Task):NotificationSchedule|undefined {
  const s=normalizeNotificationSchedule(task.reminder?.notificationSchedule);
  if(!s||s.cadence.kind==="none")return;
  if(s.cadence.kind==="single"&&s.referenceDue!==undefined&&task.due!==null&&task.reminder?.recurrence){
    return normalizeNotificationSchedule({...s,cadence:{kind:"single",at:s.cadence.at+task.due-s.referenceDue}});
  }
  if(s.cadence.kind==="before-deadline"&&task.due===null)return;
  return s;
}
function keyFor(task:Task,s:NotificationSchedule):string {
  return JSON.stringify([s,task.reminder?.recurrence||s.cadence.kind==="before-deadline"?task.due:null]);
}
function init(task:Task,s:NotificationSchedule,now:number,previous?:NotificationQueue):NotificationQueue {
  // Creation can take longer than a minute. Avoid replaying history before a task existed.
  const cursor=previous?Math.max(s.startAt-1,now-1):Math.max(s.startAt-1,task.createdAt-60000);
  return {key:keyFor(task,s),cursor,pending:[],active:[],lastDeliveredAt:null,lastDeliveredIds:[],priorDeliveredAt:null,checkedAt:now};
}
function readQueue(raw:unknown,taskId:string):NotificationQueue|undefined {
  if(!raw||typeof raw!=="object")return;
  const q=raw as NotificationQueue;
  if(typeof q.key!=="string"||!validDate(q.cursor)||!validDate(q.checkedAt)||!Array.isArray(q.pending)||!Array.isArray(q.active)||!Array.isArray(q.lastDeliveredIds))return;
  const seen=new Set<string>();
  const pending=q.pending.filter(o=>o&&typeof o.id==="string"&&o.taskId===taskId&&validDate(o.scheduledAt)&&validDate(o.alertAt)&&o.status==="pending"&&!seen.has(o.id)&&(seen.add(o.id),true));
  const ids=new Set(pending.map(o=>o.id));
  return {...q,pending,active:q.active.filter(id=>ids.has(id)),lastDeliveredAt:validDate(q.lastDeliveredAt)?q.lastDeliveredAt:null,priorDeliveredAt:validDate(q.priorDeliveredAt)?q.priorDeliveredAt:null,lastDeliveredIds:q.lastDeliveredIds.filter(id=>typeof id==="string")};
}
function allowedOriginal(s:NotificationSchedule,at:number):number|null {
  // Fixed/random schedules already respect the window. For a regular cadence,
  // defer to opening time instead of ringing during quiet hours.
  return earliestNotificationDelivery(s,at,null);
}
function nextOriginal(task:Task,s:NotificationSchedule,q:NotificationQueue):number|null {
  return nextScheduledNotification(s,q.cursor,JSON.stringify([task.id,q.key]),task.due);
}
function earliestFor(s:NotificationSchedule,q:NotificationQueue,o:NotificationOccurrence):number {
  // A snoozed re-alert is not a new independent occurrence. Do not impose the
  // gap from its own previous ring; still enforce the gap from other alerts.
  const last=q.lastDeliveredIds.includes(o.id)?q.priorDeliveredAt:q.lastDeliveredAt;
  return Math.max(o.alertAt,last===null?-Infinity:last+minimumNotificationGap(s));
}
export function tickNotificationQueue(task:Task,raw:unknown,now:number,resume=false):{queue:NotificationQueue|undefined; alert:Task|null; nextAt:number|null; displayAt:number|null; more:boolean} {
  const s=effectiveNotificationSchedule(task),old=readQueue(raw,task.id);
  if(!s)return {queue:undefined,alert:null,nextAt:null,displayAt:null,more:false};
  if(task.done||task.reminder?.repeatPaused){
    const q=old??init(task,s,now);
    return {queue:{...q,suspended:true,pending:[],active:[],checkedAt:now},alert:null,nextAt:null,displayAt:null,more:false};
  }
  const same=old&&old.key===keyFor(task,s)&&!old.suspended;
  let q=same?old:init(task,s,now,old);
  const offline=!!same&&(resume||now-q.checkedAt>90000);
  const pending=[...q.pending];
  const known=new Set(pending.map(o=>o.id));
  let more=false;
  // Page over past occurrences and retain one future occurrence for accurate
  // snooze/follow-up planning. Cursor advances atomically with the queue.
  let cursor=q.cursor;
  const seed=JSON.stringify([task.id,q.key]);
  for(let i=0;i<256;i++){
    if(cursor>now)break;
    const at=nextScheduledNotification(s,cursor,seed,task.due);
    if(at===null)break;
    cursor=at;
    const slot=allowedOriginal(s,at);
    if(slot!==null){
      const o=makeNotificationOccurrence(task.id,q.key,at);
      if(!known.has(o.id)){pending.push({...o,alertAt:slot});known.add(o.id);}
    }
    if(i===255&&cursor<=now)more=true;
    if(at>now)break;
  }
  const active=new Set(q.active);
  const retained=pending.filter(o=>active.has(o.id)||!offline||s.recoverMissed||o.alertAt>=now||o.alertAt<=q.checkedAt);
  q={...q,cursor,pending:retained,checkedAt:now,active:q.active.filter(id=>retained.some(o=>o.id===id))};
  const already=new Set(q.active);
  const ring:NotificationOccurrence[]=[];
  let nextAt:number|null=null;
  const next=(at:number)=>{if(Number.isFinite(at))nextAt=nextAt===null?at:Math.min(nextAt,at);};
  // Ordinary occurrences remain independent. An outstanding alarm retains its
  // own batch until answered; only missed notifications are coalesced on resume.
  const candidates=q.pending.filter(o=>!already.has(o.id)).map(o=>({o,at:earliestFor(s,q,o)})).sort((a,b)=>a.at-b.at||a.o.scheduledAt-b.o.scheduledAt);
  for(const {o,at:rawAt} of candidates){
    const missed=offline&&s.recoverMissed&&o.alertAt<now;
    let at=rawAt;
    const adjusted=earliestNotificationDelivery(s,at,null);
    if(!missed && adjusted!==null)at=adjusted;
    // A valid already-scheduled alert can be recovered even after the end date.
    else if(adjusted===null && !s.recoverMissed && at>now)continue;
    if(at<=now && (!already.size||missed) && (!ring.length||missed))ring.push(o);
    else if(at>now)next(at);
  }
  if(ring.length){
    const ids=ring.map(o=>o.id);
    const sameBatch=ids.every(id=>q.lastDeliveredIds.includes(id));
    q={...q,active:[...q.active,...ids],priorDeliveredAt:sameBatch?q.priorDeliveredAt:q.lastDeliveredAt,lastDeliveredAt:now,lastDeliveredIds:ids};
  }
  const activeAt=q.pending.filter(o=>q.active.includes(o.id)).reduce((at,o)=>Math.min(at,o.alertAt),Infinity);
  const alert=Number.isFinite(activeAt)?{...task,alertAt:activeAt}:null;
  if(more)next(now+20);
  else {const upcoming=nextOriginal(task,s,q);if(upcoming!==null)next(upcoming);}
  const future=q.pending.filter(o=>!q.active.includes(o.id)).map(o=>earliestNotificationDelivery(s,earliestFor(s,q,o),null)??earliestFor(s,q,o));
  const displayAt=alert?.alertAt??(future.length?Math.min(...future):null);
  return {queue:q,alert,nextAt,displayAt,more};
}

/** Acknowledge/Done resolves the whole visible batch. Only acknowledgment can
 * create a follow-up; any earlier ordinary notification already suffices. */
export function resolveNotificationBatch(task:Task,raw:unknown,now:number,acknowledge:boolean):NotificationQueue|undefined {
  const q=readQueue(raw,task.id),s=effectiveNotificationSchedule(task);
  if(!q||!s||q.key!==keyFor(task,s)||!q.active.length)return undefined;
  const pending=q.pending.filter(o=>!q.active.includes(o.id));
  if(acknowledge&&s.repeatUntilDoneMinutes!==undefined){
    const at=earliestNotificationDelivery(s,now+s.repeatUntilDoneMinutes*60000,q.lastDeliveredAt);
    const upcoming=nextOriginal(task,s,q);
    if(at!==null&&!pending.some(o=>o.alertAt<=at)&&(upcoming===null||upcoming>at)){
      pending.push(makeNotificationOccurrence(task.id,JSON.stringify([q.key,"followup"]),at));
    }
  }
  return {...q,pending,active:[]};
}
export function snoozeNotificationBatch(task:Task,raw:unknown,now:number,minutes:number):NotificationQueue|undefined {
  const q=readQueue(raw,task.id),s=effectiveNotificationSchedule(task);
  if(!q||!s||q.key!==keyFor(task,s)||!q.active.length||!Number.isInteger(minutes)||minutes<1||minutes>1440)return;
  const members=q.pending.filter(o=>q.active.includes(o.id));
  const last=members.every(o=>q.lastDeliveredIds.includes(o.id))?q.priorDeliveredAt:q.lastDeliveredAt;
  const at=earliestNotificationDelivery(s,now+minutes*60000,last);
  if(at===null)return;
  return {...q,pending:q.pending.map(o=>q.active.includes(o.id)?{...o,alertAt:at}:o),active:[]};
}
