import type { Task } from "./model.ts";
export interface WorkSession { start: number; end: number }
export interface Tracking { sessions: WorkSession[]; started?: number; estimateMinutes?: number }
const timestamp=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=8.64e15;
export function normalizeTracking(raw:unknown):Tracking|undefined {
  if(!raw||typeof raw!=="object")return undefined;
  const v=raw as Partial<Tracking>;
  const sessions=Array.isArray(v.sessions)?v.sessions.filter(s=>s&&timestamp(s.start)&&timestamp(s.end)&&s.end>s.start).map(s=>({start:s.start,end:s.end})):[];
  const started=timestamp(v.started)?v.started:undefined;
  const estimateMinutes=Number.isInteger(v.estimateMinutes)&&v.estimateMinutes!>0&&v.estimateMinutes!<=525600?v.estimateMinutes:undefined;
  return sessions.length||started!==undefined||estimateMinutes!==undefined?{sessions,...(started!==undefined?{started}:{}),...(estimateMinutes!==undefined?{estimateMinutes}:{})}:undefined;
}
export function elapsed(t:Tracking|undefined,now:number):number {return (t?.sessions??[]).reduce((n,s)=>n+s.end-s.start,0)+(t?.started!==undefined?Math.max(0,now-t.started):0);}
export function stopTracking(t:Task,now:number):Task {
  if(t.tracking?.started===undefined)return t;
  const {started,...rest}=t.tracking;
  return {...t,tracking:{...rest,sessions:now>started?[...rest.sessions,{start:started,end:now}]:rest.sessions}};
}
export function toggleTracking(tasks:Task[],id:string,now:number):Task[] {
  const target=tasks.find(t=>t.id===id);
  if(!target||target.done||!timestamp(now))return tasks;
  const wasRunning=target.tracking?.started!==undefined;
  return tasks.map(t=>{const stopped=stopTracking(t,now);return t.id===id&&!wasRunning?{...stopped,tracking:{sessions:[],...stopped.tracking,started:now}}:stopped;});
}
export function addWorkTime(t:Task,minutes:number,now:number):Task {
  if(!Number.isInteger(minutes)||minutes<1||minutes>1440||!timestamp(now)||now<minutes*60000||t.tracking?.started!==undefined)return t;
  return {...t,tracking:{...t.tracking,sessions:[...(t.tracking?.sessions??[]),{start:now-minutes*60000,end:now}]}};
}
export function estimateTime(t:Task,minutes:number):Task {
  if(!Number.isInteger(minutes)||minutes<0||minutes>525600)return t;
  const tracking={sessions:[],...t.tracking};
  if(minutes===0)delete tracking.estimateMinutes;else tracking.estimateMinutes=minutes;
  return {...t,tracking};
}
export function formatElapsed(ms:number):string {const s=Math.floor(Math.max(0,ms)/1000);return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,"0")).join(":");}
