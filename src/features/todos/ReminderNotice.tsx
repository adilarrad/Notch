import { motion } from "motion/react";
import { AlarmIcon, Check, ClockClockwise } from "../../ui/iconset";
import { pulse } from "../../design/motion";
import { settings } from "../../settings/store";
import { openOn } from "../../notch/nav";
import { NOTICE_BUTTON as BUTTON, NoticeButton } from "../../notch/row/NoticeButton";
import { noticeCard } from "../../notch/row/NoticeCard";
import { t } from "../../i18n";
import { todoActions } from "./store";
import type { Task } from "./model";

/** A due to-do as a card: the task, "Time's up", snooze and done. A click on the text opens the To-dos. */
export function reminderNotice(due: Task[], max: number) {
  const task = due[0];
  const early = task.due !== null && task.alertAt !== null && task.alertAt < task.due && Date.now() < task.due;
  const missed = !early && task.due !== null && Date.now() - task.due >= 120_000;
  const snooze = task.reminder?.snoozeMinutes ?? 10;
  const more = due.length > 1 ? ` · ${t("+{n} weitere", { n: due.length - 1 })}` : "";
  return noticeCard(
    {
      key: `reminder:${task.id}:${task.alertAt}`,
      icon: (
        <motion.span className="flex" animate={{ opacity: [1, 0.45] }} transition={{ ...pulse, repeat: 5 }}>
          <AlarmIcon size={16} weight="fill" />
        </motion.span>
      ),
      hue: "orange",
      title: task.text,
      text: (early ? "Upcoming reminder" : missed ? "Overdue reminder" : t("Zeit ist um")) + more,
      onOpen: () => {
        const tools = settings.get().tools;
        const remindersOn = tools.some(t => t.id === "surreminders" && t.enabled);
        const todosOn = tools.some(t => t.id === "todos" && t.enabled);
        openOn(remindersOn && (task.reminder?.kind === "standalone" || !todosOn) ? "surreminders" : "todos");
      },
      actionsWidth: 2 * BUTTON + 6,
      actions: (
        <>
          <NoticeButton label={snooze === 10 ? t("10 Min. später") : `Snooze ${snooze} min`} onClick={() => todoActions.snooze(task.id)}>
            <ClockClockwise size={12} weight="bold" />
          </NoticeButton>
          <NoticeButton label={early ? "Acknowledge alert" : t("Erledigt")} onClick={() => early ? todoActions.acknowledgeAdvance(task.id) : todoActions.done(task.id)}>
            <Check size={12} weight="bold" />
          </NoticeButton>
        </>
      ),
    },
    max,
  );
}
