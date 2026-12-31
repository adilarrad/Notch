import { test } from "node:test";
import assert from "node:assert/strict";
import { nextReminderOccurrence, normalizeRecurrence } from "./recurrence.ts";
import { buildRecurrence, endDraft } from "./recurrenceEnd.ts";
import { tickRepeats } from "./automaticRepeat.ts";
import { makeReminder, completeTask, migrate, DEFAULT_PROJECT } from "./model.ts";
import { skipOccurrence } from "./skipOccurrence.ts";
import { applySubtaskAction } from "./subtaskActions.ts";
import { prepareTaskEdit } from "./taskEditor.ts";
import { advanced, type Subtask } from "./advanced.ts";
import { instantiateTemplate, makeTemplate } from "./taskTemplates.ts";
const due=new Date(2027,0,1,10).getTime();
const rule={unit:"secondly" as const,interval:10,anchor:due,count:3};
const task=makeReminder("t","personal","Test",due,due-1000,{recurrence:rule})!;
test("count includes first scheduled occurrence and missed intervals",()=>{
  assert.equal(nextReminderOccurrence(rule,due,due),due+10000);
  assert.equal(nextReminderOccurrence(rule,due,due+11000),due+20000);
  assert.equal(nextReminderOccurrence(rule,due,due+20000),null);
  assert.equal(nextReminderOccurrence({...rule,count:1},due,due),null);
  assert.equal(nextReminderOccurrence({unit:"daily",interval:1,anchor:due,count:2},due,new Date(2027,0,3).getTime()),null);
});
test("inclusive last date is local and invalid ends are rejected",()=>{
  const r=buildRecurrence("daily",1,due,due,{mode:"date",date:"2027-01-02",count:10})!;
  const second=new Date(2027,0,2,10).getTime();
  assert.equal(nextReminderOccurrence(r,due,due),second);
  assert.equal(nextReminderOccurrence(r,second,second),null);
  assert.equal(endDraft(r).date,"2027-01-02");
  assert.equal(buildRecurrence("daily",1,due,due,{mode:"date",date:"2026-12-31",count:1}),undefined);
  assert.equal(buildRecurrence("daily",1,due,due,{mode:"date",date:"2027-02-30",count:1}),undefined);
  assert.equal(normalizeRecurrence({...rule,count:0}),undefined);
});
test("final automatic alarm is not replayed after check or restart",()=>{
  const first=tickRepeats([task],{},due);
  const second=tickRepeats([task],first.ledger,due+10000);
  assert.equal(second.fresh,true);
  const final=tickRepeats([task],second.ledger,due+20000);
  assert.equal(final.fresh,true);assert.equal(final.next,null);
  const restart=tickRepeats([task],JSON.parse(JSON.stringify(final.ledger)),due+20001);
  assert.equal(restart.fresh,false);assert.equal(restart.next,null);
  assert.equal(tickRepeats([task],restart.ledger,due+50000).fresh,false);
});
test("expired date suppresses automatic repeats",()=>{
  const t={...task,reminder:{...task.reminder!,recurrence:{...rule,count:undefined,until:due+10000}}};
  const a=tickRepeats([t],{},due);const b=tickRepeats([t],a.ledger,due+10001);
  assert.equal(b.fresh,false);assert.equal(b.next,null);
});
test("skip advances without completion or checklist reset, final skip unschedules",()=>{
  const t={...task,advanced:{...advanced(null),subtasks:[{id:"s",text:"Child",done:true}]}};
  const b=skipOccurrence(t,due);assert.equal(b.due,due+10000);assert.equal(b.done,false);assert.equal(b.advanced?.subtasks[0].done,true);
  const c=skipOccurrence(b,due+10000);assert.equal(c.due,due+20000);
  const d=skipOccurrence(c,due+20000);assert.equal(d.due,null);assert.equal(d.alertAt,null);assert.equal(d.done,false);assert.equal(d.reminder?.recurrence,undefined);
  assert.equal(completeTask(c,due+20000).done,true);
});
test("scheduled subtask skips independently and final skip removes schedule",()=>{
  const s:Subtask={id:"s",text:"Child",done:false,schedule:{due,alertAt:due,snoozeMinutes:10,recurrence:rule}};
  const b=applySubtaskAction(s,"skip",due);assert.equal(b.schedule?.due,due+10000);
  const c=applySubtaskAction(b,"skip",due+10000);assert.equal(c.schedule?.due,due+20000);
  const d=applySubtaskAction(c,"skip",due+20000);assert.equal(d.schedule,undefined);assert.equal(d.done,false);
});
test("limits survive migration and editing; count cannot precede current deadline",()=>{
  const restored=migrate({projects:[DEFAULT_PROJECT],active:"personal",tasks:[task]},null,due).tasks[0];
  assert.equal(restored.reminder?.recurrence?.count,3);
  const next=completeTask(restored,due);
  const draft={text:next.text,details:advanced(next.advanced),due:next.due,unit:"secondly" as const,interval:10,progress:"pending" as const};
  const edited=prepareTaskEdit(next,draft,due)!;assert.equal(edited.reminder?.recurrence?.anchor,due);assert.equal(edited.reminder?.recurrence?.count,3);
  assert.equal(prepareTaskEdit(next,{...draft,end:{mode:"count",date:"",count:1}},due),null);
});
test("template moves date end with the schedule and resets occurrence count",()=>{
  const t={...task,reminder:{...task.reminder!,recurrence:{...rule,until:due+20000}}};
  const template=makeTemplate(t,"a","T")!;
  const copy=instantiateTemplate(template,"personal",due+60000,due,()=>"new")!;
  assert.equal(copy.reminder?.recurrence?.anchor,due+60000);assert.equal(copy.reminder?.recurrence?.until,due+80000);assert.equal(copy.reminder?.recurrence?.count,3);
});
