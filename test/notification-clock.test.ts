import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../src/engine.js";
import { Store } from "../src/store.js";

function setup() {
  let clock = 100; let reads = 0;
  const window = 120000;
  const store = new Store(":memory:");
  const engine = new Engine(store, () => { reads++; return ++clock; }, window);
  const initial = engine.start("root", "/fixture", { source: "human-clock", text: "Verify exact notification windows", interpretation: "Read-only clock regression", constraints: "No artifact edits", acceptance: "One receipt timestamp defines each full response window" }, "start");
  const id = initial.id; const get = () => store.get(id)!;
  const bind = (actor: string) => {
    const d = Object.values(get().dispatches).find(d => d.actor === actor)!;
    engine.bind(id, d.id, actor); engine.transitionDispatch(id, d.id, "started");
  };
  bind("gm"); engine.plan(id, "gm", "plan", "plan", "clock-plan", "Inspect exact clock behavior");
  for (const actor of ["nenya", "vilya", "narya"]) bind(actor);
  return { store, engine, id, get, window, time: () => clock, reads: () => reads };
}

test("verified review receipt uses one advancing-clock sample for the exact full response window", () => {
  const f = setup(); try {
    const review = Object.values(f.get().reviews).find(r => r.perspective === "nenya")!;
    f.store.change(f.id, "lost-notification-bookkeeping", w => {
      const r = w!.reviews[review.id]!; r.state = "unavailable"; r.due = 0;
      r.missingReason = "notification-unconfirmed"; delete r.notifiedAt; return w!;
    });
    const before = f.time(); const reads = f.reads();
    f.engine.markNotified(f.id, "verified-review-receipt", review.id);
    const repaired = f.get().reviews[review.id]!;
    assert.equal(repaired.notifiedAt, before + 1);
    assert.equal(repaired.due - repaired.notifiedAt!, f.window);
    assert.equal(f.reads() - reads, 1, "one notification must not sample a later deadline origin");
    assert.equal(repaired.state, "pending"); assert.equal(repaired.missingReason, undefined);
    const current = f.get();
    f.engine.markNotified(f.id, "verified-review-receipt", review.id);
    assert.deepEqual(f.get(), current, "the same receipt remains idempotent");
    assert.deepEqual(f.store.replay(f.id), current);
  } finally { f.store.close(); }
});

test("verified concern proposal uses one advancing-clock sample and cannot extend its admitted response window", () => {
  const f = setup(); try {
    const review = Object.values(f.get().reviews).find(r => r.perspective === "nenya")!;
    f.engine.reviewResult(f.id, "nenya", "concern", review.id, "Check the clock origin", {
      property: "notification window", claim: "Separate reads can skew the response deadline",
      evidence: [], resolution: "Use one verified admission timestamp", reopen: "The deadline uses a second sample",
    });
    const concern = Object.values(f.get().concerns)[0]!;
    f.engine.respond(f.id, "root", "direct-response", concern.id, "The receipt must define one timestamp", false);
    f.engine.dispose(f.id, "gm", "proposal", concern.id, "change", "Bind the full window to that same receipt timestamp");
    const reference = `proposal:${concern.id}:${f.get().concerns[concern.id]!.dispositionVersion}`;
    const before = f.time(); const reads = f.reads();
    f.engine.markNotified(f.id, "verified-proposal-receipt", reference);
    const notified = f.get().concerns[concern.id]!;
    assert.equal(notified.notifiedAt, before + 1);
    assert.equal(notified.responseDue! - notified.notifiedAt!, f.window);
    assert.equal(f.reads() - reads, 1);
    assert.equal(notified.notificationDue, undefined);
    f.engine.markNotified(f.id, "duplicate-proposal-receipt", reference);
    assert.deepEqual(f.get().concerns[concern.id], notified, "a duplicate admission cannot reset the clock");
    assert.equal(f.reads() - reads, 1);
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});
