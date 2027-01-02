import { useEffect, useRef, useState } from "react";
import { Button } from "../../ui/controls";
import { openMeetingLink } from "../../platform/services";
import type { Advanced } from "./advanced";
import type { Task } from "./model";
import { MAX_ATTACHMENTS, MAX_ATTACHMENT_BYTES, hasDependencyCycle, safeLink, type Attachment } from "./taskResources";
import { loadAttachment, saveAttachment } from "./attachmentStorage";
const field="min-w-0 rounded-[8px] bg-fill-2 px-2 py-1.5 text-footnote text-label outline-none focus-visible:outline";
const section="grid min-w-0 gap-2 rounded-[10px] bg-fill-1 p-3 text-footnote text-label";
const uploadStyle="flex min-w-0 flex-col items-center justify-center gap-1 rounded-[8px] bg-fill-2 px-1 py-2 text-caption hover:bg-fill-3 focus-within:outline disabled:opacity-40";
function MediaItem({item,remove,busy}:{item:Attachment;remove?:()=>void;busy:boolean}){
  const [url,setUrl]=useState<string|null>(null),[error,setError]=useState(false);
  useEffect(()=>{let alive=true,objectUrl:string|undefined;void loadAttachment(item.id).then(blob=>{if(!alive)return;if(!blob){setError(true);return;}objectUrl=URL.createObjectURL(blob);setUrl(objectUrl);}).catch(()=>{if(alive)setError(true);});return()=>{alive=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};},[item.id]);
  return <div className="grid gap-1 rounded-[8px] bg-fill-2 p-2"><div className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 break-words">{item.name} ({Math.ceil(item.size/1024)} KB)</span>{url&&<a className="underline" href={url} download={item.name}>Save copy</a>}{remove&&<Button disabled={busy} onClick={remove}>Remove</Button>}</div>{error&&<span role="alert">Attachment unavailable on this device.</span>}{url&&/^image\/(png|jpeg|gif|webp|bmp|avif)$/.test(item.type)&&<img src={url} alt={item.name} className="max-h-40 max-w-full object-contain"/>}{url&&item.type.startsWith("audio/")&&<audio controls preload="metadata" src={url} className="w-full"/>}</div>;
}
export function TaskResourcesPanel({task,details,tasks,onChange,onBusy}:{task:Task;details:Advanced;tasks:Task[];onChange:(patch:Partial<Advanced>)=>void;onBusy:(busy:boolean)=>void}){
  const [candidate,setCandidate]=useState(""),[link,setLink]=useState(""),[title,setTitle]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[recording,setRecording]=useState(false);
  const fileInput=useRef<HTMLInputElement>(null),pictureInput=useRef<HTMLInputElement>(null);
  const recorder=useRef<MediaRecorder|null>(null),stream=useRef<MediaStream|null>(null),timer=useRef<number|undefined>(undefined),alive=useRef(true),latest=useRef(details);latest.current=details;
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;window.clearTimeout(timer.current);const r=recorder.current;if(r&&r.state!=="inactive"){r.onstop=null;r.stop();}stream.current?.getTracks().forEach(t=>t.stop());};},[]);
  const updateBusy=(value:boolean)=>{if(alive.current){setBusy(value);onBusy(value);}};
  const add=async(files:{blob:Blob;name:string}[])=>{setError("");updateBusy(true);try{const items=[...(latest.current.attachments??[])];for(const f of files){if(items.length>=MAX_ATTACHMENTS)throw new Error("Maximum 20 attachments per task.");items.push(await saveAttachment(f.blob,f.name));if(!alive.current)return;onChange({attachments:[...items]});}}catch(e){if(alive.current)setError(e instanceof Error?e.message:"Could not store attachment.");}finally{updateBusy(false);}};
  const start=async()=>{setError("");updateBusy(true);try{if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined")throw new Error("Recording is not available in this WebView. Attach an audio file instead.");const s=await navigator.mediaDevices.getUserMedia({audio:true});if(!alive.current){s.getTracks().forEach(t=>t.stop());return;}stream.current=s;const r=new MediaRecorder(s);recorder.current=r;const chunks:Blob[]=[];let bytes=0;let failed=false;r.ondataavailable=e=>{if(e.data.size){bytes+=e.data.size;if(bytes<=MAX_ATTACHMENT_BYTES)chunks.push(e.data);else{failed=true;if(r.state!=="inactive")r.stop();}}};r.onerror=()=>{failed=true;if(r.state!=="inactive")r.stop();};r.onstop=()=>{window.clearTimeout(timer.current);s.getTracks().forEach(t=>t.stop());recorder.current=null;stream.current=null;if(!alive.current)return;setRecording(false);if(failed){setError("Recording failed or exceeded 20 MB.");updateBusy(false);return;}const mime=r.mimeType||chunks[0]?.type||"audio/webm";const ext=mime.includes("mp4")?"m4a":mime.includes("ogg")?"ogg":"webm";void add([{blob:new Blob(chunks,{type:mime}),name:`Voice note ${new Date().toISOString().replace(/[:.]/g,"-")}.${ext}`}]);};r.start(1000);setRecording(true);timer.current=window.setTimeout(()=>{if(r.state!=="inactive")r.stop();},300000);}catch(e){stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;recorder.current=null;if(alive.current)setError(e instanceof DOMException && (e.name==="NotAllowedError" || e.name==="PermissionDeniedError") ? "Microphone access denied. In Windows Settings > Privacy & security > Microphone, enable microphone access and desktop app access, then retry." : e instanceof Error?e.message:"Microphone access unavailable.");updateBusy(false);}};
  const deps=details.dependencies??[],attachments=details.attachments??[],links=details.links??[];
  return <div className="grid min-w-0 gap-2"><section className={section} aria-label="Dependencies">
    <strong>Dependencies</strong>{deps.map(id=>{const t=tasks.find(t=>t.id===id);return <div key={id} className="flex items-center gap-2"><span className="min-w-0 flex-1 break-words">{t?.text??"Missing task"} · {t?.done?"Completed":"Blocked"}</span><Button onClick={()=>onChange({dependencies:deps.filter(x=>x!==id)})}>Remove</Button></div>;})}
    <div className="flex gap-1"><select aria-label="Dependency" className={`${field} flex-1`} value={candidate} onChange={e=>setCandidate(e.target.value)}><option value="">Select prerequisite</option>{tasks.filter(t=>t.id!==task.id&&!deps.includes(t.id)&&!hasDependencyCycle(task.id,[t.id],tasks)).map(t=><option key={t.id} value={t.id}>{t.text}</option>)}</select><Button disabled={!candidate||deps.length>=50} onClick={()=>{if(!hasDependencyCycle(task.id,[...deps,candidate],tasks))onChange({dependencies:[...deps,candidate]});setCandidate("");}}>Add</Button></div>
    <span className="text-caption text-label-2">Optional prerequisites must be completed before this task.</span></section>
    <section className={section} aria-label="Attachments and links"><div className="flex items-center justify-between"><strong>Attachments</strong><span className="text-caption text-label-2">{attachments.length}/{MAX_ATTACHMENTS}</span></div>{attachments.map(item=><MediaItem key={item.id} item={item} busy={busy} remove={()=>onChange({attachments:(latest.current.attachments??[]).filter(a=>a.id!==item.id)})}/>)}
    <div className="grid grid-cols-3 gap-1.5">
      <button type="button" className={uploadStyle} disabled={busy||attachments.length>=MAX_ATTACHMENTS} onClick={()=>fileInput.current?.click()}><span aria-hidden="true" className="text-lg">＋</span>Add files</button>
      <button type="button" className={uploadStyle} disabled={busy||attachments.length>=MAX_ATTACHMENTS} onClick={()=>pictureInput.current?.click()}><span aria-hidden="true" className="text-lg">▧</span>Add pictures</button>
      <button type="button" className={uploadStyle} disabled={!recording&&(busy||attachments.length>=MAX_ATTACHMENTS)} onClick={()=>{if(recording){const r=recorder.current;if(r&&r.state!=="inactive")r.stop();}else void start();}}><span aria-hidden="true" className="text-lg">{recording?"■":"●"}</span>{recording?"Stop recording":"Record voice"}</button>
      <input ref={fileInput} type="file" multiple hidden aria-label="Select files" disabled={busy||attachments.length>=MAX_ATTACHMENTS} onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value="";if(files.length)void add(files.map(blob=>({blob,name:blob.name})));}}/>
      <input ref={pictureInput} type="file" accept="image/*" multiple hidden aria-label="Select pictures" disabled={busy||attachments.length>=MAX_ATTACHMENTS} onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value="";if(files.length)void add(files.map(blob=>({blob,name:blob.name})));}}/>
    </div>
    <span className="text-caption text-label-2">20 MB per attachment · Voice notes up to 5 minutes</span>
    {recording&&<span role="status" className="text-caption text-label">● Recording…</span>}
    <div className="border-t border-fill-2 pt-2"><strong>Links</strong></div>{links.map(l=><div key={l.url} className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 break-all">{l.title||l.url}</span><Button onClick={()=>{void openMeetingLink(l.url).catch(()=>setError("Could not open link."));}}>Open</Button><Button onClick={()=>onChange({links:links.filter(x=>x.url!==l.url)})}>Remove</Button></div>)}
    <input className={field} aria-label="Link title" placeholder="Link title (optional)" value={title} onChange={e=>setTitle(e.target.value)} maxLength={120}/><div className="flex gap-1"><input className={`${field} flex-1`} aria-label="Link URL" placeholder="https://…" value={link} onChange={e=>setLink(e.target.value)} maxLength={2048}/><Button disabled={!safeLink(link)||links.length>=30} onClick={()=>{const url=safeLink(link);if(url&&!links.some(l=>l.url===url))onChange({links:[...links,{url,title:title.trim()}]});setLink("");setTitle("");}}>Add link</Button></div>{error&&<p role="alert" className="break-words">{error}</p>}
  </section></div>;
}

/** Saved resources are viewable without modifying the task. */
export function TaskResourcesPreview({details,tasks}:{details:Advanced;tasks:Task[]}){
  const [error,setError]=useState("");
  const deps=details.dependencies??[],attachments=details.attachments??[],links=details.links??[];
  if(!deps.length&&!attachments.length&&!links.length)return null;
  return <section className="grid gap-2 rounded-[8px] bg-fill-1 p-2 text-footnote text-label">
    {!!deps.length&&<><strong>Dependencies</strong>{deps.map(id=>{const prerequisite=tasks.find(t=>t.id===id);return <div key={id} className="break-words">{prerequisite?.text??"Missing task"} · {prerequisite?.done?"Completed":"Blocked"}</div>;})}</>}
    {!!attachments.length&&<><strong>Attachments, pictures and voice notes</strong>{attachments.map(item=><MediaItem key={item.id} item={item} busy={false}/>)}</>}
    {!!links.length&&<><strong>Links</strong>{links.map(l=><div key={l.url} className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 break-all">{l.title||l.url}</span><Button onClick={()=>{setError("");void openMeetingLink(l.url).catch(()=>setError("Could not open link."));}}>Open</Button></div>)}</>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
