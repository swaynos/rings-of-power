import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, openSync, closeSync, ftruncateSync, statSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Engine } from "../src/engine.js";
import { Store, StoreResourceError, preflightExistingStore, storeLimits, storeOpenDiagnostic } from "../src/store.js";

const objective = { source: "human-source", text: "Bounded fixture", interpretation: "Inspect fixture", constraints: "No external work", acceptance: "Verified" };
function memory() {
  const store = new Store(":memory:"); const engine = new Engine(store);
  const w = engine.start("root", "/fixture", objective, "start");
  return { store, engine, id: w.id };
}
test("conditional maintenance does not append 10,000 unchanged observations; ordinary receipts remain durable", () => {
  const f = memory();
  try {
    const before = f.store.get(f.id)!;
    for (let n = 0; n < 10000; n++) assert.equal(f.store.changeWhen(f.id, `no-change:${n}`, () => undefined), undefined);
    assert.deepEqual(f.store.get(f.id), before);
    assert.equal(f.store.events(f.id).length, 1);
    f.store.change(f.id, "ordinary-receipt", w => w!);
    assert.equal(f.store.events(f.id).length, 2, "receipt-only operations must not be globally dropped");
    f.store.change(f.id, "ordinary-receipt", () => { throw new Error("duplicate operation replayed"); });
    assert.equal(f.store.events(f.id).length, 2);
    assert.deepEqual(f.store.replay(f.id), f.store.get(f.id));
  } finally { f.store.close(); }
});
test("ordinary transitions reject an invalid undefined result and preserve transaction and receipt semantics", () => {
  const f = memory();
  try {
    const before = f.store.get(f.id)!;
    assert.throws(() => f.store.change(f.id, "invalid-callback", (() => undefined) as any), /requires a workflow result/);
    assert.deepEqual(f.store.get(f.id), before);
    assert.equal(f.store.hasOperation(f.id, "invalid-callback"), false);
    f.store.change(f.id, "valid-receipt", w => w!);
    const once = f.store.get(f.id)!;
    f.store.change(f.id, "valid-receipt", (() => undefined) as any);
    assert.deepEqual(f.store.get(f.id), once, "deduplication returns the original outcome without calling an invalid duplicate");
  } finally { f.store.close(); }
});
test("post-commit effect ownership comes only from the transaction that applied the receipt", () => {
  const f = memory();
  try {
    let callbacks = 0;
    const apply = (w: ReturnType<Store["get"]>) => { callbacks++; return w!; };
    assert.equal(f.store.hasOperation(f.id, "terminal-receipt"), false, "old scope has a stale pre-read");
    const newer = f.store.changeApplied(f.id, "terminal-receipt", apply);
    const older = f.store.changeApplied(f.id, "terminal-receipt", apply);
    assert.equal(newer.applied, true);
    assert.equal(older.applied, false, "the old scope cannot rearm using its stale pre-read");
    assert.equal(callbacks, 1);
    assert.deepEqual(older.state, newer.state);
    assert.deepEqual(f.store.replay(f.id), f.store.get(f.id));
  } finally { f.store.close(); }
});
test("oversized sparse cold store is refused before any private copy or whole-file allocation", () => {
  const root = mkdtempSync(join(tmpdir(), "rings-resource-")); const path = join(root, "large.sqlite");
  const fd = openSync(path, "wx", 0o600);
  try { ftruncateSync(fd, storeLimits.copyBytes + 4096); } finally { closeSync(fd); }
  const before = statSync(path); let opens = 0;
  const failure = Object.assign(new Error("unable to open database file"), { code: "ERR_SQLITE_ERROR", errcode: 14 });
  assert.throws(() => preflightExistingStore(path, () => { opens++; throw failure; }), StoreResourceError);
  assert.equal(opens, 1);
  const after = statSync(path); assert.equal(after.size, before.size); assert.equal(after.mtimeMs, before.mtimeMs);
});
test("cold fallback honors a small byte budget and a read deadline while preserving the source", () => {
  const root = mkdtempSync(join(tmpdir(), "rings-resource-")); const path = join(root, "state.sqlite");
  const initial = new Store(path); initial.close(); const before = readFileSync(path);
  const failure = Object.assign(new Error("unable to open database file"), { code: "ERR_SQLITE_ERROR", errcode: 14 });
  assert.throws(() => preflightExistingStore(path, () => { throw failure; }, { maxBytes: 100 }), /resource limit/);
  let clock = 0;
  assert.throws(() => preflightExistingStore(path, () => { throw failure; }, { chunkBytes: 1, maxMillis: 2, now: () => ++clock }), /deadline exceeded/);
  assert.deepEqual(readFileSync(path), before);
});
test("history iteration has byte limits; a partial history cannot establish a resume proof", () => {
  const f = memory();
  try {
    f.engine.stop(f.id, "stop");
    f.store.change(f.id, "fixture-native-root-idle", w => { w!.cancellations.root = "confirmed"; return w!; });
    const before = f.store.get(f.id)!;
    assert.throws(() => [...f.store.iterateEvents(f.id, { maxBytes: 1 })], /history read budget/);
    assert.deepEqual(f.store.get(f.id), before);
    const original = f.store.iterateEvents.bind(f.store);
    f.store.iterateEvents = function* (id, limits) { yield* original(id, { ...limits, through: 1 }); };
    assert.throws(() => f.engine.resume(f.id, "human-resume"), /history is incomplete/);
    assert.deepEqual(f.store.get(f.id), before);
  } finally { f.store.close(); }
});
test("resume no longer materializes the complete events array and still requires positive unstarted proof", () => {
  const f = memory();
  try {
    f.engine.stop(f.id, "stop");
    f.store.change(f.id, "fixture-native-root-idle", w => { w!.cancellations.root = "confirmed"; return w!; });
    f.store.events = () => { throw new Error("unbounded history array used"); };
    const resumed = f.engine.resume(f.id, "human-resume");
    assert.equal(resumed.state, "active");
    assert.equal(Object.values(resumed.dispatches).filter(d => d.state === "pending").length, 1);
  } finally { f.store.close(); }
});
test("oversized saved projections fail closed before JSON materialization", () => {
  const f = memory();
  try {
    f.store.db.prepare("UPDATE workflows SET body=? WHERE id=?").run(" ".repeat(storeLimits.recordBytes + 1), f.id);
    assert.throws(() => f.store.get(f.id), StoreResourceError);
  } finally { f.store.close(); }
});
test("store-open diagnostic names the resolved path, byte sizes and native cause without opening bodies", () => {
  const path = join(tmpdir(), "rings-diagnostic-missing-parent", "state.sqlite");
  const message = storeOpenDiagnostic(path, Object.assign(new Error("unable to open database file"), { code: "ERR_SQLITE_ERROR", errcode: 14, errno: 2, secret: "must-not-appear" }));
  assert.ok(message.includes(`statePath=${path}`));
  assert.match(message, /main=ENOENT/);
  assert.match(message, /"errcode":"14"/);
  assert.match(message, /"errno":"2"/);
  assert.doesNotMatch(message, /secret|must-not-appear/);
});
