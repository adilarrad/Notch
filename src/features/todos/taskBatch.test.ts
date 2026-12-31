import { test } from "node:test";
import assert from "node:assert/strict";
import { duplicateTask, moveTasks, visibleSelection } from "./taskBatch.ts";
import type { Task, TodoState } from "./model.ts";
const task: Task = {id:"t",projectId:"p",text:"Report",done:true,starred:false,color:null,due:100000,alertAt:null,createdAt:1,doneAt:5,advanced:{priority:"normal",description:"",repeat:"none",subtasks:[{id:"s",text:"Review",done:true,schedule:{due:200000,alertAt:null,snoozeMinutes:10}}]}};
test("duplicates get new identities and fresh independent alerts",()=>{let n=0;const c=duplicateTask(task,10,()=>`new${++n}`);assert.equal(c.id,"new1");assert.equal(c.done,false);assert.equal(c.alertAt,100000);assert.equal(c.advanced?.subtasks[0].id,"new2");assert.equal(c.advanced?.subtasks[0].schedule?.alertAt,200000);assert.equal(task.advanced?.subtasks[0].done,true);});
test("moving preserves schedule and identity",()=>{const state:TodoState={tasks:[task],active:"p",projects:[{id:"p",name:"A"},{id:"q",name:"B"}]};const moved=moveTasks(state,["t"],"q");assert.deepEqual(moved.tasks[0],{...task,projectId:"q"});assert.equal(moveTasks(state,["t"],"missing"),state);});
test("hidden tasks are excluded from bulk selection",()=>assert.deepEqual(visibleSelection([task],new Set(["t","hidden"])),["t"]));
