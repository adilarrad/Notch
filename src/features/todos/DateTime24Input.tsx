import { useState } from "react";

const pad = (n: number) => String(n).padStart(2,"0");
const isoDay = (d: Date) => `${String(d.getFullYear()).padStart(4,"0")}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const displayDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.split("-").reverse().join("/") : s;
const storageDay = (s: string) => /^\d{2}\/\d{2}\/\d{4}$/.test(s) ? s.split("/").reverse().join("-") : s;
const monthStart = (d: Date) => new Date(d.getFullYear(),d.getMonth(),1);
const smallButton = "rounded-[6px] bg-fill-2 px-2 py-1 text-footnote text-label hover:bg-fill-3";

/** Locale-independent display. Keep the established ISO-local value contract and
 * allow invalid/partial text so the parent can reject it instead of silently saving an old date. */
export function DateTime24Input({value,onChange,className="",clearable=false}:{value:string;onChange:(value:string)=>void;className?:string;clearable?:boolean}) {
  const [day="",time=""] = value.split("T");
  const [picker,setPicker] = useState<"date"|"time"|null>(null);
  const [month,setMonth] = useState(()=>monthStart(new Date()));
  const [clockPart,setClockPart] = useState<"hour"|"minute">("hour");
  const dateText = displayDay(day);
  const selected = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T12:00`) : null;
  const validSelected = selected && Number.isFinite(selected.getTime()) && isoDay(selected)===day ? selected : null;
  const setDay = (s:string) => onChange(`${storageDay(s)}T${time || "09:00"}`);
  const setTime = (s:string) => onChange(`${day}T${s}`);
  const openDate = () => {setMonth(monthStart(validSelected??new Date()));setPicker(p=>p==="date"?null:"date");};
  const hour = /^\d{2}:\d{2}$/.test(time) ? Number(time.slice(0,2)) : 9;
  const minute = /^\d{2}:\d{2}$/.test(time) ? Number(time.slice(3)) : 0;
  const offset = (month.getDay()+6)%7;
  const count = new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
  return <div className="grid min-w-0 gap-1" onKeyDown={e=>{if(e.key==="Escape"&&picker){e.stopPropagation();setPicker(null);}}}>
    <div className="flex flex-wrap items-center gap-1">
      <div className="flex min-w-0 items-center gap-1"><input aria-label="Date DD/MM/YYYY" type="text" inputMode="numeric" className={`${className} w-28 tabular-nums`} placeholder="dd/mm/yyyy" maxLength={10} value={dateText} onChange={e=>setDay(e.target.value)}/><button type="button" title="Open calendar" aria-label="Open calendar" aria-expanded={picker==="date"} className={smallButton} onClick={openDate}>▦</button></div>
      <div className="flex items-center gap-1"><input aria-label="Time HH:mm (24 hour)" type="text" inputMode="numeric" className={`${className} w-20 tabular-nums`} placeholder="HH:mm" maxLength={5} value={time} disabled={!day} onChange={e=>setTime(e.target.value)}/><button type="button" title="Open clock" aria-label="Open clock" aria-expanded={picker==="time"} className={smallButton} disabled={!day} onClick={()=>{setClockPart("hour");setPicker(p=>p==="time"?null:"time");}}>◷</button></div>
      {clearable && value && <button type="button" className={smallButton} onClick={()=>{onChange("");setPicker(null);}}>Clear</button>}
    </div>
    {picker==="date"&&<div className="grid w-full max-w-[280px] gap-1 rounded-[10px] border border-fill-3 bg-fill-1 p-2 text-caption text-label" role="group" aria-label="Calendar picker">
      <div className="flex items-center justify-between gap-1"><button type="button" aria-label="Previous month" className={smallButton} onClick={()=>setMonth(m=>new Date(m.getFullYear(),m.getMonth()-1,1))}>‹</button><strong>{month.toLocaleDateString("en-GB",{month:"long",year:"numeric"})}</strong><button type="button" aria-label="Next month" className={smallButton} onClick={()=>setMonth(m=>new Date(m.getFullYear(),m.getMonth()+1,1))}>›</button></div>
      <div className="grid grid-cols-7 gap-0.5 text-center">{["Mo","Tu","We","Th","Fr","Sa","Su"].map(w=><span key={w} className="text-label-2">{w}</span>)}{Array.from({length:offset},(_,i)=><span key={`blank-${i}`}/>)}{Array.from({length:count},(_,i)=>{const d=new Date(month.getFullYear(),month.getMonth(),i+1),iso=isoDay(d);return <button type="button" key={iso} aria-label={displayDay(iso)} aria-pressed={day===iso} className={`rounded-[6px] py-1.5 tabular-nums hover:bg-fill-3 ${day===iso?"bg-fill-3 font-bold":""}`} onClick={()=>{setDay(iso);setPicker(null);}}>{i+1}</button>;})}</div>
      <div className="flex justify-between"><button type="button" className={smallButton} onClick={()=>{setDay(isoDay(new Date()));setPicker(null);}}>Today</button><button type="button" className={smallButton} onClick={()=>setPicker(null)}>Close</button></div>
    </div>}
    {picker==="time"&&<div className="grid w-full max-w-[280px] gap-2 rounded-[10px] border border-fill-3 bg-fill-1 p-2 text-caption text-label" role="group" aria-label="24-hour clock picker">
      <div className="flex items-center justify-center gap-1"><button type="button" aria-pressed={clockPart==="hour"} className={smallButton} onClick={()=>setClockPart("hour")}>{pad(hour)}</button><strong>:</strong><button type="button" aria-pressed={clockPart==="minute"} className={smallButton} onClick={()=>setClockPart("minute")}>{pad(minute)}</button></div>
      <span className="text-label-2">{clockPart==="hour"?"Select hour (00–23)":"Select minute"}</span>
      <div className="grid grid-cols-6 gap-1">{Array.from({length:clockPart==="hour"?24:12},(_,i)=>{const n=clockPart==="hour"?i:i*5;return <button type="button" key={n} className={`${smallButton} px-0 ${n===(clockPart==="hour"?hour:minute)?"bg-fill-3 font-bold":""}`} onClick={()=>{if(clockPart==="hour"){setTime(`${pad(n)}:${pad(minute)}`);setClockPart("minute");}else{setTime(`${pad(hour)}:${pad(n)}`);setPicker(null);}}}>{pad(n)}</button>;})}</div>
      {clockPart==="minute"&&<label className="flex items-center gap-2">Exact minute<select className={className} value={minute>=0&&minute<60?minute:0} onChange={e=>{setTime(`${pad(hour)}:${pad(Number(e.target.value))}`);setPicker(null);}}>{Array.from({length:60},(_,i)=><option key={i} value={i}>{pad(i)}</option>)}</select></label>}
      <button type="button" className={smallButton} onClick={()=>setPicker(null)}>Close</button>
    </div>}
  </div>;
}
