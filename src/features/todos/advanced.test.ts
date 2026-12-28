import { test } from "node:test";
import assert from "node:assert/strict";
import { advanced, nextOccurrence, localDateTime } from "./advanced.ts";
import { migrate, completeTask, completeNextTask, sortTasks, DEFAULT_PROJECT, type Task } from "./model.ts";
const d = (y: number, m: number, day: number, h=9) => new Date(y,m-1,day,h).getTime();
const base: Task = { id: "a", projectId: "personal", text: "Task", done: false, starred: false, color: null, due: null, alertAt: null, createdAt: 0, doneAt: null };
test("legacy tasks retain original shape and advanced fields survive migration", () => {
  assert.deepEqual(migrate({projects:[DEFAULT_PROJECT],tasks:[base]},null,0).tasks,[base]);
  const t = {...base, due:d(2027,1,1), advanced:{...advanced(null),priority:"urgent" as const,repeat:"daily" as const}};
  assert.deepEqual(migrate({projects:[DEFAULT_PROJECT],tasks:[t]},null,0).tasks,[t]);
  assert.equal(advanced({priority:"bad",repeat:"bad"}).priority,"normal");
});
test("daily weekly monthly skip missed occurrences and clamp month ends", () => {
  assert.equal(nextOccurrence(d(2027,1,1),"daily",d(2027,1,5)),d(2027,1,6));
  assert.equal(nextOccurrence(d(2027,1,1),"weekly",d(2027,1,15)),d(2027,1,22));
  assert.equal(nextOccurrence(d(2027,1,31),"monthly",d(2027,2,1)),d(2027,2,28));
  assert.equal(nextOccurrence(null,"daily",0),null);
  assert.equal(localDateTime(d(2027,1,2)),"2027-01-02T09:00");
});
test("completion paths advance recurring reminders and reset subtasks", () => {
  const t = {...base,due:d(2027,1,1),advanced:{...advanced(null),repeat:"daily" as const,subtasks:[{id:"s",text:"Step",done:true}]}};
  const next = completeTask(t,d(2027,1,1));
  assert.equal(next.due,d(2027,1,2)); assert.equal(next.alertAt,next.due); assert.equal(next.done,false); assert.equal(next.advanced?.subtasks[0].done,false);
  assert.deepEqual(completeNextTask([t],"personal",d(2027,1,1)),[next]);
  assert.equal(completeTask(base,100).done,true);
});
test("priority changes order but starred tasks retain precedence", () => {
  const high={...base,id:"high",advanced:{...advanced(null),priority:"high" as const}};
  const starred={...base,id:"star",starred:true};
  assert.deepEqual(sortTasks([base,high,starred]).map(t=>t.id),["star","high","a"]);
});
