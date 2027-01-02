import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeNotificationSchedule, snoozeNotificationOccurrence } from "./notificationSchedule.ts";
import { fixedDailyTimes, nextFixedDailyTime, nextFixedDailyOccurrence } from "./dailyNotifications.ts";
const local = (day: number, hour=0, minute=0) => new Date(2027,0,day,hour,minute).getTime();
const schedule = (startAt=local(1), endAt?:number) => {
  const value=normalizeNotificationSchedule({version:1,startAt,endAt,cadence:{kind:"daily-fixed",times:[480,780,1080]},minGapMinutes:300,recoverMissed:true});
  assert.ok(value); return value;
};
test("three local daily times and next-day rollover",()=>{
  const s=schedule();
  assert.deepEqual(fixedDailyTimes(s,local(1)),[local(1,8),local(1,13),local(1,18)]);
  assert.equal(nextFixedDailyTime(s,local(1,8)),local(1,13));
  assert.equal(nextFixedDailyTime(s,local(1,18)),local(2,8));
});
test("start and end are inclusive and no time is generated outside them",()=>{
  const s=schedule(local(1,13),local(2,13));
  assert.equal(nextFixedDailyTime(s,local(1,8)),local(1,13));
  assert.deepEqual(fixedDailyTimes(s,local(2)),[local(2,8),local(2,13)]);
  assert.equal(nextFixedDailyTime(s,local(2,13)),null);
});
test("independent occurrence IDs and unchanged scheduled time after snooze",()=>{
  const s=schedule();
  const first=nextFixedDailyOccurrence(s,"task","schedule",local(1));
  assert.ok(first);
  const second=nextFixedDailyOccurrence(s,"task","schedule",first.scheduledAt);
  assert.ok(second);
  assert.notEqual(first.id,second.id);
  assert.equal(nextFixedDailyOccurrence(s,"task","schedule",local(1))?.id,first.id);
  assert.equal(snoozeNotificationOccurrence(first,local(1,9),local(1,8)).scheduledAt,local(1,8));
  assert.equal(second.alertAt,local(1,13));
});
test("other schedule modes are not interpreted as daily fixed",()=>{
  const s=normalizeNotificationSchedule({version:1,startAt:local(1),cadence:{kind:"interval",minutes:60}});
  assert.ok(s); assert.equal(nextFixedDailyTime(s,local(1)),null);
});
