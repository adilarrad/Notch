import { test } from "node:test";
import assert from "node:assert/strict";
import { advanced } from "./advanced.ts";
import { completeTask, migrate, DEFAULT_PROJECT, type Task } from "./model.ts";
import { taskDateTime, taskRepeat, taskProgress, taskStatus, repeatLabel, prepareTaskEdit, type TaskEdit } from "./taskEditor.ts";
const at = new Date(2027,0,31,9,30,45).getTime();
const task: Task = {id:"a",projectId:"personal",text:"Task",done:false,starred:false,color:null,due:at,alertAt:at,createdAt:0,doneAt:null};
const edit: TaskEdit = {text:"Task",details:advanced(null),due:at,unit:"monthly",interval:1,progress:"pending"};
test("deadline editor round trips seconds without truncating them",()=>{
  assert.equal(taskDateTime(at),"2027-01-31T09:30:45");
  assert.equal(new Date(taskDateTime(at)).getTime(),at);
  assert.equal(taskDateTime(null),"");
});
test("legacy repeat initializes editor and saving uses shared anchored recurrence",()=>{
  assert.deepEqual(taskRepeat({...task,advanced:{...advanced(null),repeat:"weekly"}}),{unit:"weekly",interval:1});
  const saved=prepareTaskEdit(task,edit,at-1000)!;
  assert.deepEqual(saved.reminder?.recurrence,{unit:"monthly",interval:1,anchor:at});
  assert.equal(saved.advanced?.repeat,"none");
  const feb=completeTask(saved,at);
  assert.equal(feb.due,new Date(2027,1,28,9,30,45).getTime());
  const updated=prepareTaskEdit(feb,{...edit,due:feb.due},at)!;
  assert.equal(updated.reminder?.recurrence?.anchor,at);
  assert.equal(completeTask(updated,feb.due!).due,new Date(2027,2,31,9,30,45).getTime());
});
test("custom recurrence retains existing reminder options and can be disabled",()=>{
  const original={...task,reminder:{kind:"standalone" as const,category:"Work",snoozeMinutes:3,advanceMinutes:[5]}};
  const saved=prepareTaskEdit(original,{...edit,unit:"daily",interval:3},at-1000)!;
  assert.equal(repeatLabel(saved),"Every 3 days");
  assert.equal(saved.reminder?.category,"Work");
  assert.equal(saved.reminder?.snoozeMinutes,3);
  assert.deepEqual(saved.reminder?.advanceMinutes,[5]);
  const disabled=prepareTaskEdit(saved,{...edit,unit:"none"},at-1000)!;
  assert.equal(disabled.reminder?.recurrence,undefined);
  assert.equal(completeTask(disabled,at).done,true);
});
test("in progress survives migration and completion clears it",()=>{
  const saved=prepareTaskEdit(task,{...edit,progress:"in-progress"},at-1000)!;
  assert.equal(taskProgress(saved),"in-progress");
  assert.equal(taskStatus(saved,at),"In progress · Overdue");
  assert.equal(migrate({projects:[DEFAULT_PROJECT],tasks:[saved]},null,at).tasks[0].inProgress,true);
  assert.equal(taskProgress(completeTask(saved,at)),"pending");
  assert.equal(taskProgress(completeTask({...saved,reminder:undefined},at)),"completed");
});
test("completed task can reopen with a deadline and invalid recurrence is rejected",()=>{
  const done={...task,done:true,doneAt:at,alertAt:null};
  const reopened=prepareTaskEdit(done,{...edit,progress:"pending"},at+1000)!;
  assert.equal(reopened.done,false);assert.equal(reopened.alertAt,at);
  assert.equal(taskStatus(reopened,at+1000),"Overdue");
  assert.equal(prepareTaskEdit(task,{...edit,due:null},at),null);
  assert.equal(prepareTaskEdit(task,{...edit,interval:0},at),null);
});
