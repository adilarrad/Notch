import type { Task } from "./model.ts";
import { advanced } from "./advanced.ts";
import { repeatingRule } from "./automaticRepeat.ts";
import { nextReminderOccurrence } from "./recurrence.ts";
import { firstAlert, normalizeReminder } from "./reminder.ts";
export function skipOccurrence(t:Task, now:number):Task {
  const r=repeatingRule(t);
  if(t.done || !r || t.due===null || !Number.isFinite(now)) return t;
  const due=nextReminderOccurrence(r,t.due,now);
  const reminder=normalizeReminder({...t.reminder,recurrence:due===null?undefined:r,notificationSchedule:due===null?undefined:t.reminder?.notificationSchedule});
  return {...t,due,alertAt:firstAlert(due,reminder,now),reminder,advanced:{...advanced(t.advanced),repeat:"none"}};
}
