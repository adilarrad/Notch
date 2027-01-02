import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeNotificationSchedule, makeNotificationOccurrence, snoozeNotificationOccurrence } from "./notificationSchedule.ts";
import { nextScheduledNotification, recoverNotificationPage, planMissedNotificationRecovery } from "./notificationRecovery.ts";
const local=(d:number,h=0,m=0)=>new Date(2027,0,d,h,m).getTime();
const s=normalizeNotificationSchedule({version:1,startAt:local(1),cadence:{kind:"daily-fixed",times:[480,780,1080]},minGapMinutes:300,recoverMissed:true});
assert.ok(s);
test("offline generation pages without duplicating or overwriting snoozed records",()=>{
 const first=makeNotificationOccurrence("task","v1",local(1,8));
 const snoozed=snoozeNotificationOccurrence(first,local(2,20),local(1,8));
 const page=recoverNotificationPage(s,"task","v1",null,local(1)-1,local(2,18),[snoozed],2);
 assert.equal(page.more,true); assert.equal(page.cursor,local(1,13));
 const second=recoverNotificationPage(s,"task","v1",null,page.cursor,local(2,18),page.occurrences,10);
 assert.equal(second.more,false); assert.equal(second.occurrences.length,6); assert.deepEqual(second.occurrences[0],snoozed);
 assert.equal(recoverNotificationPage(s,"task","v1",null,second.cursor,local(2,18),second.occurrences).occurrences.length,6);
});
test("missed notifications grouped, future snooze preserved, completed task silent",()=>{
 const now=local(2,9), records=recoverNotificationPage(s,"task","v1",null,local(1)-1,now,[]).occurrences;
 const snoozed=snoozeNotificationOccurrence(records[0],local(2,10),now);
 const all=[snoozed,...records.slice(1),makeNotificationOccurrence("other","v1",local(1,8))];
 const result=planMissedNotificationRecovery(s,"task",false,all,now,local(1),null);
 assert.equal(result.ringIds.length,3); assert.equal(result.nextAt,local(2,10));
 assert.deepEqual(planMissedNotificationRecovery(s,"task",true,all,now,local(1),null).ringIds,[]);
});
test("actual delivery gap and restoration of a previously ringing batch",()=>{
 const now=local(2,9), o=makeNotificationOccurrence("task","v1",local(1,8));
 assert.equal(planMissedNotificationRecovery(s,"task",false,[o],now,local(1),local(2,8)).nextAt,local(2,13));
 assert.deepEqual(planMissedNotificationRecovery(s,"task",false,[o],now,local(1),local(2,8),[o.id]).ringIds,[o.id]);
});
test("opt out of offline recovery without suppressing the current due instant",()=>{
 const old=makeNotificationOccurrence("task","v1",local(1,8)), current=makeNotificationOccurrence("task","v1",local(2,8));
 const result=planMissedNotificationRecovery({...s,recoverMissed:false},"task",false,[old,current],local(2,8),local(1),null);
 assert.deepEqual(result.skippedIds,[old.id]); assert.deepEqual(result.ringIds,[current.id]);
});
test("recover a missed single alarm after end date",()=>{
 const single=normalizeNotificationSchedule({version:1,startAt:local(1),endAt:local(1,8),cadence:{kind:"single",at:local(1,8)}});assert.ok(single);
 const records=recoverNotificationPage(single,"task","v1",null,local(1)-1,local(2),[]).occurrences;
 assert.equal(records.length,1); assert.equal(planMissedNotificationRecovery(single,"task",false,records,local(2),local(1),null).ringIds.length,1);
});
test("interval and deadline generators keep the original schedule",()=>{
 const interval=normalizeNotificationSchedule({version:1,startAt:local(1,8),cadence:{kind:"interval",minutes:120}});assert.ok(interval);
 assert.equal(nextScheduledNotification(interval,local(1,9),"seed",null),local(1,10));
 const deadline=normalizeNotificationSchedule({version:1,startAt:local(1),cadence:{kind:"before-deadline",leadMinutes:1440,intervalMinutes:300}});assert.ok(deadline);
 assert.equal(nextScheduledNotification(deadline,local(1),"seed",local(2,14)),local(1,14));
 assert.equal(nextScheduledNotification(deadline,local(2,12),"seed",local(2,14)),local(2,14));
 assert.equal(nextScheduledNotification(deadline,local(2,14),"seed",local(2,14)),null);
});
