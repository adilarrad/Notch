import { test } from "node:test";
import assert from "node:assert/strict";
import { makeReminder, completeTask } from "./model.ts";
import { nextReminderOccurrence } from "./recurrence.ts";
import { tickRepeats } from "./automaticRepeat.ts";
const due = new Date(2027,0,1,10,0).getTime();
const r = {unit:"secondly" as const,interval:30,anchor:due};
const task = makeReminder("t","personal","Test",due,due-1000,{recurrence:r})!;
test("seconds and hours are elapsed-time recurrence units",()=>{
  assert.equal(nextReminderOccurrence(r,due,due),due+30000);
  assert.equal(nextReminderOccurrence({...r,unit:"hourly",interval:2},due,due+1),due+7200000);
});
test("first alarm remains on the task, later alarms advance independently",()=>{
  const a=tickRepeats([task],{},due); assert.equal(a.fresh,false); assert.equal(a.next,due+30000);
  const b=tickRepeats([task],a.ledger,due+30000); assert.equal(b.fresh,true);assert.equal(b.next,due+60000);
  assert.equal(tickRepeats([task],b.ledger,due+30000).fresh,false);
  assert.equal(tickRepeats([task],b.ledger,due+60000).fresh,true);
  assert.equal(task.due,due);assert.equal(task.done,false);
});
test("restart coalesces missed repeats and preserves cadence",()=>{
  const a=tickRepeats([task],{},due);
  const b=tickRepeats([task],a.ledger,due+125000);assert.equal(b.fresh,true);assert.equal(b.next,due+150000);
  assert.equal(tickRepeats([task],b.ledger,due+125000).fresh,false);
});
test("pause, resume, snooze and completion do not replay missed occurrences",()=>{
  const a=tickRepeats([task],{},due);
  const paused={...task,reminder:{...task.reminder!,repeatPaused:true}};
  const b=tickRepeats([paused],a.ledger,due+35000);assert.equal(b.fresh,false);assert.equal(b.next,null);
  const c=tickRepeats([task],b.ledger,due+95000);assert.equal(c.fresh,false);assert.equal(c.next,due+120000);
  const snoozed={...task,alertAt:due+180000};assert.equal(tickRepeats([snoozed],a.ledger,due+30000).fresh,false);
  const d=completeTask(task,due+30000);assert.equal(d.due,due+60000);assert.equal(tickRepeats([d],a.ledger,due+30000).next,due+90000);
  assert.deepEqual(tickRepeats([],a.ledger,due).ledger,{});
});
