import { test } from "node:test";
import assert from "node:assert/strict";
import { advanced, type Subtask } from "./advanced.ts";
import { normalizeSubtaskSchedule, type SubtaskSchedule } from "./subtaskSchedule.ts";
import { migrate, completeTask, DEFAULT_PROJECT, type Task } from "./model.ts";
import { prepareTaskEdit } from "./taskEditor.ts";
const due = new Date(2027,0,1,9,30,5).getTime();
const schedule: SubtaskSchedule = {due,alertAt:due+60000,snoozeMinutes:3,recurrence:{unit:"secondly",interval:15,anchor:due-15000},repeatPaused:true,alarmSound:"kenney-bong"};
const sub: Subtask = {id:"s",text:"Review",done:false,inProgress:true,schedule};
const base: Task = {id:"t",projectId:"personal",text:"Report",done:false,starred:false,color:null,due,alertAt:due,createdAt:0,doneAt:null,advanced:{...advanced(null),subtasks:[sub]}};
test("legacy checklist shape is unchanged",()=>{
  const old={id:"old",text:"Checklist",done:true};
  assert.deepEqual(advanced({subtasks:[old]}).subtasks,[old]);
});
test("nested scheduling and progress survive JSON migration and task editing",()=>{
  const saved=JSON.parse(JSON.stringify({projects:[DEFAULT_PROJECT],active:"personal",tasks:[base]}));
  const restored=migrate(saved,null,due).tasks[0];
  assert.deepEqual(restored.advanced?.subtasks,[sub]);
  const edited=prepareTaskEdit(restored,{text:"New title",details:restored.advanced!,due,unit:"none",interval:1,progress:"pending"},due)!;
  assert.deepEqual(edited.advanced?.subtasks,[sub]);
});
test("invalid nested metadata is safely repaired",()=>{
  assert.equal(normalizeSubtaskSchedule({due:Infinity}),undefined);
  assert.equal(normalizeSubtaskSchedule([]),undefined);
  assert.deepEqual(normalizeSubtaskSchedule({due,alertAt:"bad",snoozeMinutes:0,recurrence:{unit:"secondly",interval:0,anchor:due},repeatPaused:true,alarmSound:"bad"}),{due,alertAt:due,snoozeMinutes:10});
});
test("completed subtasks have no active alert or progress; acknowledged alerts stay null",()=>{
  const completed=advanced({subtasks:[{...sub,done:true}]}).subtasks[0];
  assert.equal(completed.schedule?.alertAt,null);
  assert.equal(completed.inProgress,undefined);
  assert.equal(normalizeSubtaskSchedule({...schedule,alertAt:null})?.alertAt,null);
});
test("parent recurring completion preserves independently scheduled subtasks",()=>{
  const scheduledDone: Subtask={...sub,done:true,inProgress:undefined,schedule:{...schedule,alertAt:null}};
  const task: Task={...base,advanced:{...base.advanced!,repeat:"daily",subtasks:[scheduledDone,{id:"plain",text:"Check",done:true}]}};
  const next=completeTask(task,due);
  assert.deepEqual(next.advanced?.subtasks[0],advanced({subtasks:[scheduledDone]}).subtasks[0]);
  assert.equal(next.advanced?.subtasks[1].done,false);
});
