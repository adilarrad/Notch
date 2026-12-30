import { formatDateTime24 } from "./dateTime24";
import { useState } from "react";
import { Button } from "../../ui/controls";
import { ReminderSelect as Select } from "./ReminderSelect";
import { calendar, refreshCalendar, useCalendarViewer } from "../calendar/store";
import { upcomingGoogleEvents, calendarReminderDue, hasCalendarReminder } from "./calendarReminder";
import { todos, todoActions } from "./store";

export function CalendarReminderPicker({onClose,onCreated}:{onClose:()=>void;onCreated:()=>void}) {
  useCalendarViewer();
  const {data,loading,error}=calendar.use();
  const {tasks}=todos.use();
  const [selected,setSelected]=useState("");
  const [minutes,setMinutes]=useState(15);
  const [message,setMessage]=useState("");
  const rows=upcomingGoogleEvents(data,Date.now());
  const row=rows.find(r=>r.key===selected);
  const due=row?calendarReminderDue(row.origin.start,minutes,Date.now()):null;
  const duplicate=row?hasCalendarReminder(tasks,row.origin):false;
  function add(){
    // Recheck the latest synchronized snapshot and current local tasks at save time.
    const state=calendar.get();
    const current=upcomingGoogleEvents(state.data,Date.now()).find(r=>r.key===selected);
    if (state.loading || state.error || !current) {setMessage("Event no longer available. Refresh Calendar and select it again.");return;}
    const at=calendarReminderDue(current.origin.start,minutes,Date.now());
    if(at===null){setMessage("Choose a reminder time in the future.");return;}
    if(hasCalendarReminder(todos.get().tasks,current.origin)){setMessage("A pending reminder already exists for this event.");return;}
    if(!todoActions.addReminder(current.title,at,{category:"Calendar",calendarOrigin:current.origin})){setMessage("Unable to create reminder.");return;}
    onCreated();
  }
  return <div className="mb-2 grid gap-2 rounded bg-fill-1 p-2 text-label">
    <div className="flex flex-wrap items-center gap-2"><strong className="flex-1">Reminder from Google Calendar</strong><Button disabled={loading} onClick={()=>void refreshCalendar(true)}>Refresh</Button><Button onClick={onClose}>Close</Button></div>
    <span className="text-label-2">Creates a local copy. Changes to the Calendar event will not change this reminder. Timed upcoming events only.</span>
    {loading&&<span role="status">Synchronizing calendars…</span>}
    {error&&<span role="status">Calendar synchronization failed. Refresh and retry.</span>}
    {!loading&&!rows.length&&<span>No upcoming timed events from synchronized Google accounts. Enable Calendar in Connections and refresh.</span>}
    <Select width="w-full" value={row?selected:""} options={[{value:"",label:"Choose an event"},...rows.map(r=>({value:r.key,label:`${r.title} · ${formatDateTime24(r.origin.start)} · ${r.calendarName}`}))]} onChange={v=>{setSelected(v);setMessage("");}}/>
    <label>Minutes before event <input className="min-w-0 rounded bg-fill-2 px-2 py-1 text-label" type="number" min={0} max={40320} value={Number.isNaN(minutes)?"":minutes} onChange={e=>{setMinutes(e.target.valueAsNumber);setMessage("");}}/></label>
    {row&&<span>Event starts: {formatDateTime24(row.origin.start)}</span>}
    {row&&<span>{due===null?"Choose a future reminder time.":`Reminder: ${formatDateTime24(due)}`}</span>}
    {duplicate&&<span>A pending reminder already exists for this event.</span>}
    {message&&<span role="alert">{message}</span>}
    <div className="flex gap-2"><Button disabled={!row||due===null||duplicate||loading||!!error} onClick={add}>Create local reminder</Button><Button onClick={onClose}>Cancel</Button></div>
  </div>;
}
