import { test } from "node:test";
import assert from "node:assert/strict";
import { upcomingGoogleEvents, calendarReminderDue, normalizeCalendarOrigin, hasCalendarReminder } from "./calendarReminder.ts";
import { normalizeReminder } from "./reminder.ts";
const now=Date.UTC(2026,11,30,12), start=now+3600000;
const origin={source:"google:a",calendarId:"c",eventId:"e",start};
const event={id:"e",calendar:"c",title:"Meeting",start,allDay:false};
const data={calendars:[{id:"c",source:"google:a",name:"Account A"}],events:[event],sources:[{id:"google:a",error:null,fetchedAt:now}]};
test("only healthy upcoming timed Google events",()=>{
  assert.equal(upcomingGoogleEvents(data,now).length,1);
  assert.equal(upcomingGoogleEvents({...data,events:[event,{...event,allDay:true},{...event,start:now}]},now).length,1);
  assert.equal(upcomingGoogleEvents({...data,sources:[{...data.sources[0],error:"offline"}]},now).length,0);
  assert.equal(upcomingGoogleEvents({...data,calendars:[{...data.calendars[0],source:"ics"}]},now).length,0);
});
test("valid future offset only",()=>{
  assert.equal(calendarReminderDue(start,15,now),start-900000);
  assert.equal(calendarReminderDue(start,0,now),start);
  assert.equal(calendarReminderDue(start,60,now),null);
  assert.equal(calendarReminderDue(start,-1,now),null);
  assert.equal(calendarReminderDue(start,1.5,now),null);
});
test("origin metadata survives normalization",()=>{
  assert.deepEqual(normalizeReminder({calendarOrigin:origin})?.calendarOrigin,origin);
  assert.equal(normalizeCalendarOrigin({...origin,source:"ics"}),undefined);
  assert.equal(normalizeCalendarOrigin({...origin,start:NaN}),undefined);
});
test("duplicate pending occurrence blocked, completed or other occurrence allowed",()=>{
  const task={done:false,reminder:{calendarOrigin:origin}};
  assert.equal(hasCalendarReminder([task],origin),true);
  assert.equal(hasCalendarReminder([{...task,done:true}],origin),false);
  assert.equal(hasCalendarReminder([task],{...origin,start:start+3600000}),false);
  assert.equal(hasCalendarReminder([task],{...origin,source:"google:b"}),false);
});
