import type { Task } from "./model.ts";
export interface Attachment { id:string; name:string; type:string; size:number }
export interface TaskLink { url:string; title:string }
export const MAX_ATTACHMENT_BYTES=20*1024*1024;
export const MAX_ATTACHMENTS=20;
export function normalizeAttachments(raw:unknown):Attachment[]{
  if(!Array.isArray(raw))return [];
  const out:Attachment[]=[],seen=new Set<string>();
  for(const a of raw){if(!a||typeof a.id!=="string"||!/^[a-f0-9-]{36}$/i.test(a.id)||seen.has(a.id)||typeof a.name!=="string"||!a.name.trim()||typeof a.type!=="string"||!Number.isInteger(a.size)||a.size<1||a.size>MAX_ATTACHMENT_BYTES)continue;seen.add(a.id);out.push({id:a.id,name:a.name.slice(0,240),type:a.type.slice(0,120),size:a.size});if(out.length>=MAX_ATTACHMENTS)break;}
  return out;
}
export function safeLink(raw:string):string|null {try{const u=new URL(raw.trim());return u.protocol==="https:"&&!u.username&&!u.password&&u.href.length<=2048?u.href:null;}catch{return null;}}
export function normalizeLinks(raw:unknown):TaskLink[]{if(!Array.isArray(raw))return [];const out:TaskLink[]=[],seen=new Set<string>();for(const a of raw){if(!a||typeof a.url!=="string")continue;const url=safeLink(a.url);if(!url||seen.has(url))continue;seen.add(url);out.push({url,title:typeof a.title==="string"?a.title.trim().slice(0,120):""});if(out.length>=30)break;}return out;}
export function normalizeDependencies(raw:unknown):string[]{return Array.isArray(raw)?[...new Set(raw.filter((x):x is string=>typeof x==="string"&&x.length>0&&x.length<=200))].slice(0,50):[];}
export function blockedBy(task:Task,tasks:readonly Task[]):string[]{const map=new Map(tasks.map(t=>[t.id,t]));return (task.advanced?.dependencies??[]).filter(id=>!map.get(id)?.done);}
export function hasDependencyCycle(id:string,deps:readonly string[],tasks:readonly Task[]):boolean {const map=new Map(tasks.map(t=>[t.id,t]));const visited=new Set<string>(),stack=[...deps];while(stack.length){const next=stack.pop()!;if(next===id)return true;if(visited.has(next))continue;visited.add(next);stack.push(...(map.get(next)?.advanced?.dependencies??[]));}return false;}
