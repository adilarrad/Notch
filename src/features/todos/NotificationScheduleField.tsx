import { useState } from "react";
import { normalizeNotificationSchedule, type NotificationSchedule, type NotificationCadence } from "./notificationSchedule";
import { minuteDateTime, parseDateTime24 } from "./dateTime24";
import { DateTime24Input } from "./DateTime24Input";
const field="min-w-0 rounded-[8px] bg-fill-1 px-2 py-1 text-footnote text-label outline-none";
const fmt=(m:number)=>`${String(Math.floor(m/60)).padStart(2,"0")}:${String(m%60).padStart(2,"0")}`;
const minutes=(s:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(s)?Number(s.slice(0,2))*60+Number(s.slice(3)):NaN;
export type ScheduleDraft = { mode: "legacy"|NotificationCadence["kind"]; start:string; end:string; single:string; times:string; interval:string; count:string; gap:string; from:string; to:string; lead:string; followup:string; recover:boolean; occurrenceOnly:boolean };
export function scheduleDraft(s:NotificationSchedule|undefined, now:number):ScheduleDraft {
  const c=s?.cadence;
  return {mode:c?.kind??"legacy",start:minuteDateTime(s?.startAt??now),end:minuteDateTime(s?.endAt??null),single:minuteDateTime(c?.kind==="single"?c.at:now+60000),times:c?.kind==="daily-fixed"?c.times.map(fmt).join(", "):"08:00, 13:00, 18:00",interval:String(c?.kind==="interval"?c.minutes:c?.kind==="before-deadline"?c.intervalMinutes:240),count:String(c?.kind==="daily-random"?c.count:3),gap:String(s?.minGapMinutes??(c?.kind==="daily-random"?c.minGap:0)),from:s?.window?fmt(s.window.from):"",to:s?.window?fmt(s.window.to):"",lead:String(c?.kind==="before-deadline"?c.leadMinutes/60:24),followup:s?.repeatUntilDoneMinutes===undefined?"":String(s.repeatUntilDoneMinutes),recover:s?.recoverMissed??true,occurrenceOnly:s?.completion==="notification"};
}
export function buildSchedule(d:ScheduleDraft,due:number|null, previous?:NotificationSchedule):NotificationSchedule|null|undefined {
  if(d.mode==="legacy")return null;
  const startAt=parseDateTime24(d.start,previous?.startAt??null),endAt=d.end?parseDateTime24(d.end,previous?.endAt??null):undefined;
  if(!Number.isFinite(startAt)||(endAt!==undefined&&!Number.isFinite(endAt))||!!d.from!==!!d.to)return undefined;
  const gap=Number(d.gap);let cadence:unknown;
  switch(d.mode){
    case "single":cadence={kind:d.mode,at:parseDateTime24(d.single,previous?.cadence.kind==="single"?previous.cadence.at:null)};break;
    case "daily-fixed":cadence={kind:d.mode,times:d.times.split(",").map(v=>minutes(v.trim()))};break;
    case "daily-random":cadence={kind:d.mode,count:Number(d.count),minGap:Math.max(1,gap)};break;
    case "interval":cadence={kind:d.mode,minutes:Number(d.interval)};break;
    case "before-deadline":if(due===null)return undefined;cadence={kind:d.mode,leadMinutes:Number(d.lead)*60,intervalMinutes:Number(d.interval)};break;
  }
  return normalizeNotificationSchedule({version:1,startAt,endAt,cadence,minGapMinutes:gap,window:d.from?{from:minutes(d.from),to:minutes(d.to)}:undefined,repeatUntilDoneMinutes:d.followup?Number(d.followup):undefined,recoverMissed:d.recover,referenceDue:previous?.referenceDue,completion:d.occurrenceOnly?"notification":undefined});
}
export function NotificationScheduleField({draft,onChange,valid}:{draft:ScheduleDraft;onChange:(d:ScheduleDraft)=>void;valid:boolean}){
  const [open,setOpen]=useState(draft.mode!=="legacy");
  const update=(p:Partial<ScheduleDraft>)=>onChange({...draft,...p});
  const number=(name:string,key:"interval"|"count"|"gap"|"lead"|"followup")=><label className="grid gap-1">{name}<input className={field} type="number" min={key==="gap"?0:1} value={draft[key]} onChange={e=>update({[key]:e.target.value})}/></label>;
  return <section className="grid gap-2 rounded-[8px] bg-fill-1 p-2 text-caption text-label"><button type="button" className="text-start font-semibold" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>Reminder schedule {open?"▾":"▸"}</button>{open&&<><label className="grid gap-1">Notification type<select className={field} value={draft.mode} onChange={e=>update({mode:e.target.value as ScheduleDraft["mode"]})}><option value="legacy">Existing deadline alarm</option><option value="single">Single reminder</option><option value="daily-fixed">Multiple daily times</option><option value="interval">Regular intervals</option><option value="daily-random">Random daily reminders</option><option value="before-deadline">Before deadline</option></select></label>{draft.mode!=="legacy"&&<><label className="grid gap-1">Start<DateTime24Input className={field} value={draft.start} onChange={start=>update({start})}/></label><label className="grid gap-1">End (optional)<DateTime24Input clearable className={field} value={draft.end} onChange={end=>update({end})}/></label>{draft.mode==="single"&&<label className="grid gap-1">Notify at<DateTime24Input className={field} value={draft.single} onChange={single=>update({single})}/></label>}{draft.mode==="daily-fixed"&&<label className="grid gap-1">Times (24h, comma separated)<input className={field} value={draft.times} onChange={e=>update({times:e.target.value})}/></label>}{draft.mode==="daily-random"&&number("Reminders per day","count")}{draft.mode==="before-deadline"&&number("Start before deadline (hours)","lead")}{(draft.mode==="interval"||draft.mode==="before-deadline")&&number("Interval (minutes)","interval")}{number("Minimum gap (minutes)","gap")}<div className="grid grid-cols-2 gap-1"><label>Allowed from<input className={`${field} w-full`} placeholder="HH:MM" value={draft.from} onChange={e=>update({from:e.target.value})}/></label><label>Allowed until<input className={`${field} w-full`} placeholder="HH:MM" value={draft.to} onChange={e=>update({to:e.target.value})}/></label></div><label className="flex gap-2"><input type="checkbox" checked={!!draft.followup} onChange={e=>update({followup:e.target.checked?String(Math.max(10,Number(draft.gap)||0)):""})}/>Repeat until done</label>{draft.followup!==""&&number("Follow-up interval (minutes)","followup")}<label className="flex gap-2"><input type="checkbox" checked={draft.occurrenceOnly} onChange={e=>update({occurrenceOnly:e.target.checked})}/>Done completes only this notification (habit)</label><label className="flex gap-2"><input type="checkbox" checked={draft.recover} onChange={e=>update({recover:e.target.checked})}/>Recover missed notifications</label>{!valid&&<p role="alert">Check the reminder dates, times, gap and interval.</p>}</>}</>}</section>;
}
