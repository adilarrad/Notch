import { NotificationScheduleField, scheduleDraft, buildSchedule } from "./NotificationScheduleField";
import { TimeControl, TaskTimePanel, ProjectTime } from "./TaskTimePanel";
import { TaskResourcesPanel, TaskResourcesPreview } from "./TaskResourcesPanel";
import { blockedBy, hasDependencyCycle } from "./taskResources";
import { RecurrenceEndField } from "./RecurrenceEndField";
import { buildRecurrence, endDraft } from "./recurrenceEnd";
import { TaskShelfPanel } from "./TaskShelfPanel";
import { canUndo, type Shelf } from "./taskLifecycle";
import { TaskTemplatesPanel } from "./TaskTemplatesPanel";
import { normalizeTags } from "./taskTags";
import { visibleSelection, type BatchAction } from "./taskBatch";
import { OrderGrip, orderDrop } from "./OrderGrip";
import { reorderItems } from "./manualOrder";
import { GroupedAlertsView, groupedAlertsOpen } from "./GroupedAlertsView";
import { applySubtaskAction, type SubtaskAction } from "./subtaskActions";
import { SubtaskEditor } from "./SubtaskEditorPanel";
import { subtaskProgress } from "./subtaskEditor";
import { DateTime24Input } from "./DateTime24Input";
import { formatDateTime24, minuteDateTime, parseDateTime24 } from "./dateTime24";
import { AlarmSoundField } from "./ReminderAlarmSettings";
import { type SoundChoice } from "./alarmChoices";
import { useEffect, useState, type ReactNode } from "react";
import { requestSize } from "../../notch/size";
import { holdOpen } from "../../notch/useNotchState";
import { t as translate } from "../../i18n";
import { Button } from "../../ui/controls";
import { Check } from "../../ui/iconset";
import { dueSubtasks, notificationTimes, todoActions, todos } from "./store";
import { NO_PROJECT_ID, sortTasks, type Task } from "./model";
import { advanced, PRIORITIES, type Priority, type Subtask } from "./advanced";
import { RECURRENCE_UNITS, type RecurrenceUnit } from "./recurrence";
import { taskRepeat, repeatLabel, taskProgress, type TaskProgress } from "./taskEditor";

const field = "min-w-0 rounded-[8px] bg-fill-1 px-2 py-1 text-footnote text-label outline-none";
const label = "text-caption text-label-2";
const taskIcon = "flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-fill-2 text-label hover:bg-fill-3 focus-visible:outline disabled:opacity-40";
export function AdvancedTodosView() {
  const open=groupedAlertsOpen.use();
  return <div className="h-full min-h-0"><div className={open?"hidden":"h-full min-h-0"}><AdvancedTodosViewContent alertsOpen={open} /></div>{open&&<GroupedAlertsView />}</div>;
}
function AdvancedTodosViewContent({ alertsOpen }: { alertsOpen: boolean }) {
  const state = todos.use();
  const { projects, active, tasks } = state;
  const nextNotifications=notificationTimes.use();
  const [shelf,setShelf]=useState<Shelf|null>(null);
  const [project, setProject] = useState("*");
  const [page, setPage] = useState<"overview" | "list">("overview");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [openProjects, setOpenProjects] = useState<Set<string>>(() => new Set());
  const [projectMenu, setProjectMenu] = useState<string | null>(null);
  const [projectDialog, setProjectDialog] = useState<{kind:"new"|"rename"|"delete"; id?:string} | null>(null);
  const [sidebarTaskMenu,setSidebarTaskMenu] = useState<string|null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [priority, setPriority] = useState("all");
  const [repeatFilter, setRepeatFilter] = useState("all");
  const [starFilter, setStarFilter] = useState("all");
  const [tagFilter,setTagFilter]=useState("all");
  const [showTemplates,setShowTemplates]=useState(false);
  const [filterType, setFilterType] = useState("status");
  const [order, setOrder] = useState("default");
  const [selected, setSelected] = useState<string | null>(null);
  const [bulk, setBulk] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [menuId, setMenuId] = useState<string | null>(null);
  const [destination, setDestination] = useState("");
  const [pendingBatch, setPendingBatch] = useState<{action: BatchAction; ids: string[]} | null>(null);
  const [initialSubtask, setInitialSubtask] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const toggleExpanded = (id: string) => setExpanded(previous => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const openEditor = (id: string, subtaskId: string | null = null) => {
    if (tasks.some(t => t.id === selected) && selected !== id) return;
    setDeleteTaskId(null); setMenuId(null); setPendingBatch(null); setBulk(false); setPicked(new Set()); setInitialSubtask(subtaskId); setSelected(id);
  };
  const closeEditor = () => { setSelected(null); setInitialSubtask(null); setNewTask(null); };
  const [deleteTaskId, setDeleteTaskId] = useState<string | null>(null);
  const [newTask, setNewTask] = useState<Task | null>(null);
  const [projectName, setProjectName] = useState("");
  const [projectConfirm, setProjectConfirm] = useState<"clear" | null>(null);
  const task = newTask ?? tasks.find((t) => t.id === selected);
  const currentProject = project === NO_PROJECT_ID || projects.some((p) => p.id === project) ? project : active;
  const scoped = tasks.filter((t) => (project === "*" || t.projectId === currentProject) && (!detailId || t.id === detailId));
  const completed = scoped.filter((t) => t.done).length;
  const allTags = [...new Map(tasks.flatMap(t=>normalizeTags(t.advanced?.tags)).map(t=>[t.toLowerCase(),t] as const)).values()].sort((a,b)=>a.localeCompare(b));
  const matching = scoped.filter((t) => {
    const a = advanced(t.advanced);
    const repeating = !!repeatLabel(t);
    return (priority === "all" || a.priority === priority) &&
      (status === "all" || taskProgress(t) === status) &&
      (repeatFilter === "all" || (repeatFilter === "repeating" ? repeating : !repeating)) &&
      (starFilter === "all" || t.starred) &&
      (tagFilter === "all" || (tagFilter === "untagged" ? !a.tags?.length : a.tags?.some(tag=>`tag:${tag.toLowerCase()}`===tagFilter))) &&
      `${t.text}\n${a.description}\n${(a.tags??[]).join(" ")}\n${a.subtasks.map((s) => s.text).join("\n")}`.toLowerCase().includes(query.trim().toLowerCase());
  });
  const filtered = order === "manual" ? matching : sortTasks(matching);
  if (order === "title") filtered.sort((a, b) => a.text.localeCompare(b.text));
  if (order === "newest") filtered.sort((a, b) => b.createdAt - a.createdAt);
  if (order === "due") filtered.sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity) || 0);
  const filterGroups = [
    { id: "status", label: "Status", value: status, set: setStatus, options: [["all", "All"], ["pending", "Pending"], ["in-progress", "In progress"], ["completed", "Completed"]] },
    { id: "priority", label: "Priority", value: priority, set: setPriority, options: [["all", "All"], ...PRIORITIES.map(p => [p, p[0].toUpperCase() + p.slice(1)])] },
    { id: "repeat", label: "Repeat", value: repeatFilter, set: setRepeatFilter, options: [["all", "All"], ["repeating", "Repeating"], ["non-repeating", "Non-repeating"]] },
    { id: "starred", label: "Starred", value: starFilter, set: setStarFilter, options: [["all", "All"], ["starred", "Starred only"]] },
    { id: "tags", label: "Tags", value: tagFilter, set: setTagFilter, options: [["all", "All"], ["untagged","Untagged"], ...allTags.map(tag=>[`tag:${tag.toLowerCase()}`,tag])] },
    { id: "sort", label: "Sort", value: order, set: setOrder, options: [["default", "Default order"], ["manual", "Manual order"], ["title", "Name"], ["newest", "Newest"], ["due", "Deadline"]] },
  ];
  const group = filterGroups.find(g => g.id === filterType) ?? filterGroups[0];
  const activeFilters = filterGroups.filter(g => g.value !== g.options[0][0]);
  const resetFilters = () => { for (const g of filterGroups) g.set(g.options[0][0]); };
  const visible = filtered;
  const editingId = task?.id ?? null;
  const editorVisible = editingId !== null && !alertsOpen;
  useEffect(() => {
    if (!editorVisible) return;
    // Preserve the draft through native file dialogs and temporary focus loss.
    holdOpen(true);
    requestSize("todos", { w: 640, h: 420 });
    return () => { requestSize("todos", null); holdOpen(false); };
  }, [editorVisible]);
  const selectedIds = visibleSelection(filtered, picked);
  const menuTask = filtered.find(t => t.id === menuId);
  const actionIds = bulk ? selectedIds : menuTask ? [menuTask.id] : [];
  const closeBatch = () => { setBulk(false); setPicked(new Set()); setMenuId(null); setPendingBatch(null); setDestination(""); };
  const requestBatch = (action: BatchAction) => {
    if (editingId !== null || !actionIds.length) return;
    if (action === "delete" || action === "duplicate") setPendingBatch({action, ids: [...actionIds]});
    else { todoActions.batch(actionIds, action, destination); if (action === "move" && detailId) { setProject(destination); setOpenProjects(old=>new Set([...old,destination])); } closeBatch(); }
  };
  const canConfirm = !!pendingBatch && pendingBatch.ids.length === actionIds.length && pendingBatch.ids.every(id => actionIds.includes(id));
  const canReorder = order === "manual" && editingId === null && !bulk && !detailId;
  const moveTask = (source: string, target: string) => {
    if (canReorder) todoActions.reorderTasks(source, target, filtered.map(t => t.id));
  };
  useEffect(()=>{if((!projectDialog&&!deleteTaskId)||alertsOpen)return;holdOpen(true);return()=>holdOpen(false);},[projectDialog,deleteTaskId,alertsOpen]);
  useEffect(()=>{if(detailId&&!tasks.some(t=>t.id===detailId)){setDetailId(null);setDeleteTaskId(null);setMenuId(null);setPendingBatch(null);}},[detailId,tasks]);
  const showList = (id = "*", taskId: string | null = null) => {
    closeBatch(); setShelf(null); setShowTemplates(false); setProjectConfirm(null); setDetailId(taskId); setDeleteTaskId(null); setSidebarTaskMenu(null); setProjectMenu(null); setProject(id); setPage("list"); setQuery(""); resetFilters();
    if (id !== "*" && (id === NO_PROJECT_ID || projects.some(p=>p.id===id))) todoActions.setActive(id);
    if (taskId) setExpanded(prev=>new Set([...prev, taskId]));
  };
  const startNewTask = () => {
    closeBatch(); setSelected(null); setInitialSubtask(null); setSidebarTaskMenu(null); setProjectMenu(null); setDeleteTaskId(null);
    setNewTask({id:crypto.randomUUID(),projectId:project !== "*" ? currentProject : NO_PROJECT_ID,text:"",done:false,starred:false,color:null,due:null,alertAt:null,createdAt:Date.now(),doneAt:null});
  };
  // Keep the navigation state in this component while the full editor replaces its contents.
  if (task) return <TaskEditor key={task.id} task={task} creating={newTask!==null} initialSubtask={initialSubtask} back={closeEditor} onSaved={(id,projectId)=>{
    closeEditor(); setOpenProjects(prev=>new Set([...prev,projectId])); showList(projectId,id);
  }} />;
  const overview = () => { closeBatch(); setShelf(null); setShowTemplates(false); setDetailId(null); setProject("*"); setQuery(""); resetFilters(); setPage("overview"); };
  const sidebarTasks = (id:string) => sortTasks(tasks.filter(t=>t.projectId===id && `${t.text} ${advanced(t.advanced).description} ${(t.advanced?.tags??[]).join(" ")} ${advanced(t.advanced).subtasks.map(s=>s.text).join(" ")}`.toLowerCase().includes(query.trim().toLowerCase())));
  const targetProject = projects.find(p=>p.id===projectDialog?.id);
  const projectTaskCount = targetProject ? tasks.filter(t=>t.projectId===targetProject.id).length : 0;
  const nameValid = !!projectName.trim() && !projects.some(p=>p.id!==projectDialog?.id&&p.name.trim().toLowerCase()===projectName.trim().toLowerCase());
  const reminderRows = [...tasks.flatMap(t=>{const at=t.reminder?.notificationSchedule?nextNotifications[t.id]:t.alertAt;return !t.done&&!t.reminder?.repeatPaused&&at!==null&&at!==undefined?[{id:t.id,task:t,title:t.text,at}]:[];}), ...tasks.filter(t=>!t.done).flatMap(t=>advanced(t.advanced).subtasks.filter(s=>!s.done&&s.schedule&&s.schedule.alertAt!==null).map(s=>({id:JSON.stringify([t.id,s.id]),task:t,title:`${t.text} · ${s.text}`,at:s.schedule!.alertAt!})))].sort((a,b)=>a.at-b.at);
  const sidebarRow = "flex w-full min-w-0 items-center gap-1 rounded-[7px] px-1.5 py-1 text-start text-footnote text-label hover:bg-fill-2";
  return <div className="relative flex h-full min-h-0 min-w-0 gap-2 px-3 pb-2">
    <aside inert={!!projectDialog||!!deleteTaskId} aria-label="Task navigation" className="flex w-[185px] max-w-[40%] shrink-0 flex-col gap-1 overflow-y-auto rounded-[10px] bg-fill-1 p-2 [scrollbar-width:thin]">
      <button type="button" className={sidebarRow} onClick={startNewTask}>＋ New task</button>
      <input aria-label="Search tasks" placeholder="Search tasks" className={`${field} w-full`} value={query} onChange={e=>{closeBatch();setDetailId(null);setProject("*");setPage("list");setQuery(e.target.value);}} />
      <button type="button" className={`${sidebarRow} ${page==="overview"?"bg-fill-2":""}`} onClick={overview}>⌂ Overview</button>
      <div className="mt-1 flex items-center justify-between gap-1"><strong className={label}>Projects</strong><button type="button" aria-label="New project" className={taskIcon} onClick={()=>{setProjectMenu(null);setProjectName("");setProjectDialog({kind:"new"});}}>＋</button></div>
      {projects.map(p=><div key={p.id} className="min-w-0">
        <div className="flex items-center gap-1"><button type="button" aria-expanded={openProjects.has(p.id)} className={`${sidebarRow} flex-1 ${page==="list"&&project===p.id&&!detailId?"bg-fill-2":""}`} onClick={()=>{setOpenProjects(old=>{const next=new Set(old);if(next.has(p.id))next.delete(p.id);else next.add(p.id);return next;});showList(p.id);}}><span aria-hidden="true">{openProjects.has(p.id)?"▾":"▸"}</span><span className="min-w-0 flex-1 truncate">{p.name}</span></button><button type="button" className={taskIcon} aria-label={`Actions for project ${p.name}`} onClick={()=>{setSidebarTaskMenu(null);setProjectMenu(v=>v===p.id?null:p.id);}}>⋯</button></div>
        {projectMenu===p.id&&<div className="ms-2 grid gap-1 rounded-[7px] bg-fill-2 p-1"><button type="button" className={sidebarRow} onClick={()=>{setProjectName(p.name);setProjectDialog({kind:"rename",id:p.id});setProjectMenu(null);}}>Rename</button><button type="button" className={sidebarRow} onClick={()=>{setProjectDialog({kind:"delete",id:p.id});setProjectMenu(null);}}>Delete</button></div>}
        {(openProjects.has(p.id)||query.trim())&&<div className="ms-3 grid gap-0.5">{sidebarTasks(p.id).map(t=><div key={t.id}><div className="flex items-center gap-1"><button type="button" className={`${sidebarRow} flex-1 ${detailId===t.id?"bg-fill-2":""}`} onClick={()=>showList(p.id,t.id)}><span className={`truncate ${t.done?"line-through text-label-2":""}`}>{t.text}</span></button><button type="button" className={taskIcon} aria-label={`Actions for ${t.text}`} onClick={()=>{setProjectMenu(null);setSidebarTaskMenu(v=>v===t.id?null:t.id);}}>⋯</button></div>{sidebarTaskMenu===t.id&&<div className="grid gap-1 rounded-[7px] bg-fill-2 p-1"><button type="button" className={sidebarRow} onClick={()=>{setSidebarTaskMenu(null);showList(p.id,t.id);openEditor(t.id);}}>Edit</button><button type="button" className={sidebarRow} onClick={()=>{setSidebarTaskMenu(null);showList(p.id,t.id);setDeleteTaskId(t.id);}}>Delete</button></div>}</div>)}</div>}
      </div>)}
      <button type="button" className={`${sidebarRow} mt-1 ${page==="list"&&project===NO_PROJECT_ID&&!detailId?"bg-fill-2":""}`} onClick={()=>showList(NO_PROJECT_ID)}>Tasks</button>
        <div className="ms-3 grid gap-0.5">{sidebarTasks(NO_PROJECT_ID).map(t=><div key={t.id}><div className="flex items-center gap-1"><button type="button" className={`${sidebarRow} flex-1 ${detailId===t.id?"bg-fill-2":""}`} onClick={()=>showList(NO_PROJECT_ID,t.id)}><span className={`truncate ${t.done?"line-through text-label-2":""}`}>{t.text}</span></button><button type="button" className={taskIcon} aria-label={`Actions for ${t.text}`} onClick={()=>{setProjectMenu(null);setSidebarTaskMenu(v=>v===t.id?null:t.id);}}>⋯</button></div>{sidebarTaskMenu===t.id&&<div className="grid gap-1 rounded-[7px] bg-fill-2 p-1"><button type="button" className={sidebarRow} onClick={()=>{setSidebarTaskMenu(null);showList(NO_PROJECT_ID,t.id);openEditor(t.id);}}>Edit</button><button type="button" className={sidebarRow} onClick={()=>{setSidebarTaskMenu(null);showList(NO_PROJECT_ID,t.id);setDeleteTaskId(t.id);}}>Delete</button></div>}</div>)}</div>
      <button type="button" className={`${sidebarRow} mt-1 ${page==="list"&&project==="*"&&!detailId?"bg-fill-2":""}`} onClick={()=>showList()}>All tasks</button>
      <div className="mt-auto grid gap-1 pt-2"><button type="button" className={sidebarRow} onClick={()=>{showList();setShowTemplates(true);}}>Templates</button><button type="button" className={sidebarRow} onClick={()=>{showList();setShelf("archive");}}>Archive ({(state.shelved??[]).filter(e=>e.shelf==="archive").length})</button><button type="button" className={sidebarRow} onClick={()=>{showList();setShelf("trash");}}>Trash ({(state.shelved??[]).filter(e=>e.shelf==="trash").length})</button>{state.undo&&<Button disabled={!canUndo(state)} onClick={()=>todoActions.undo()}>Undo {state.undo.label}</Button>}</div>
    </aside>
    <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-[10px]">
    <div inert={!!projectDialog||!!deleteTaskId} className={`flex min-h-0 min-w-0 flex-1 ${projectDialog||deleteTaskId?"blur-[4px]":""}`}>
    {page==="overview"?<main className="min-h-0 min-w-0 flex-1 overflow-y-auto p-1 [scrollbar-width:thin]"><div className="grid gap-2"><strong className="text-footnote text-label">Overview</strong><section className="grid gap-2 rounded-[10px] bg-fill-1 p-3"><strong className="text-footnote text-label">To-Dos</strong><div className="grid grid-cols-3 gap-1">{([ ["Pending","pending"], ["In progress","in-progress"], ["Completed","completed"] ] as const).map(([name,value])=><button key={value} type="button" className="rounded-[8px] bg-fill-2 p-2 text-start" onClick={()=>{showList();setStatus(value);}}><div className="text-label tabular-nums text-lg font-semibold">{tasks.filter(t=>taskProgress(t)===value).length}</div><div className={label}>{name}</div></button>)}</div></section><section className="grid gap-2 rounded-[10px] bg-fill-1 p-3"><strong className="text-footnote text-label">Reminders</strong>{!reminderRows.length&&<span className={label}>No upcoming reminders.</span>}{reminderRows.slice(0,8).map(r=><button key={r.id} type="button" className="flex items-center gap-2 rounded-[7px] bg-fill-2 p-2 text-start" onClick={()=>showList(r.task.projectId,r.task.id)}><span className="min-w-0 flex-1 truncate text-footnote text-label">{r.title}</span><span className={`${label} shrink-0`}>{formatDateTime24(r.at)}</span></button>)}{reminderRows.length>8&&<button type="button" className={sidebarRow} onClick={()=>showList()}>View all tasks</button>}</section></div></main>:<main className="flex h-full min-h-0 min-w-0 flex-1 flex-col gap-1.5 overflow-y-auto p-1 [scrollbar-width:thin]">
    <div className="flex shrink-0 items-center gap-1"><strong className="min-w-0 flex-1 truncate text-footnote text-label">{detailId?tasks.find(t=>t.id===detailId)?.text??"Task":project==="*"?"All tasks":currentProject===NO_PROJECT_ID?"Tasks":projects.find(p=>p.id===currentProject)?.name}</strong>{detailId&&<Button onClick={()=>showList(project)}>All in project</Button>}</div>
    {!detailId && !shelf && !showTemplates && <>
    <div className="flex shrink-0 flex-wrap items-center gap-1">
      <span className={label}>Filters</span>
      <select aria-label="Filter type" className={field} value={filterType} onChange={e => setFilterType(e.target.value)}>{filterGroups.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}</select>
      <select aria-label={`${group.label} filter`} className={field} value={group.value} onChange={e => { closeBatch(); group.set(e.target.value); }}>{group.options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select>
      {activeFilters.length > 0 && <button type="button" className={field} onClick={() => { closeBatch(); resetFilters(); }}>Reset</button>}
      <ProjectTime tasks={scoped}/><span role="status" className={`${label} ms-auto tabular-nums`}>{completed}/{scoped.length} done · {filtered.length} shown</span>
    </div>
    {activeFilters.length > 0 && <div className="flex shrink-0 flex-wrap gap-1">{activeFilters.map(g => <button type="button" key={g.id} className={field} aria-label={`Clear ${g.label} filter`} onClick={() => { closeBatch(); g.set(g.options[0][0]); }}>{g.label}: {g.options.find(([v]) => v === g.value)?.[1]} ×</button>)}</div>}
    <div className="flex shrink-0 flex-wrap items-center gap-1 empty:hidden">
      <Button disabled={editingId !== null} onClick={() => { closeBatch(); setBulk(!bulk); }}>{bulk ? "Exit selection" : "Select tasks"}</Button>
      {project !== "*" && completed > 0 && <Button onClick={() => setProjectConfirm(v => v === "clear" ? null : "clear")}>Clear completed</Button>}
    </div>
    {projectConfirm === "clear" && project !== "*" && <div className="flex shrink-0 flex-wrap items-center gap-1 text-label"><span>Move completed tasks in this project to Trash?</span><Button onClick={()=>{todoActions.clearDone(currentProject);setProjectConfirm(null);}}>Confirm</Button><Button onClick={()=>setProjectConfirm(null)}>Cancel</Button></div>}
    </>}
    {shelf&&editingId===null&&<TaskShelfPanel key={shelf} shelf={shelf} onClose={()=>setShelf(null)}/>}
    {showTemplates && editingId===null && <TaskTemplatesPanel projectId={currentProject} onClose={()=>setShowTemplates(false)} onCreated={()=>{setShowTemplates(false);setQuery("");resetFilters();}}/>}
    {(bulk || menuTask) && <div className="grid shrink-0 gap-1 rounded-[8px] bg-fill-1 p-2 text-footnote text-label">
      <div className="flex flex-wrap items-center gap-1"><span className="min-w-0 flex-1 break-words">{bulk ? `${selectedIds.length} selected` : menuTask?.text}</span>{bulk && <Button onClick={() => { setPicked(new Set(filtered.map(t=>t.id))); setPendingBatch(null); }}>Select all shown</Button>}{bulk && <Button onClick={() => { setPicked(new Set()); setPendingBatch(null); }}>Clear</Button>}{!bulk && menuTask && <Button onClick={()=>openEditor(menuTask.id)}>Edit</Button>}{!bulk && menuTask && !menuTask.done && repeatLabel(menuTask) && <Button onClick={()=>{todoActions.skipOccurrence(menuTask.id);closeBatch();}}>Skip occurrence</Button>}<Button onClick={closeBatch}>Close</Button></div>
      <div className="flex flex-wrap items-center gap-1"><Button disabled={!actionIds.length} onClick={()=>requestBatch("done")}>Done</Button><Button disabled={!actionIds.length} onClick={()=>requestBatch("duplicate")}>Duplicate</Button><select className={field} aria-label="Destination project" value={destination} onChange={e=>{setDestination(e.target.value);setPendingBatch(null);}}><option value="">Move to project…</option><option value={NO_PROJECT_ID}>No project</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><Button disabled={!actionIds.length || (destination!==NO_PROJECT_ID&&!projects.some(p=>p.id===destination))} onClick={()=>requestBatch("move")}>Move</Button><Button disabled={!actionIds.length} onClick={()=>{todoActions.archive(actionIds);closeBatch();}}>Archive</Button><Button disabled={!actionIds.length} onClick={()=>requestBatch("delete")}>Delete</Button></div>
      {pendingBatch && <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Confirm task action"><span className="min-w-0 flex-1">{pendingBatch.action==="delete" ? `Move ${pendingBatch.ids.length} task(s) to Trash and suspend their alarms?` : `Duplicate ${pendingBatch.ids.length} task(s)? Copies keep deadlines and may trigger their own alarms immediately.`}</span><Button disabled={!canConfirm} onClick={()=>{if(!canConfirm)return;todoActions.batch(pendingBatch.ids,pendingBatch.action);closeBatch();}}>Confirm</Button><Button onClick={()=>setPendingBatch(null)}>Cancel</Button></div>}
    </div>}
    {!shelf && !showTemplates && <div className="min-h-[64px] flex-1 overflow-y-auto [scrollbar-width:thin]">
      {visible.length === 0 && <p className="p-3 text-center text-caption text-label-2">No matching tasks.</p>}
      {visible.map((t, index) => {
        const a = advanced(t.advanced);
        const isEditing = editingId === t.id;
        const isDetail = detailId === t.id;
        const isExpanded = isDetail || expanded.has(t.id);
        const finished = a.subtasks.filter(s => s.done).length;
        const blocked = blockedBy(t,tasks).length;
        return <div key={t.id} className="min-w-0"><div className="flex flex-wrap items-center gap-1 rounded-[8px] px-2 py-1 hover:bg-fill-1" {...orderDrop("tasks",t.id,canReorder,moveTask)}>
        {bulk && <input type="checkbox" aria-label={`Select ${t.text}`} checked={picked.has(t.id)} onChange={e=>{setPendingBatch(null);setPicked(previous=>{const next=new Set(previous);if(e.target.checked)next.add(t.id);else next.delete(t.id);return next;});}}/>}
        <OrderGrip scope="tasks" id={t.id} name={t.text} enabled={canReorder} previous={visible[index-1]?.id} next={visible[index+1]?.id} move={moveTask}/>
        <button type="button" className={`${taskIcon} ${t.done ? "text-green" : ""}`} aria-label={t.done ? `Reopen ${t.text}` : `Done: ${t.text}`} title={t.done ? "Reopen" : repeatLabel(t) ? "Done (next occurrence)" : "Done"} disabled={isEditing || (!t.done && blocked>0)} onClick={() => todoActions.toggleDone(t.id)}><Check size={14} weight="bold" /></button>
        <button type="button" className="min-w-[100px] flex-1 text-start" aria-expanded={isEditing || isExpanded} onClick={() => { if (!isEditing && !isDetail) showList(t.projectId,t.id); }}><div className={`truncate text-footnote ${t.done ? "line-through text-label-2" : "text-label"}`}>{t.text}</div><div className="break-words text-caption text-label-2">{taskProgress(t)==="completed"?"Completed":taskProgress(t)==="in-progress"?"In progress":"Pending"} · {a.priority}{blocked>0?` · Blocked by ${blocked}`:""}{repeatLabel(t) ? ` · ${repeatLabel(t)}${t.reminder?.repeatPaused ? " (paused)" : ""}` : ""}{a.subtasks.length ? ` · ${a.subtasks.filter((s) => s.done).length}/${a.subtasks.length} subtasks` : ""}{t.due !== null ? ` · ${formatDateTime24(t.due)}` : ""}{t.reminder?.notificationSchedule ? ` · ${t.reminder.repeatPaused?"Reminders paused":nextNotifications[t.id]!==undefined?`Next reminder ${formatDateTime24(nextNotifications[t.id])}`:"Reminder schedule"}`:""}</div>
          {!!a.tags?.length && <div className="mt-1 flex flex-wrap gap-1">{a.tags.map(tag=><span key={tag} className="rounded bg-fill-2 px-1 text-caption text-label-2">{tag}</span>)}</div>}
          {a.subtasks.length > 0 && <div className="mt-1 flex items-center gap-2"><div role="progressbar" aria-label={`Subtask progress: ${t.text}`} aria-valuemin={0} aria-valuemax={a.subtasks.length} aria-valuenow={finished} className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-fill-3"><div className="h-full rounded-full bg-current text-label" style={{width:`${finished / a.subtasks.length * 100}%`}}/></div><span className={`${label} tabular-nums`}>{Math.round(finished / a.subtasks.length * 100)}%</span></div>}
        </button>
        {!t.done && (repeatLabel(t)||t.reminder?.notificationSchedule) && <Button disabled={isEditing} onClick={() => todoActions.pauseRepeat(t.id, !t.reminder?.repeatPaused)}>{t.reminder?.repeatPaused ? "Resume alarm" : "Pause alarm"}</Button>}
        <Button disabled={isEditing} onClick={() => todoActions.patch(t.id, { starred: !t.starred })}>{t.starred ? "★" : "☆"}</Button>
        <TimeControl task={t} disabled={editingId !== null}/>
        {!bulk && <button type="button" className={taskIcon} aria-label={`More actions for ${t.text}`} title="More actions" disabled={editingId!==null} onClick={()=>{setMenuId(id=>id===t.id?null:t.id);setPendingBatch(null);setDestination("");setDeleteTaskId(null);}}>⋯</button>}
        {!isDetail && <button type="button" className={taskIcon} aria-label={isExpanded ? `Collapse ${t.text}` : `Expand ${t.text}`} aria-expanded={isEditing || isExpanded} disabled={isEditing} onClick={() => toggleExpanded(t.id)}>{isExpanded || isEditing ? "▴" : "▾"}</button>}
      </div>

      {isDetail && <div className="grid gap-2 p-2 text-footnote text-label"><div className={label}>{t.projectId===NO_PROJECT_ID?"No project":projects.find(p=>p.id===t.projectId)?.name??"No project"}</div>{a.description && <section className="grid gap-1 rounded-[8px] bg-fill-1 p-2"><strong>Description</strong><p className="whitespace-pre-wrap break-words">{a.description}</p></section>}<TaskResourcesPreview key={t.id} details={a} tasks={tasks}/></div>}
      {isExpanded && <><ExpandedSubtasks task={t} subtasks={a.subtasks} editingAnother={editingId !== null} openEditor={id => openEditor(t.id, id)} /><TaskTimePanel task={t} disabled={editingId !== null}/></>}
</div>; })}
    </div>}
    </main>}
    </div>
    {projectDialog&&<TaskDialog title={projectDialog.kind==="new"?"New project":projectDialog.kind==="rename"?"Rename project":"Delete project"} cancel={()=>setProjectDialog(null)} action={projectDialog.kind==="new"?"Create":projectDialog.kind==="rename"?"Save":"Delete"} disabled={projectDialog.kind==="delete"?!targetProject:!nameValid} submit={()=>{
      if(projectDialog.kind==="delete"){if(!targetProject)return;todoActions.removeProject(targetProject.id);overview();}
      else {if(!nameValid)return;if(projectDialog.kind==="new"){todoActions.addProject(projectName.trim());const id=todos.get().active;setOpenProjects(v=>new Set([...v,id]));showList(id);}else if(targetProject)todoActions.renameProject(targetProject.id,projectName.trim());}
      setProjectDialog(null);
    }} focusSubmit={projectDialog.kind==="delete"}>
      {projectDialog.kind==="delete"?<p className="break-words">Delete {targetProject?.name}? {projectTaskCount?`${projectTaskCount} active task(s) will move to Trash and their alarms will stop.`:"This project has no active tasks."}</p>:<input autoFocus aria-label="Project name" className={field} placeholder="Project name" maxLength={80} value={projectName} onChange={e=>setProjectName(e.target.value)}/>}
    </TaskDialog>}
    {deleteTaskId&&!projectDialog&&<TaskDialog title="Delete task?" action="Delete" focusSubmit cancel={()=>setDeleteTaskId(null)} disabled={!tasks.some(t=>t.id===deleteTaskId)} submit={()=>{todoActions.remove(deleteTaskId);setDeleteTaskId(null);}}/>}
    </div>

  </div>;
}
/** Opaque floating surface, shared by project and task confirmations. */
function TaskDialog({title,action,cancel,submit,disabled=false,focusSubmit=false,children}:{title:string;action:string;cancel:()=>void;submit:()=>void;disabled?:boolean;focusSubmit?:boolean;children?:ReactNode}) {
  return <div className="absolute inset-0 z-20 flex items-center justify-center rounded-[10px] bg-black/20 p-3" role="dialog" aria-modal="true" aria-label={title} onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();cancel();}}}>
    <form className="grid w-[290px] max-w-full max-h-full overflow-y-auto gap-3 rounded-[12px] border border-separator bg-elevated p-3 text-footnote text-label shadow-lg" onSubmit={e=>{e.preventDefault();if(!disabled)submit();}}>
      <strong>{title}</strong>{children}
      <div className="flex justify-end gap-1"><button type="button" className="rounded-full bg-fill-2 px-3 py-1.5" onClick={cancel}>Cancel</button><button type="submit" autoFocus={focusSubmit} disabled={disabled} className="rounded-full bg-primary px-3 py-1.5 text-on-primary disabled:opacity-40">{action}</button></div>
    </form>
  </div>;
}
/** The collapsed task keeps the ordinary row; expansion exposes immediate actions without opening the editor. */
function ExpandedSubtasks({task, subtasks, editingAnother, openEditor}: {task: Task; subtasks: Subtask[]; editingAnother: boolean; openEditor: (id: string | null) => void}) {
  const due = dueSubtasks.use();
  const act = (id: string, action: SubtaskAction) => todoActions.actOnSubtask(task.id, id, action);
  const scope = `subtasks:${task.id}`;
  const move = (source:string,target:string) => { if (!editingAnother) todoActions.reorderSubtasks(task.id,source,target); };
  return <div className="mb-1 ms-8 grid gap-1 rounded-[8px] bg-fill-1 p-2">
    <div className="flex items-center justify-between gap-2"><span className={label}>Subtasks ({subtasks.filter(s=>s.done).length}/{subtasks.length})</span><Button disabled={editingAnother} onClick={()=>openEditor(null)}>Manage subtasks</Button></div>
    {!subtasks.length && <span className={label}>No subtasks yet. Use Manage subtasks to add one.</span>}
    {task.done && subtasks.length > 0 && <span className={label}>Reopen the parent to use immediate subtask actions.</span>}
    {subtasks.map((s,index) => <div key={s.id} className="flex flex-wrap items-center gap-1 rounded-[8px] bg-fill-2 p-1" {...orderDrop(scope,s.id,!editingAnother,move)}>
      <OrderGrip scope={scope} id={s.id} name={s.text} enabled={!editingAnother} previous={subtasks[index-1]?.id} next={subtasks[index+1]?.id} move={move}/>
      <button type="button" className={`${taskIcon} ${s.done ? "text-green" : ""}`} title={s.done ? "Reopen" : s.schedule?.recurrence ? "Done (next occurrence)" : "Done"} aria-label={s.done ? `Reopen ${s.text}` : `Done: ${s.text}`} disabled={task.done} onClick={()=>act(s.id,s.done?"reopen":"complete")}><Check size={14} weight="bold"/></button>
      <div className="min-w-0 flex-1"><div className={`break-words text-footnote ${s.done ? "line-through text-label-2" : "text-label"}`}>{s.text}</div><div className={label}>{s.done?"Completed":s.inProgress?"In progress":"Pending"}{s.schedule ? ` · ${formatDateTime24(s.schedule.due)}${s.schedule.repeatPaused?" · Paused":""}` : ""}</div></div>
      {!s.done && s.schedule?.recurrence && <Button disabled={task.done} onClick={()=>act(s.id,"skip")}>Skip</Button>}
      {!s.done && s.schedule?.recurrence && <Button disabled={task.done} onClick={()=>act(s.id,s.schedule?.repeatPaused?"resume":"pause")}>{s.schedule.repeatPaused?"Resume":"Pause"}</Button>}
      {!s.done && s.schedule && due.some(d=>d.parentId===task.id && d.subtaskId===s.id) && <Button disabled={task.done} onClick={()=>act(s.id,"snooze")}>Snooze {s.schedule.snoozeMinutes}m</Button>}
      <Button disabled={editingAnother} onClick={()=>openEditor(s.id)}>Edit</Button>
    </div>)}
  </div>;
}
function TaskEditor({ task, back, initialSubtask, creating, onSaved }: { task: Task; back: () => void; initialSubtask: string | null; creating: boolean; onSaved: (id:string,projectId:string)=>void }) {
  const [baseline] = useState(() => JSON.stringify(task));
  const changed = JSON.stringify(task) !== baseline;
  const [text, setText] = useState(task.text);
  const [a, setA] = useState(() => advanced(task.advanced));
  const {tasks,shelved,projects}=todos.use();
  const [projectId,setProjectId]=useState(task.projectId);
  const [saveError,setSaveError]=useState("");
  const graph=[...tasks,...(shelved??[]).map(e=>e.task)];
  const [resourceBusy,setResourceBusy]=useState(false);
  const dependencyBlocked=blockedBy({...task,advanced:a},tasks).length>0;
  const [tagDraft,setTagDraft]=useState("");
  const [date, setDate] = useState(() => minuteDateTime(task.due));
  const [rule,setRule] = useState(() => taskRepeat(task));
  const [end,setEnd]=useState(()=>endDraft(task.reminder?.recurrence));
  const [notificationDraft,setNotificationDraft]=useState(()=>scheduleDraft(task.reminder?.notificationSchedule,Date.now()));
  const [alarmSound,setAlarmSound]=useState<SoundChoice>(task.reminder?.alarmSound??"default");
  const [progress,setProgress] = useState<TaskProgress>(() => taskProgress(task));
  const [sub, setSub] = useState("");
  const actSub = (id: string, action: SubtaskAction) => setA(v => ({ ...v, subtasks: v.subtasks.map(s => s.id === id ? applySubtaskAction(s, action, Date.now()) : s) }));
  const [editingSub,setEditingSub]=useState<string|null>(initialSubtask);
  const [confirm, setConfirm] = useState(false);
  const draftScope = `draft:${task.id}`;
  const moveDraft = (source:string,target:string) => { if (editingSub===null && !changed) setA(v=>({...v,subtasks:reorderItems(v.subtasks,source,target)})); };
  const due = date ? parseDateTime24(date, task.due) : null;
  const oldRule=task.reminder?.recurrence;
  const anchor=oldRule&&oldRule.unit===rule.unit&&oldRule.interval===rule.interval&&due===task.due?oldRule.anchor:due;
  const validEnd=rule.unit==="none" || (due!==null && anchor!==null && !!buildRecurrence(rule.unit,rule.interval,anchor,due,end,oldRule));
  const notificationSchedule=buildSchedule(notificationDraft,due,task.reminder?.notificationSchedule);
  const valid = notificationSchedule!==undefined && (projectId===NO_PROJECT_ID||projects.some(p=>p.id===projectId)) && !resourceBusy && !hasDependencyCycle(task.id,a.dependencies??[],graph) && (progress!=="completed" || task.done || !dependencyBlocked) && validEnd && !changed && editingSub===null && !!text.trim() && (due === null || Number.isFinite(due)) && (rule.unit === "none" || (due !== null && Number.isInteger(rule.interval) && rule.interval >= 1 && rule.interval <= 365));
  return <div className="relative h-full min-h-0 min-w-0"><div inert={confirm} className={`flex h-full min-h-0 min-w-0 flex-col gap-2 px-4 pb-2 ${confirm?"blur-[4px]":""}`}>
    <div className="flex shrink-0 items-center justify-between gap-2"><div className="flex min-w-0 items-center gap-2"><Button disabled={resourceBusy} onClick={back}>← Back</Button><strong className="truncate text-footnote text-label">{creating?"New task":"Edit task"}</strong></div><div className="flex shrink-0 gap-1"><Button disabled={resourceBusy} onClick={back}>{translate("Abbrechen")}</Button>{!creating&&<Button disabled={resourceBusy} onClick={() => setConfirm(true)}>{translate("Löschen")}</Button>}<Button primary disabled={!valid} onClick={() => {
      if (!creating && JSON.stringify(todos.get().tasks.find(t=>t.id===task.id)) !== baseline) {setSaveError("Task changed. Cancel and reopen to avoid overwriting it.");return;}
      const edit={text,details:a,due,unit:rule.unit,interval:rule.interval,progress,alarmSound,end,notificationSchedule};
      const saved=creating?todoActions.createTaskEditor(task.id,projectId,edit):todoActions.saveTaskEditor(task.id,edit,projectId);
      if(saved){if(creating||projectId!==task.projectId)onSaved(task.id,projectId);else back();}else setSaveError("Could not save. Check the project, dependencies and schedule.");
    }}>{creating?"Create":translate("Speichern")}</Button></div></div>
    {saveError&&<p role="alert" className={label}>{saveError}</p>}
    {changed && <p role="alert" className={label}>This task changed while you were editing (for example from an alarm). Cancel and reopen to avoid overwriting the latest changes.</p>}
    <div className="min-h-0 min-w-0 flex-1 space-y-2 overflow-y-auto [scrollbar-width:thin]">
      <label className={`flex flex-col gap-1 ${label}`}>Project<select className={field} value={projectId} onChange={e=>setProjectId(e.target.value)}><option value={NO_PROJECT_ID}>No project</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className={`flex flex-col gap-1 ${label}`}>{translate("Titel")}<input className={field} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} /></label>
      <label className={`flex flex-col gap-1 ${label}`}>Description<textarea className={`${field} resize-y`} rows={2} value={a.description} maxLength={8000} onChange={(e) => setA({ ...a, description: e.target.value })} /></label>
      <div className="grid gap-1"><span className={label}>Tags</span><div className="flex flex-wrap gap-1">{(a.tags??[]).map(tag=><button key={tag} type="button" className={field} aria-label={`Remove tag ${tag}`} onClick={()=>setA(v=>({...v,tags:(v.tags??[]).filter(t=>t!==tag)}))}>{tag} ×</button>)}</div><div className="flex gap-1"><input className={`${field} flex-1`} aria-label="New tag" placeholder="New tag" maxLength={40} value={tagDraft} onChange={e=>setTagDraft(e.target.value)}/><Button disabled={!tagDraft.trim()||(a.tags??[]).length>=20} onClick={()=>{setA(v=>({...v,tags:normalizeTags([...(v.tags??[]),tagDraft])}));setTagDraft("");}}>Add tag</Button></div></div>
      <div className="flex flex-wrap gap-2">
        <label className={`flex flex-col gap-1 ${label}`}>Priority<select className={field} value={a.priority} onChange={(e) => setA({ ...a, priority: e.target.value as Priority })}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className={`flex flex-col gap-1 ${label}`}>Due date and time<DateTime24Input clearable className={field} value={date} onChange={value => { setDate(value); if (!value) setRule({unit:"none",interval:1}); }} /></label>
        <label className={`flex flex-col gap-1 ${label}`}>Repeat<select className={field} disabled={!date} value={rule.unit} onChange={e=>setRule(r=>({...r,unit:e.target.value as RecurrenceUnit | "none"}))}>{["none",...RECURRENCE_UNITS].map(r=><option key={r} value={r}>{r==="none"?"Never":({secondly:"Seconds",minutely:"Minutes",hourly:"Hours",daily:"Days",weekly:"Weeks",monthly:"Months",yearly:"Years"} as const)[r as RecurrenceUnit]}</option>)}</select></label>
        {rule.unit!=="none"&&<label className={`flex flex-col gap-1 ${label}`}>Repeat interval<input type="number" min={1} max={365} className={field} value={Number.isNaN(rule.interval)?"":rule.interval} onChange={e=>setRule(r=>({...r,interval:e.target.valueAsNumber}))}/></label>}
        <label className={`flex flex-col gap-1 ${label}`}>Status<select className={field} value={progress} onChange={e=>setProgress(e.target.value as TaskProgress)}><option value="pending">Pending</option><option value="in-progress">In progress</option><option value="completed">Completed</option></select></label>
      </div>
      {rule.unit!=="none"&&<RecurrenceEndField field={field} value={end} onChange={setEnd}/>}
      {hasDependencyCycle(task.id,a.dependencies??[],graph) && <p role="alert" className={label}>Circular dependency. Remove a prerequisite before saving.</p>}
      {dependencyBlocked && <p role="status" className={label}>Complete prerequisites before completing this task.</p>}
      <TaskResourcesPanel task={task} details={a} tasks={tasks} onBusy={setResourceBusy} onChange={patch=>setA(v=>({...v,...patch}))}/>
      <NotificationScheduleField draft={notificationDraft} onChange={setNotificationDraft} valid={notificationSchedule!==undefined}/>
      <AlarmSoundField value={alarmSound} onChange={setAlarmSound}/>
      <div className={label}>Subtasks ({a.subtasks.filter((s) => s.done).length}/{a.subtasks.length})</div>
      {a.subtasks.map((s,index) => <div key={s.id} className="grid gap-1" {...orderDrop(draftScope,s.id,editingSub===null&&!changed,moveDraft)}>
        <div className="flex items-center gap-2"><OrderGrip scope={draftScope} id={s.id} name={s.text} enabled={editingSub===null&&!changed} previous={a.subtasks[index-1]?.id} next={a.subtasks[index+1]?.id} move={moveDraft}/><input type="checkbox" aria-label={`Complete ${s.text}`} checked={s.done} disabled={editingSub!==null || !!s.schedule} onChange={e=>setA(v=>({...v,subtasks:v.subtasks.map(x=>x.id===s.id?{...x,done:e.target.checked,inProgress:undefined}:x)}))}/><div className="min-w-0 flex-1"><div className="break-words text-footnote">{s.text}</div>{s.schedule&&<div className={label}>{subtaskProgress(s).replace("in-progress","In progress")} · {formatDateTime24(s.schedule.due)}{s.schedule.recurrence?` · Every ${s.schedule.recurrence.interval} ${{secondly:"sec",minutely:"min",hourly:"hr",daily:"day",weekly:"week",monthly:"month",yearly:"year"}[s.schedule.recurrence.unit]}`:""}</div>}</div><Button disabled={editingSub!==null} onClick={()=>setEditingSub(s.id)}>Edit</Button><Button disabled={editingSub!==null} onClick={()=>setA(v=>({...v,subtasks:v.subtasks.filter(x=>x.id!==s.id)}))}>{translate("Entfernen")}</Button></div>
        {s.schedule && editingSub===null && <div className="flex flex-wrap gap-1">
          <Button onClick={()=>actSub(s.id,s.done?"reopen":"complete")}>{s.done?"Reopen":"Done"}</Button>
          {!s.done && s.schedule.recurrence && <Button onClick={()=>actSub(s.id,"skip")}>Skip</Button>}
          {!s.done && s.schedule.recurrence && <Button onClick={()=>actSub(s.id,s.schedule?.repeatPaused?"resume":"pause")}>{s.schedule.repeatPaused?"Resume alarm":"Pause alarm"}</Button>}
          {!s.done && !s.schedule.repeatPaused && s.schedule.alertAt!==null && s.schedule.alertAt<=Date.now() && <Button onClick={()=>actSub(s.id,"snooze")}>Snooze {s.schedule.snoozeMinutes}m</Button>}
        </div>}
        {editingSub===s.id&&<SubtaskEditor subtask={s} onCancel={()=>setEditingSub(null)} onSave={(updated: Subtask)=>{setA(v=>({...v,subtasks:v.subtasks.map(x=>x.id===s.id?updated:x)}));setEditingSub(null);}}/>}
      </div>)}
      <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); if (!sub.trim() || a.subtasks.length >= 50) return; setA({ ...a, subtasks: [...a.subtasks, { id: crypto.randomUUID(), text: sub.trim(), done: false }] }); setSub(""); }}><input aria-label="New subtask" placeholder="New subtask" className={`${field} flex-1`} maxLength={300} value={sub} onChange={(e) => setSub(e.target.value)} /><button type="submit" disabled={!sub.trim() || a.subtasks.length >= 50} className="rounded-[8px] bg-fill-2 px-2 text-footnote disabled:opacity-40">{translate("Hinzufügen")}</button></form>
      {rule.unit !== "none" && <p className={label}>Alarms repeat automatically at the scheduled interval. Completing an occurrence advances the task deadline and resets ordinary checklist items. Scheduled subtasks keep their own schedules. Subtask actions here take effect when you save the parent. Pause the alarm from the task list.</p>}
    </div>
  </div>{confirm&&<TaskDialog title="Delete task?" action="Delete" focusSubmit cancel={()=>setConfirm(false)} submit={()=>{todoActions.remove(task.id);back();}}/>}
  </div>;
}
