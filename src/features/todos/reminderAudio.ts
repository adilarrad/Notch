import { createStore } from "../../lib/store";
import { alarmRinging, alarmSounds, decodeSound, playAlarm, playAlarmBuffer } from "../../lib/sound";
import { settings } from "../../settings/store";
import { DEFAULT_ALARM_PREFS, normalizeAlarmPrefs, normalizeSound, chooseReminderSound, ONLINE_ALARMS, type SoundChoice, type ReminderSound } from "./alarmChoices";
export const reminderAlarmPrefs = createStore(DEFAULT_ALARM_PREFS,{persist:"reminder-alarm-prefs-v1"});
reminderAlarmPrefs.set(normalizeAlarmPrefs(reminderAlarmPrefs.get()));
// Only the assets actually uploaded to the source tree are offered. No runtime network request.
const urls = import.meta.glob<string>("./alarm-audio/*.wav",{eager:true,query:"?url",import:"default"});
const labels = {"kenney-bong":"Bong (Kenney)","kenney-confirmation":"Confirmation (Kenney)","kenney-alert":"Alert (Kenney)"};
const filenames = {"kenney-bong":"bong_001.wav","kenney-confirmation":"confirmation_001.wav","kenney-alert":"error_008.wav"};
const buffers = new Map<ReminderSound,AudioBuffer>();
const loads = new Map<ReminderSound,Promise<void>>();
export const reminderSounds: {value:SoundChoice;label:string}[] = [
  {value:"default",label:"Default"}, ...alarmSounds.map((s,i)=>({value:s.value,label:["Gong","Bell","Digital","Radar","Marimba","Soft"][i] ?? s.label})),
  ...ONLINE_ALARMS.filter(s=>!!urls[`./alarm-audio/${filenames[s]}`]).map(s=>({value:s,label:labels[s]})), {value:"silent",label:"Silent"}
];
function load(sound: typeof ONLINE_ALARMS[number]): Promise<void> {
  const existing=loads.get(sound); if(existing)return existing;
  const url=urls[`./alarm-audio/${filenames[sound]}`];
  if(!url)return Promise.resolve();
  const pending=fetch(url).then(r=>{if(!r.ok)throw new Error("Audio unavailable");return r.arrayBuffer();}).then(decodeSound).then(b=>{buffers.set(sound,b);}).catch(()=>{loads.delete(sound);});
  loads.set(sound,pending); return pending;
}
export function preloadReminderSounds(){for(const sound of ONLINE_ALARMS)void load(sound);}
export function playReminderSound(overrides:readonly unknown[], preview=false): (()=>void) | undefined {
  const s=settings.get(); const prefs=normalizeAlarmPrefs(reminderAlarmPrefs.get());
  const sound=chooseReminderSound(overrides,prefs,s.alarm.sound); const volume=prefs.volume ?? s.alarm.volume;
  if(sound === "silent" || (!preview && alarmRinging())) return;
  const buffer=buffers.get(sound);
  if(buffer) return playAlarmBuffer(buffer,volume);
  if((ONLINE_ALARMS as readonly string[]).includes(sound)) {
    // Do not delay a scheduled alarm waiting for an asset to load. Fall back to the existing alarm.
    void load(sound as typeof ONLINE_ALARMS[number]);
    const fallback=overrides.length>1 ? (s.alarm.sound==="digital"?"bell":"digital") : s.alarm.sound;
    return playAlarm(fallback,volume,preview?0:5);
  }
  const builtin=normalizeSound(sound);
  if(builtin!=="default"&&builtin!=="silent"&&!(ONLINE_ALARMS as readonly string[]).includes(builtin))return playAlarm(builtin as typeof s.alarm.sound,volume,preview?0:5);
}
export function audibleReminderChoices(overrides:readonly unknown[]): boolean {
  const s=settings.get(), prefs=normalizeAlarmPrefs(reminderAlarmPrefs.get());
  return overrides.length>0 && (prefs.volume??s.alarm.volume)>0 && chooseReminderSound(overrides,prefs,s.alarm.sound)!=="silent";
}
export async function previewReminderSound(choice:SoundChoice){
  const s=settings.get();const p=normalizeAlarmPrefs(reminderAlarmPrefs.get());
  const resolved=choice==="default"?chooseReminderSound([],p,s.alarm.sound):choice;
  if((ONLINE_ALARMS as readonly string[]).includes(resolved))await load(resolved as typeof ONLINE_ALARMS[number]);
  if(alarmRinging())return;
  playReminderSound([choice],true);
}

export async function previewMultipleReminderSound(){
  const s=settings.get();const prefs=normalizeAlarmPrefs(reminderAlarmPrefs.get());
  const sound=chooseReminderSound([undefined,undefined],prefs,s.alarm.sound);
  if((ONLINE_ALARMS as readonly string[]).includes(sound))await load(sound as typeof ONLINE_ALARMS[number]);
  if(!alarmRinging())playReminderSound([undefined,undefined],true);
}
