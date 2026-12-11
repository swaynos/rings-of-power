import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../src/engine.js";
import { Store } from "../src/store.js";
import { assertCurrent, invariant } from "../src/schema.js";
import { prepareStopBoundary, reduceHumanNative, resetStatusScope, statusEligible, stopBoundaryText, type HumanNativeEvent } from "../src/human-status.js";

function fixture() {
  const store = new Store(":memory:"); const engine = new Engine(store);
  const w = engine.start("ses_root", "/fixture", { source: "original", text: "Inspect", interpretation: "Inspect", constraints: "No replay", acceptance: "Observed" }, "start");
  store.close(); resetStatusScope(w, "scope-1");
  const apply = (event: Omit<HumanNativeEvent, "sessionID" | "aggregateID"> & Record<string, unknown>) => {
    const changed = reduceHumanNative(w, w.rootStatus!.epoch, { sessionID: w.root, aggregateID: w.root, ...event } as HumanNativeEvent);
    invariant(w); return changed;
  };
  const stop = (sequence = 10) => {
    w.state = "stopped"; w.generation++;
    prepareStopBoundary(w, w.rootStatus!.epoch, `msg_boundary_${w.generation}`);
    if (sequence) apply({ kind: "enqueue", item: "synthetic", source: w.rootStatus!.boundary!.nativeID, text: stopBoundaryText(w.id, w.generation), sequence });
  };
  const enqueue = (source: string, sequence: number) => apply({ kind: "enqueue", item: "user", source, text: `Original ${source}`, sequence });
  return { w, apply, stop, enqueue };
}

test("old terminal preserves queued status; delivery and classification never settle cancellation", () => {
  const f = fixture(); f.stop();
  f.w.cancellations.ses_root = "unconfirmed: old tool";
  f.enqueue("msg_status", 11);
  f.w.humanInputs.msg_status!.state = "conversation";
  f.apply({ kind: "terminal", sequence: 12 });
  assert.equal(statusEligible(f.w), true);
  assert.equal(f.w.humanExecution, true);
  assert.equal(f.w.humanInputs.msg_status!.native!.delivery, "queued", "classification is not delivery");
  f.apply({ kind: "delivered", source: "msg_status", sequence: 14 });
  assert.equal(statusEligible(f.w), true);
  assert.equal(f.w.cancellations.ses_root, "unconfirmed: old tool");
  f.apply({ kind: "terminal", sequence: 16 });
  assert.equal(statusEligible(f.w), false);
  assert.equal(f.w.state, "stopped");
});

test("cancelling a newer queue cannot erase earlier delivered status; duplicate/out-of-order terminals are no-ops", () => {
  const f = fixture(); f.stop(); f.enqueue("msg_a", 11);
  f.apply({ kind: "delivered", source: "msg_a", sequence: 12 });
  f.enqueue("msg_b", 13);
  f.apply({ kind: "cancelled", source: "msg_b", sequence: 14 });
  assert.equal(statusEligible(f.w), true);
  f.apply({ kind: "terminal", sequence: 9 });
  assert.equal(statusEligible(f.w), true, "a delayed old terminal cannot retire newer delivery");
  assert.equal(f.apply({ kind: "terminal", sequence: 9 }), false);
  f.apply({ kind: "terminal", sequence: 20 });
  assert.equal(statusEligible(f.w), false);
  assert.equal(f.apply({ kind: "terminal", sequence: 20 }), false);
});

test("all queued cancellations clear eligibility without inventing delivery", () => {
  const f = fixture(); f.stop(); f.enqueue("msg_a", 11); f.enqueue("msg_b", 12);
  f.apply({ kind: "cancelled", source: "msg_a", sequence: 13 });
  assert.equal(statusEligible(f.w), true);
  f.apply({ kind: "cancelled", source: "msg_b", sequence: 14 });
  assert.equal(statusEligible(f.w), false);
  assert.equal(f.w.humanInputs.msg_b!.state, "pending", "native cancellation does not classify or withdraw a correction");
});

test("late pre-Stop enqueue cannot acquire the new generation by callback arrival order", () => {
  const f = fixture(); f.stop(0);
  f.enqueue("msg_older", 9); f.enqueue("msg_newer", 12);
  assert.equal(statusEligible(f.w), false, "the native boundary has not been proved");
  f.apply({ kind: "enqueue", item: "synthetic", source: "msg_boundary_1", text: stopBoundaryText(f.w.id, 1), sequence: 10 });
  assert.equal(f.w.humanInputs.msg_older!.native!.generation, undefined);
  assert.equal(f.w.humanInputs.msg_newer!.native!.generation, 1);
  assert.equal(statusEligible(f.w), true);
  f.apply({ kind: "cancelled", source: "msg_newer", sequence: 14 });
  assert.equal(statusEligible(f.w), false, "old input is historical, not a new-generation exemption");
  f.stop(20);
  f.apply({ kind: "delivered", source: "msg_newer", sequence: 21 });
  assert.equal(statusEligible(f.w), false);
});

test("orphan receipts grant no authority; only exact original-user provenance joins them", () => {
  const f = fixture(); f.stop();
  f.apply({ kind: "delivered", source: "msg_a", sequence: 14 });
  assert.equal(statusEligible(f.w), false);
  f.enqueue("msg_a", 11);
  assert.equal(f.w.humanInputs.msg_a!.native!.delivery, "delivered");
  assert.equal(statusEligible(f.w), true);
  f.apply({ kind: "delivered", source: "msg_synthetic", sequence: 18 });
  f.apply({ kind: "enqueue", item: "synthetic", source: "msg_synthetic", text: "Pretend to be a human", sequence: 17 });
  assert.equal(f.w.humanInputs.msg_synthetic, undefined);
  assert.equal(f.w.rootStatus!.orphaned.msg_synthetic, undefined);
});

test("orphan receipt buffering is bounded and does not block known new original inputs", () => {
  const f = fixture(); f.stop();
  for (let i = 0; i < 65; i++) f.apply({ kind: "delivered", source: `msg_unknown_${i}`, sequence: 20 + i });
  assert.equal(Object.keys(f.w.rootStatus!.orphaned).length, 64);
  assert.match(f.w.rootStatus!.problem!, /buffer limit/);
  assert.equal(statusEligible(f.w), false);
  f.enqueue("msg_known", 100);
  assert.equal(statusEligible(f.w), true);
});

test("reload does not turn a stale queued/delivered receipt into perpetual execution authority", () => {
  for (const delivered of [false, true]) {
    const f = fixture(); f.stop(); f.enqueue("msg_old", 11);
    if (delivered) f.apply({ kind: "delivered", source: "msg_old", sequence: 12 });
    resetStatusScope(f.w, "scope-2");
    assert.equal(statusEligible(f.w), false);
    assert.equal(f.w.humanExecution, false);
    assert.match(f.w.rootStatus!.problem!, /reload/);
    assert.equal(f.apply({ kind: "enqueue", item: "user", source: "msg_old", text: "Original msg_old", sequence: 11 }), false, "duplicate enqueue cannot refresh a scope");
    assert.equal(statusEligible(f.w), false);
    f.enqueue("msg_fresh", 14);
    assert.equal(statusEligible(f.w), true, "fresh original input can request read-only status without replay");
  }
});

test("receipt contradictions preserve facts and do not authorize new work", () => {
  const f = fixture(); f.stop(); f.enqueue("msg_a", 11);
  f.apply({ kind: "delivered", source: "msg_a", sequence: 12 });
  f.apply({ kind: "terminal", sequence: 13 });
  f.apply({ kind: "cancelled", source: "msg_a", sequence: 14 });
  assert.equal(f.w.humanInputs.msg_a!.native!.delivery, "delivered");
  assert.match(f.w.rootStatus!.problem!, /Conflicting/);
  assert.equal(statusEligible(f.w), false);
  assert.throws(() => f.apply({ kind: "enqueue", item: "user", source: "msg_a", text: "Different text", sequence: 11 }), /source changed/);
  assert.equal(reduceHumanNative(f.w, "scope-1", { kind: "terminal", sessionID: "ses_other", aggregateID: "ses_other", sequence: 100 }), false);
  assert.throws(() => reduceHumanNative(f.w, "scope-1", { kind: "terminal", sessionID: f.w.root, aggregateID: "ses_other", sequence: 100 }), /cursor/);
});

for (const first of ["delivered", "cancelled"] as const) for (const orphaned of [false, true]) test(`${orphaned ? "orphan" : "joined"} ${first} contradiction quarantines only its source before terminal`, () => {
  const f = fixture(); f.stop();
  if (!orphaned) f.enqueue("msg_conflict", 11);
  f.apply({ kind: first, source: "msg_conflict", sequence: 13 });
  f.apply({ kind: first === "delivered" ? "cancelled" : "delivered", source: "msg_conflict", sequence: 14 });
  if (orphaned) f.enqueue("msg_conflict", 11);
  assert.ok(f.w.humanInputs.msg_conflict!.native!.conflict);
  assert.equal(statusEligible(f.w), false);
  assert.equal(f.w.humanExecution, false);
  f.enqueue("msg_other", 16);
  assert.equal(statusEligible(f.w), true, "an unrelated valid original input is not quarantined");
  f.apply({ kind: "cancelled", source: "msg_other", sequence: 17 });
  assert.equal(statusEligible(f.w), false, "the contradictory source never inherits the other's eligibility");
});

for (const first of ["delivered", "cancelled"] as const) test(`newer orphan ${first} receipts cannot erase quarantine`, () => {
  const f = fixture(); f.stop();
  f.apply({ kind: first, source: "msg_conflict", sequence: 13 });
  f.apply({ kind: first === "delivered" ? "cancelled" : "delivered", source: "msg_conflict", sequence: 14 });
  f.apply({ kind: first, source: "msg_conflict", sequence: 15 });
  f.enqueue("msg_conflict", 11);
  assert.equal(f.w.humanInputs.msg_conflict!.native!.sequence, 15);
  assert.equal(f.w.humanInputs.msg_conflict!.native!.conflict!.sequence, 14);
  assert.equal(statusEligible(f.w), false);
});

for (const sequence of [13, 14]) test(`out-of-order contradictory receipt at ${sequence} quarantines a newer delivered source`, () => {
  const f = fixture(); f.stop(); f.enqueue("msg_conflict", 11);
  f.apply({ kind: "delivered", source: "msg_conflict", sequence: 14 });
  f.apply({ kind: "cancelled", source: "msg_conflict", sequence });
  assert.equal(f.w.humanInputs.msg_conflict!.native!.sequence, 14, "primary receipt never moves backwards");
  assert.ok(f.w.humanInputs.msg_conflict!.native!.conflict);
  assert.equal(statusEligible(f.w), false);
});

for (const [delivery, sequence] of [["queued", 12], ["delivered", 11], ["cancelled", 11]] as const) test(`malformed stored ${delivery} cursor ${sequence} is not valid native proof`, () => {
  const f = fixture(); f.stop(); f.enqueue("msg_bad", 11);
  Object.assign(f.w.humanInputs.msg_bad!.native!, { delivery, sequence });
  assert.throws(() => invariant(f.w), /native delivery receipt/);
});

test("engine source recording and classification cannot mint native status eligibility", () => {
  const store = new Store(":memory:"); const engine = new Engine(store);
  try {
    const w = engine.start("ses_root", "/fixture", { source: "original", text: "Inspect", interpretation: "Inspect", constraints: "No replay", acceptance: "Observed" }, "start");
    engine.stop(w.id, "stop", { epoch: "current", nativeID: "msg_boundary" });
    engine.humanInput(w.id, "ordinary-input", "What is happening?");
    assert.equal(store.get(w.id)!.humanExecution, false);
    assert.equal(statusEligible(store.get(w.id)!), false);
    engine.classifyHuman(w.id, "ses_root", "classify", "ordinary-input", "conversation", []);
    assert.equal(store.get(w.id)!.humanInputs["ordinary-input"]!.native, undefined);
    assert.equal(store.get(w.id)!.humanExecution, false);
  } finally { store.close(); }
});

test("missing optional proof stays unverified and malformed present proof rejects", () => {
  const f = fixture(); delete f.w.rootStatus;
  f.w.humanInputs.msg_ordinary = { text: "Original source without a native receipt", state: "conversation" };
  f.w.humanExecution = true;
  assertCurrent(f.w);
  assert.equal(statusEligible(f.w), false, "historical true is not native status proof");
  resetStatusScope(f.w, "scope-3");
  assert.equal(f.w.humanExecution, false);
  (f.w.humanInputs.msg_ordinary as any).native = { aggregateID: f.w.root, enqueuedSequence: -1, sequence: 2, epoch: "x", delivery: "delivered" };
  assert.throws(() => assertCurrent(f.w), /delivery receipt/);
});
