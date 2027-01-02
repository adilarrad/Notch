import { NotificationScheduleField, scheduleDraft, buildSchedule, type ScheduleDraft } from "./NotificationScheduleField";
import { RecurrenceEndField } from "./RecurrenceEndField";
import { buildRecurrence, endDraft, type EndDraft } from "./recurrenceEnd";
import { GroupedAlertsView, groupedAlertsOpen } from "./GroupedAlertsView";
import { AlarmSoundField, ReminderAlarmSettings } from "./ReminderAlarmSettings";
import { type SoundChoice } from "./alarmChoices";
import { useEffect, useState } from "react";
import { Button } from "../../ui/controls";
import { ReminderSelect as Select } from "./ReminderSelect";
import { HeaderActions, HeaderButton } from "../../notch/header";
import { CalendarReminderPicker } from "./CalendarReminderPicker";
import { Plus } from "../../ui/iconset";
import { categories, categoryOf } from "./history";
import { parseQuickReminder } from "./quickReminder";
import { DateTime24Input } from "./DateTime24Input";
import { formatDateTime24, minuteDateTime, parseDateTime24 } from "./dateTime24";
import { reminderTasks, type Task } from "./model";
import { repeatLabel } from "./taskEditor";
import { RECURRENCE_UNITS, type RecurrenceUnit } from "./recurrence";
import { todos, todoActions, notificationTimes } from "./store";

type Filter = "upcoming" | "overdue" | "completed" | "history";
type Draft = { text: string; date: string; category: string; unit: RecurrenceUnit | "none"; interval: number; offsets: string; snooze: number; alarmSound: SoundChoice; end: EndDraft; notification: ScheduleDraft };
const field = "min-w-0 rounded bg-fill-2 px-2 py-1 text-label text-footnote";
const filters: {value: Filter; label: string}[] = [{value:"upcoming",label:"Upcoming"},{value:"overdue",label:"Overdue"},{value:"completed",label:"Completed"},{value:"history",label:"History"}];
function initial(task?: Task): Draft {
  return {text:task?.text ?? "",date:minuteDateTime(task?.due ?? task?.alertAt ?? Date.now()+3600000),category:task?.reminder?.category ?? "",unit:task?.reminder?.recurrence?.unit ?? task?.advanced?.repeat ?? "none",interval:task?.reminder?.recurrence?.interval ?? 1,offsets:(task?.reminder?.advanceMinutes ?? []).join(", "),snooze:task?.reminder?.snoozeMinutes ?? 10,alarmSound:task?.reminder?.alarmSound??"default",end:endDraft(task?.reminder?.recurrence),notification:scheduleDraft(task?.reminder?.notificationSchedule,Date.now(),task?.due)};
}
export function SurremindersView() {
  const open=groupedAlertsOpen.use();
  return <div className="h-full min-h-0"><div className={open?"hidden":"h-full min-h-0"}><SurremindersViewContent /></div>{open&&<GroupedAlertsView />}</div>;
}
function SurremindersViewContent() {
  const {tasks,history=[]} = todos.use();
  const nextNotifications=notificationTimes.use();
  const [calendarPicker,setCalendarPicker] = useState(false);
  const [category,setCategory] = useState("all");
  const [clearHistory,setClearHistory] = useState(false);
  const [quick,setQuick] = useState("");
  const [quickError,setQuickError] = useState("");
  const [now,setNow] = useState(Date.now);
  const [filter,setFilter] = useState<Filter>("upcoming");
  const [edit,setEdit] = useState<string|null>(null);
  const [draft,setDraft] = useState<Draft>(initial);
  const [error,setError] = useState("");
  const [remove,setRemove] = useState<string|null>(null);
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer);},[]);
  const allReminders=reminderTasks(tasks);
  const availableCategories=categories(tasks,history);
  const selectedCategory=category.startsWith("cat:")&&!availableCategories.includes(category.slice(4))?"all":category;
  const matchCategory=(value:string)=>selectedCategory==="all" || (selectedCategory==="uncategorized"?value==="":selectedCategory===`cat:${value}`);
  const reminders=allReminders.filter(t=>matchCategory(categoryOf(t)));
  const visibleHistory=history.filter(h=>matchCategory(h.category));
  const isOverdue=(t:Task)=> (t.due ?? (t.reminder?.notificationSchedule?nextNotifications[t.id]:t.alertAt) ?? Infinity)<=now;
  const visible=reminders.filter(t=>filter==="history"?false:filter==="completed"?t.done:!t.done&&(filter==="overdue"?isOverdue(t):!isOverdue(t))).sort((a,b)=>filter==="completed"?(b.doneAt??0)-(a.doneAt??0):(nextNotifications[a.id]??a.alertAt??a.due??Infinity)-(nextNotifications[b.id]??b.alertAt??b.due??Infinity));
  function open(task?:Task){setCalendarPicker(false);setEdit(task?.id??"new");setDraft(initial(task));setRemove(null);setError("");}
  function previewQuick(){
    const parsed=parseQuickReminder(quick,Date.now());
    if(!parsed){setQuickError("Use a title followed by a time, e.g. Call Sam tomorrow at 9am, or Pay bill in 2 hours.");return;}
    open(); setDraft({...initial(),text:parsed.text,date:minuteDateTime(parsed.due),unit:parsed.unit,interval:parsed.interval}); setQuickError("");setQuick("");
  }
  function close(){setEdit(null);setError("");}
  function save(){
    const due=parseDateTime24(draft.date, tasks.find(t=>t.id===edit)?.due ?? null);
    if(!draft.text.trim()||!Number.isFinite(due)){setError("Enter a title and a valid date and time.");return;}
    if(draft.unit!=="none"&&(!Number.isInteger(draft.interval)||draft.interval<1||draft.interval>365)){setError("Repeat interval must be 1–365.");return;}
    const old=tasks.find(t=>t.id===edit);
    if(edit!=="new"&&!old){setError("This reminder no longer exists.");return;}
    const oldRule=old?.reminder?.recurrence;
    const recurrence=draft.unit==="none"?undefined:buildRecurrence(draft.unit,draft.interval,oldRule&&old?.due===due&&oldRule.unit===draft.unit&&oldRule.interval===draft.interval?oldRule.anchor:due,due,draft.end,oldRule);
    if(draft.unit!=="none"&&!recurrence){setError("Enter a valid recurrence end date or occurrence count.");return;}
    const advanceMinutes=draft.offsets.trim()?draft.offsets.split(",").map(x=>Number(x.trim())):[];
    if(advanceMinutes.length>5||advanceMinutes.some(n=>!Number.isInteger(n)||n<1||n>40320)){setError("Enter up to five advance alerts in minutes (1–40320), separated by commas.");return;}
    if(!Number.isInteger(draft.snooze)||draft.snooze<1||draft.snooze>1440){setError("Snooze must be 1–1440 minutes.");return;}
    let notificationSchedule=buildSchedule(draft.notification,due,old?.reminder?.notificationSchedule,old?.due);
    if(notificationSchedule===undefined){setError("Check the reminder schedule.");return;}
    if(notificationSchedule?.cadence.kind==="single"&&recurrence&&notificationSchedule.referenceDue===undefined)notificationSchedule={...notificationSchedule,referenceDue:due};
    const meta={category:draft.category,recurrence,advanceMinutes,snoozeMinutes:draft.snooze,alarmSound:draft.alarmSound,notificationSchedule:notificationSchedule??undefined};
    if(edit==="new") {if(!todoActions.addReminder(draft.text,due,meta)){setError("Unable to create reminder.");return;}}
    else if(edit) todoActions.saveReminder(edit,draft.text,due,meta);
    setCategory("all");setFilter(due<=Date.now()?"overdue":"upcoming");close();
  }
  return <div className="flex h-full min-h-0 flex-col gap-2 px-4 pt-1 pb-2 text-footnote text-label">
    <HeaderActions><HeaderButton label="Add reminder" onClick={()=>open()}><Plus size={14} weight="bold"/></HeaderButton></HeaderActions>
    <div className="flex shrink-0 items-center gap-2"><div className="flex min-w-0 flex-1 flex-wrap gap-1">{filters.map(f=><Button key={f.value} onClick={()=>{setFilter(f.value);setCalendarPicker(false);close();setRemove(null);setClearHistory(false);}}>{filter===f.value?"• ":""}{f.label} ({f.value==="history"?visibleHistory.length:reminders.filter(t=>f.value==="completed"?t.done:!t.done&&(f.value==="overdue"?isOverdue(t):!isOverdue(t))).length})</Button>)}</div><Button onClick={()=>{close();setRemove(null);setCalendarPicker(v=>!v);}}>From Calendar</Button><Button onClick={()=>open()}>Add</Button></div>
    <div className="flex shrink-0 flex-wrap items-center gap-2"><span>Category</span><Select value={selectedCategory} options={[{value:"all",label:"All categories"},{value:"uncategorized",label:"Uncategorized"},...availableCategories.map(c=>({value:`cat:${c}`,label:c}))]} onChange={value=>{setCategory(value);close();setRemove(null);setClearHistory(false);}}/>{filter==="history"&&history.length>0&&<Button onClick={()=>setClearHistory(v=>!v)}>Clear history</Button>}</div>
    {clearHistory&&filter==="history"&&<div className="flex flex-wrap items-center gap-2"><span>Clear all completion history? Reminders will not be deleted.</span><Button onClick={()=>{todoActions.clearReminderHistory();setClearHistory(false);}}>Confirm clear</Button><Button onClick={()=>setClearHistory(false)}>Cancel</Button></div>}
    <form className="flex shrink-0 items-center gap-2" onSubmit={e=>{e.preventDefault();previewQuick();}}>
      <input aria-label="Quick reminder" className={`${field} flex-1`} placeholder="Remind me to call Sam tomorrow at 9am" value={quick} maxLength={1200} onChange={e=>{setQuick(e.target.value);setQuickError("");}}/>
      <button type="submit" className="pressable rounded bg-fill-2 px-3 py-1 text-label" disabled={!quick.trim() || edit!==null}>Preview</button>
    </form>
    {quickError&&<span role="alert">{quickError}</span>}
    <div className="relative min-h-[64px] flex-1 overflow-y-auto [scrollbar-width:thin] text-label" style={{ isolation: "isolate", transform: "translateZ(0)" }}>
      <ReminderAlarmSettings/>
      {calendarPicker&&<CalendarReminderPicker onClose={()=>setCalendarPicker(false)} onCreated={()=>{setCategory("all");setFilter("upcoming");setCalendarPicker(false);}}/>}
      {edit!==null&&<form className="mb-2 grid gap-2 rounded bg-fill-1 p-2" onSubmit={e=>{e.preventDefault();save();}}>
        <strong>{edit==="new"?"New reminder":"Edit reminder"}</strong>
        <label>Title<input autoFocus className={`${field} w-full`} value={draft.text} maxLength={1000} onChange={e=>setDraft(d=>({...d,text:e.target.value}))}/></label>
        <label>Date and time <DateTime24Input className={field} value={draft.date} onChange={value=>setDraft(d=>({...d,date:value}))}/></label>
        <label>Category <input className={field} value={draft.category} maxLength={80} onChange={e=>setDraft(d=>({...d,category:e.target.value}))}/></label>
        <div className="flex flex-wrap items-center gap-2"><span>Repeat</span><Select value={draft.unit} options={[{value:"none",label:"Never"},...RECURRENCE_UNITS.map(value=>({value,label:({secondly:"Seconds",minutely:"Minutes",hourly:"Hours",daily:"Days",weekly:"Weeks",monthly:"Months",yearly:"Years"} as const)[value]}))]} onChange={unit=>setDraft(d=>({...d,unit}))}/>{draft.unit!=="none"&&<label>Every <input className={field} type="number" min={1} max={365} value={draft.interval} onChange={e=>setDraft(d=>({...d,interval:Number(e.target.value)}))}/></label>}</div>
        {draft.unit!=="none"&&<RecurrenceEndField field={field} value={draft.end} onChange={end=>setDraft(d=>({...d,end}))}/>}
        {draft.notification.mode==="legacy"&&<label>Advance alerts (minutes before due)<input className={`${field} w-full`} placeholder="e.g. 60, 15, 5" value={draft.offsets} onChange={e=>setDraft(d=>({...d,offsets:e.target.value}))}/></label>}
        <label>Snooze minutes <input className={field} type="number" min={1} max={1440} value={draft.snooze} onChange={e=>setDraft(d=>({...d,snooze:Number(e.target.value)}))}/></label>
        <NotificationScheduleField draft={draft.notification} onChange={notification=>setDraft(d=>({...d,notification}))} valid={buildSchedule(draft.notification,parseDateTime24(draft.date),tasks.find(t=>t.id===edit)?.reminder?.notificationSchedule,tasks.find(t=>t.id===edit)?.due)!==undefined}/>
        <AlarmSoundField value={draft.alarmSound} onChange={alarmSound=>setDraft(d=>({...d,alarmSound}))}/>
        {error&&<span role="alert">{error}</span>}
        <div className="flex gap-2"><button type="submit" className="pressable rounded bg-fill-2 px-3 py-1 text-label">Save reminder</button><button type="button" className="pressable rounded bg-fill-2 px-3 py-1 text-label" onClick={close}>Cancel</button></div>
      </form>}
      {filter==="history"&&<div className="grid gap-1">{visibleHistory.length===0?<div className="py-4 text-center text-label-2">No completion history</div>:visibleHistory.map(h=><div key={JSON.stringify([h.taskId,h.due,h.completedAt])} className="relative border-b border-fill-2 py-2 text-label" style={{ opacity: 1, visibility: "visible" }}><span className="block break-words font-medium text-label">{h.title}</span><span className="text-label-2">Completed {formatDateTime24(h.completedAt)}{h.category?` · ${h.category}`:""}{h.due!==null?` · Due ${formatDateTime24(h.due)}`:""}</span></div>)}</div>}
      {filter!=="history"&&!visible.length&&<div className="py-4 text-center text-label-2">No {filter} reminders</div>}
      {visible.map(t=><div key={t.id} className="relative border-b border-fill-2 py-2 text-label" style={{ opacity: 1, visibility: "visible" }}><div className="flex items-center gap-2"><span className="min-w-0 flex-1"><span className="block break-words font-medium text-label">{t.text}</span><span className="text-label-2">{t.due===null?"No date":formatDateTime24(t.due)}{t.reminder?.category?` · ${t.reminder.category}`:""}{t.reminder?.calendarOrigin?" · Google Calendar (local copy)":""}{t.reminder?.notificationSchedule?` · ${t.reminder.repeatPaused?"Reminders paused":nextNotifications[t.id]!==undefined?`Next reminder ${formatDateTime24(nextNotifications[t.id])}`:"Reminder schedule"}`:""}{repeatLabel(t)?` · ${repeatLabel(t)}${t.reminder?.repeatPaused?" (paused)":""}`:""}</span></span>{!t.done&&(repeatLabel(t)||t.reminder?.notificationSchedule)&&<Button onClick={()=>todoActions.pauseRepeat(t.id,!t.reminder?.repeatPaused)}>{t.reminder?.repeatPaused?"Resume alarm":"Pause alarm"}</Button>}{!t.done&&repeatLabel(t)&&<Button onClick={()=>todoActions.skipOccurrence(t.id)}>Skip</Button>}{!t.done&&<Button onClick={()=>open(t)}>Edit</Button>}{!t.done&&!t.reminder?.notificationSchedule&&t.alertAt!==null&&t.alertAt<=now&&<Button onClick={()=>todoActions.snooze(t.id)}>Snooze {t.reminder?.snoozeMinutes??10}m</Button>}{!t.done&&<Button onClick={()=>todoActions.done(t.id)}>Done</Button>}<Button onClick={()=>{close();setRemove(v=>v===t.id?null:t.id);}}>Delete</Button></div>{remove===t.id&&<div className="flex flex-wrap items-center gap-2 pt-2"><span>Delete this {t.reminder?.kind==="standalone"?"reminder":"task and its reminder"}?</span><Button onClick={()=>{todoActions.remove(t.id);setRemove(null);}}>Confirm delete</Button><Button onClick={()=>setRemove(null)}>Cancel</Button></div>}</div>)}
    </div>
  </div>;
}
