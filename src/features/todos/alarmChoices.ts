// Pure reminder audio configuration; keep separate from the timer's settings.
export const BUILTIN_ALARMS = ["chime", "bell", "digital", "radar", "marimba", "soft"] as const;
export const ONLINE_ALARMS = ["kenney-bong", "kenney-confirmation", "kenney-alert"] as const;
export type ReminderSound = typeof BUILTIN_ALARMS[number] | typeof ONLINE_ALARMS[number] | "silent";
export type SoundChoice = ReminderSound | "default";
export interface ReminderAlarmPrefs { single: SoundChoice; multiple: ReminderSound; volume: number | null }
export const DEFAULT_ALARM_PREFS: ReminderAlarmPrefs = {single:"default",multiple:"digital",volume:null};
export function normalizeSound(value: unknown): SoundChoice {
  return value === "silent" || value === "default" || (BUILTIN_ALARMS as readonly unknown[]).includes(value) || (ONLINE_ALARMS as readonly unknown[]).includes(value) ? value as SoundChoice : "default";
}
export function normalizeAlarmPrefs(raw: unknown): ReminderAlarmPrefs {
  const r = raw && typeof raw === "object" ? raw as Partial<ReminderAlarmPrefs> : {};
  const multiple = normalizeSound(r.multiple);
  return {single:normalizeSound(r.single),multiple:multiple === "default" ? "digital" : multiple,volume:typeof r.volume === "number" && Number.isFinite(r.volume) && r.volume >= 0 && r.volume <= 1 ? r.volume : null};
}
export function chooseReminderSound(overrides: readonly unknown[], prefs: ReminderAlarmPrefs, fallback: ReminderSound): ReminderSound {
  if (overrides.length > 1) {
    if (overrides.every(value=>{const choice=normalizeSound(value); return (choice!=="default"?choice:prefs.single==="default"?fallback:prefs.single)==="silent";})) return "silent";
    const single = prefs.single === "default" ? fallback : prefs.single;
    return prefs.multiple === single && single !== "silent" ? (single === "digital" ? "bell" : "digital") : prefs.multiple;
  }
  const choice = normalizeSound(overrides[0]);
  return choice !== "default" ? choice : prefs.single === "default" ? fallback : prefs.single;
}
