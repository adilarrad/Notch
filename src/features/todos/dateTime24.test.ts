import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDateTime24, minuteDateTime, parseDateTime24 } from "./dateTime24.ts";
test("24-hour display includes 23:30 without seconds or day period",()=>{const at=new Date(2026,11,31,23,30,45).getTime();assert.match(formatDateTime24(at),/23:30/);assert.doesNotMatch(formatDateTime24(at),/23:30:45|AM|PM/i);});
test("midnight is 00:00",()=>assert.match(formatDateTime24(new Date(2026,11,31,0,0).getTime()),/00:00/));
test("strict minute input rejects invalid dates and seconds",()=>{for(const v of ["2026-02-30T12:00","2026-12-31T24:00","2026-12-31T12:60","2026-12-31T12:00:45"])assert.ok(Number.isNaN(parseDateTime24(v)));});
test("unchanged minute preserves exact prior timestamp",()=>{const at=new Date(2026,11,31,23,30,45,123).getTime();assert.equal(parseDateTime24(minuteDateTime(at),at),at);});
test("changing minute resets seconds",()=>{const at=new Date(2026,11,31,23,30,45).getTime();assert.equal(parseDateTime24("2026-12-31T23:31",at),new Date(2026,11,31,23,31).getTime());});
