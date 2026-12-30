import { useEffect, useState } from "react";
import { Button, Select } from "../../ui/controls";
import { HeaderActions, HeaderButton } from "../../notch/header";
import { Plus } from "../../ui/iconset";
import { parseQuickReminder } from "./quickReminder";
import { localDateTime } from "./advanced";
import { reminderTasks, type Task } from "./model";
import { RECURRENCE_UNITS, type RecurrenceUnit } from "./recurrence";
import { todos, todoActions } from "./store";

type Filter = "upcoming" | "overdue" | "completed";
type Draft = { text: string; date: string; category: string; unit: RecurrenceUnit | "none"; interval: number; offsets: string; snooze: number };
const field = "min-w-0 rounded bg-fill-2 px-2 py-1 text-label text-footnote";
const filters: {value: Filter; label: string}[] = [{value:"upcoming",label:"Upcoming"},{value:"overdue",label:"Overdue"},{value:"completed",label:"Completed"}];
function initial(task?: Task): Draft {
  return {text:task?.text ?? "",date:localDateTime(task?.due ?? task?.alertAt ?? Date.now()+3600000),category:task?.reminder?.category ?? "",unit:task?.reminder?.recurrence?.unit ?? task?.advanced?.repeat ?? "none",interval:task?.reminder?.recurrence?.interval ?? 1,offsets:(task?.reminder?.advanceMinutes ?? []).join(", "),snooze:task?.reminder?.snoozeMinutes ?? 10};
}
export function SurremindersView() {
  const {tasks} = todos.use();
  const [quick,setQuick] = useState("");
  const [quickError,setQuickError] = useState("");
  const [now,setNow] = useState(Date.now);
  const [filter,setFilter] = useState<Filter>("upcoming");
  const [edit,setEdit] = useState<string|null>(null);
  const [draft,setDraft] = useState<Draft>(initial);
  const [error,setError] = useState("");
  const [remove,setRemove] = useState<string|null>(null);
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer);},[]);
  const reminders=reminderTasks(tasks);
  const isOverdue=(t:Task)=> (t.due ?? t.alertAt ?? Infinity)<=now;
  const visible=reminders.filter(t=>filter==="completed"?t.done:!t.done&&(filter==="overdue"?isOverdue(t):!isOverdue(t))).sort((a,b)=>filter==="completed"?(b.doneAt??0)-(a.doneAt??0):(a.alertAt??a.due??Infinity)-(b.alertAt??b.due??Infinity));
  function open(task?:Task){setEdit(task?.id??"new");setDraft(initial(task));setRemove(null);setError("");}
  function previewQuick(){
    const parsed=parseQuickReminder(quick,Date.now());
    if(!parsed){setQuickError("Use a title followed by a time, e.g. Call Sam tomorrow at 9am, or Pay bill in 2 hours.");return;}
    open(); setDraft({...initial(),text:parsed.text,date:localDateTime(parsed.due),unit:parsed.unit,interval:parsed.interval}); setQuickError("");setQuick("");
  }
  function close(){setEdit(null);setError("");}
  function save(){
    const due=new Date(draft.date).getTime();
    if(!draft.text.trim()||!Number.isFinite(due)){setError("Enter a title and a valid date and time.");return;}
    if(draft.unit!=="none"&&(!Number.isInteger(draft.interval)||draft.interval<1||draft.interval>365)){setError("Repeat interval must be 1–365.");return;}
    const old=tasks.find(t=>t.id===edit);
    if(edit!=="new"&&!old){setError("This reminder no longer exists.");return;}
    const oldRule=old?.reminder?.recurrence;
    const recurrence=draft.unit==="none"?undefined:{unit:draft.unit,interval:draft.interval,anchor:oldRule&&old?.due===due&&oldRule.unit===draft.unit&&oldRule.interval===draft.interval?oldRule.anchor:due};
    const advanceMinutes=draft.offsets.trim()?draft.offsets.split(",").map(x=>Number(x.trim())):[];
    if(advanceMinutes.length>5||advanceMinutes.some(n=>!Number.isInteger(n)||n<1||n>40320)){setError("Enter up to five advance alerts in minutes (1–40320), separated by commas.");return;}
    if(!Number.isInteger(draft.snooze)||draft.snooze<1||draft.snooze>1440){setError("Snooze must be 1–1440 minutes.");return;}
    const meta={category:draft.category,recurrence,advanceMinutes,snoozeMinutes:draft.snooze};
    if(edit==="new") {if(!todoActions.addReminder(draft.text,due,meta)){setError("Unable to create reminder.");return;}}
    else if(edit) todoActions.saveReminder(edit,draft.text,due,meta);
    setFilter(due<=Date.now()?"overdue":"upcoming");close();
  }
  return <div className="flex h-full min-h-0 flex-col gap-2 px-4 pt-1 pb-2 text-footnote">
    <HeaderActions><HeaderButton label="Add reminder" onClick={()=>open()}><Plus size={14} weight="bold"/></HeaderButton></HeaderActions>
    <div className="flex items-center gap-2"><div className="flex min-w-0 flex-1 gap-1">{filters.map(f=><Button key={f.value} onClick={()=>{setFilter(f.value);close();setRemove(null);}}>{filter===f.value?"• ":""}{f.label} ({reminders.filter(t=>f.value==="completed"?t.done:!t.done&&(f.value==="overdue"?isOverdue(t):!isOverdue(t))).length})</Button>)}</div><Button onClick={()=>open()}>Add</Button></div>
    <form className="flex items-center gap-2" onSubmit={e=>{e.preventDefault();previewQuick();}}>
      <input aria-label="Quick reminder" className={`${field} flex-1`} placeholder="Remind me to call Sam tomorrow at 9am" value={quick} maxLength={1200} onChange={e=>{setQuick(e.target.value);setQuickError("");}}/>
      <button type="submit" className="pressable rounded bg-fill-2 px-3 py-1 text-label" disabled={!quick.trim() || edit!==null}>Preview</button>
    </form>
    {quickError&&<span role="alert">{quickError}</span>}
    <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]">
      {edit!==null&&<form className="mb-2 grid gap-2 rounded bg-fill-1 p-2" onSubmit={e=>{e.preventDefault();save();}}>
        <strong>{edit==="new"?"New reminder":"Edit reminder"}</strong>
        <label>Title<input autoFocus className={`${field} w-full`} value={draft.text} maxLength={1000} onChange={e=>setDraft(d=>({...d,text:e.target.value}))}/></label>
        <label>Date and time <input className={field} type="datetime-local" value={draft.date} onChange={e=>setDraft(d=>({...d,date:e.target.value}))}/></label>
        <label>Category <input className={field} value={draft.category} maxLength={80} onChange={e=>setDraft(d=>({...d,category:e.target.value}))}/></label>
        <div className="flex flex-wrap items-center gap-2"><span>Repeat</span><Select value={draft.unit} options={[{value:"none",label:"Never"},...RECURRENCE_UNITS.map(value=>({value,label:value}))]} onChange={unit=>setDraft(d=>({...d,unit}))}/>{draft.unit!=="none"&&<label>Every <input className={field} type="number" min={1} max={365} value={draft.interval} onChange={e=>setDraft(d=>({...d,interval:Number(e.target.value)}))}/></label>}</div>
        <label>Advance alerts (minutes before due)<input className={`${field} w-full`} placeholder="e.g. 60, 15, 5" value={draft.offsets} onChange={e=>setDraft(d=>({...d,offsets:e.target.value}))}/></label>
        <label>Snooze minutes <input className={field} type="number" min={1} max={1440} value={draft.snooze} onChange={e=>setDraft(d=>({...d,snooze:Number(e.target.value)}))}/></label>
        {error&&<span role="alert">{error}</span>}
        <div className="flex gap-2"><button type="submit" className="pressable rounded bg-fill-2 px-3 py-1 text-label">Save reminder</button><button type="button" className="pressable rounded bg-fill-2 px-3 py-1 text-label" onClick={close}>Cancel</button></div>
      </form>}
      {!visible.length&&<div className="py-4 text-center text-label-3">No {filter} reminders</div>}
      {visible.map(t=><div key={t.id} className="border-b border-fill-2 py-2"><div className="flex items-center gap-2"><span className="min-w-0 flex-1"><span className="block break-words font-medium">{t.text}</span><span className="text-label-3">{t.due===null?"No date":new Date(t.due).toLocaleString()}{t.reminder?.category?` · ${t.reminder.category}`:""}{t.reminder?.recurrence?` · ${t.reminder.recurrence.unit} / ${t.reminder.recurrence.interval}`:""}</span></span>{!t.done&&<Button onClick={()=>open(t)}>Edit</Button>}{!t.done&&t.alertAt!==null&&t.alertAt<=now&&<Button onClick={()=>todoActions.snooze(t.id)}>Snooze {t.reminder?.snoozeMinutes??10}m</Button>}{!t.done&&<Button onClick={()=>todoActions.done(t.id)}>Done</Button>}<Button onClick={()=>{close();setRemove(v=>v===t.id?null:t.id);}}>Delete</Button></div>{remove===t.id&&<div className="flex flex-wrap items-center gap-2 pt-2"><span>Delete this {t.reminder?.kind==="standalone"?"reminder":"task and its reminder"}?</span><Button onClick={()=>{todoActions.remove(t.id);setRemove(null);}}>Confirm delete</Button><Button onClick={()=>setRemove(null)}>Cancel</Button></div>}</div>)}
    </div>
  </div>;
}
