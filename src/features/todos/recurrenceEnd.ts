import { minuteDateTime, parseDateTime24 } from "./dateTime24.ts";
import { normalizeRecurrence, nextReminderOccurrence, type Recurrence, type RecurrenceUnit } from "./recurrence.ts";
export interface EndDraft { mode: "never" | "date" | "count"; date: string; count: number }
export function endDraft(r?: Recurrence): EndDraft {
  return {mode:r?.until!==undefined?"date":r?.count!==undefined?"count":"never",date:r?.until!==undefined?minuteDateTime(r.until).slice(0,10):"",count:r?.count??10};
}
export function buildRecurrence(unit: RecurrenceUnit, interval:number, anchor:number, due:number, end?:EndDraft, previous?:Recurrence): Recurrence | undefined {
  const limit=end??endDraft(previous);
  let until:number|undefined;
  if(limit.mode==="date") {
    const at=parseDateTime24(`${limit.date}T23:59`);
    if(!Number.isFinite(at)) return undefined;
    until=at+59999;
    if(until<due) return undefined;
  }
  const r=normalizeRecurrence({unit,interval,anchor,...(limit.mode==="date"?{until}:limit.mode==="count"?{count:limit.count}:{})});
  // A count reduction may end the series, but must not leave a current deadline beyond its limit.
  if(r && r.count!==undefined && due>anchor) {
    const prior={...r,count:undefined};
    // The due date must be a scheduled occurrence; test the final allowed position via the bounded helper.
    if(nextReminderOccurrence(r, due-1, due-1)!==due && nextReminderOccurrence(prior,due-1,due-1)===due) return undefined;
  }
  return r;
}
