import { test } from "node:test";
import assert from "node:assert/strict";
import { subtaskAlerts } from "./subtaskAlerts.ts";
import { tickRepeats } from "./automaticRepeat.ts";
import { dueReminders } from "./schedule.ts";
import { recordDeliveries } from "./recovery.ts";
import type { Task } from "./model.ts";
const due=1700000000000;
function parent(): Task { return {id:"parent",projectId:"p",text:"Parent",done:false,starred:false,color:null,due:null,alertAt:null,createdAt:due-1000,doneAt:null,advanced:{priority:"normal",description:"",repeat:"none",subtasks:[{id:"a",text:"Child",done:false,schedule:{due,alertAt:due,snoozeMinutes:5,alarmSound:"bell",recurrence:{unit:"secondly",interval:5,anchor:due}}},{id:"b",text:"Plain",done:false}]}}; }
test("projects only scheduled open subtasks without changing parent",()=>{const p=parent();const before=JSON.stringify(p);const rows=subtaskAlerts([p]);assert.equal(rows.length,1);assert.equal(rows[0].parentId,p.id);assert.equal(rows[0].subtaskId,"a");assert.equal(rows[0].reminder?.alarmSound,"bell");assert.equal(JSON.stringify(p),before);});
test("subtask delivery and automatic repeats share existing scheduling logic",()=>{const rows=subtaskAlerts([parent()]);const first=dueReminders(rows,due);assert.equal(first.length,1);const delivery=recordDeliveries(rows,first,[]);assert.equal(delivery.fresh,true);assert.equal(recordDeliveries(rows,first,delivery.keys).fresh,false);const tick=tickRepeats(rows,{},due);assert.equal(tick.next,due+5000);const next=tickRepeats(rows,tick.ledger,due+5000);assert.deepEqual(next.freshIds,[rows[0].id]);assert.equal(next.next,due+10000);});
test("completed parent, deleted or completed child no longer projects",()=>{const p=parent();assert.equal(subtaskAlerts([{...p,done:true}]).length,0);p.advanced!.subtasks[0].done=true;assert.equal(subtaskAlerts([p]).length,0);p.advanced!.subtasks=[];assert.equal(subtaskAlerts([p]).length,0);});
test("stable unique identities across parents and real tasks",()=>{const p=parent();const a=subtaskAlerts([p])[0];const rows=subtaskAlerts([p,{...p,id:"other"},{...p,id:a.id,advanced:undefined}]);assert.equal(new Set(rows.map(r=>r.id)).size,2);assert.ok(rows.every(r=>r.id!==a.id));});
test("paused and snoozed subtasks retain independent cadence",()=>{const p=parent();const s=p.advanced!.subtasks[0].schedule!;s.repeatPaused=true;const rows=subtaskAlerts([p]);assert.equal(tickRepeats(rows,{},due+5000).fresh,false);delete s.repeatPaused;s.alertAt=due+60000;const snoozed=subtaskAlerts([p]);assert.equal(dueReminders(snoozed,due+5000).length,0);assert.equal(tickRepeats(snoozed,{},due+5000).fresh,false);});
