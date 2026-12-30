import { test } from "node:test";
import assert from "node:assert/strict";
import { categories, normalizeHistory, recordCompletion, restoreHistory, HISTORY_LIMIT } from "./history.ts";
import { makeReminder, completeTask, migrate, DEFAULT_PROJECT } from "./model.ts";
const at = new Date(2026,11,30,10).getTime();
const task = makeReminder("r","personal","Pay bill",at,at-1000,{category:"Home",recurrence:{unit:"daily",interval:1,anchor:at}})!;
test("recurring occurrences retain the previous deadline in history",()=>{
 const first=recordCompletion(undefined,task,at)!;
 const next=completeTask(task,at);
 assert.equal(next.done,false);assert.ok(next.due!>at);
 const second=recordCompletion(first,next,next.due!)!;
 assert.equal(second.length,2);assert.equal(second[1].due,at);assert.equal(second[0].due,next.due);
});
test("completion snapshots survive migration and task deletion",()=>{
 const history=recordCompletion(undefined,task,at)!;
 const restored=migrate({projects:[DEFAULT_PROJECT],active:"personal",tasks:[],history},null,at);
 assert.deepEqual(restored.history,history);
});
test("legacy completed reminders backfill, explicit clear stays cleared",()=>{
 const done={...task,done:true,doneAt:at,alertAt:null};
 assert.equal(restoreHistory(undefined,[done])?.length,1);
 assert.deepEqual(restoreHistory([], [done]),[]);
 assert.equal(recordCompletion(undefined,done,at),undefined);
});
test("ordinary unscheduled task completions are excluded",()=>{
 assert.equal(recordCompletion(undefined,{...task,reminder:undefined,due:null,alertAt:null},at),undefined);
});
test("history normalizes, deduplicates and is bounded",()=>{
 const entry=recordCompletion(undefined,task,at)![0];
 assert.deepEqual(normalizeHistory([entry,entry,null,{title:"bad"}]),[entry]);
 const many=Array.from({length:HISTORY_LIMIT+5},(_,i)=>({...entry,completedAt:at+i}));
 assert.equal(normalizeHistory(many).length,HISTORY_LIMIT);
 assert.equal(normalizeHistory(many)[0].completedAt,at+HISTORY_LIMIT+4);
});
test("categories include current reminders and historical snapshots",()=>{
 const history=recordCompletion(undefined,task,at)!;
 assert.deepEqual(categories([{...task,reminder:{...task.reminder!,category:"Work"}}],history),["Home","Work"]);
});
