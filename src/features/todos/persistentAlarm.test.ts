import { test } from "node:test";
import assert from "node:assert/strict";
import { createPersistentAlarm } from "./persistentAlarm.ts";
function harness() {
  let busy=false;
  let next: {callback:()=>void;delay:number}|undefined;
  const played: unknown[][]=[];
  const alarm=createPersistentAlarm({busy:()=>busy,play:choices=>{played.push([...choices]);busy=true;},schedule(callback,delay){const item={callback,delay};next=item;return()=>{if(next===item)next=undefined;};}});
  return {alarm,played,setBusy:(v:boolean)=>{busy=v;},delay:()=>next?.delay,step:()=>{const item=next;next=undefined;item?.callback();}};
}
test("repeat after phrase finishes and a three-second pause",()=>{const h=harness();h.alarm.update(["bell"]);assert.equal(h.played.length,1);h.step();assert.equal(h.played.length,1);h.setBusy(false);h.step();assert.equal(h.delay(),3000);h.step();assert.equal(h.played.length,2);});
test("acknowledge last alarm cancels future phrases",()=>{const h=harness();h.alarm.update(["bell"]);h.alarm.update([]);assert.equal(h.delay(),undefined);h.step();assert.equal(h.played.length,1);});
test("remaining alarm continues after another is acknowledged",()=>{const h=harness();h.alarm.update(["bell","digital"]);h.alarm.update(["digital"]);h.setBusy(false);h.step();h.step();assert.deepEqual(h.played,[["bell","digital"],["digital"]]);});
test("shared audio is never interrupted and repeated updates do not restart loop",()=>{const h=harness();h.setBusy(true);h.alarm.update(["bell"]);h.alarm.update(["bell"]);assert.equal(h.played.length,0);h.setBusy(false);h.step();assert.equal(h.played.length,1);h.alarm.dispose();assert.equal(h.delay(),undefined);});

test("last acknowledgment interrupts only the owned phrase once",()=>{
  let stopped=0;
  const alarm=createPersistentAlarm({busy:()=>false,play:()=>()=>{stopped++;},schedule:()=>()=>{}});
  alarm.update(["bell"]); alarm.update(["digital"]); assert.equal(stopped,0);
  alarm.update([]); assert.equal(stopped,1); alarm.dispose(); assert.equal(stopped,1);
});
