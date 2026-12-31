import { RecurrenceEndField } from "./RecurrenceEndField";
import { endDraft } from "./recurrenceEnd";
import { useState } from "react";
import { Button } from "../../ui/controls";
import type { Subtask } from "./advanced";
import { DateTime24Input } from "./DateTime24Input";
import { minuteDateTime } from "./dateTime24";
import { AlarmSoundField } from "./ReminderAlarmSettings";
import { RECURRENCE_UNITS, type RecurrenceUnit } from "./recurrence";
import { editSubtask, subtaskProgress, type SubtaskDraft, type SubtaskProgress } from "./subtaskEditor";
const field="min-w-0 rounded-[8px] bg-fill-2 px-2 py-1 text-footnote text-label";
const names={secondly:"Seconds",minutely:"Minutes",hourly:"Hours",daily:"Days",weekly:"Weeks",monthly:"Months",yearly:"Years"} as const;
export function SubtaskEditor({subtask,onSave,onCancel}:{subtask:Subtask;onSave:(s:Subtask)=>void;onCancel:()=>void}) {
  const [d,setD]=useState<SubtaskDraft>(()=>({text:subtask.text,progress:subtaskProgress(subtask),scheduled:!!subtask.schedule,date:minuteDateTime(subtask.schedule?.due??Date.now()+3600000),unit:subtask.schedule?.recurrence?.unit??"none",interval:subtask.schedule?.recurrence?.interval??1,sound:subtask.schedule?.alarmSound??"default",snooze:subtask.schedule?.snoozeMinutes??10,end:endDraft(subtask.schedule?.recurrence)}));
  const update=(p:Partial<SubtaskDraft>)=>setD(v=>({...v,...p}));
  const result=editSubtask(subtask,d);
  return <div className="grid gap-2 rounded-[8px] bg-fill-1 p-2 text-label">
    <div className="flex items-center justify-between"><strong>Edit subtask</strong><Button onClick={onCancel}>Cancel</Button></div>
    <label className="grid gap-1">Name<input className={field} maxLength={300} value={d.text} onChange={e=>update({text:e.target.value})}/></label>
    <label className="grid gap-1">Status<select className={field} value={d.progress} onChange={e=>update({progress:e.target.value as SubtaskProgress})}><option value="pending">Pending</option><option value="in-progress">In progress</option><option value="completed">Completed</option></select></label>
    <label className="flex items-center gap-2"><input type="checkbox" checked={d.scheduled} onChange={e=>update({scheduled:e.target.checked})}/>Enable scheduled alarm</label>
    {d.scheduled&&<>
      <div>Deadline (24h)<DateTime24Input className={field} value={d.date} onChange={date=>update({date})}/></div>
      <div className="flex flex-wrap items-end gap-2"><label className="grid gap-1">Repeat<select className={field} value={d.unit} onChange={e=>update({unit:e.target.value as RecurrenceUnit|"none"})}><option value="none">Never</option>{RECURRENCE_UNITS.map(u=><option key={u} value={u}>{names[u]}</option>)}</select></label>{d.unit!=="none"&&<label className="grid gap-1">Every<input className={`${field} w-20`} type="number" min={1} max={365} value={Number.isNaN(d.interval)?"":d.interval} onChange={e=>update({interval:e.target.valueAsNumber})}/></label>}</div>
      {d.unit!=="none"&&<RecurrenceEndField field={field} value={d.end??endDraft()} onChange={end=>update({end})}/>}
      <AlarmSoundField value={d.sound} onChange={sound=>update({sound})}/>
      <label className="flex items-center gap-2">Snooze (minutes)<input className={`${field} w-20`} type="number" min={1} max={1440} value={Number.isNaN(d.snooze)?"":d.snooze} onChange={e=>update({snooze:e.target.valueAsNumber})}/></label>
    </>}
    {!result&&<span role="alert" className="text-caption text-label-2">Enter a name and valid scheduling settings.</span>}
    <Button primary disabled={!result} onClick={()=>{if(result)onSave(result);}}>Apply subtask</Button>
    <span className="text-caption text-label-2">Save the parent task to activate these changes.</span>
  </div>;
}
