import { normalizeNotificationSchedule, type NotificationSchedule, type NotificationCadence } from "./notificationSchedule.ts";
import { minuteDateTime, parseDateTime24 } from "./dateTime24.ts";
const fmt=(m:number)=>`${String(Math.floor(m/60)).padStart(2,"0")}:${String(m%60).padStart(2,"0")}`;
const minutes=(s:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(s)?Number(s.slice(0,2))*60+Number(s.slice(3)):NaN;
export type ScheduleDraft = { mode: "legacy"|"existing-single"|NotificationCadence["kind"]; start:string; end:string; single:string; times:string; interval:string; count:string; gap:string; from:string; to:string; lead:string; followup:string; recover:boolean; occurrenceOnly:boolean };
export function scheduleDraft(s:NotificationSchedule|undefined, now:number, due?:number|null, creating=false):ScheduleDraft {
  const c=s?.cadence;
  return {mode:c?.kind==="single" && due!==undefined && (due===null || c.at!== (s?.referenceDue??due)) ? "existing-single" : c?.kind??(creating?"none":"legacy"),start:minuteDateTime(s?.startAt??now),end:minuteDateTime(s?.endAt??null),single:minuteDateTime(c?.kind==="single"?c.at:now+60000),times:c?.kind==="daily-fixed"?c.times.map(fmt).join(", "):"08:00, 13:00, 18:00",interval:String(c?.kind==="interval"?c.minutes:c?.kind==="before-deadline"?c.intervalMinutes:240),count:String(c?.kind==="daily-random"?c.count:3),gap:String(s?.minGapMinutes??(c?.kind==="daily-random"?c.minGap:0)),from:s?.window?fmt(s.window.from):"",to:s?.window?fmt(s.window.to):"",lead:String(c?.kind==="before-deadline"?c.leadMinutes/60:24),followup:s?.repeatUntilDoneMinutes===undefined?"":String(s.repeatUntilDoneMinutes),recover:s?.recoverMissed??true,occurrenceOnly:s?.completion==="notification"};
}
export function buildSchedule(d:ScheduleDraft,due:number|null, previous?:NotificationSchedule, originalDue?:number|null):NotificationSchedule|null|undefined {
  if(previous && due===originalDue && JSON.stringify(d)===JSON.stringify(scheduleDraft(previous,previous.startAt,originalDue)))return previous;
  if(d.mode==="legacy")return null;
  if(d.mode==="none")return normalizeNotificationSchedule({version:1,startAt:0,cadence:{kind:"none"},recoverMissed:false});
  if(d.mode==="existing-single" && previous?.cadence.kind!=="single")return undefined;
  let startAt=parseDateTime24(d.start,previous?.startAt??null);
  if(!Number.isFinite(startAt)||!!d.from!==!!d.to)return undefined;
  const oldEnd=d.end?parseDateTime24(d.end,previous?.endAt??null):undefined;
  if(oldEnd!==undefined&&!Number.isFinite(oldEnd))return undefined;
  const endAt=d.mode==="single"||d.mode==="before-deadline"?undefined:d.mode==="existing-single"?previous?.endAt:due??(originalDue!==null&&originalDue!==undefined&&oldEnd===originalDue?undefined:oldEnd);
  if(d.mode==="single"&&due!==null)startAt=Math.min(startAt,due);
  if(endAt!==undefined)startAt=Math.min(startAt,endAt);
  const gap=d.mode==="single"?0:Number(d.gap);let cadence:unknown;
  switch(d.mode){
    case "single":if(due===null||!Number.isFinite(due))return undefined;cadence={kind:"single",at:due};break;
    case "existing-single":cadence=previous!.cadence;break;
    case "daily-fixed":cadence={kind:d.mode,times:d.times.split(",").map(v=>minutes(v.trim()))};break;
    case "daily-random":cadence={kind:d.mode,count:Number(d.count),minGap:Math.max(1,gap)};break;
    case "interval":cadence={kind:d.mode,minutes:Number(d.interval)};break;
    case "before-deadline":if(due===null)return undefined;cadence={kind:d.mode,leadMinutes:Number(d.lead)*60,intervalMinutes:Number(d.interval)};break;
  }
  return normalizeNotificationSchedule({version:1,startAt,endAt,cadence,minGapMinutes:gap,window:d.mode!=="single"&&d.from?{from:minutes(d.from),to:minutes(d.to)}:undefined,repeatUntilDoneMinutes:d.followup?Number(d.followup):undefined,recoverMissed:d.recover,referenceDue:d.mode==="single"?due??undefined:previous?.referenceDue,completion:d.mode!=="single"&&d.occurrenceOnly?"notification":undefined});
}
