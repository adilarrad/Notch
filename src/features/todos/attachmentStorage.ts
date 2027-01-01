import { MAX_ATTACHMENT_BYTES, type Attachment } from "./taskResources";
function database():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const request=indexedDB.open("notch-task-media-v1",1);request.onupgradeneeded=()=>{request.result.createObjectStore("files");};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);request.onblocked=()=>reject(new Error("Attachment storage is blocked"));});}
export async function saveAttachment(blob:Blob,name:string):Promise<Attachment>{
  if(!blob.size||blob.size>MAX_ATTACHMENT_BYTES)throw new Error("Choose a non-empty file no larger than 20 MB.");
  const item={id:crypto.randomUUID(),name:name.slice(0,240),type:blob.type.slice(0,120),size:blob.size};
  const db=await database();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction("files","readwrite");tx.objectStore("files").put(blob,item.id);tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??new Error("Could not save attachment"));tx.onerror=()=>reject(tx.error);});return item;}finally{db.close();}
}
export async function loadAttachment(id:string):Promise<Blob|null>{const db=await database();try{return await new Promise((resolve,reject)=>{const req=db.transaction("files","readonly").objectStore("files").get(id);req.onsuccess=()=>resolve(req.result instanceof Blob?req.result:null);req.onerror=()=>reject(req.error);});}finally{db.close();}}
