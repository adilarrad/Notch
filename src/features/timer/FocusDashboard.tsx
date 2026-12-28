import { useEffect, useMemo, useState } from "react";
import { locale, t } from "../../i18n";
import { focusLog } from "./store";
import { roundsOf } from "./rounds";
import { focusGoal, focusTracking } from "./focusStore";
import { focusDuration, focusSummary, goalMinutes, focusHistory, focusGoalDays } from "./focusStats";

/** Statistics from the existing shared focus log. No polling unless this page is displayed. */
export function FocusDashboard() {
  const log = focusLog.use();
  const enabled = focusTracking.use() === true;
  const goal = goalMinutes(focusGoal.use());
  const [now, setNow] = useState(Date.now);
  const [history, setHistory] = useState(false);
  const [historyDays, setHistoryDays] = useState<7 | 30>(30);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const stats = useMemo(() => focusSummary(roundsOf(log), now), [log, now]);
  const visibleHistory = useMemo(() => focusHistory(stats.recent, now, historyDays), [stats, now, historyDays]);
  const goalDays = focusGoalDays(stats.days, goal);
  const progress = Math.min(100, Math.round(stats.today.seconds / (goal * 60) * 100));
  const peak = Math.max(60, goal * 60, ...stats.days.map((d) => d.seconds));
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto px-4 pt-1 pb-2 [scrollbar-width:thin]">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 text-caption">
        <label className="flex items-center gap-1.5 text-label-2"><input type="checkbox" checked={enabled} onChange={(e) => focusTracking.set(e.target.checked)} /> Track completed focus sessions</label>
        <label className="flex items-center gap-1.5 text-label-2">{t("Tagesziel")} <select className="rounded-[6px] bg-fill-2 px-1.5 py-1 text-label" value={goal} onChange={(e) => focusGoal.set(goalMinutes(Number(e.target.value)))}>{[...new Set([15, 25, 30, 45, 60, 90, 120, 180, 240, goal])].sort((a,b)=>a-b).map((n) => <option key={n} value={n}>{n} min</option>)}</select></label>
      </div>
      <div className="grid shrink-0 grid-cols-2 gap-2">
        <div className="rounded-[12px] bg-fill-1 p-2">
          <div className="text-caption text-label-3">{t("Heute")} · {stats.today.count} sessions</div>
          <div className="mt-0.5 flex items-baseline justify-between gap-1"><span className="text-body font-semibold text-label tabular">{focusDuration(stats.today.seconds)}</span><span className="text-caption text-label-2">{progress}%</span></div>
          <div role="progressbar" aria-label="Daily focus goal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-fill-2"><div className="h-full rounded-full bg-orange" style={{ width: `${progress}%` }} /></div>
        </div>
        <div className="rounded-[12px] bg-fill-1 p-2">
          <div className="text-caption text-label-3">{t("7 Tage")} · {stats.weekCount} sessions</div>
          <div className="mt-0.5 text-body font-semibold text-label tabular">{focusDuration(stats.weekSeconds)} <span className="text-caption font-normal text-label-3" title="Days meeting your current daily goal">· {goalDays}/7 goal days</span></div>
          <div className="mt-1.5 flex h-7 items-end gap-1.5" role="img" aria-label={stats.days.map(d=>`${d.key}: ${focusDuration(d.seconds)}`).join(", ")}>
            {stats.days.map(d => <div key={d.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-0.5" title={`${d.key}: ${focusDuration(d.seconds)}`}><div className={`w-full rounded-[3px] ${d.seconds ? "bg-orange" : "bg-fill-2"}`} style={{ height: `${Math.max(6, d.seconds / peak * 100)}%` }} /><span className="text-[9px] text-label-3">{new Date(d.at).toLocaleDateString(locale(), { weekday: "narrow" })}</span></div>)}
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 text-caption text-label-3"><span>{enabled ? "Completed timer durations, not measured activity." : "Tracking off here; other enabled tools may still log rounds."}</span><button type="button" aria-expanded={history} className="shrink-0 rounded-[6px] bg-fill-2 px-2 py-1 text-label-2" onClick={() => setHistory(v=>!v)}>{history ? "Hide history" : "History"}</button></div>
      {history && <div className="shrink-0 rounded-[12px] bg-fill-1 p-2 text-caption text-label-2"><div className="mb-1 flex flex-wrap items-center justify-between gap-1 font-medium text-label"><span>{visibleHistory.length} sessions · {focusDuration(visibleHistory.reduce((sum, r) => sum + r.secs, 0))}</span><label className="flex items-center gap-1 text-label-2">History range <select className="rounded-[6px] bg-fill-2 px-1 py-0.5" value={historyDays} onChange={e => setHistoryDays(e.target.value === "7" ? 7 : 30)}><option value={7}>{t("7 Tage")}</option><option value={30}>{t("30 Tage")}</option></select></label></div>{visibleHistory.length ? visibleHistory.map(r=><div key={r.end} className="flex justify-between gap-2 py-1"><span>{new Date(r.end).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" })}</span><span className="tabular">{focusDuration(r.secs)}</span></div>) : <div>No completed focus sessions in this range.</div>}</div>}
    </div>
  );
}
