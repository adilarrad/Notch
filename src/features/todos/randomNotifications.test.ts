import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeNotificationSchedule, type NotificationSchedule } from "./notificationSchedule.ts";
import { randomDailyTimes,nextRandomDailyTime,nextRandomDailyOccurrence } from "./randomNotifications.ts";
const day=(n:number,h=0)=>new Date(2027,0,n,h).getTime();
function schedule():NotificationSchedule {
 const s=normalizeNotificationSchedule({version:1,startAt:day(1),cadence:{kind:"daily-random",count:3,minGap:120},window:{from:480,to:1320}});
 if(!s)throw new Error("invalid fixture");return s;
}
test("random times are stable and vary by date",()=>{
 const s=schedule(), a=randomDailyTimes(s,day(1),"a");
 assert.deepEqual(a,randomDailyTimes(s,day(1),"a"));
 const patterns=Array.from({length:10},(_,i)=>randomDailyTimes(s,day(i+1),"a").map(v=>new Date(v).getHours()*60+new Date(v).getMinutes()).join(","));
 assert.ok(new Set(patterns).size>1);
});
test("three daily reminders within window with two hour gaps",()=>{
 const s=schedule();let previous=-Infinity;
 for(let i=1;i<=31;i++) {const times=randomDailyTimes(s,day(i),"a");assert.equal(times.length,3);for(const v of times){const m=new Date(v).getHours()*60+new Date(v).getMinutes();assert.ok(m>=480&&m<=1320);assert.ok(v-previous>=120*60000);previous=v;}}
});
test("start and end clip the stable daily plan",()=>{
 const s=schedule(), times=randomDailyTimes(s,day(1),"a");const clipped={...s,startAt:times[1],endAt:times[2]};assert.deepEqual(randomDailyTimes(clipped,day(1),"a"),times.slice(1));assert.equal(nextRandomDailyTime(clipped,times[2],"a"),null);
});
test("cursor and occurrence identity survive restart",()=>{
 const s=schedule(), a=nextRandomDailyOccurrence(s,"task","schedule",day(1)-1);if(!a)throw new Error("missing occurrence");assert.deepEqual(a,nextRandomDailyOccurrence(s,"task","schedule",day(1)-1));const b=nextRandomDailyOccurrence(s,"task","schedule",a.scheduledAt);assert.ok(b&&b.scheduledAt>a.scheduledAt&&b.id!==a.id);
});
