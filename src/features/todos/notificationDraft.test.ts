import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSchedule, scheduleDraft } from "./notificationDraft.ts";
import { normalizeNotificationSchedule } from "./notificationSchedule.ts";
import { tickNotificationQueue } from "./notificationRuntime.ts";
import { prepareTaskEdit } from "./taskEditor.ts";
import { advanced } from "./advanced.ts";
import { migrate, completeTask, type Task } from "./model.ts";
const at=(d:number,h=0,m=0)=>new Date(2027,0,d,h,m).getTime();
const draft=()=>scheduleDraft(undefined,at(1,7),null,true);
const task:Task={id:"task",projectId:"personal",text:"Task",done:false,starred:false,color:null,due:at(2,8),alertAt:at(2,8),createdAt:at(1,7),doneAt:null};
test("new task defaults to no reminder and cannot ring with a deadline",()=>{
  const s=buildSchedule(draft(),task.due);assert.ok(s);assert.equal(s.cadence.kind,"none");
  const changed=prepareTaskEdit(task,{text:task.text,details:advanced(null),due:task.due,unit:"none",interval:1,progress:"pending",notificationSchedule:s},at(1,7));assert.ok(changed);assert.equal(changed.alertAt,null);
  const loaded=migrate({projects:[{id:"personal",name:"Personal"}],active:"personal",tasks:[changed]},null,at(2)).tasks[0];assert.equal(loaded.alertAt,null);assert.equal(tickNotificationQueue(loaded,undefined,at(3)).alert,null);
});
test("single reminder uses only the deadline and follows a recurring task",()=>{
  const d={...draft(),mode:"single" as const,followup:"10"};
  assert.equal(buildSchedule(d,null),undefined);
  const s=buildSchedule(d,at(2,14,55));assert.ok(s);assert.deepEqual(s.cadence,{kind:"single",at:at(2,14,55)});
  const recurring=prepareTaskEdit(task,{text:task.text,details:advanced(null),due:at(2,14,55),unit:"daily",interval:1,progress:"pending",notificationSchedule:s},at(1,7));assert.ok(recurring);
  const next=completeTask(recurring,at(2,14,55));assert.equal(next.due,at(3,14,55));assert.ok(tickNotificationQueue(next,undefined,at(3,14,55)).alert);
});
test("daily and random reminders allow no deadline; a deadline limits new random schedules",()=>{
  const daily=buildSchedule({...draft(),mode:"daily-fixed",gap:"300"},null);assert.ok(daily);assert.equal(daily.endAt,undefined);
  const random=buildSchedule({...draft(),mode:"daily-random",gap:"120",count:"3"},at(30,18));assert.ok(random);assert.equal(random.endAt,at(30,18));
});
test("before-deadline reminders require a deadline and allow followup after it",()=>{
  const d={...draft(),mode:"before-deadline" as const,lead:"24",interval:"240",followup:"10"};
  assert.equal(buildSchedule(d,null),undefined);const s=buildSchedule(d,at(3,14));assert.ok(s);assert.equal(s.endAt,undefined);
});
test("unchanged custom single schedule survives editing and can be converted",()=>{
  const old=normalizeNotificationSchedule({version:1,startAt:at(1),cadence:{kind:"single",at:at(2,7)},recoverMissed:true});assert.ok(old);
  const d=scheduleDraft(old,at(1),task.due);assert.equal(d.mode,"existing-single");assert.deepEqual(buildSchedule(d,task.due,old,task.due),old);
  const s=buildSchedule({...d,mode:"single"},task.due,old,task.due);assert.ok(s);assert.deepEqual(s.cadence,{kind:"single",at:task.due});
});
