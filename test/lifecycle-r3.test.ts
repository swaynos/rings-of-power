import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../src/engine.js";
import { Store } from "../src/store.js";
import { nativeOutcome } from "../src/native-lifecycle.js";
import { coordinationDigest } from "../src/view.js";
import type { Assignment, Dispatch, Workflow } from "../src/schema.js";

function setup() {
  const store = new Store(":memory:"); const engine = new Engine(store, () => 100, 10);
  const initial = engine.start("root", "/fixture", { source: "human", text: "Bounded recovery", interpretation: "Deliver", constraints: "No commit", acceptance: "Passing outcomes" }, "start");
  const id = initial.id; const get = () => store.get(id)!;
  const pending = (actor: string) => Object.values(get().dispatches).find(d => d.actor === actor && d.state === "pending")!;
  const bind = (actor: string, session = actor) => { const d = pending(actor); engine.bind(id, d.id, session); engine.transitionDispatch(id, d.id, "started"); };
  bind("gm"); engine.plan(id, "gm", "plan", "plan", "plan-v1", "Inspect recovery boundaries");
  for (const p of ["nenya", "vilya", "narya"]) {
    bind(p); const r = Object.values(get().reviews).find(r => r.perspective === p)!;
    engine.reviewResult(id, p, `review:${p}`, r.id, p === "nenya" ? "A concrete disputed premise" : "No concern", p === "nenya" ? { property: "correctness", claim: "The premise may be wrong", evidence: [], resolution: "Investigate independently", reopen: "Contrary evidence" } : undefined);
  }
  const concern = Object.values(get().concerns)[0]!;
  engine.respond(id, "root", "direct-response", concern.id, "Here is the advocate's alternative interpretation", false);
  const assign = (key: string, role: "owner" | "worker" | "wizard" = "worker", writes = ["src/a.ts"], caller = "gm") => {
    engine.assign(id, caller, key, { role, objective: `Outcome ${key}`, boundaries: "Only declared paths", acceptance: "Passing behavior", dependencies: [], writes, ...(role === "wizard" ? { dispute: concern.id } : {}) });
    return Object.values(get().assignments).at(-1)!;
  };
  const confirm = () => store.change(id, `verified-native-idle:${get().sequence}`, w => { for (const sid of Object.keys(w!.cancellations)) w!.cancellations[sid] = "confirmed"; return w!; });
  const complete = (t: Assignment, caller = "gm") => {
    engine.evidence(id, t.actor, `proof:${t.id}`, { artifact: "source", identity: `revision:${t.id}`, method: "Native behavior fixture", result: "pass", behavior: "Required result", limits: "Unit fixture" });
    const eid = Object.keys(get().evidence).at(-1)!;
    engine.result(id, t.actor, `result:${t.id}`, t.id, "Checked outcome", [eid]); engine.acceptAssignment(id, caller, `accept:${t.id}`, t.id);
  };
  return { store, engine, id, get, pending, bind, assign, confirm, complete };
}

test("running-state rework refusal names state, owner and legal next action without changing authority", () => {
  const f = setup(); try {
    const task = f.assign("diagnostic"); f.bind(task.actor);
    const before = f.get();
    assert.throws(() => f.engine.rework(f.id, "gm", "invalid-running-rework", task.id, "Revise the result"), error => {
      assert.match(String(error), /state=running, owner=gm, caller=gm/);
      assert.match(String(error), /owner may send a clarification through rings.message/);
      assert.match(String(error), /must not replay creation/); return true;
    });
    assert.deepEqual(f.get(), before);
    assert.deepEqual(f.store.replay(f.id), before);
  } finally { f.store.close(); }
});

test("post-compaction digest uses current revision and retired assignments from records, not stale parent prose", () => {
  const f = setup(); try {
    const obsolete = f.assign("obsolete-wrapper-pid-fact"); f.bind(obsolete.actor);
    f.engine.message(f.id, "gm", "old-statement", obsolete.actor, "Treat local wrapper PID as the remote operation");
    f.engine.humanInput(f.id, "human-original-correction", "The PID is the LOCAL wrapper. Do not repeat cleanup. The comparator result is failed, not passed.");
    f.engine.classifyHuman(f.id, "root", "classify-correction", "human-original-correction", "correction", ["*"]);
    const snapshot = f.get();
    const digest = coordinationDigest(snapshot, "gm");
    assert.match(digest, /Authoritative Rings digest/);
    assert.ok(digest.includes(obsolete.id)); assert.match(digest, /"state":"stale"/);
    assert.match(digest, /"revision":2/); assert.match(digest, /human-original-correction/);
    assert.doesNotMatch(digest, /Treat local wrapper PID as the remote operation/);
    assert.match(digest, /participant message is not a human correction/);
    assert.equal(snapshot.assignments[obsolete.id]!.state, "stale");
    assert.equal(snapshot.cancellations[obsolete.actor], "pending", "digest must not settle native obligations");
    assert.deepEqual(f.store.get(f.id), snapshot, "digest is read-only");
  } finally { f.store.close(); }
});

for (const role of ["worker", "owner", "wizard"] as const) test(`human resume recovers a proven-unstarted ${role} using the same actor and parent`, () => {
  const f = setup(); try {
    const t = f.assign("queued", role, role === "wizard" ? [] : ["src/a.ts"]); const old = f.pending(t.actor);
    f.engine.message(f.id, "gm", "old-outbox", t.actor, "An older pending message, not a fresh assignment snapshot");
    f.engine.stop(f.id, "stop-before-admission");
    const cancelled = f.get().dispatches[old.id]!; const oldMessages = f.get().messages;
    assert.equal(cancelled.state, "cancelled"); assert.equal(f.get().assignments[t.id]!.state, "pending");
    assert.throws(() => f.engine.resume(f.id, "unconfirmed"), /Cancellation remains unconfirmed/i);
    f.confirm(); const identity = f.get().actors[t.actor]!;
    f.engine.resume(f.id, "human-recovery");
    const fresh = f.pending(t.actor);
    assert.ok(fresh); assert.notEqual(fresh.id, old.id); assert.equal(fresh.parent, identity.parent); assert.equal(fresh.actor, old.actor);
    assert.equal(fresh.generation, f.get().generation); assert.equal(fresh.revision, t.revision);
    assert.ok(fresh.text.includes(JSON.stringify(f.get().assignments[t.id])));
    if (role === "wizard") assert.match(fresh.text, /Disputed question and direct response/);
    assert.deepEqual(f.get().actors[t.actor], identity); assert.deepEqual(f.get().dispatches[old.id], cancelled);
    for (const m of Object.values(oldMessages)) assert.deepEqual(f.get().messages[m.id], m, "resume never rewrites the old outbox");
    const resumed = f.get(); f.engine.resume(f.id, "human-recovery"); assert.deepEqual(f.get(), resumed, "duplicate human operation creates no second dispatch");
    f.bind(t.actor); f.complete(t);
    assert.equal(f.get().assignments[t.id]!.state, "accepted");
    if (t.writes.length) assert.ok(f.assign("after-acceptance"));
    assert.deepEqual(f.store.replay(f.id), f.get());
  } finally { f.store.close(); }
});

test("repeated human Stops before admission preserve every cancelled dispatch and issue one fresh creation", () => {
  const f = setup(); try {
    const t = f.assign("queued"); const originals: Dispatch[] = [];
    for (let turn = 0; turn < 3; turn++) {
      const pending = f.pending(t.actor); f.engine.stop(f.id, `stop:${turn}`); originals.push(f.get().dispatches[pending.id]!);
      f.confirm(); f.engine.resume(f.id, `human-resume:${turn}`);
      for (const old of originals) assert.deepEqual(f.get().dispatches[old.id], old);
      assert.equal(Object.values(f.get().dispatches).filter(d => d.actor === t.actor && d.state === "pending").length, 1);
    }
    const dispatches = Object.values(f.get().dispatches).filter(d => d.actor === t.actor);
    assert.equal(dispatches.length, 4); assert.equal(new Set(dispatches.map(d => d.id)).size, 4);
    f.bind(t.actor); f.complete(t); assert.equal(f.get().assignments[t.id]!.state, "accepted");
  } finally { f.store.close(); }
});

test("an unstarted child remains queued for its registered owner, never substituted onto the GM", () => {
  const f = setup(); try {
    const owner = f.assign("owner", "owner", ["src"]);
    // A durable pending tree models parent-before-child dispatch queuing. No
    // actor in this fixture has ever been bound or passed admission.
    const child: Assignment = { ...owner, id: "assignment-queued-child", actor: "worker-queued-child", owner: owner.actor, objective: "Queued child outcome", writes: ["src/a.ts"] };
    f.store.change(f.id, "durable-pending-child", w => {
      child.changedAtSequence = w!.sequence + 1;
      w!.actors[child.actor] = { id: child.actor, role: "worker", parent: owner.actor, assignment: child.id };
      w!.assignments[child.id] = child;
      w!.dispatches["dispatch-original-child"] = { id: "dispatch-original-child", actor: child.actor, parent: owner.actor, text: "Original queued child", revision: 1, generation: 0, state: "pending" };
      return w!;
    });
    f.engine.stop(f.id, "stop-pending-tree"); f.confirm(); f.engine.resume(f.id, "resume-tree");
    const queuedChild = f.pending(child.actor); const queuedOwner = f.pending(owner.actor);
    assert.ok(queuedOwner && queuedChild); assert.equal(queuedChild.parent, owner.actor);
    assert.equal(f.get().actors[owner.actor]!.sessionID, undefined); assert.equal(queuedChild.state, "pending");
    assert.equal(Object.values(f.get().dispatches).filter(d => d.actor === child.actor && d.state === "pending" && d.parent === "gm").length, 0);
    f.bind(owner.actor); assert.equal(f.pending(child.actor).id, queuedChild.id);
    f.bind(child.actor); f.complete(child, owner.actor); f.complete(owner);
    assert.equal(f.get().assignments[owner.id]!.state, "accepted"); assert.equal(f.get().assignments[child.id]!.state, "accepted");
  } finally { f.store.close(); }
});

for (const taint of ["binding", "observation", "admission", "uncertain", "failed", "not-stop-cancelled", "parent-mismatch", "missing-dispatch"] as const) test(`resume blocks rather than recreates an unprovable pending actor: ${taint}`, () => {
  const f = setup(); try {
    const t = f.assign("queued"); const d = f.pending(t.actor);
    const edit = (key: string, mutate: (w: Workflow) => void) => f.store.change(f.id, key, w => { mutate(w!); return w!; });
    if (taint === "binding") {
      edit("historical-binding", w => { w.actors[t.actor]!.sessionID = "historical-session"; });
      edit("binding-cleared", w => { delete w.actors[t.actor]!.sessionID; });
    } else if (taint === "observation") {
      edit("historical-observation", w => { w.dispatches[d.id]!.observedSessions = ["historical-native-child"]; });
      edit("observation-cleared", w => { w.dispatches[d.id]!.observedSessions = []; });
    } else if (taint === "admission") {
      edit("historical-admission", w => { w.background[`native-admission:${d.id}`] = { sessionID: "gm", kind: "native-admission:parent-turn" }; });
      edit("admission-cleared", w => { delete w.background[`native-admission:${d.id}`]; });
    } else if (taint === "uncertain" || taint === "failed") {
      edit("historical-unknown-start", w => { w.dispatches[d.id]!.state = taint; });
      edit("projection-reset-not-proof", w => { w.dispatches[d.id]!.state = "pending"; });
    } else if (taint === "not-stop-cancelled") {
      f.engine.transitionDispatch(f.id, d.id, "cancelled");
    } else if (taint === "parent-mismatch") {
      edit("changed-parent-not-proof", w => { w.actors[t.actor]!.parent = "ash"; });
    } else edit("missing-dispatch-not-proof", w => { delete w.dispatches[d.id]; });
    f.engine.stop(f.id, "stop"); f.confirm();
    const beforeDispatches = f.get().dispatches;
    f.engine.resume(f.id, "human-resume");
    assert.equal(f.get().assignments[t.id]!.state, "blocked");
    assert.deepEqual(f.get().dispatches, beforeDispatches, "no possibly admitted actor is recreated");
    const notice = Object.values(f.get().messages).find(m => m.kind === "resume-blocked" && m.text.includes(t.id));
    assert.ok(notice); assert.match(notice.text, /not proven unstarted/);
  } finally { f.store.close(); }
});

test("pending child cannot be recreated beneath a blocked owner", () => {
  const f = setup(); try {
    const owner = f.assign("owner", "owner", ["src"]); f.bind(owner.actor);
    const child = f.assign("child", "worker", ["src/a.ts"], owner.actor);
    nativeOutcome(f.store, f.id, owner.actor, "owner-failure", "failed", "Owner failed before child admission");
    f.engine.stop(f.id, "stop"); f.confirm(); f.engine.resume(f.id, "human-resume");
    assert.equal(f.get().assignments[child.id]!.state, "blocked"); assert.equal(f.pending(child.actor), undefined);
    assert.ok(Object.values(f.get().messages).some(m => m.kind === "resume-blocked" && m.text.includes(child.id)));
  } finally { f.store.close(); }
});

test("current background, unconfirmed cancellation and uncertainty reject resume without any dispatch retry", () => {
  const f = setup(); try {
    const t = f.assign("queued"); const d = f.pending(t.actor);
    f.engine.stop(f.id, "stop");
    assert.throws(() => f.engine.resume(f.id, "cancel-unconfirmed"), /Cancellation remains unconfirmed/);
    f.confirm();
    f.store.change(f.id, "background-unconfirmed", w => { w!.background[`native-admission:${d.id}`] = { sessionID: "gm", kind: "native-admission:old-turn" }; return w!; });
    assert.throws(() => f.engine.resume(f.id, "background-unconfirmed"), /Background work remains/);
    f.store.change(f.id, "quarantine-unknown", w => { delete w!.background[`native-admission:${d.id}`]; w!.dispatches[d.id]!.state = "uncertain"; return w!; });
    assert.throws(() => f.engine.resume(f.id, "uncertain"), /Reconcile uncertain dispatch/);
    assert.equal(f.get().state, "stopped"); assert.equal(Object.values(f.get().dispatches).filter(other => other.actor === t.actor).length, 1);
  } finally { f.store.close(); }
});

for (const kind of ["shell", "native-admission"] as const) test(`a blocked native worker keeps its writes while ${kind} remains; verified quiescence releases them`, () => {
  const f = setup(); try {
    const t = f.assign("worker"); f.bind(t.actor);
    const dispatch = Object.values(f.get().dispatches).find(d => d.actor === t.actor)!;
    const key = kind === "shell" ? "shell-live" : `native-admission:${dispatch.id}`;
    f.store.change(f.id, "obligation-start", w => { w!.background[key] = { sessionID: kind === "shell" ? t.actor : "gm", kind: kind === "shell" ? "shell" : "native-admission:parent-turn" }; return w!; });
    nativeOutcome(f.store, f.id, t.actor, "worker-failure", "failed", "Native provider failed, obligation quiescence is not established");
    assert.equal(f.get().assignments[t.id]!.state, "blocked"); assert.ok(f.get().background[key]);
    assert.throws(() => f.assign("overlap"), /Write boundary conflicts/);
    f.store.change(f.id, "verified-obligation-quiescence", w => { delete w!.background[key]; return w!; });
    assert.ok(f.assign("after-quiescence"));
  } finally { f.store.close(); }
});

for (const obligation of ["shell", "cancellation", "observed-shell", "pending-child"] as const) test(`blocked owner retains its whole scope for a descendant obligation: ${obligation}`, () => {
  const f = setup(); try {
    const owner = f.assign("owner", "owner", ["src"]); f.bind(owner.actor);
    const child = f.assign("child", "worker", ["src/a.ts"], owner.actor);
    const childDispatch = f.pending(child.actor);
    if (obligation !== "pending-child") f.bind(child.actor);
    f.store.change(f.id, "descendant-obligation", w => {
      if (obligation === "shell") w!.background["child-shell"] = { sessionID: child.actor, kind: "shell" };
      if (obligation === "cancellation") w!.cancellations[child.actor] = "pending";
      if (obligation === "observed-shell") {
        w!.dispatches[childDispatch.id]!.observedSessions = [child.actor, "orphan-child-shell"];
        w!.background["child-shell"] = { sessionID: "orphan-child-shell", kind: "shell" };
      }
      return w!;
    });
    if (obligation !== "pending-child") {
      // Cancellation intentionally fences nativeOutcome, so classify the
      // failure first and then retain that same outstanding obligation.
      if (obligation === "cancellation") f.store.change(f.id, "temporarily-classify-before-cancel", w => { delete w!.cancellations[child.actor]; return w!; });
      nativeOutcome(f.store, f.id, child.actor, "child-failure", "failed", "Child failed without proof its side effects stopped");
      if (obligation === "cancellation") f.store.change(f.id, "cancel-remains-unconfirmed", w => { w!.cancellations[child.actor] = "unconfirmed"; return w!; });
    }
    nativeOutcome(f.store, f.id, owner.actor, "owner-failure", "failed", "Owner failed while child obligation remains");
    assert.equal(f.get().assignments[owner.id]!.state, "blocked");
    assert.throws(() => f.assign("owner-scope-overlap", "worker", ["src/elsewhere.ts"]), /Write boundary conflicts/, "the child obligation conservatively reserves the owner's entire scope");
    f.store.change(f.id, "verified-descendant-quiescence", w => {
      delete w!.background["child-shell"];
      if (obligation === "cancellation") w!.cancellations[child.actor] = "confirmed";
      if (obligation === "pending-child") { w!.dispatches[childDispatch.id]!.state = "cancelled"; w!.assignments[child.id]!.state = "blocked"; }
      return w!;
    });
    assert.ok(f.assign("owner-scope-after-quiescence", "worker", ["src/elsewhere.ts"]));
  } finally { f.store.close(); }
});
