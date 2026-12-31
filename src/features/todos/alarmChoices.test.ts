import {test} from "node:test";
import assert from "node:assert/strict";
import {normalizeSound,normalizeAlarmPrefs,chooseReminderSound,DEFAULT_ALARM_PREFS} from "./alarmChoices.ts";
import {normalizeReminder} from "./reminder.ts";
import {prepareTaskEdit} from "./taskEditor.ts";
import {makeReminder} from "./model.ts";
import {advanced} from "./advanced.ts";
test("invalid sound preferences fall back to existing settings",()=>{assert.equal(normalizeSound("bad"),"default");assert.deepEqual(normalizeAlarmPrefs({volume:3,multiple:"bad"}),DEFAULT_ALARM_PREFS);});
test("individual override and silent take precedence over default",()=>{assert.equal(chooseReminderSound(["bell"],DEFAULT_ALARM_PREFS,"chime"),"bell");assert.equal(chooseReminderSound(["silent"],DEFAULT_ALARM_PREFS,"chime"),"silent");assert.equal(chooseReminderSound([undefined],DEFAULT_ALARM_PREFS,"chime"),"chime");});
test("simultaneous alarms choose distinct group sound",()=>{assert.equal(chooseReminderSound(["bell","soft"],DEFAULT_ALARM_PREFS,"chime"),"digital");assert.equal(chooseReminderSound(["bell","soft"],DEFAULT_ALARM_PREFS,"digital"),"chime");});
test("task audio preference survives edit and normalization",()=>{const t=makeReminder("a","personal","Task",100000,0,{alarmSound:"kenney-bong"})!;assert.equal(t.reminder?.alarmSound,"kenney-bong");const result=prepareTaskEdit(t,{text:"Task",details:advanced(t.advanced),due:t.due,unit:"none",interval:1,progress:"pending",alarmSound:"default"},0)!;assert.equal(result.reminder?.alarmSound,undefined);assert.equal(normalizeReminder({alarmSound:"bad"})?.alarmSound,undefined);});

test("group sound differs from active individual overrides",()=>{assert.equal(chooseReminderSound(["digital","soft"],DEFAULT_ALARM_PREFS,"chime"),"bell");assert.equal(chooseReminderSound(["silent","silent"],DEFAULT_ALARM_PREFS,"chime"),"silent");});
