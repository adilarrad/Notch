import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeNotificationSchedule, makeNotificationOccurrence, snoozeNotificationOccurrence, resolveNotificationOccurrence } from "./notificationSchedule.ts";
import { normalizeReminder } from "./reminder.ts";
const base = {version:1,startAt:1000,recoverMissed:true};
test("notification schedule persists independently of recurrence",()=>{
  const schedule = {...base,cadence:{kind:"daily-fixed",times:[1080,480,780,480]},minGapMinutes:300};
  const reminder=normalizeReminder({kind:"task",recurrence:{unit:"daily",interval:1,anchor:2000},notificationSchedule:schedule});
  assert.deepEqual(reminder?.notificationSchedule?.cadence,{kind:"daily-fixed",times:[480,780,1080]});
  assert.equal(reminder?.recurrence?.anchor,2000);
  assert.deepEqual(normalizeReminder(JSON.parse(JSON.stringify(reminder))),reminder);
});
test("existing reminder metadata is unchanged",()=>{
  const old={kind:"task",category:"",snoozeMinutes:10,recurrence:{unit:"daily",interval:1,anchor:2000}};
  assert.deepEqual(normalizeReminder(old),old);
});
test("valid notification modes and invalid windows",()=>{
  for(const cadence of [{kind:"single",at:2000},{kind:"interval",minutes:60},{kind:"daily-random",count:3,minGap:120},{kind:"before-deadline",leadMinutes:1440,intervalMinutes:240}]) assert.ok(normalizeNotificationSchedule({...base,cadence}));
  assert.equal(normalizeNotificationSchedule({...base,cadence:{kind:"daily-random",count:3,minGap:120},window:{from:480,to:600}}),undefined);
  assert.equal(normalizeNotificationSchedule({...base,cadence:{kind:"daily-fixed",times:[480,600]},minGapMinutes:300}),undefined);
  assert.equal(normalizeNotificationSchedule({...base,cadence:{kind:"daily-fixed",times:[0,1380]},minGapMinutes:120}),undefined);
  assert.equal(normalizeNotificationSchedule({...base,endAt:999,cadence:{kind:"interval",minutes:30}}),undefined);
});
test("snoozing and resolving one occurrence leaves the other untouched",()=>{
  const first=makeNotificationOccurrence("task","schedule",2000),second=makeNotificationOccurrence("task","schedule",3000);
  const snoozed=snoozeNotificationOccurrence(first,2500,2000);
  assert.equal(snoozed.id,first.id);assert.equal(snoozed.scheduledAt,2000);assert.equal(snoozed.alertAt,2500);
  assert.equal(second.alertAt,3000);assert.notEqual(first.id,second.id);
  const heard=resolveNotificationOccurrence(snoozed,"acknowledged");
  assert.equal(heard.status,"acknowledged");assert.equal(snoozeNotificationOccurrence(heard,4000,3000),heard);
  assert.equal(second.status,"pending");
});
