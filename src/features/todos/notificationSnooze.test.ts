import { test } from "node:test";
import assert from "node:assert/strict";
import { makeNotificationOccurrence, normalizeNotificationSchedule, resolveNotificationOccurrence } from "./notificationSchedule.ts";
import { postponeNotification } from "./notificationSnooze.ts";
const at=(h:number,m=0)=>new Date(2027,0,2,h,m).getTime();
function schedule(endAt?:number){const s=normalizeNotificationSchedule({version:1,startAt:at(0),endAt,cadence:{kind:"daily-fixed",times:[480,780,1080]},minGapMinutes:300});assert.ok(s);return s;}
const records=()=>[8,13,18].map(h=>makeNotificationOccurrence("task","v1",at(h)));
test("postpone without replacing IDs or original scheduled times",()=>{
 const original=records();const result=postponeNotification(schedule(),original,original[0].id,at(9),at(8),null);assert.ok(result.ok);
 assert.deepEqual(result.occurrences.map(o=>o.alertAt),[at(9),at(14),at(19)]);
 assert.deepEqual(result.occurrences.map(o=>o.id),original.map(o=>o.id));assert.deepEqual(result.occurrences.map(o=>o.scheduledAt),original.map(o=>o.scheduledAt));
 assert.equal(original[0].alertAt,at(8));assert.deepEqual(JSON.parse(JSON.stringify(result.occurrences)),result.occurrences);
});
test("actual last delivery constrains snoozed alarm and later slots",()=>{
 const original=records();const result=postponeNotification(schedule(),original,original[0].id,at(9),at(8),at(8));assert.ok(result.ok);
 assert.deepEqual(result.occurrences.map(o=>o.alertAt),[at(13),at(18),at(23)]);
});
test("resolved and unrelated notifications stay unchanged",()=>{
 const original=records();original[0]=resolveNotificationOccurrence(original[0],"acknowledged");const other=makeNotificationOccurrence("other","v1",at(13));original.push(other);
 const result=postponeNotification(schedule(),original,original[1].id,at(14),at(13),at(8));assert.ok(result.ok);assert.equal(result.occurrences[0],original[0]);assert.equal(result.occurrences[3],other);
 assert.deepEqual(postponeNotification(schedule(),original,original[0].id,at(14),at(13),null),{ok:false,reason:"not-pending"});
});
test("invalid or impossible snooze is atomic",()=>{
 const original=records();assert.deepEqual(postponeNotification(schedule(),original,original[0].id,at(8),at(8),null),{ok:false,reason:"invalid-target"});
 assert.deepEqual(postponeNotification(schedule(at(18)),original,original[0].id,at(9),at(8),null),{ok:false,reason:"outside-schedule"});assert.equal(original[0].alertAt,at(8));
});
