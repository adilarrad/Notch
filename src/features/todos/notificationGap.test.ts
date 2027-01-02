import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeNotificationSchedule, makeNotificationOccurrence, snoozeNotificationOccurrence } from "./notificationSchedule.ts";
import { earliestNotificationDelivery, planNotificationDeliveries, minimumNotificationGap } from "./notificationGap.ts";
const local = (d: number, h=0, m=0) => new Date(2027,0,d,h,m).getTime();
const base = {version:1,startAt:local(1),cadence:{kind:"daily-fixed",times:[480,780,1080]},minGapMinutes:300,window:{from:480,to:1320},recoverMissed:true};
function schedule(raw=base) { const s=normalizeNotificationSchedule(raw); assert.ok(s); return s; }
test("five-hour gap shifts later alerts after snooze without changing identity",()=>{
  const s=schedule();
  const first=makeNotificationOccurrence("task","v1",local(1,8));
  const second=makeNotificationOccurrence("task","v1",local(1,13));
  const third=makeNotificationOccurrence("task","v1",local(1,18));
  const snoozed=snoozeNotificationOccurrence(first,local(1,9),local(1,8));
  const result=planNotificationDeliveries(s,[third,snoozed,second],null);
  assert.deepEqual(result.map(o=>o.alertAt),[local(1,9),local(1,14),local(1,19)]);
  assert.deepEqual(result.map(o=>o.id),[first.id,second.id,third.id]);
  assert.equal(second.alertAt,local(1,13));
  assert.equal(result[0].scheduledAt,first.scheduledAt);
});
test("elapsed gap across midnight and allowed hours",()=>{
  const s=schedule();
  assert.equal(earliestNotificationDelivery(s,local(1,22),local(1,20)),local(2,8));
  assert.equal(earliestNotificationDelivery(s,local(2,8),local(2,7)),local(2,12));
});
test("random gap and actual delivery cursor",()=>{
  const s=normalizeNotificationSchedule({...base,cadence:{kind:"daily-random",count:3,minGap:360}});
  assert.ok(s); assert.equal(minimumNotificationGap(s),360*60000);
  assert.equal(earliestNotificationDelivery(s,local(1,13),local(1,9)),local(1,15));
});
test("end bound and resolved occurrences",()=>{
  const s=normalizeNotificationSchedule({...base,endAt:local(1,14)});assert.ok(s);
  const o=makeNotificationOccurrence("task","v1",local(1,13));
  assert.equal(earliestNotificationDelivery(s,o.alertAt,local(1,10)),null);
  assert.deepEqual(planNotificationDeliveries(s,[{...o,status:"acknowledged"}],null),[]);
});
test("repeat-until-done setting round trips and respects minimum gap",()=>{
  const s=normalizeNotificationSchedule({version:1,startAt:local(1),cadence:{kind:"single",at:local(1,8)},repeatUntilDoneMinutes:10});
  assert.ok(s); assert.equal(s.repeatUntilDoneMinutes,10);
  assert.deepEqual(normalizeNotificationSchedule(JSON.parse(JSON.stringify(s))),s);
  assert.equal(normalizeNotificationSchedule({...base,repeatUntilDoneMinutes:10}),undefined);
  assert.equal(normalizeNotificationSchedule({...base,repeatUntilDoneMinutes:300})?.repeatUntilDoneMinutes,300);
  assert.equal(schedule().repeatUntilDoneMinutes,undefined);
});
