import { useState } from "react";
import { createStore } from "../../lib/store";
import { Button } from "../../ui/controls";
import { NO_PROJECT_ID } from "./model";
import { todos } from "./store";
import { DateTime24Input } from "./DateTime24Input";
import { minuteDateTime, parseDateTime24 } from "./dateTime24";
import { instantiateTemplate, makeTemplate, normalizeTemplates, templateAnchor, type TaskTemplate } from "./taskTemplates";
const templates=createStore<TaskTemplate[]>([],{persist:"todo-templates-v1"});
templates.set(normalizeTemplates(templates.get()));
const field="min-w-0 rounded-[8px] bg-fill-2 px-2 py-1 text-footnote text-label";
export function TaskTemplatesPanel({projectId,onClose,onCreated}:{projectId:string;onClose:()=>void;onCreated:()=>void}) {
  const state=todos.use();const saved=templates.use();
  const [source,setSource]=useState("");const [name,setName]=useState("");
  const [selected,setSelected]=useState("");const [rename,setRename]=useState("");
  const [date,setDate]=useState(()=>minuteDateTime(Date.now()+3600000));
  const [remove,setRemove]=useState(false);const [error,setError]=useState("");
  const task=state.tasks.find(t=>t.id===source), template=saved.find(t=>t.id===selected);
  const scheduled=!!template && templateAnchor(template.task)!==null;
  return <div className="grid shrink-0 gap-2 rounded-[8px] bg-fill-1 p-2 text-footnote text-label">
    <div className="flex items-center justify-between"><strong>Task templates</strong><Button onClick={onClose}>Close</Button></div>
    <div className="flex flex-wrap gap-1"><select className={field} aria-label="Task to save as template" value={source} onChange={e=>{setSource(e.target.value);setName(state.tasks.find(t=>t.id===e.target.value)?.text.slice(0,80)??"");}}><option value="">Choose task…</option>{state.tasks.map(t=><option key={t.id} value={t.id}>{t.text}</option>)}</select><input className={field} aria-label="Template name" value={name} maxLength={80} onChange={e=>setName(e.target.value)}/><Button disabled={!task||!name.trim()||saved.length>=100} onClick={()=>{if(!task)return;const next=makeTemplate(task,crypto.randomUUID(),name);if(next)templates.set(v=>[...v,next].slice(0,100));setSource("");setName("");}}>Save as template</Button></div>
    <select className={field} aria-label="Saved template" value={selected} onChange={e=>{setSelected(e.target.value);setRename(saved.find(t=>t.id===e.target.value)?.name??"");setRemove(false);setError("");}}><option value="">Choose template…</option>{saved.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>
    {template&&<><span className="text-caption text-label-2">{template.task.text} · {template.task.advanced?.subtasks.length??0} subtasks</span>
      <div className="flex flex-wrap gap-1"><input className={field} aria-label="Rename template" maxLength={80} value={rename} onChange={e=>setRename(e.target.value)}/><Button disabled={!rename.trim()} onClick={()=>templates.set(v=>v.map(t=>t.id===selected?{...t,name:rename.trim()}:t))}>Rename</Button><Button onClick={()=>setRemove(true)}>Delete template</Button></div>
      {remove&&<div className="flex gap-1"><span>Delete this template? Existing tasks stay unchanged.</span><Button onClick={()=>{templates.set(v=>v.filter(t=>t.id!==selected));setSelected("");setRemove(false);}}>Confirm</Button><Button onClick={()=>setRemove(false)}>Cancel</Button></div>}
      {scheduled&&<div className="grid gap-1"><span>New earliest deadline (24h)</span><DateTime24Input value={date} onChange={setDate} className={field}/><span className="text-caption text-label-2">Other deadlines retain their relative offsets. Recurrence starts from each new deadline.</span></div>}
      <Button primary onClick={()=>{const now=Date.now();const current=templates.get().find(t=>t.id===selected);if(!current)return;const next=instantiateTemplate(current,projectId,scheduled?parseDateTime24(date):null,now,()=>crypto.randomUUID());if(!next||(projectId!==NO_PROJECT_ID&&!todos.get().projects.some(p=>p.id===projectId))){setError("Choose a valid future deadline and project.");return;}todos.set(s=>({...s,tasks:[next,...s.tasks]}));setError("");onCreated();}}>{projectId===NO_PROJECT_ID?"Create task without project":"Create task in current project"}</Button>
      {error&&<span role="alert">{error}</span>}</>}
    <span className="text-caption text-label-2">Templates are inactive until created as tasks.</span>
  </div>;
}
