import { makeNotificationOccurrence, type NotificationOccurrence, type NotificationSchedule } from "./notificationSchedule.ts";
import { nextFixedDailyTime } from "./dailyNotifications.ts";
import { nextRandomDailyTime } from "./randomNotifications.ts";
import { minimumNotificationGap } from "./notificationGap.ts";

/** Next original scheduled time, strictly after the durable generation cursor.
 * Before-deadline cadence includes the deadline even when the stride does not divide the lead. */
export function nextScheduledNotification(schedule: NotificationSchedule, after: number, seed: string, due: number | null): number | null {
  const c = schedule.cadence;
  if (!Number.isFinite(after) || c.kind === "none") return null;
  if (c.kind === "daily-fixed") return nextFixedDailyTime(schedule, after);
  if (c.kind === "daily-random") return nextRandomDailyTime(schedule, after, seed);
  let at: number;
  if (c.kind === "single") at = c.at;
  else if (c.kind === "interval") {
    const stride = c.minutes * 60000;
    at = schedule.startAt + Math.max(0, Math.floor((after - schedule.startAt) / stride) + 1) * stride;
  } else {
    if (due === null || !Number.isFinite(due) || after >= due) return null;
    const anchor = due - c.leadMinutes * 60000, stride = c.intervalMinutes * 60000;
    const lower = Math.max(after, schedule.startAt - 1);
    at = Math.min(due, anchor + Math.max(0, Math.floor((lower-anchor)/stride)+1)*stride);
  }
  return at > after && at >= schedule.startAt && (schedule.endAt === undefined || at <= schedule.endAt) && Number.isFinite(new Date(at).getTime()) ? at : null;
}

/** Page missed original occurrences without changing existing snoozes or IDs.
 * Persist cursor and records together. Call again while more is true; do not
 * advance cursor to the present until all pages have been consumed. */
export function recoverNotificationPage(schedule: NotificationSchedule, taskId: string, scheduleId: string, due: number | null, cursor: number, now: number, existing: readonly NotificationOccurrence[], limit = 256): { occurrences: NotificationOccurrence[]; cursor: number; more: boolean } {
  const result = [...existing];
  if (!Number.isFinite(now) || !Number.isFinite(cursor) || cursor >= now) return {occurrences:result,cursor,more:false};
  const ids = new Set(result.map(o=>o.id));
  const bound = Number.isInteger(limit) ? Math.max(1,Math.min(1024,limit)) : 256;
  const seed = JSON.stringify([taskId,scheduleId]);
  for(let i=0;i<bound;i++) {
    const at=nextScheduledNotification(schedule,cursor,seed,due);
    if(at===null || at>now) return {occurrences:result,cursor:now,more:false};
    const o=makeNotificationOccurrence(taskId,scheduleId,at);
    if(!ids.has(o.id)){result.push(o);ids.add(o.id);}
    cursor=at;
  }
  const next=nextScheduledNotification(schedule,cursor,seed,due);
  return {occurrences:result,cursor:next!==null&&next<=now?cursor:now,more:next!==null&&next<=now};
}

/** Recovery is an explicit exception to the normal notification window/end date:
 * outstanding missed alerts can be shown on resume even after the schedule ends.
 * One batch per task avoids a storm. Persist the active batch before sounding;
 * acknowledgment/snooze must resolve or postpone its member IDs together.
 * alreadyActive IDs are restored rather than counted as new deliveries. */
export function planMissedNotificationRecovery(schedule: NotificationSchedule, taskId: string, taskDone: boolean, occurrences: readonly NotificationOccurrence[], now: number, offlineSince: number, lastDeliveredAt: number | null, alreadyActive: readonly string[] = []): { ringIds: string[]; skippedIds: string[]; nextAt: number | null } {
  const ringIds:string[]=[], skippedIds:string[]=[];
  if(taskDone || !Number.isFinite(now)) return {ringIds,skippedIds,nextAt:null};
  const active=new Set(alreadyActive);
  const pending=occurrences.filter(o=>o.taskId===taskId&&o.status==="pending").sort((a,b)=>a.alertAt-b.alertAt||a.id.localeCompare(b.id));
  let nextAt:number|null=null;
  const earliest=lastDeliveredAt===null?now:Math.max(now,lastDeliveredAt+minimumNotificationGap(schedule));
  for(const o of pending){
    if(o.alertAt<=now && active.has(o.id)){ringIds.push(o.id);continue;}
    if(o.alertAt<now && o.alertAt>=offlineSince && !schedule.recoverMissed){skippedIds.push(o.id);continue;}
    const at=Math.max(o.alertAt,earliest);
    if(at<=now) ringIds.push(o.id);
    else nextAt=nextAt===null?at:Math.min(nextAt,at);
  }
  return {ringIds:[...new Set(ringIds)],skippedIds:[...new Set(skippedIds)],nextAt};
}
