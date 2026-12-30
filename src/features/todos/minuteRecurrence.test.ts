import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeRecurrence, nextReminderOccurrence } from "./recurrence.ts";
import { makeReminder, completeTask, migrate, DEFAULT_PROJECT } from "./model.ts";
import { parseQuickReminder } from "./quickReminder.ts";
import { repeatLabel, prepareTaskEdit } from "./taskEditor.ts";
import { advanced } from "./advanced.ts";
const anchor = new Date(2027,0,1,10,0,35).getTime();
const rule = {unit:"minutely" as const,interval:5,anchor};
test("minute cadence preserves seconds and skips missed occurrences",()=>{
  assert.equal(nextReminderOccurrence(rule,anchor,anchor-1000),anchor+300000);
  assert.equal(nextReminderOccurrence(rule,anchor,anchor+720000),anchor+900000);
  assert.equal(nextReminderOccurrence(rule,anchor,anchor+300000),anchor+600000);
});
test("minute rule validation",()=>{
  assert.deepEqual(normalizeRecurrence(rule),rule);
  for(const interval of [0,366,1.5]) assert.equal(normalizeRecurrence({...rule,interval}),undefined);
});
test("completion and migration preserve minute recurrence",()=>{
  const task=makeReminder("r","personal","Check",anchor,anchor-1000,{recurrence:rule})!;
  const restored=migrate({projects:[DEFAULT_PROJECT],active:"personal",tasks:[task]},null,anchor).tasks[0];
  const next=completeTask(restored,anchor);
  assert.equal(next.due,anchor+300000);assert.equal(next.alertAt,next.due);assert.equal(next.done,false);
  assert.equal(repeatLabel(next),"Every 5 minutes");
  const edited=prepareTaskEdit(next,{text:"Check",details:advanced(null),due:next.due,unit:"minutely",interval:1,progress:"pending"},anchor)!;
  assert.equal(repeatLabel(edited),"Every minute");
});
test("quick creation understands minute repeats",()=>{
  const now=new Date(2027,0,1,10,0).getTime();
  assert.deepEqual(parseQuickReminder("Check progress every 5 minutes",now),{text:"Check progress",due:now+300000,unit:"minutely",interval:5});
  assert.equal(parseQuickReminder("Stretch every minute",now)?.interval,1);
  assert.equal(parseQuickReminder("Stretch every 0 minutes",now),null);
});
