/** Aggregate existing completed rounds by local completion date, never by inferred active time. */
export type CompletedRound = { end: number; secs: number };
export const DEFAULT_GOAL = 60;
export function goalMinutes(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(720, Math.max(5, Math.round(value))) : DEFAULT_GOAL;
}
export function dayKey(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
/** The day boundary uses calendar fields, not 24-hour increments, across daylight saving changes. */
function midnight(now: number, offset: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime();
}
export function focusSummary(rounds: readonly CompletedRound[], now: number) {
  const start = midnight(now, -6);
  const oldest = now - 30 * 86_400_000;
  const seen = new Set<number>();
  const recent = rounds.filter((r) => {
    if (!Number.isFinite(r.end) || r.end < oldest || r.end > now || !Number.isFinite(r.secs) || r.secs < 5 || r.secs > 86_400 || seen.has(r.end)) return false;
    seen.add(r.end); return true;
  }).sort((a, b) => b.end - a.end);
  const days = Array.from({ length: 7 }, (_, i) => {
    const at = midnight(now, i - 6);
    return { key: dayKey(at), at, seconds: 0, count: 0 };
  });
  const lookup = new Map(days.map((d) => [d.key, d]));
  for (const r of recent) {
    if (r.end < start) continue;
    const day = lookup.get(dayKey(r.end));
    if (day) { day.seconds += r.secs; day.count++; }
  }
  return { days, today: days[6], weekSeconds: days.reduce((n, d) => n + d.seconds, 0), weekCount: days.reduce((n, d) => n + d.count, 0), recent };
}
export function focusDuration(seconds: number): string {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  if (!minutes) return seconds > 0 ? "<1 min" : "0 min";
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** Filter validated history by local calendar days, including today. */
export function focusHistory(rounds: readonly CompletedRound[], now: number, days: 7 | 30): CompletedRound[] {
  const start = midnight(now, 1 - days);
  return rounds.filter(r => r.end >= start && r.end <= now);
}
export function focusGoalDays(days: readonly { seconds: number }[], goal: number): number {
  const target = goalMinutes(goal) * 60;
  return days.filter(d => d.seconds >= target).length;
}
