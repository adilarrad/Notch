import { makeNotificationOccurrence, resolveNotificationOccurrence, type NotificationOccurrence, type NotificationSchedule } from "./notificationSchedule.ts";
import { earliestNotificationDelivery } from "./notificationGap.ts";

/** Acknowledge one alert and schedule a follow-up only for an unfinished task.
 * A scheduled notification at or before the follow-up time already serves as
 * the next reminder. Persist the returned records atomically. Acknowledgment
 * time is the earliest possible follow-up anchor, never the task deadline. */
export function acknowledgeWithFollowup(schedule: NotificationSchedule, occurrences: readonly NotificationOccurrence[], id: string, now: number, lastDeliveredAt: number | null, taskDone: boolean, scheduleId: string): NotificationOccurrence[] {
  const current=occurrences.find(o=>o.id===id);
  if (!current || current.status!=="pending" || current.alertAt>now || !Number.isSafeInteger(now) || !Number.isFinite(new Date(now).getTime())) return [...occurrences];
  const result=occurrences.map(o=>o.id===id?resolveNotificationOccurrence(o,"acknowledged"):o);
  if(taskDone || schedule.repeatUntilDoneMinutes===undefined) return result;
  const at=earliestNotificationDelivery(schedule,now+schedule.repeatUntilDoneMinutes*60000,lastDeliveredAt);
  if(at===null) return result;
  // Caller supplies the active schedule's records. Do not create redundant
  // alarms when another pending notification already covers the interval.
  if(result.some(o=>o.taskId===current.taskId && o.status==="pending" && o.alertAt<=at)) return result;
  const next=makeNotificationOccurrence(current.taskId,JSON.stringify([scheduleId,"followup"]),at);
  return result.some(o=>o.id===next.id)?result:[...result,next];
}

/** Completion cancels outstanding notifications for this task only.
 * The task recurrence path may subsequently generate a new schedule cycle. */
export function completeNotificationTask(occurrences: readonly NotificationOccurrence[], taskId: string): NotificationOccurrence[] {
  return occurrences.map(o=>o.taskId===taskId?resolveNotificationOccurrence(o,"completed"):o);
}
