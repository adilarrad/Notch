import { test } from "node:test";
import assert from "node:assert/strict";
import { makeNotificationOccurrence, normalizeNotificationSchedule } from "./notificationSchedule.ts";
import { acknowledgeWithFollowup, completeNotificationTask } from "./notificationFollowup.ts";
const at=new Date(2027,0,2,14,55).getTime(), minute=60000;
const schedule=(extra:Record<string,unknown>={})=>{const s=normalizeNotificationSchedule({version:1,startAt:at,cadence:{kind:"single",at},repeatUntilDoneMinutes:10,...extra});assert.ok(s);return s;};
const first=makeNotificationOccurrence("task","v1",at);
test("single reminder repeats after acknowledgment until completion",()=>{
 const s=schedule();const one=acknowledgeWithFollowup(s,[first],first.id,at,at,false,"v1");
 assert.equal(one[0].status,"acknowledged");assert.equal(one[1].alertAt,at+10*minute);
 const two=acknowledgeWithFollowup(s,one,one[1].id,at+11*minute,at+10*minute,false,"v1");
 assert.equal(two[2].alertAt,at+21*minute);assert.equal(two[2].status,"pending");
 assert.equal(completeNotificationTask(two,"task").filter(o=>o.status==="pending").length,0);
});
test("acknowledgment is idempotent and does not affect another task",()=>{
 const s=schedule(),other=makeNotificationOccurrence("other","v1",at);
 const one=acknowledgeWithFollowup(s,[first,other],first.id,at,at,false,"v1");
 assert.deepEqual(acknowledgeWithFollowup(s,one,first.id,at,at,false,"v1"),one);assert.equal(one[1],other);
 assert.equal(completeNotificationTask(one,"task")[1],other);
});
test("existing next alert avoids duplicate followup",()=>{
 const next=makeNotificationOccurrence("task","v1",at+5*minute);
 assert.equal(acknowledgeWithFollowup(schedule(),[first,next],first.id,at,at,false,"v1").length,2);
});
test("end date, completed task and disabled option stop followups",()=>{
 for(const [s,done] of [[schedule({endAt:at+5*minute}),false],[schedule(),true],[schedule({repeatUntilDoneMinutes:undefined}),false]] as const){assert.equal(acknowledgeWithFollowup(s,[first],first.id,at,at,done,"v1").length,1);}
});
test("minimum elapsed gap and allowed window apply",()=>{
 const s=schedule({repeatUntilDoneMinutes:120,minGapMinutes:120,window:{from:480,to:900}});
 const result=acknowledgeWithFollowup(s,[first],first.id,at,at,false,"v1");
 assert.equal(result[1].alertAt,new Date(2027,0,3,8).getTime());
});
