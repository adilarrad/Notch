import { useState } from "react";
import { Button } from "../../ui/controls";
import { ReminderSelect } from "./ReminderSelect";
import { reminderSounds, reminderAlarmPrefs, previewReminderSound, previewMultipleReminderSound } from "./reminderAudio";
import { normalizeAlarmPrefs, type SoundChoice, type ReminderSound } from "./alarmChoices";
import { settings } from "../../settings/store";
export function AlarmSoundField({value,onChange,label="Alarm sound"}:{value:SoundChoice;onChange:(v:SoundChoice)=>void;label?:string}){
  const options=reminderSounds.some(s=>s.value===value)?reminderSounds:[...reminderSounds,{value,label:`Unavailable: ${value}`}];
  return <div className="flex flex-wrap items-center gap-2"><span>{label}</span><ReminderSelect width="w-36" value={value} options={options} onChange={onChange}/><Button onClick={()=>void previewReminderSound(value)}>Preview</Button></div>;
}
export function ReminderAlarmSettings(){
  const [open,setOpen]=useState(false);
  const prefs=normalizeAlarmPrefs(reminderAlarmPrefs.use());
  const volume=settings.use().alarm.volume;
  const update=(p:Partial<typeof prefs>)=>reminderAlarmPrefs.set(s=>normalizeAlarmPrefs({...s,...p}));
  const multipleOptions=reminderSounds.filter((s):s is {value:ReminderSound;label:string}=>s.value!=="default");
  const options=multipleOptions.some(s=>s.value===prefs.multiple)?multipleOptions:[...multipleOptions,{value:prefs.multiple,label:`Unavailable: ${prefs.multiple}`}];
  return <div className="shrink-0"><Button onClick={()=>setOpen(v=>!v)}>Alarm settings</Button>{open&&<div className="mt-1 grid gap-2 rounded-[8px] bg-fill-1 p-2 text-label">
    <AlarmSoundField label="Single alert" value={prefs.single} onChange={single=>update({single})}/>
    <div className="flex flex-wrap items-center gap-2"><span>Multiple alerts</span><ReminderSelect width="w-36" value={prefs.multiple} options={options} onChange={multiple=>update({multiple})}/><Button onClick={()=>void previewMultipleReminderSound()}>Preview</Button></div>
    <label className="flex items-center gap-2">Volume <input type="range" min={0} max={100} value={Math.round((prefs.volume??volume)*100)} onChange={e=>update({volume:Number(e.target.value)/100})}/>{Math.round((prefs.volume??volume)*100)}%</label>
    <Button onClick={()=>update({volume:null})}>Use system alarm volume</Button>
    <span className="text-caption text-label-2">If group and single sounds match, a distinct built-in sound is used. Reminder sound must be enabled in Notch productivity settings. Online samples appear after the audio files are bundled.</span>
  </div>}</div>;
}
