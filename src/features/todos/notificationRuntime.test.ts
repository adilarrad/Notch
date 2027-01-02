import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeNotificationSchedule, type NotificationSchedule } from "./notificationSchedule.ts";
import { tickNotificationQueue, resolveNotificationBatch, snoozeNotificationBatch, type NotificationQueue } from "./notificationRuntime.ts";
import { prepareTaskEdit } from "./taskEditor.ts";
import { advanced } from "./advanced.ts";
import { completeTask, migrate, reminderTasks, type Task } from "./model.ts";
const at=(d:number,h=0,m=0)=>new Date(2027,0,d,h,m).getTime();
const schedule=(cadence:NotificationSchedule["cadence"],extra:Partial<NotificationSchedule>={}):NotificationSchedule=>{
  const s=normalizeNotificationSchedule({version:1,startAt:at(1),recoverMissed:true,cadence,...extra}); assert.ok(s); return s;
};
const task=(s:NotificationSchedule,due:number|null=null):Task=>({id:"task",projectId:"personal",text:"Task",done:false,starred:false,color:null,due,alertAt:null,createdAt:at(1),doneAt:null,reminder:{kind:"task",category:"",snoozeMinutes:10,notificationSchedule:s}});
const saved=(q:NotificationQueue|undefined):NotificationQueue=>{assert.ok(q); return JSON.parse(JSON.stringify(q));};
test("single reminder acknowledgement persists and follow-up repeats until task is done",()=>{
  const t=task(schedule({kind:"single",at:at(1,8)},{repeatUntilDoneMinutes:10}));
  const first=tickNotificationQueue(t,undefined,at(1,7,59)); assert.equal(first.alert,null); assert.equal(first.displayAt,at(1,8));
  const ringing=tickNotificationQueue(t,saved(first.queue),at(1,8)); assert.ok(ringing.alert); assert.equal(ringing.queue?.active.length,1);
  const heard=resolveNotificationBatch(t,ringing.queue,at(1,8),true); assert.ok(heard); assert.equal(heard.active.length,0);
  const early=tickNotificationQueue(t,saved(heard),at(1,8,5),true); assert.equal(early.alert,null); assert.equal(early.displayAt,at(1,8,10));
  const again=tickNotificationQueue(t,early.queue,at(1,8,10)); assert.ok(again.alert); assert.equal(t.due,null);
  const done=tickNotificationQueue(completeTask(t,at(1,8,10)),again.queue,at(1,8,10)); assert.equal(done.alert,null); assert.equal(done.queue?.pending.length,0);
});
test("daily snooze preserves original IDs, deadline, and five-hour spacing",()=>{
  const t=task(schedule({kind:"daily-fixed",times:[480,780,1080]},{minGapMinutes:300,completion:"notification"}),at(5));
  const eight=tickNotificationQueue(t,undefined,at(1,8)); assert.ok(eight.queue); assert.equal(eight.queue.active.length,1);
  const original=eight.queue.active[0];
  const postponed=snoozeNotificationBatch(t,eight.queue,at(1,8),60); assert.ok(postponed); assert.equal(postponed.active.length,0); assert.equal(postponed.pending.find(o=>o.id===original)?.alertAt,at(1,9));
  const nine=tickNotificationQueue(t,saved(postponed),at(1,9)); assert.ok(nine.alert); assert.equal(nine.queue?.active[0],original);
  const done=resolveNotificationBatch(t,nine.queue,at(1,9),false);
  const thirteen=tickNotificationQueue(t,done,at(1,13)); assert.equal(thirteen.alert,null); assert.equal(thirteen.displayAt,at(1,14));
  const fourteen=tickNotificationQueue(t,thirteen.queue,at(1,14)); assert.ok(fourteen.alert); assert.equal(fourteen.alert.due,at(5));
  const afterSecond=resolveNotificationBatch(t,fourteen.queue,at(1,14),false);
  const eighteen=tickNotificationQueue(t,afterSecond,at(1,18)); assert.equal(eighteen.alert,null); assert.equal(eighteen.displayAt,at(1,19));
  assert.ok(tickNotificationQueue(t,eighteen.queue,at(1,19)).alert);
});
test("offline daily occurrences group once and acknowledgment survives restart",()=>{
  const t=task(schedule({kind:"daily-fixed",times:[480,780,1080]},{minGapMinutes:300}));
  const initial=tickNotificationQueue(t,undefined,at(1,7));
  const missed=tickNotificationQueue(t,saved(initial.queue),at(1,20),true); assert.equal(missed.queue?.active.length,3);
  const restored=tickNotificationQueue(t,saved(missed.queue),at(1,20,1),true); assert.deepEqual(restored.queue?.active,missed.queue?.active); assert.equal(restored.queue?.lastDeliveredAt,missed.queue?.lastDeliveredAt);
  const ack=resolveNotificationBatch(t,restored.queue,at(1,20,1),true);
  assert.equal(tickNotificationQueue(t,saved(ack),at(1,20,2),true).alert,null);
});
test("opt out of recovery skips past alarms but not an exactly due alarm",()=>{
  const t=task(schedule({kind:"daily-fixed",times:[480,780,1080]},{recoverMissed:false}));
  const initial=tickNotificationQueue(t,undefined,at(1,7));
  const resumed=tickNotificationQueue(t,saved(initial.queue),at(1,13),true); assert.equal(resumed.queue?.active.length,1); assert.equal(resumed.alert?.alertAt,at(1,13));
});
test("finite single schedule recovers after end and snooze rejects out-of-window target",()=>{
  const t=task(schedule({kind:"single",at:at(1,8)},{endAt:at(1,8)}));
  const initial=tickNotificationQueue(t,undefined,at(1,7));
  const missed=tickNotificationQueue(t,saved(initial.queue),at(2,10),true); assert.ok(missed.alert);
  assert.equal(snoozeNotificationBatch(t,missed.queue,at(2,10),10),undefined);
});
test("before-deadline schedule generates lead and final reminder without mutating due",()=>{
  const t=task(schedule({kind:"before-deadline",leadMinutes:1440,intervalMinutes:300}),at(2,14));
  const initial=tickNotificationQueue(t,undefined,at(1,13));assert.equal(initial.displayAt,at(1,14));
  const ringing=tickNotificationQueue(t,initial.queue,at(1,14)); assert.ok(ringing.alert);assert.equal(ringing.alert.due,t.due);
  const missed=tickNotificationQueue(t,resolveNotificationBatch(t,ringing.queue,at(1,14),true),at(2,14),true); assert.ok(missed.queue?.pending.some(o=>o.scheduledAt===t.due));
});
test("new scheduler has no legacy alert and survives model migration",()=>{
  const s=schedule({kind:"single",at:at(1,8)}),t=task(s,at(2));
  const edit={text:"New",details:advanced(null),due:t.due,unit:"none" as const,interval:1,progress:"pending" as const,notificationSchedule:s};
  const changed=prepareTaskEdit({...t,reminder:undefined,alertAt:t.due},edit,at(1)); assert.ok(changed);assert.equal(changed.alertAt,null);
  const migrated=migrate({projects:[{id:"personal",name:"Personal"}],active:"personal",tasks:[{...changed,alertAt:at(1,8)}]},null,at(1)).tasks[0];
  assert.equal(migrated.alertAt,null);assert.deepEqual(migrated.reminder?.notificationSchedule,s);assert.equal(reminderTasks([task(s)]).length,1);
  const legacy=prepareTaskEdit(changed,{...edit,notificationSchedule:null},at(1));assert.equal(legacy?.alertAt,t.due);assert.equal(legacy?.reminder?.notificationSchedule,undefined);
});
