import { test } from "node:test";
import assert from "node:assert/strict";
import { migrate, NO_PROJECT_ID, nextTask, type Task, type TodoState } from "./model.ts";
import { moveTasks } from "./taskBatch.ts";
import { restoreShelved, shelveTasks } from "./taskLifecycle.ts";
import { makeTemplate, instantiateTemplate } from "./taskTemplates.ts";
const makeTask = (id: string, projectId: string): Task => ({ id, projectId, text: id, done: false, starred: false, color: null, due: null, alertAt: null, createdAt: 1, doneAt: null });
const state = (): TodoState => ({ projects: [{id:"p",name:"Personal"}], active: NO_PROJECT_ID, tasks:[makeTask("assigned","p"),makeTask("unassigned",NO_PROJECT_ID)] });
test("projectless tasks and selected scope survive persistence",()=>{
  const loaded=migrate(JSON.parse(JSON.stringify(state())),null,100);
  assert.equal(loaded.active,NO_PROJECT_ID);
  assert.equal(loaded.tasks.find(x=>x.id==="unassigned")?.projectId,NO_PROJECT_ID);
  assert.equal(loaded.tasks.find(x=>x.id==="assigned")?.projectId,"p");
  assert.equal(loaded.projects.length,1);
  assert.equal(nextTask(loaded.tasks,NO_PROJECT_ID)?.id,"unassigned");
});
test("move into and out of the projectless section",()=>{
  const moved=moveTasks(state(),["assigned"],NO_PROJECT_ID);
  assert.equal(moved.tasks[0].projectId,NO_PROJECT_ID);
  assert.equal(moveTasks(moved,["assigned"],"p").tasks[0].projectId,"p");
  assert.equal(moveTasks(moved,["assigned"],"missing"),moved);
});
test("archive and trash restore without inventing a project",()=>{
  for(const shelf of ["archive","trash"] as const){
    const saved=shelveTasks(state(),["unassigned"],shelf,100);
    const loaded=migrate(JSON.parse(JSON.stringify(saved)),null,200);
    const restored=restoreShelved(loaded,"unassigned");
    assert.equal(restored.tasks.find(x=>x.id==="unassigned")?.projectId,NO_PROJECT_ID);
  }
});
test("instantiate a template without a project",()=>{
  const template=makeTemplate(makeTask("source","p"),"template","Sample");
  assert.ok(template);
  const task=instantiateTemplate(template,NO_PROJECT_ID,null,100,()=>"copy");
  assert.equal(task?.projectId,NO_PROJECT_ID);
});

test("zero real projects remains a valid saved state",()=>{
  const s: TodoState={projects:[],active:NO_PROJECT_ID,tasks:[makeTask("unassigned",NO_PROJECT_ID)]};
  const loaded=migrate(JSON.parse(JSON.stringify(s)),null,200);
  assert.equal(loaded.projects.length,0);
  assert.equal(loaded.active,NO_PROJECT_ID);
  assert.equal(loaded.tasks[0].projectId,NO_PROJECT_ID);
  const trashed=shelveTasks({...s,tasks:[makeTask("old","deleted")]},["old"],"trash",100);
  assert.equal(restoreShelved(trashed,"old").tasks[0].projectId,NO_PROJECT_ID);
});
