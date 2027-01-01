import { NO_PROJECT_ID } from "./model";
import { useState } from "react";
import { Button } from "../../ui/controls";
import { todos, todoActions } from "./store";
import { formatDateTime24 } from "./dateTime24";
import type { Shelf } from "./taskLifecycle";
export function TaskShelfPanel({shelf,onClose}:{shelf:Shelf;onClose:()=>void}) {
  const {shelved=[],projects}=todos.use();
  const [confirm,setConfirm]=useState<string|null>(null);
  const rows=shelved.filter(e=>e.shelf===shelf);
  return <div className="grid min-h-0 gap-2 overflow-y-auto rounded-[8px] bg-fill-1 p-2 text-footnote text-label">
    <div className="flex flex-wrap items-center gap-1"><strong className="flex-1">{shelf==="archive"?"Archive":"Trash"} ({rows.length})</strong>{shelf==="trash"&&rows.length>0&&<Button onClick={()=>setConfirm("all")}>Empty Trash</Button>}<Button onClick={onClose}>Close</Button></div>
    <p className="text-caption text-label-2">Alarms are suspended here. Restoring an overdue task may reactivate its alarm. Tasks whose original project was deleted return to the first available project, or Tasks if none exists.</p>
    {!rows.length&&<p className="text-caption text-label-2">No tasks.</p>}
    {rows.map(e=><div key={e.task.id} className="flex flex-wrap items-center gap-1 rounded-[8px] bg-fill-2 p-2"><div className="min-w-0 flex-1"><div className="break-words">{e.task.text}</div><div className="text-caption text-label-2">{e.task.projectId===NO_PROJECT_ID?"No project":projects.find(p=>p.id===e.task.projectId)?.name??"Deleted project"} · {formatDateTime24(e.at)}</div></div><Button onClick={()=>{todoActions.restore(e.task.id);setConfirm(null);}}>Restore</Button>{shelf==="trash"&&<Button onClick={()=>setConfirm(`task:${e.task.id}`)}>Delete forever</Button>}</div>)}
    {shelf==="trash"&&confirm&&<div role="group" aria-label="Confirm permanent deletion" className="flex flex-wrap items-center gap-1"><span className="flex-1">{confirm==="all"?"Permanently delete all trash?":"Permanently delete this task?"} This cannot be undone.</span><Button onClick={()=>{todoActions.purgeTrash(confirm==="all"?undefined:confirm.slice(5));setConfirm(null);}}>Confirm</Button><Button onClick={()=>setConfirm(null)}>Cancel</Button></div>}
  </div>;
}
