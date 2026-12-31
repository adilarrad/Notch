import type { DragEvent } from "react";
const MIME = "application/x-notch-todo-order";
export function orderDrop(scope: string, target: string, enabled: boolean, move: (source:string,target:string)=>void) {
  return {
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!enabled || !event.dataTransfer.types.includes(MIME)) return;
      event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = "move";
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      if (!enabled || !event.dataTransfer.types.includes(MIME)) return;
      event.preventDefault(); event.stopPropagation();
      try {
        const data: unknown = JSON.parse(event.dataTransfer.getData(MIME));
        if (Array.isArray(data) && data[0] === scope && typeof data[1] === "string") move(data[1], target);
      } catch { /* Ignore malformed or external drops. */ }
    },
  };
}
export function OrderGrip({scope,id,name,enabled,previous,next,move}:{scope:string;id:string;name:string;enabled:boolean;previous?:string;next?:string;move:(source:string,target:string)=>void}) {
  return <button type="button" draggable={enabled} disabled={!enabled} className="flex h-7 w-4 shrink-0 cursor-grab items-center justify-center rounded text-label-2 active:cursor-grabbing disabled:cursor-default disabled:opacity-40" aria-label={`Reorder ${name}`} title={enabled?"Drag to reorder (Alt+Up/Down also works)":"Select Manual order to reorder tasks"} onDragStart={event=>{
    if(!enabled){event.preventDefault();return;}
    event.stopPropagation(); event.dataTransfer.effectAllowed="move"; event.dataTransfer.setData(MIME,JSON.stringify([scope,id]));
  }} onKeyDown={event=>{
    if(!enabled||!event.altKey)return;
    const target=event.key==="ArrowUp"?previous:event.key==="ArrowDown"?next:undefined;
    if(target){event.preventDefault();event.stopPropagation();move(id,target);}
  }}><svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor" aria-hidden="true">{[3,8,13].map(y=><g key={y}><circle cx="4" cy={y} r="1.2"/><circle cx="8" cy={y} r="1.2"/></g>)}</svg></button>;
}
