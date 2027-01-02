import { useState } from "react";
import { blockedBy } from "./taskResources";
import { SnoozeDurationField } from "./SnoozeDurationField";
import { createStore } from "../../lib/store";
import { Button } from "../../ui/controls";
import { dueTasks, dueSubtasks, todos, todoActions } from "./store";
import { isSubtaskAlert, reminderTitle } from "./noticeTitle";
import { formatDateTime24 } from "./dateTime24";
import { orderedAlerts, isAdvanceAlert } from "./groupedAlerts";
export const groupedAlertsOpen = createStore(false);
export const snoozeAlertId = createStore<string | null>(null);
export function GroupedAlertsView() {
  const editing = snoozeAlertId.use();
  const [snoozeError,setSnoozeError]=useState("");
  const parents = dueTasks.use(), children = dueSubtasks.use(), state = todos.use();
  const rows = orderedAlerts(parents, children);
  return <div className="flex h-full min-h-0 flex-col gap-2 px-4 pb-2 text-footnote text-label">
    <div className="flex shrink-0 items-center justify-between"><strong>Active alerts ({rows.length})</strong><Button onClick={()=>{snoozeAlertId.set(null);groupedAlertsOpen.set(false);}}>Back</Button></div>
    <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
      {!rows.length && <p className="py-4 text-center text-label-2">No active alerts.</p>}
      {rows.map(task=>{
        const child=isSubtaskAlert(task)?task:undefined;
        const early=!child&&isAdvanceAlert(task,Date.now());
        const blocked=!child&&blockedBy(task,state.tasks).length>0;
        return <div key={task.id} className="grid gap-1 border-b border-fill-2 py-2">
          <strong className="break-words">{reminderTitle(task,state)}</strong>
          <span className="text-caption text-label-2">{early?"Upcoming reminder":"Due reminder"}{task.due!==null?` · ${formatDateTime24(task.due)}`:""}</span>
          <div className="flex flex-wrap gap-1">
            <Button onClick={()=>{setSnoozeError("");snoozeAlertId.set(editing===task.id?null:task.id);}}>Snooze…</Button>
            <Button onClick={()=>todoActions.acknowledgeAlert(task.id)}>Acknowledge</Button>
            <Button disabled={blocked} onClick={()=>child?todoActions.actOnSubtask(child.parentId,child.subtaskId,"complete"):todoActions.completeAlert(task.id)}>{blocked?"Blocked by prerequisite":task.reminder?.notificationSchedule?.completion==="notification"||task.reminder?.recurrence?"Complete occurrence":"Done"}</Button>
          </div>
          {editing===task.id && snoozeError&&<span role="alert">{snoozeError}</span>}
          {editing===task.id && <SnoozeDurationField key={`${task.id}:${task.alertAt}`} initial={task.reminder?.snoozeMinutes??10} onCancel={()=>snoozeAlertId.set(null)} onApply={minutes=>{const current=[...dueTasks.get(),...dueSubtasks.get()].find(t=>t.id===task.id);if(!current || current.alertAt!==task.alertAt){snoozeAlertId.set(null);return;} if(child)todoActions.actOnSubtask(child.parentId,child.subtaskId,"snooze",minutes);else if(!todoActions.snooze(task.id,minutes)){setSnoozeError("No permitted reminder time for this snooze. Choose a shorter interval.");return;}setSnoozeError("");snoozeAlertId.set(null);}}/>}
        </div>;
      })}
    </div>
  </div>;
}
