import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "./procedural-engine.js";
import { Store } from "../src/store.js";
import { nativeOutcome } from "../src/native-lifecycle.js";
import { assertCurrent, envelopeContentHash, type Workflow } from "../src/schema.js";

function setup() {
  let clock = 100;
  const store = new Store(":memory:"); const engine = new Engine(store, () => clock, 10);
  const initial = engine.start("root", "/fixture", { source: "human", text: "Bounded result", interpretation: "Goal", constraints: "No commit", acceptance: "Passing behavior" }, "start");
  const id = initial.id; const get = () => store.get(id)!;
  const bind = (actor: string) => { const d = Object.values(get().dispatches).find(d => d.actor === actor)!; engine.bind(id, d.id, actor); engine.transitionDispatch(id, d.id, "started"); };
  bind("gm"); engine.plan(id, "gm", "plan", "plan", "plan-v1", "Inspect the bounded plan");
  for (const p of ["nenya", "vilya", "narya"]) {
    bind(p); const r = Object.values(get().reviews).find(r => r.perspective === p)!;
    engine.reviewResult(id, p, `review:${p}`, r.id, p === "nenya" ? "A concrete concern" : "No material concern", p === "nenya" ? { property: "simplicity", claim: "The boundary adds complexity", evidence: [], resolution: "Explain the necessary boundary", reopen: "The boundary is unnecessary" } : undefined);
  }
  const cid = Object.keys(get().concerns)[0]!;
  const concern = () => get().concerns[cid]!;
  const dispose = (op: string) => engine.dispose(id, "gm", op, cid, "tradeoff", `Necessary boundary: ${op}`);
  const ref = (version = concern().dispositionVersion) => `proposal:${cid}:${version}`;
  const ready = () => {
    engine.plan(id, "gm", "final-reviews", "acceptance", "final-v1", "Inspect final behavior");
    for (const r of Object.values(get().reviews).filter(r => r.milestone === "acceptance")) engine.reviewResult(id, r.perspective, `final:${r.id}`, r.id, "No further concern");
    engine.evidence(id, "gm", "integrated", { artifact: "source", identity: "final-v1", method: "Fresh behavior check", result: "pass", behavior: "Required result", limits: "Fixture" });
    return Object.keys(get().evidence).at(-1)!;
  };
  return { store, engine, id, get, cid, concern, dispose, ref, ready, tick: (amount = 1) => { clock += amount; } };
}

test("replaced disposition proposals reject delayed author acknowledgement and reopen atomically", () => {
  const f = setup(); try {
    assert.equal(f.concern().dispositionVersion, 0);
    f.dispose("first"); f.tick(); f.dispose("second");
    const current = f.get();
    for (const reopen of [false, true]) {
      for (const proposal of [undefined, 0, 1, 3, -1, 1.5, NaN]) {
        assert.throws(() => f.engine.respond(f.id, "nenya", `stale:${reopen}:${proposal}`, f.cid, "Reply to the obsolete proposal", reopen, proposal), /exact current proposal version 2.*proposal: 2/i);
        assert.deepEqual(f.get(), current, "stale replies do not append responses or alter the latest proposal");
      }
    }
    assert.equal(f.concern().rationale, "Necessary boundary: second");
    assert.equal(f.concern().acknowledged, false);
  } finally { f.store.close(); }
});

test("old native receipts cannot admit, reset, or revive the latest proposal window", () => {
  const f = setup(); try {
    f.dispose("first"); f.tick(2); f.dispose("second");
    const waiting = f.concern();
    for (const reference of [f.ref(1), f.cid, `proposal:${f.cid}:02`]) f.engine.markNotified(f.id, `old:${reference}`, reference);
    assert.deepEqual(f.concern(), waiting);
    f.engine.markNotified(f.id, "current-admission", f.ref(2));
    assert.equal(f.concern().notifiedAt, 102); assert.equal(f.concern().responseDue, 112); assert.equal(f.concern().notificationDue, undefined);
    const admitted = f.concern(); f.tick(3);
    f.engine.markNotified(f.id, "late-old-receipt", f.ref(1));
    f.engine.markNotified(f.id, "duplicate-current-receipt", f.ref(2));
    assert.deepEqual(f.concern(), admitted, "even a duplicate receipt cannot extend an admitted proposal");
    f.tick(7); f.engine.expire(f.id);
    assert.equal(f.concern().missingReason, "response-missing");
    const expired = f.concern();
    f.engine.markNotified(f.id, "old-after-expiry", f.ref(1));
    assert.deepEqual(f.concern(), expired);
    f.engine.respond(f.id, "nenya", "ack-current", f.cid, "I acknowledge the second tradeoff", false, 2);
    assert.equal(f.concern().acknowledged, true); assert.equal(f.concern().responses.at(-1)!.proposal, 2);
  } finally { f.store.close(); }
});

test("current author response closes its bounded opportunity before expiry without requiring approval", () => {
  const f = setup(); try {
    const proof = f.ready(); f.dispose("first"); f.dispose("second");
    f.engine.markNotified(f.id, "admitted-second", f.ref(2)); f.tick(1);
    assert.throws(() => f.engine.accept(f.id, "gm", "too-soon", "final-v1", [proof], "Checked"), /open response opportunity/i);
    f.engine.respond(f.id, "nenya", "timely-response", f.cid, "I still disagree, but acknowledge the stated tradeoff and evidence", false, 2);
    assert.equal(f.concern().acknowledged, true); assert.equal(f.concern().responseDue, undefined); assert.equal(f.concern().missingReason, undefined);
    f.engine.accept(f.id, "gm", "accepted", "final-v1", [proof], "Verified result; advisory disagreement remains explicit");
    assert.equal(f.get().state, "closed");
    assert.match(Object.values(f.get().messages).find(m => m.kind === "acceptance")!.text, /I still disagree/);
  } finally { f.store.close(); }
});

test("GM reopen requires the exact disposed proposal and preserves a monotonic proposal counter", () => {
  const f = setup(); try {
    f.dispose("first"); f.dispose("second");
    for (const proposal of [undefined, 1]) assert.throws(() => f.engine.respond(f.id, "gm", `bad-gm:${proposal}`, f.cid, "Reopen", true, proposal), /current proposal version 2/i);
    f.engine.respond(f.id, "gm", "gm-reopen", f.cid, "New evidence reopens the second proposal", true, 2);
    assert.equal(f.concern().disposition, "unresolved"); assert.equal(f.concern().dispositionVersion, 2);
    assert.equal(f.concern().acknowledged, false); assert.equal(f.concern().notificationDue, undefined); assert.equal(f.concern().responseDue, undefined); assert.equal(f.concern().notifiedAt, undefined);
    const reopened = f.concern(); f.engine.markNotified(f.id, "obsolete-second-receipt", f.ref(2)); assert.deepEqual(f.concern(), reopened);
    f.engine.respond(f.id, "root", "direct-after-reopen", f.cid, "A direct claim response without guessing a proposal", false);
    assert.equal(f.concern().responses.at(-1)!.proposal, undefined);
    f.dispose("third"); assert.equal(f.concern().dispositionVersion, 3);
    assert.throws(() => f.engine.respond(f.id, "nenya", "old-second-after-reopen", f.cid, "Old second reply", false, 2), /current proposal version 3/i);
    f.engine.respond(f.id, "nenya", "author-reopen-third", f.cid, "The stated reopen condition now holds", true, 3);
    assert.equal(f.concern().dispositionVersion, 3); assert.equal(f.concern().disposition, "unresolved");
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});

test("non-author direct replies record only their explicit proposal and never acknowledge a disposition", () => {
  const f = setup(); try {
    f.dispose("first"); f.dispose("second");
    const latest = f.concern();
    f.engine.respond(f.id, "root", "unversioned-advocate", f.cid, "A direct claim response", false);
    f.engine.respond(f.id, "vilya", "old-advocate", f.cid, "Evidence about proposal one", false, 1);
    f.engine.respond(f.id, "gm", "current-advocate", f.cid, "A direct response to proposal two", false, 2);
    assert.deepEqual(f.concern().responses.map(r => r.proposal), [undefined, 1, 2]);
    assert.equal(f.concern().acknowledged, false); assert.equal(f.concern().notificationDue, latest.notificationDue); assert.equal(f.concern().responseDue, undefined);
    assert.throws(() => f.engine.respond(f.id, "root", "unauthorized-reopen", f.cid, "Reopen", true, 2), /Only the author or Game Master/i);
  } finally { f.store.close(); }
});

test("version-zero unresolved direct responses preserve the other-participant Wizard prerequisite", () => {
  const f = setup(); try {
    f.engine.respond(f.id, "nenya", "self", f.cid, "My original concern remains", false);
    assert.equal(f.concern().acknowledged, false); assert.equal(f.concern().dispositionVersion, 0);
    const wizard = { role: "wizard" as const, objective: "Investigate the dispute", boundaries: "Read only", acceptance: "Observed evidence", dependencies: [], writes: [], dispute: f.cid };
    assert.throws(() => f.engine.assign(f.id, "gm", "self-only-wizard", wizard), /direct response attempt/i);
    f.engine.respond(f.id, "root", "direct", f.cid, "Here is the advocate's disputed premise", false);
    f.engine.assign(f.id, "gm", "wizard", wizard);
    assert.equal(Object.values(f.get().actors).filter(a => a.role === "wizard").length, 1);
    assert.equal(f.concern().responses[1]!.proposal, undefined);
  } finally { f.store.close(); }
});

test("each immutable disposition envelope binds and hashes its exact proposal reference", () => {
  const f = setup(); try {
    f.dispose("first"); f.dispose("second");
    const messages = Object.values(f.get().messages).filter(m => m.kind === "disposition");
    assert.deepEqual(messages.map(m => m.reference), [f.ref(1), f.ref(2)]);
    for (const [index, m] of messages.entries()) {
      assert.match(m.text, new RegExp(`proposal: ${index + 1}`));
      assert.equal(JSON.parse(m.text.slice(m.text.indexOf("{"))).dispositionVersion, index + 1);
      assert.equal(m.contentHash, envelopeContentHash(m));
      assert.notEqual(m.contentHash, envelopeContentHash({ ...m, reference: f.ref(index + 2) }));
    }
    assert.throws(() => f.store.change(f.id, "rewrite-old-reference", w => { w!.messages[messages[0]!.id]!.reference = f.ref(2); return w!; }), /Envelope content changed/i);
  } finally { f.store.close(); }
});

test("unavailable notification and missing-response history retain their proposal versions across replacement", () => {
  const f = setup(); try {
    f.dispose("first"); f.tick(10); f.engine.expire(f.id);
    assert.equal(f.concern().missingReason, "notification-unconfirmed");
    f.dispose("second"); f.engine.markNotified(f.id, "second-admitted", f.ref(2)); f.tick(10); f.engine.expire(f.id);
    assert.equal(f.concern().missingReason, "response-missing");
    f.dispose("third"); assert.equal(f.concern().missingReason, undefined);
    const history = f.store.events(f.id).map(e => (JSON.parse(e.body) as Workflow).concerns[f.cid]!);
    assert.ok(history.some(c => c?.dispositionVersion === 1 && c.missingReason === "notification-unconfirmed" && c.rationale === "Necessary boundary: first"));
    assert.ok(history.some(c => c?.dispositionVersion === 2 && c.missingReason === "response-missing" && c.rationale === "Necessary boundary: second"));
    const notices = Object.values(f.get().messages).filter(m => m.kind === "concern-window-ended");
    assert.equal(notices.length, 2); assert.match(notices[0]!.text, /proposal 1.*notification-unconfirmed/); assert.match(notices[1]!.text, /proposal 2.*response-missing/);
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});

test("old unversioned and unhashed development records remain unsupported without migration", () => {
  const f = setup(); try {
    const unversioned = structuredClone(f.get()); Reflect.deleteProperty(unversioned.concerns[f.cid]!, "dispositionVersion");
    assert.throws(() => assertCurrent(unversioned), /disposition version.*old development records are unsupported/i);
    f.dispose("first");
    const unhashed = structuredClone(f.get()); Reflect.deleteProperty(Object.values(unhashed.messages)[0]!, "contentHash");
    assert.throws(() => assertCurrent(unhashed), /immutable content hash.*old development records are unsupported/i);
    for (const version of [-1, 1.5, NaN]) {
      const invalid = structuredClone(f.get()); invalid.concerns[f.cid]!.dispositionVersion = version;
      assert.throws(() => assertCurrent(invalid), /disposition version/i);
    }
  } finally { f.store.close(); }
});

for (const previouslyAdmitted of [false, true]) test(`late admission preserves native execution failure in its only transaction (previous admission: ${previouslyAdmitted})`, () => {
  const f = setup(); try {
    f.engine.plan(f.id, "gm", "change-before-failure", "change", "change-failed", "Inspect the material change");
    const review = Object.values(f.get().reviews).find(r => r.perspective === "nenya" && r.artifact === "change-failed")!;
    f.dispose("first");
    if (previouslyAdmitted) {
      f.engine.markNotified(f.id, "review-first-admission", review.id);
      f.engine.markNotified(f.id, "proposal-first-admission", f.ref(1));
    }
    f.tick(2);
    nativeOutcome(f.store, f.id, "nenya", "trusted-execution-failure", "failed", "Fixture runtime failure after admission");
    const failedReview = f.get().reviews[review.id]!; const failedConcern = f.concern();
    assert.equal(failedReview.state, "unavailable");
    assert.equal(failedReview.missingReason, "native-execution-failed: Fixture runtime failure after admission");
    assert.equal(failedConcern.missingReason, failedReview.missingReason);
    assert.equal(failedConcern.notificationDue, undefined); assert.equal(failedConcern.responseDue, undefined);
    f.tick(3);
    for (const [op, reference] of [["late-review-receipt", review.id], ["late-proposal-receipt", f.ref(1)]] as const) {
      const before = f.store.events(f.id).length;
      f.engine.markNotified(f.id, op, reference);
      const events = f.store.events(f.id);
      assert.equal(events.length, before + 1, "the receipt needs no restoration transaction");
      const committed = JSON.parse(events.at(-1)!.body) as Workflow;
      assert.deepEqual(committed.reviews[review.id], failedReview, "the receipt event itself retains every failed review field and clock");
      assert.deepEqual(committed.concerns[f.cid], failedConcern, "the receipt event itself retains every failed proposal field and clock");
      assert.deepEqual(f.get().reviews[review.id], failedReview);
      assert.deepEqual(f.concern(), failedConcern);
    }
    f.engine.plan(f.id, "gm", "fresh-change", "change", "change-fresh", "A new explicit opportunity after failure");
    const freshReview = Object.values(f.get().reviews).find(r => r.perspective === "nenya" && r.artifact === "change-fresh")!;
    f.engine.markNotified(f.id, "fresh-review-admission", freshReview.id);
    assert.equal(f.get().reviews[freshReview.id]!.state, "pending");
    assert.equal(f.get().reviews[freshReview.id]!.notifiedAt, 105); assert.equal(f.get().reviews[freshReview.id]!.due, 115);
    assert.equal(f.get().reviews[freshReview.id]!.missingReason, undefined);
    f.dispose("second");
    assert.equal(f.concern().dispositionVersion, 2); assert.equal(f.concern().missingReason, undefined);
    const freshConcern = f.concern();
    f.engine.markNotified(f.id, "obsolete-failed-proposal-receipt", f.ref(1));
    assert.deepEqual(f.concern(), freshConcern, "an old failed proposal receipt cannot admit the fresh proposal");
    f.engine.markNotified(f.id, "fresh-proposal-admission", f.ref(2));
    assert.equal(f.concern().notifiedAt, 105); assert.equal(f.concern().responseDue, 115); assert.equal(f.concern().notificationDue, undefined);
    assert.equal(f.concern().missingReason, undefined); assert.equal(f.concern().acknowledged, false);
    assert.deepEqual(f.get().reviews[review.id], failedReview, "the old failed review remains historical, not resurrected");
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});
