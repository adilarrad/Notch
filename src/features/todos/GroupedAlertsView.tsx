import { createStore } from "../../lib/store";
import { Button } from "../../ui/controls";
import { dueTasks, dueSubtasks, todos, todoActions } from "./store";
import { isSubtaskAlert, reminderTitle } from "./noticeTitle";
import { formatDateTime24 } from "./dateTime24";
import { orderedAlerts, isAdvanceAlert } from "./groupedAlerts";
export const groupedAlertsOpen = createStore(false);
export function GroupedAlertsView() {
  const parents = dueTasks.use(), children = dueSubtasks.use(), state = todos.use();
  const rows = orderedAlerts(parents, children);
  return <div className="flex h-full min-h-0 flex-col gap-2 px-4 pb-2 text-footnote text-label">
    <div className="flex shrink-0 items-center justify-between"><strong>Active alerts ({rows.length})</strong><Button onClick={()=>groupedAlertsOpen.set(false)}>Back</Button></div>
    <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
      {!rows.length && <p className="py-4 text-center text-label-2">No active alerts.</p>}
      {rows.map(task=>{
        const child=isSubtaskAlert(task)?task:undefined;
        const early=!child&&isAdvanceAlert(task,Date.now());
        return <div key={task.id} className="grid gap-1 border-b border-fill-2 py-2">
          <strong className="break-words">{reminderTitle(task,state)}</strong>
          <span className="text-caption text-label-2">{early?"Upcoming reminder":"Due reminder"}{task.due!==null?` · ${formatDateTime24(task.due)}`:""}</span>
          <div className="flex flex-wrap gap-1">
            <Button onClick={()=>child?todoActions.actOnSubtask(child.parentId,child.subtaskId,"snooze"):todoActions.snooze(task.id)}>Snooze {task.reminder?.snoozeMinutes??10} min</Button>
            <Button onClick={()=>child?todoActions.actOnSubtask(child.parentId,child.subtaskId,"complete"):early?todoActions.acknowledgeAdvance(task.id):todoActions.done(task.id)}>{early?"Acknowledge":task.reminder?.recurrence?"Complete occurrence":"Done"}</Button>
          </div>
        </div>;
      })}
    </div>
  </div>;
}
