import {test} from "node:test";
import assert from "node:assert/strict";
import {validSnoozeMinutes} from "./snoozeDuration.ts";
test("valid snooze durations include both bounds",()=>{for(const n of [1,5,10,15,30,60,120,1440])assert.equal(validSnoozeMinutes(String(n)),n);});
test("invalid snooze durations are rejected",()=>{for(const n of [""," ","0","-1","1.5","1441","NaN","Infinity"])assert.equal(validSnoozeMinutes(n),null);});
import {applySubtaskAction} from "./subtaskActions.ts";
import type {Subtask} from "./advanced.ts";
test("custom subtask snooze preserves default and recurrence",()=>{const now=1700000000000;const sub:Subtask={id:"s",text:"Test",done:false,schedule:{due:now,alertAt:now,snoozeMinutes:10,recurrence:{unit:"minutely",interval:5,anchor:now}}};const updated=applySubtaskAction(sub,"snooze",now,30);assert.equal(updated.schedule?.alertAt,now+30*60000);assert.equal(updated.schedule?.snoozeMinutes,10);assert.deepEqual(updated.schedule?.recurrence,sub.schedule?.recurrence);});
