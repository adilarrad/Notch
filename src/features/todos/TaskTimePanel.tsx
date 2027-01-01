import { useEffect, useState } from "react";
import { Button } from "../../ui/controls";
import type { Task } from "./model";
import { todoActions } from "./store";
import { elapsed, formatElapsed } from "./timeTracking";
function useClock(running:boolean){const [now,setNow]=useState(Date.now);useEffect(()=>{setNow(Date.now());if(!running)return;const id=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(id);},[running]);return now;}
export function TimeControl({task,disabled=false}:{task:Task;disabled?:boolean}){
  const running=task.tracking?.started!==undefined,now=useClock(running);
  return <div className="flex shrink-0 items-center gap-1"><span className="text-caption tabular-nums text-label-2">{formatElapsed(elapsed(task.tracking,now))}</span><Button disabled={disabled||task.done} onClick={()=>todoActions.toggleTracking(task.id)}>{running?"Pause":"Start"}</Button></div>;
}
export function ProjectTime({tasks}:{tasks:Task[]}){const now=useClock(tasks.some(t=>t.tracking?.started!==undefined));return <span className="text-caption tabular-nums text-label-2">Time: {formatElapsed(tasks.reduce((n,t)=>n+elapsed(t.tracking,now),0))}</span>;}
export function TaskTimePanel({task,disabled}:{task:Task;disabled:boolean}){
  const [minutes,setMinutes]=useState(""),[estimate,setEstimate]=useState(String(task.tracking?.estimateMinutes??0));
  const running=task.tracking?.started!==undefined;
  const valid=(s:string,max:number,min:number)=>s.trim()!==""&&Number.isInteger(Number(s))&&Number(s)>=min&&Number(s)<=max;
  return <div className="grid gap-1 rounded-[8px] bg-fill-2 p-2"><strong className="text-footnote">Time tracking</strong><TimeControl task={task} disabled={disabled}/><div className="flex flex-wrap gap-1 items-center"><label className="text-caption">Estimate (min) <input type="number" min={0} max={525600} value={estimate} onChange={e=>setEstimate(e.target.value)} className="w-20 bg-fill-1 rounded px-1"/></label><Button disabled={disabled||!valid(estimate,525600,0)} onClick={()=>todoActions.estimateTime(task.id,Number(estimate))}>Save estimate</Button></div><div className="flex flex-wrap gap-1 items-center"><label className="text-caption">Add time (min) <input type="number" min={1} max={1440} value={minutes} onChange={e=>setMinutes(e.target.value)} className="w-20 bg-fill-1 rounded px-1"/></label><Button disabled={disabled||running||!valid(minutes,1440,1)} onClick={()=>{todoActions.addWorkTime(task.id,Number(minutes));setMinutes("");}}>Add</Button></div><span className="text-caption text-label-2">Session history ({task.tracking?.sessions.length??0})</span>{[...(task.tracking?.sessions??[])].reverse().map((s,i)=><div key={i} className="flex justify-between gap-2 text-caption"><span>{new Date(s.start).toLocaleString()}</span><span>{formatElapsed(s.end-s.start)}</span></div>)}</div>;
}
