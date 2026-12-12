import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store, StorageBudget } from "../src/store.js";
import { Engine } from "../src/engine.js";

const objective = { source: "human", text: "Storage growth fixture", interpretation: "Measure", constraints: "No native work", acceptance: "Bounded growth and exact replay" };

test("100/200/400 fixed-size messages grow retained events by at most 2.5x per doubling", () => {
  const root = mkdtempSync(join(tmpdir(), "rings-growth-"));
  try {
    const measurements = [100, 200, 400].map(count => {
      const path = join(root, `${count}.sqlite`);
      let store = new Store(path);
      try {
        const engine = new Engine(store, () => 1);
        const w = engine.start("root", "/fixture", objective, "start");
        for (let n = 0; n < count; n++) engine.message(w.id, "root", `message-${n}`, "gm", "x".repeat(100));
        const expected = store.get(w.id)!;
        const beforeClose = store.resources()!;
        const before = store.db.prepare("SELECT count(*) AS records, sum(octet_length(body)) AS bytes FROM events").get() as { records: number; bytes: number };
        // A lost caller receipt must not append an event or send a second message.
        engine.message(w.id, "root", "message-0", "gm", "x".repeat(100));
        assert.deepEqual(store.get(w.id), expected);
        assert.equal(Object.keys(expected.messages).length, count);
        assert.equal(before.records, count + 1);
        store.close(); store = new Store(path);
        assert.deepEqual(store.replay(w.id), expected, "reopen must preserve every state and receipt");
        for (let n = 0; n < count; n++) assert.ok(store.hasOperation(w.id, `message-${n}`));
        const after = store.db.prepare("SELECT count(*) AS records, sum(octet_length(body)) AS bytes FROM events").get();
        assert.deepEqual(after, before);
        const resources = store.resources()!;
        return { count, textBytes: count * 100, eventBytes: before.bytes, mainBytes: resources.mainBytes,
          walBytes: resources.walBytes, checkpointReserveBytes: resources.checkpointReserveBytes,
          beforeClose: { mainBytes: beforeClose.mainBytes, walBytes: beforeClose.walBytes, physicalBytes: beforeClose.physicalStoreBytes,
            checkpointReserveBytes: beforeClose.checkpointReserveBytes }, projectionBytes: Buffer.byteLength(JSON.stringify(expected)) };
      } finally { store.close(); }
    });
    console.log(JSON.stringify({ contract: "message-storage-growth", measurements }));
    for (let n = 1; n < measurements.length; n++) {
      const ratio = measurements[n]!.eventBytes / measurements[n - 1]!.eventBytes;
      assert.ok(ratio <= 2.5, `doubling messages multiplied retained event bytes by ${ratio}; ${JSON.stringify(measurements)}`);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("the first resource trigger is retained while current health changes independently", () => {
  const root = mkdtempSync(join(tmpdir(), "rings-trigger-"));
  try {
    let available = 0;
    const budget = new StorageBudget(join(root, "fixture.sqlite"), { root, available: () => available });
    assert.throws(() => budget.assertAvailable(), /minimum free disk reserve/);
    const original = readFileSync(budget.fence, "utf8");
    assert.ok(Buffer.byteLength(original) <= 4096);
    const incident = JSON.parse(original);
    assert.ok(Number.isFinite(Date.parse(incident.triggeredAt)));
    assert.equal(incident.measurements.freeBytes, 0);
    available = 100 * 1024 ** 3;
    assert.throws(() => budget.assertAvailable());
    assert.equal(readFileSync(budget.fence, "utf8"), original);
    const status = budget.status() as ReturnType<StorageBudget["status"]> & { current: { blocked: boolean }; incident: unknown };
    assert.equal(status.blocked, true);
    assert.equal(status.current.blocked, false);
    assert.deepEqual(status.incident, incident);
    const reopened = new StorageBudget(join(root, "fixture.sqlite"), { root, available: () => available });
    assert.deepEqual((reopened.status() as typeof status).incident, incident);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
