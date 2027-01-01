import { useState } from "react";
import { Button } from "../../ui/controls";
import { validSnoozeMinutes } from "./snoozeDuration";
export function SnoozeDurationField({initial,onApply,onCancel}: {initial:number;onApply:(minutes:number)=>void;onCancel:()=>void}) {
  const [value,setValue]=useState(String(initial));
  const minutes=validSnoozeMinutes(value);
  return <div className="grid gap-2 rounded-[8px] bg-fill-1 p-2">
    <span className="text-caption text-label-2">Snooze for</span>
    <div className="flex flex-wrap gap-1">{[5,10,15,30,60,120].map(n=><Button key={n} primary={minutes===n} onClick={()=>setValue(String(n))}>{n>=60?`${n/60} hr`:`${n} min`}</Button>)}</div>
    <label className="flex flex-wrap items-center gap-2">Custom minutes<input className="min-w-0 rounded-[8px] bg-fill-2 px-2 py-1 text-label" type="number" min={1} max={1440} step={1} value={value} onChange={e=>setValue(e.target.value)}/></label>
    <div className="flex flex-wrap gap-1"><Button onClick={onCancel}>Cancel</Button><Button primary disabled={minutes===null} onClick={()=>{if(minutes!==null)onApply(minutes);}}>Snooze</Button></div>
  </div>;
}
