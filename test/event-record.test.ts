import test from "node:test";
import assert from "node:assert/strict";
import { encodeEvent, decodeEvent } from "../src/event-record.js";
import { Store } from "../src/store.js";
import { Engine } from "../src/engine.js";

test("event deltas preserve nested changes, deletes, arrays and prototype-named own keys", () => {
  const before = JSON.stringify({ sequence: 1, unchanged: "x".repeat(2000), values: JSON.parse('{"__proto__":{"ok":1},"constructor":1,"deleted":2}'), list: [1] });
  const after = JSON.stringify({ sequence: 2, unchanged: "x".repeat(2000), values: JSON.parse('{"__proto__":{"ok":2},"constructor":3}'), list: [1, 2] });
  const delta = encodeEvent(before, after, 1);
  assert.ok(delta.includes("rings-delta-v1"));
  assert.deepEqual(JSON.parse(decodeEvent(before, delta, 2)), JSON.parse(after));
  assert.equal((Object.prototype as { ok?: number }).ok, undefined);
  assert.throws(() => decodeEvent(before, delta, 3), /delta base/);
  assert.throws(() => decodeEvent(before.replace('"ok":1', '"ok":4'), delta, 2), /delta base/);
});

test("canonical base hashes tolerate harmless property reordering but not lost history", () => {
  const before = JSON.stringify({ sequence: 1, a: "x".repeat(1000), b: 1 });
  const reordered = JSON.stringify({ b: 1, a: "x".repeat(1000), sequence: 1 });
  const after = JSON.stringify({ sequence: 2, a: "x".repeat(1000), b: 2 });
  assert.deepEqual(JSON.parse(decodeEvent(reordered, encodeEvent(before, after, 1), 2)), JSON.parse(after));
  assert.throws(() => decodeEvent(undefined, encodeEvent(before, after, 1), 2), /delta base/);
});

test("mixed full snapshots and deltas replay every historical state; injected commit failures leave no partial chain", () => {
  let fail = false;
  const store = new Store(":memory:", point => { if (fail && point === "before-commit") throw new Error("lost power"); });
  try {
    const engine = new Engine(store);
    const w = engine.start("root", "/fixture", { source: "human", text: "Mixed history", interpretation: "Test", constraints: "", acceptance: "Exact history" }, "start");
    const states = [w];
    for (let i = 0; i < 20; i++) states.push(engine.message(w.id, "root", `m-${i}`, "gm", "x".repeat(100)));
    // Existing full snapshot records remain readable without rewriting them.
    store.db.prepare("UPDATE events SET body=? WHERE workflow=? AND seq=?").run(JSON.stringify(states[10]), w.id, 11);
    assert.deepEqual(store.events(w.id).map(e => JSON.parse(e.body)), states);
    fail = true;
    assert.throws(() => engine.message(w.id, "root", "failed", "gm", "Never committed"), /lost power/);
    assert.equal(store.hasOperation(w.id, "failed"), false);
    assert.deepEqual(store.replay(w.id), states.at(-1));
    fail = false;
    engine.message(w.id, "root", "recovered", "gm", "Committed");
    assert.deepEqual(store.replay(w.id), store.get(w.id));
    store.db.prepare("DELETE FROM events WHERE workflow=? AND seq=2").run(w.id);
    assert.throws(() => store.replay(w.id), /sequence gap/);
  } finally { store.close(); }
});
