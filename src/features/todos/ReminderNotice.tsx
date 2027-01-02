import { blockedBy } from "./taskResources";
import { groupedAlertsOpen, snoozeAlertId } from "./GroupedAlertsView";
import { motion } from "motion/react";
import { AlarmIcon, Check, ClockClockwise } from "../../ui/iconset";
import { pulse } from "../../design/motion";
import { settings } from "../../settings/store";
import { openOn } from "../../notch/nav";
import { NOTICE_BUTTON as BUTTON, NoticeButton } from "../../notch/row/NoticeButton";
import { noticeCard } from "../../notch/row/NoticeCard";
import { t } from "../../i18n";
import { todoActions } from "./store";
import type { Task, TodoState } from "./model";
import { isSubtaskAlert, reminderTitle } from "./noticeTitle";

export function reminderNotice(due: Task[], max: number, state: Pick<TodoState,"projects"|"tasks">) {
  if (due.length > 1) return {
    width: Math.min(max, 90), height: 30, key: "reminder:group",
    body: <button className="pointer-events-auto flex h-full w-full items-center justify-center gap-2" aria-label={`${due.length} active alerts`} title="Open active alerts" onClick={()=>{
      const tools=settings.get().tools;
      snoozeAlertId.set(null);
      groupedAlertsOpen.set(true);
      openOn(tools.some(t=>t.id==="surreminders"&&t.enabled)?"surreminders":"todos");
    }}><AlarmIcon size={17} weight="fill" className="text-orange"/><span className="text-footnote font-semibold tabular-nums">{due.length}</span></button>,
  };
  const task = due[0];
  const child = isSubtaskAlert(task) ? task : undefined;
  const early = !child && task.due !== null && task.alertAt !== null && task.alertAt < task.due && Date.now() < task.due;
  const title = reminderTitle(task,state);
  const blocked = !child && blockedBy(task,state.tasks).length > 0;
  return noticeCard({
    key: `reminder:${task.id}:${task.alertAt}`,
    icon: <motion.span className="flex" animate={{ opacity: [1, 0.45] }} transition={{ ...pulse, repeat: 5 }}><AlarmIcon size={16} weight="fill" /></motion.span>,
    hue: "orange",
    title: early ? "Upcoming reminder" : t("Zeit ist um"),
    text: title,
    read: true,
    onOpen: () => {
      const tools = settings.get().tools;
      const remindersOn = tools.some(t => t.id === "surreminders" && t.enabled);
      const todosOn = tools.some(t => t.id === "todos" && t.enabled);
      openOn(remindersOn && (task.reminder?.kind === "standalone" || !todosOn) ? "surreminders" : "todos");
    },
    actionsWidth: 3 * BUTTON + 12,
    actions: <>
      <NoticeButton label="Choose snooze duration" onClick={() => { const tools=settings.get().tools; snoozeAlertId.set(task.id); groupedAlertsOpen.set(true); openOn(tools.some(t=>t.id==="surreminders"&&t.enabled)?"surreminders":"todos"); }}><ClockClockwise size={12} weight="bold" /></NoticeButton>
      <NoticeButton label="Acknowledge alert" onClick={()=>todoActions.acknowledgeAlert(task.id)}><AlarmIcon size={12} weight="bold" /></NoticeButton>
      <NoticeButton label={blocked ? "Blocked by prerequisites — open alerts" : t("Erledigt")} onClick={() => { if(blocked){const tools=settings.get().tools;snoozeAlertId.set(null);groupedAlertsOpen.set(true);openOn(tools.some(t=>t.id==="surreminders"&&t.enabled)?"surreminders":"todos");return;} if(child)todoActions.actOnSubtask(child.parentId,child.subtaskId,"complete");else todoActions.completeAlert(task.id); }}><Check size={12} weight="bold" /></NoticeButton>
    </>,
  },max);
}
