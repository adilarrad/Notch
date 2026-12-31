import { test } from "node:test";
import assert from "node:assert/strict";
import { reorderItems } from "./manualOrder.ts";
const items = ["a","b","c","d"].map(id=>({id,due:10,done:false}));
const ids=(rows:typeof items)=>rows.map(x=>x.id);
test("reorder both directions while preserving object identity",()=>{
  const result=reorderItems(items,"a","c");
  assert.deepEqual(ids(result),["b","c","a","d"]);
  assert.equal(result[2],items[0]);
  assert.deepEqual(ids(reorderItems(result,"a","b")),ids(items));
});
test("filtered reorder leaves hidden slots untouched",()=>{
  assert.deepEqual(ids(reorderItems(items,"d","a",["a","d"])),["d","b","c","a"]);
});
test("missing, hidden, or identical IDs do nothing",()=>{
  assert.equal(reorderItems(items,"a","missing"),items);
  assert.equal(reorderItems(items,"b","a",["a","d"]),items);
  assert.equal(reorderItems(items,"a","a"),items);
});
test("input array is not mutated",()=>{
  reorderItems(items,"d","a"); assert.deepEqual(ids(items),["a","b","c","d"]);
});
