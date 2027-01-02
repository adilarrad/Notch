import { makeNotificationOccurrence, type NotificationOccurrence, type NotificationSchedule } from "./notificationSchedule.ts";

// Stable pseudo-random draws: a restart must not change an already planned day.
function generator(seed: string): () => number {
  let x = 2166136261;
  for (let i=0;i<seed.length;i++) x=Math.imul(x^seed.charCodeAt(i),16777619);
  return () => { x=(x+0x6d2b79f5)|0; let t=Math.imul(x^(x>>>15),1|x); t^=t+Math.imul(t^(t>>>7),61|t); return ((t^(t>>>14))>>>0)/4294967296; };
}
/** Plan an entire local day before clipping to the schedule start/end.
 * Reserve a boundary guard so neighboring days cannot violate the wall-clock gap.
 * Return fewer slots on days where clock changes or the guard make the count impossible.
 */
export function randomDailyTimes(schedule: NotificationSchedule, day: number, seed: string): number[] {
  const c=schedule.cadence;
  if(c.kind!=="daily-random" || !Number.isFinite(new Date(day).getTime())) return [];
  const d=new Date(day), gap=Math.max(c.minGap,schedule.minGapMinutes??0);
  const from=schedule.window?.from??0, to=schedule.window?.to??1439;
  // A fixed daily envelope guarantees the minimum wall-clock gap across midnight.
  const end=Math.min(to,from+1440-gap);
  const slack=end-from-(c.count-1)*gap;
  if(slack<0) return [];
  const rand=generator(JSON.stringify([seed,d.getFullYear(),d.getMonth(),d.getDate()]));
  const offsets=Array.from({length:c.count},()=>Math.floor(rand()*(slack+1))).sort((a,b)=>a-b);
  const result:number[]=[];
  for(let i=0;i<offsets.length;i++) {
    const minute=from+i*gap+offsets[i];
    const at=new Date(d); at.setHours(Math.floor(minute/60),minute%60,0,0);
    const value=at.getTime();
    if(at.getDate()!==d.getDate()||at.getHours()*60+at.getMinutes()!==minute||!Number.isFinite(value)) continue;
    if(result.length && value-result[result.length-1]<gap*60000) continue;
    result.push(value);
  }
  return result.filter(at=>at>=schedule.startAt&&(schedule.endAt===undefined||at<=schedule.endAt));
}
export function nextRandomDailyTime(schedule: NotificationSchedule, after: number, seed:string): number|null {
  if(schedule.cadence.kind!=="daily-random"||!Number.isFinite(new Date(after).getTime())||(schedule.endAt!==undefined&&after>=schedule.endAt)) return null;
  const day=new Date(Math.max(after,schedule.startAt));
  for(let i=0;i<8;i++) {
    const found=randomDailyTimes(schedule,day.getTime(),seed).find(at=>at>after);
    if(found!==undefined)return found;
    day.setDate(day.getDate()+1);
  }
  return null;
}
export function nextRandomDailyOccurrence(schedule:NotificationSchedule,taskId:string,scheduleId:string,after:number):NotificationOccurrence|null {
  const at=nextRandomDailyTime(schedule,after,JSON.stringify([taskId,scheduleId]));
  return at===null?null:makeNotificationOccurrence(taskId,scheduleId,at);
}
