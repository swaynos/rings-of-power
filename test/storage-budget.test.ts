import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, statSync, openSync, closeSync, ftruncateSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { Store, StorageBudget, StorageBlockedError } from "../src/store.js";
import { Engine } from "../src/engine.js";

const objective = { source: "original", text: "Budget fixture", interpretation: "Inspect", constraints: "No external work", acceptance: "Bounded" };
function fixture(limits: { storeBytes?: number; totalBytes?: number } = {}) {
  const root = mkdtempSync(join(tmpdir(), "rings-budget-")); const path = join(root, "council.sqlite");
  let available = 100 * 1024 ** 2;
  const policy = { root, storeBytes: 1024 ** 2, totalBytes: 4 * 1024 ** 2, freeBytes: 1024 ** 2, overheadBytes: 65536, available: () => available, ...limits };
  const budget = new StorageBudget(path, policy);
  const store = new Store(path, undefined, { budget }); const engine = new Engine(store);
  const w = engine.start("root", root, objective, "start");
  return { root, path, policy, budget, store, engine, id: w.id, free: (value: number) => { available = value; }, close: () => { store.close(); rmSync(root, { recursive: true, force: true }); } };
}
test("low-space rejection changes no workflow or receipt and needs explicit healthy clear", () => {
  const f = fixture();
  try {
    const before = f.store.get(f.id);
    f.free(1024);
    assert.throws(() => f.store.change(f.id, "denied", w => w!), /minimum free disk reserve/);
    assert.deepEqual(f.store.get(f.id), before);
    assert.equal(f.store.hasOperation(f.id, "denied"), false);
    assert.ok(f.store.resources()!.blocked);
    assert.throws(() => f.store.clearResources(), StorageBlockedError);
    f.free(100 * 1024 ** 2);
    assert.throws(() => f.store.change(f.id, "still-denied", w => w!), StorageBlockedError);
    assert.equal(f.store.get(f.id)!.state, "active", "resource blocking does not fabricate durable Stop");
    assert.throws(() => f.store.clearResources(), /Stop active workflows/);
    f.store.recoverResourceStop(() => f.engine.stop(f.id, "explicit-resource-stop"));
    f.store.clearResources();
    assert.equal(f.store.resources()!.blocked, false);
    assert.equal(f.store.get(f.id)!.state, "stopped");
    f.store.change(f.id, "explicit-new-operation", w => w!);
    assert.equal(f.store.hasOperation(f.id, "denied"), false);
  } finally { f.close(); }
});
test("a second scope sees the durable resource fence and explicit clearing", () => {
  const f = fixture(); let other: Store | undefined;
  try {
    f.engine.stop(f.id, "stop-before-block");
    other = new Store(f.path, undefined, { budget: new StorageBudget(f.path, f.policy) });
    f.free(0);
    assert.throws(() => f.store.change(f.id, "blocked", w => w!), StorageBlockedError);
    assert.throws(() => other!.assertResources(), StorageBlockedError);
    f.free(100 * 1024 ** 2); other.clearResources();
    f.store.assertResources();
    assert.deepEqual(other.get(f.id), f.store.get(f.id));
  } finally { other?.close(); f.close(); }
});
test("WAL and aggregate growth are counted without materializing files", () => {
  const f = fixture();
  try {
    const elsewhere = join(f.root, "other"); mkdirSync(elsewhere);
    const extra = join(elsewhere, "council.sqlite-wal");
    const fd = openSync(extra, "wx", 0o600);
    try { ftruncateSync(fd, f.policy.totalBytes); } finally { closeSync(fd); }
    assert.ok(f.store.resources()!.totalBytes >= f.policy.totalBytes);
    assert.throws(() => f.store.change(f.id, "aggregate-denied", w => w!), /aggregate coordination allowance/);
    assert.equal(f.store.hasOperation(f.id, "aggregate-denied"), false);
    assert.equal(statSync(extra).size, f.policy.totalBytes);
  } finally { f.close(); }
});
test("real transactions stop below the small store ceiling and preserve the last commit", () => {
  const f = fixture({ storeBytes: 1024 * 1024 });
  try {
    let commits = 0; let last = f.store.get(f.id)!;
    for (let n = 0; n < 30; n++) {
      try { last = f.store.change(f.id, `grow:${n}`, w => { w!.humanInputs[`source-${n}`] = { text: "x".repeat(12000), state: "conversation" }; return w!; }); commits++; }
      catch (error) { assert.ok(error instanceof StorageBlockedError || /full/i.test(String(error))); break; }
      assert.ok(f.store.resources()!.storeBytes <= f.policy.storeBytes);
    }
    assert.ok(commits > 0 && commits < 30);
    assert.deepEqual(f.store.get(f.id), last);
    assert.ok(f.store.resources()!.storeBytes <= f.policy.storeBytes);
    assert.ok(f.store.resources()!.blocked);
    assert.equal(f.store.events(f.id).length, commits + 1);
    assert.equal((f.store.db.prepare("PRAGMA cache_spill").get() as { cache_spill: number }).cache_spill, 0);
  } finally { f.close(); }
});
test("same-root reservations exclude another Store and a second native process", () => {
  const f = fixture(); const secondPath = join(f.root, "second.sqlite");
  const second = new Store(secondPath, undefined, { budget: new StorageBudget(secondPath, f.policy) });
  try {
    f.budget.exclusive(() => {
      assert.throws(() => second.acquire("fixture", "other-scope", Date.now(), 1000), /write reservation is held/);
      const module = pathToFileURL(join(process.cwd(), "dist/src/store.js")).href;
      const result = spawnSync(process.execPath, ["--input-type=module", "-e", `import {Store} from ${JSON.stringify(module)};try{const s=new Store(${JSON.stringify(secondPath)});try{s.acquire("fixture","child",Date.now(),1000)}finally{s.close()}process.exit(2)}catch(e){if(!String(e).includes("write reservation is held"))throw e;console.log("BLOCKED_WITHOUT_STEALING")}`], { encoding: "utf8", timeout: 10000 });
      assert.equal(result.status, 0, result.stderr); assert.match(result.stdout, /BLOCKED_WITHOUT_STEALING/);
    });
    assert.equal(existsSync(f.budget.lock), false);
    assert.equal(second.acquire("fixture", "after-release", Date.now(), 1000), true);
  } finally { second.close(); f.close(); }
});
test("an orphan reservation is preserved; status and reads remain available", () => {
  const f = fixture();
  try {
    f.engine.stop(f.id, "stop-before-orphan");
    writeFileSync(f.budget.lock, '{"pid":999999999,"token":"unverified-owner"}', { mode: 0o600 });
    const before = readFileSync(f.budget.lock, "utf8");
    assert.throws(() => f.store.assertResources(), /reservation is held/);
    assert.throws(() => f.store.clearResources(), /reservation is held/);
    assert.equal(f.store.get(f.id)!.root, "root");
    assert.equal(readFileSync(f.budget.lock, "utf8"), before);
  } finally { f.close(); }
});
test("clearing a resource fence neither resumes Stop nor settles uncertain admission", () => {
  const f = fixture();
  try {
    f.engine.stop(f.id, "stop");
    const before = f.store.get(f.id)!;
    f.free(0); assert.throws(() => f.store.assertResources(), StorageBlockedError);
    f.free(100 * 1024 ** 2); f.store.clearResources();
    assert.deepEqual(f.store.get(f.id), before);
    assert.equal(f.store.get(f.id)!.state, "stopped");
  } finally { f.close(); }
});
test("SQLite FULL rolls back the complete receipt and leaves a durable recovery fence", () => {
  const f = fixture({ storeBytes: 1024 * 1024 });
  try {
    const before = f.store.get(f.id)!;
    assert.throws(() => f.store.change(f.id, "too-large-for-page-reservation", w => {
      w!.humanInputs.large = { text: "x".repeat(300000), state: "conversation" }; return w!;
    }), /full/i);
    assert.deepEqual(f.store.get(f.id), before);
    assert.equal(f.store.hasOperation(f.id, "too-large-for-page-reservation"), false);
    assert.equal(f.store.events(f.id).length, 1);
    assert.ok(f.store.resources()!.blocked);
    assert.equal(existsSync(f.budget.lock), false);
    assert.equal(existsSync(f.budget.fence), true);
  } finally { f.close(); }
});
test("WAL checkpoint space stays reserved across locations and cannot become double-spent", () => {
  const f = fixture();
  try {
    f.store.change(f.id, "payload", w => { w!.humanInputs.payload = { text: "x".repeat(12000), state: "conversation" }; return w!; });
    const status = f.store.resources()!;
    assert.ok(status.walBytes > 0);
    assert.ok(status.checkpointReserveBytes >= status.walBytes);
    assert.equal(status.storeBytes, status.physicalStoreBytes + status.walBytes);
    const other = new StorageBudget(join(f.root, "other.sqlite"), f.policy);
    assert.equal(other.status().checkpointReserveBytes, status.checkpointReserveBytes);
    assert.equal(other.status().totalBytes, status.totalBytes);
  } finally { f.close(); }
});
test("custom store names and reopening a blocked store retain readable records", () => {
  const f = fixture();
  const customPath = join(f.root, "custom-state");
  let custom: Store | undefined; let reopened: Store | undefined;
  try {
    custom = new Store(customPath, undefined, { budget: new StorageBudget(customPath, f.policy) });
    const own = custom.resources()!;
    assert.ok(f.store.resources()!.totalBytes >= own.mainBytes + own.walBytes);
    f.free(0); assert.throws(() => f.store.assertResources(), StorageBlockedError);
    reopened = new Store(f.path, undefined, { budget: new StorageBudget(f.path, f.policy) });
    assert.equal(reopened.get(f.id)!.root, "root");
    assert.throws(() => reopened!.assertResources(), StorageBlockedError);
    assert.equal(reopened.hasOperation(f.id, "nonexistent"), false);
  } finally { reopened?.close(); custom?.close(); f.close(); }
});
test("an interrupted empty fence is blocked, not interpreted as healthy", () => {
  const f = fixture();
  try {
    writeFileSync(f.budget.fence, "", { mode: 0o600 });
    assert.ok(f.store.resources()!.blocked);
    assert.throws(() => f.store.assertResources(), /incomplete resource-fence/);
    assert.equal(f.store.get(f.id)!.root, "root");
  } finally { f.close(); }
});
