import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "./procedural-engine.js";
import { Store } from "../src/store.js";

function setup(plan = true) {
  let clock = 100;
  const store = new Store(":memory:"); const engine = new Engine(store, () => clock, 10);
  const initial = engine.start("root", "/fixture", { source: "human", text: "Bounded objective", interpretation: "Goal", constraints: "No commit", acceptance: "Verified result" }, "start");
  const id = initial.id; const get = () => store.get(id)!;
  const gm = Object.values(get().dispatches)[0]!; engine.bind(id, gm.id, "gm"); engine.transitionDispatch(id, gm.id, "started");
  if (plan) engine.plan(id, "gm", "plan", "plan", "plan-v1", "Read the bounded proposal");
  const bind = (actor: string, session: string) => { const d = Object.values(get().dispatches).find(d => d.actor === actor && !["cancelled", "failed"].includes(d.state))!; engine.bind(id, d.id, session); engine.transitionDispatch(id, d.id, "started"); };
  const assign = (op: string, role: "owner" | "worker" = "worker", writes = ["src/a.ts"], caller = "gm") => {
    engine.assign(id, caller, op, { role, objective: "Bounded repair", boundaries: "Only declared writes", acceptance: "Behavior passes", dependencies: [], writes });
    return Object.values(get().assignments).at(-1)!;
  };
  const pass = (caller: string, key: string) => { engine.evidence(id, caller, key, { artifact: "source", identity: "final-v1", method: "Behavior test", result: "pass", behavior: "Required behavior", limits: "Fixture" }); return Object.keys(get().evidence).at(-1)!; };
  const ready = () => {
    for (const a of Object.values(get().actors)) if (["nenya", "vilya", "narya"].includes(a.role) && !a.sessionID) bind(a.id, a.id);
    engine.plan(id, "gm", "acceptance", "acceptance", "final-v1", "Inspect actual final artifact"); clock += 20; engine.expire(id);
  };
  return { store, engine, id, get, bind, assign, pass, ready, tick: (amount = 20) => { clock += amount; } };
}

test("persistent reviewers have one native creation while additional milestones queue", () => {
  const f = setup(); try {
    f.engine.plan(f.id, "gm", "change", "change", "plan-v2", "A changed proposal");
    assert.equal(Object.values(f.get().dispatches).filter(d => ["nenya", "vilya", "narya"].includes(d.actor)).length, 3);
    assert.equal(Object.keys(f.get().reviews).length, 6);
  } finally { f.store.close(); }
});

test("a no-assignment workflow cannot skip its plan milestone", () => {
  const f = setup(false); try {
    assert.throws(() => f.engine.plan(f.id, "gm", "skip", "acceptance", "final-v1", "Inspect"), /plan review/i);
  } finally { f.store.close(); }
});

test("repository-root write declarations cannot evade exclusion", () => {
  const f = setup(); try { assert.throws(() => f.assign("root-write", "worker", ["./"]), /root|relative path/i); } finally { f.store.close(); }
});

test("owner delegation remains within its declared outcome scope", () => {
  const f = setup(); try {
    const owner = f.assign("owner", "owner", ["src"]); f.bind(owner.actor, "owner");
    assert.throws(() => f.assign("outside", "worker", ["other/file.ts"], "owner"), /scope|boundar/i);
  } finally { f.store.close(); }
});

test("invalidated owners cannot delegate after a correction", () => {
  const f = setup(); try {
    const owner = f.assign("owner", "owner", ["src"]); f.bind(owner.actor, "owner");
    f.engine.correct(f.id, "correction", "human-2", "Change that outcome", [owner.id]);
    f.engine.plan(f.id, "gm", "new-plan", "plan", "plan-v2", "Corrected proposal");
    assert.throws(() => f.assign("stale-owner-work", "worker", ["src/new.ts"], "owner"), /current|stale|invalidat/i);
  } finally { f.store.close(); }
});

test("owner invalidation reaches delegated descendants", () => {
  const f = setup(); try {
    const owner = f.assign("owner", "owner", ["src"]); f.bind(owner.actor, "owner");
    const child = f.assign("child", "worker", ["src/a.ts"], "owner");
    f.engine.correct(f.id, "correction", "human-2", "Change the owned outcome", [owner.id]);
    assert.equal(f.get().assignments[child.id]!.state, "stale");
  } finally { f.store.close(); }
});

test("reported work reserves its writes until acceptance and rework excludes its own reservation", () => {
  const f = setup(); try {
    const first = f.assign("first"); f.bind(first.actor, "worker-first");
    const proof = f.pass("worker-first", "first-proof");
    f.engine.result(f.id, "worker-first", "reported", first.id, "Reported result", [proof]);
    const before = f.get();
    assert.throws(() => f.assign("second"), /conflict|overlap/i);
    assert.deepEqual(f.get(), before, "conflicting assignment and actor creation roll back");
    f.engine.rework(f.id, "gm", "rework", first.id, "Repair");
    assert.equal(f.get().assignments[first.id]!.state, "running");
    const repaired = f.pass("worker-first", "repaired-proof");
    f.engine.result(f.id, "worker-first", "reported-again", first.id, "Repaired", [repaired]);
    assert.throws(() => f.assign("still-reserved"), /conflict|overlap/i);
    f.engine.acceptAssignment(f.id, "gm", "accepted", first.id);
    const second = f.assign("after-acceptance");
    assert.deepEqual(second.writes, first.writes);
    assert.equal(second.state, "pending");
  } finally { f.store.close(); }
});

test("a reported owner may clarify but cannot spawn more work before rework", () => {
  const f = setup(); try {
    const owner = f.assign("owner", "owner", ["src"]); f.bind(owner.actor, "owner");
    const child = f.assign("child", "worker", ["src/a.ts"], "owner"); f.bind(child.actor, "child");
    const proof = f.pass("child", "child-proof");
    f.engine.result(f.id, "child", "child-report", child.id, "Checked child", [proof]);
    f.engine.acceptAssignment(f.id, "owner", "accept-child", child.id);
    f.engine.result(f.id, "owner", "owner-report", owner.id, "Checked integrated result", [proof]);
    assert.throws(() => f.assign("new-child", "worker", ["src/b.ts"], "owner"), /reported owner.*rework/i);
    assert.throws(() => f.assign("outside-owner", "worker", ["src/b.ts"]), /conflict/i);
    f.engine.message(f.id, "owner", "clarification", "gm", "The reported result needs this clarification.");
    assert.equal(Object.values(f.get().messages).at(-1)!.kind, "discussion");
    f.engine.rework(f.id, "gm", "rework-owner", owner.id, "Add the second bounded outcome");
    const second = f.assign("new-child-after-rework", "worker", ["src/b.ts"], "owner");
    assert.equal(second.owner, owner.actor, "legitimate owner containment remains allowed");
  } finally { f.store.close(); }
});

test("closed accepted assignment remains stable after a late result", () => {
  const f = setup(); try {
    const t = f.assign("task"); f.bind(t.actor, "worker"); const evidence = f.pass("worker", "checked");
    f.engine.result(f.id, "worker", "reported", t.id, "Verified outcome", [evidence]);
    f.engine.acceptAssignment(f.id, "gm", "accept-task", t.id); f.ready();
    const integrated = f.pass("gm", "integrated-after-acceptance");
    f.engine.accept(f.id, "gm", "closed", "final-v1", [integrated], "Verified outcome");
    try { f.engine.result(f.id, "worker", "late", t.id, "Late observation", []); } catch { /* Explicit rejection also preserves accepted state. */ }
    assert.equal(f.get().assignments[t.id]!.state, "accepted"); assert.equal(f.get().assignments[t.id]!.report, "Verified outcome");
  } finally { f.store.close(); }
});

test("a later bounded correction does not promote historical stale assignments", () => {
  const f = setup(); try {
    const old = f.assign("old"); f.engine.correct(f.id, "c1", "human-2", "Replace the objective");
    f.engine.plan(f.id, "gm", "p2", "plan", "plan-v2", "New proposal");
    const current = f.assign("new", "worker", ["new.ts"]);
    f.engine.correct(f.id, "c2", "human-3", "Change the new outcome only", [current.id]);
    assert.equal(f.get().assignments[old.id]!.revision, 1); assert.equal(f.get().assignments[old.id]!.state, "stale");
  } finally { f.store.close(); }
});

test("acceptance cannot strand an unconfirmed cancellation", () => {
  const f = setup(); try {
    const evidence = f.pass("gm", "checked"); f.ready();
    f.store.change(f.id, "cancel-obligation", w => { w!.cancellations.child = "unconfirmed"; return w!; });
    assert.throws(() => f.engine.accept(f.id, "gm", "premature", "final-v1", [evidence], "Done"), /cancellation/i);
  } finally { f.store.close(); }
});

test("pending human classification prevents assignment rework", () => {
  const f = setup(); try {
    const t = f.assign("task"); f.engine.humanInput(f.id, "pending-source", "Change the scope");
    assert.throws(() => f.engine.rework(f.id, "gm", "rework", t.id, "More work"), /classification/i);
  } finally { f.store.close(); }
});

test("all Three current plan opportunities are required for work and nonplan milestones", () => {
  const f = setup(); try {
    f.store.change(f.id, "incomplete-plan", w => { delete w!.reviews[Object.values(w!.reviews).find(r => r.perspective === "narya")!.id]; return w!; });
    assert.throws(() => f.assign("work-with-incomplete-plan"), /all Three.*plan review/i);
    assert.throws(() => f.engine.plan(f.id, "gm", "change", "change", "changed", "Inspect"), /plan review/i);
    assert.throws(() => f.engine.plan(f.id, "gm", "final", "acceptance", "final-v1", "Inspect"), /plan review/i);
  } finally { f.store.close(); }
});

test("acceptance cannot bypass pending plan participation even with answered final reviews", () => {
  const f = setup(); try {
    const integrated = f.pass("gm", "integrated");
    for (const p of ["nenya", "vilya", "narya"]) f.bind(p, p);
    f.engine.plan(f.id, "gm", "final", "acceptance", "final-v1", "Inspect");
    for (const r of Object.values(f.get().reviews).filter(r => r.milestone === "acceptance")) f.engine.reviewResult(f.id, r.perspective, `answer:${r.id}`, r.id, "No concern");
    assert.throws(() => f.engine.accept(f.id, "gm", "premature", "final-v1", [integrated], "Done"), /review opportunity remains unclassified/i);
    f.tick(); f.engine.expire(f.id);
    f.engine.accept(f.id, "gm", "bounded", "final-v1", [integrated], "Unavailable plan participation reported, not agreement");
    const summary = JSON.parse(Object.values(f.get().messages).find(m => m.kind === "acceptance")!.text);
    assert.equal(summary.unavailableReviews.length, 3); assert.equal(summary.missingReviews.length, 0);
  } finally { f.store.close(); }
});

test("review notification failure differs from missing response and late admission grants a full window", () => {
  const f = setup(); try {
    const r = Object.values(f.get().reviews)[0]!;
    f.tick(); f.engine.expire(f.id);
    assert.equal(f.get().reviews[r.id]!.state, "unavailable");
    assert.equal(f.get().reviews[r.id]!.missingReason, "notification-unconfirmed");
    f.engine.markNotified(f.id, "verified-admission", r.id);
    const admitted = f.get().reviews[r.id]!;
    assert.equal(admitted.state, "pending"); assert.equal(admitted.notifiedAt, 120); assert.equal(admitted.due, 130); assert.equal(admitted.missingReason, undefined);
    f.tick(9); f.engine.expire(f.id); assert.equal(f.get().reviews[r.id]!.state, "pending");
    f.tick(1); f.engine.expire(f.id); assert.equal(f.get().reviews[r.id]!.state, "missing"); assert.equal(f.get().reviews[r.id]!.missingReason, "response-missing");
    f.bind(r.perspective, r.perspective);
    f.engine.reviewResult(f.id, r.perspective, "late-answer", r.id, "A late actual response");
    f.engine.markNotified(f.id, "late-adapter-confirmation", r.id);
    assert.equal(f.get().reviews[r.id]!.state, "answered");
    f.engine.correct(f.id, "correction", "human-2", "New objective");
    f.engine.markNotified(f.id, "stale-adapter-confirmation", r.id); assert.equal(f.get().reviews[r.id]!.state, "stale");
  } finally { f.store.close(); }
});

test("additional opportunities queue behind starting and uncertain persistent creation", () => {
  for (const state of ["starting", "uncertain"] as const) {
    const f = setup(); try {
      for (const d of Object.values(f.get().dispatches).filter(d => d.actor !== "gm")) f.engine.transitionDispatch(f.id, d.id, state);
      f.engine.plan(f.id, "gm", "change", "change", "changed", "Inspect changed boundaries");
      assert.equal(Object.values(f.get().dispatches).filter(d => d.actor !== "gm").length, 3);
      const queued = Object.values(f.get().messages).filter(m => m.kind === "review");
      assert.equal(queued.length, 3); assert.ok(queued.every(m => m.reference && f.get().reviews[m.reference]));
      assert.ok(Object.values(f.get().dispatches).filter(d => d.actor !== "gm").every(d => d.reference && f.get().reviews[d.reference]));
    } finally { f.store.close(); }
  }
});

test("root and empty normalized scopes are rejected without weakening canonical exclusion", () => {
  const f = setup(); try {
    for (const writes of [["."], ["./"], [".//"], [""], ["   "]]) assert.throws(() => f.assign(`invalid:${JSON.stringify(writes)}`, "worker", writes), /root|relative path/i);
    const owner = f.assign("owner", "owner", ["./src//"]); f.bind(owner.actor, "owner");
    const child = f.assign("child", "worker", ["./src//a.ts"], "owner"); assert.deepEqual(f.get().assignments[child.id]!.writes, ["src/a.ts"]);
    assert.throws(() => f.assign("unrelated", "worker", ["src/a.ts"]), /conflict/i);
    assert.throws(() => f.assign("sibling", "worker", ["src"], "owner"), /conflict/i);
  } finally { f.store.close(); }
});

test("blocked, accepted and stale owners lose all new commitment authority", () => {
  for (const state of ["blocked", "accepted", "stale"] as const) {
    const f = setup(); try {
      const owner = f.assign("owner", "owner", ["src"]); f.bind(owner.actor, "owner");
      const child = f.assign("child", "worker", ["src/a.ts"], "owner"); f.bind(child.actor, "child");
      const evidence = f.pass("owner", "owner-evidence");
      f.engine.result(f.id, "child", "child-report", child.id, "Ready", [evidence]);
      f.store.change(f.id, `owner-${state}`, w => { const t = w!.assignments[owner.id]!; t.state = state; if (state === "accepted") t.evidence = [evidence]; return w!; });
      assert.throws(() => f.assign("forbidden", "worker", ["src/new.ts"], "owner"), /current eligible|stale/i);
      assert.throws(() => f.engine.acceptAssignment(f.id, "owner", "forbidden-accept", child.id), /current eligible/i);
      assert.throws(() => f.engine.rework(f.id, "owner", "forbidden-rework", child.id, "Repair"), /current eligible/i);
      assert.throws(() => f.engine.message(f.id, "child", "forbidden-commit", "gm", "Request more work"), /every owner|current eligible/i);
    } finally { f.store.close(); }
  }
});

test("pending human input blocks assignment acceptance, disposition and transactional dispatch claims", () => {
  const f = setup(); try {
    const t = f.assign("task"); f.bind(t.actor, "worker"); const evidence = f.pass("worker", "check");
    f.engine.result(f.id, "worker", "result", t.id, "Ready", [evidence]);
    const pending = f.assign("pending", "worker", ["other.ts"]);
    const d = Object.values(f.get().dispatches).find(d => d.actor === pending.actor)!;
    f.engine.humanInput(f.id, "human-pending", "Please change this");
    assert.throws(() => f.engine.acceptAssignment(f.id, "gm", "held-accept", t.id), /classification/i);
    assert.throws(() => f.engine.transitionDispatch(f.id, d.id, "starting"), /classification/i);
    assert.equal(f.get().dispatches[d.id]!.state, "pending");
    assert.throws(() => f.engine.dispose(f.id, "gm", "held-disposition", "unknown", "tradeoff", "Reason"), /classification/i);
    assert.throws(() => f.engine.message(f.id, "gm", "held-message", pending.actor, "Continue"), /classification/i);
  } finally { f.store.close(); }
});

test("rework rejects pending/running/accepted/stale work and never loses ownership fencing", () => {
  const f = setup(); try {
    const t = f.assign("task");
    assert.throws(() => f.engine.rework(f.id, "gm", "pending", t.id, "Repair"), /reported or blocked/i);
    f.bind(t.actor, "worker"); assert.throws(() => f.engine.rework(f.id, "gm", "running", t.id, "Repair"), /reported or blocked/i);
    const evidence = f.pass("worker", "check"); f.engine.result(f.id, "worker", "reported", t.id, "Ready", [evidence]);
    f.engine.rework(f.id, "gm", "repair", t.id, "Another check"); assert.equal(f.get().assignments[t.id]!.state, "running");
    const repairedEvidence = f.pass("worker", "after-rework");
    f.engine.result(f.id, "worker", "reported-again", t.id, "Repaired", [repairedEvidence]); f.engine.acceptAssignment(f.id, "gm", "accepted", t.id);
    assert.throws(() => f.engine.rework(f.id, "gm", "accepted-rework", t.id, "Repair"), /reported or blocked/i);
    f.engine.correct(f.id, "correct", "human-2", "Changed objective", [t.id]);
    assert.throws(() => f.engine.rework(f.id, "gm", "stale-rework", t.id, "Repair"), /current|stale/i);
  } finally { f.store.close(); }
});

test("blocked rework requires reconciled native creation and reacquires the same write exclusion", () => {
  const f = setup(); try {
    const t = f.assign("task"); f.bind(t.actor, "worker");
    const d = Object.values(f.get().dispatches).find(d => d.actor === t.actor)!;
    f.engine.transitionDispatch(f.id, d.id, "uncertain", "Unknown native outcome");
    assert.throws(() => f.engine.rework(f.id, "gm", "unsafe", t.id, "Repair"), /reconciled native/i);
    f.engine.transitionDispatch(f.id, d.id, "failed", "Verified native task terminated");
    f.assign("other");
    assert.throws(() => f.engine.rework(f.id, "gm", "overlap", t.id, "Repair"), /conflict/i);
  } finally { f.store.close(); }
});

test("results are observations, not repeated or pending assignment overwrites", () => {
  const f = setup(); try {
    const t = f.assign("task");
    const d = Object.values(f.get().dispatches).find(d => d.actor === t.actor)!;
    f.store.change(f.id, "observed-pending-session", w => { w!.actors[t.actor]!.sessionID = "worker"; return w!; });
    f.engine.result(f.id, "worker", "pending-observation", t.id, "Not admitted yet", []);
    assert.equal(f.get().assignments[t.id]!.state, "pending"); assert.equal(Object.values(f.get().lateReports!).length, 1);
    f.engine.bind(f.id, d.id, "worker"); f.engine.transitionDispatch(f.id, d.id, "started");
    f.engine.result(f.id, "worker", "first", t.id, "First authoritative report", []);
    f.engine.result(f.id, "worker", "second", t.id, "Do not overwrite", []);
    assert.equal(f.get().assignments[t.id]!.report, "First authoritative report"); assert.equal(Object.values(f.get().lateReports!).length, 2);
  } finally { f.store.close(); }
});

test("bounded corrections retain reported and accepted evidence consistently without rewriting observations", () => {
  const f = setup(); try {
    const reported = f.assign("reported", "worker", ["reported.ts"]); f.bind(reported.actor, "reporter");
    const reportedEvidence = f.pass("reporter", "reported-evidence"); f.engine.result(f.id, "reporter", "reported-result", reported.id, "Verified", [reportedEvidence]);
    const accepted = f.assign("accepted", "worker", ["accepted.ts"]); f.bind(accepted.actor, "accepted-worker");
    const acceptedEvidence = f.pass("accepted-worker", "accepted-evidence"); f.engine.result(f.id, "accepted-worker", "accepted-result", accepted.id, "Verified", [acceptedEvidence]); f.engine.acceptAssignment(f.id, "gm", "accept-task", accepted.id);
    const affected = f.assign("affected", "worker", ["affected.ts"]);
    const originals = [f.get().evidence[reportedEvidence]!, f.get().evidence[acceptedEvidence]!];
    f.engine.correct(f.id, "bounded", "human-2", "Only change the affected outcome", [affected.id]);
    for (const [index, t] of [reported, accepted].entries()) {
      const retained = f.get().evidence[f.get().assignments[t.id]!.evidence[0]!]!;
      assert.equal(retained.revision, 2); assert.equal(retained.retainedFrom, originals[index]!.id); assert.equal(retained.applicability!.assignment, t.id); assert.equal(retained.applicability!.source, "human-2"); assert.equal(retained.sequence, originals[index]!.sequence);
      assert.deepEqual(f.get().evidence[originals[index]!.id], originals[index]);
    }
    f.engine.acceptAssignment(f.id, "gm", "accept-retained-reported", reported.id);
    assert.equal(f.get().assignments[accepted.id]!.state, "accepted"); assert.equal(f.get().assignments[reported.id]!.state, "accepted");
    f.engine.plan(f.id, "gm", "plan-2", "plan", "corrected-plan", "Inspect corrected objective"); f.ready();
    const retained = f.get().assignments[accepted.id]!.evidence[0]!;
    assert.throws(() => f.engine.accept(f.id, "gm", "carried-integration", "final-v1", [retained], "Done"), /fresh original.*never carried/i);
    const integrated = f.pass("gm", "fresh-integrated"); f.engine.accept(f.id, "gm", "fresh-close", "final-v1", [integrated, retained], "Fresh integrated check with retained component evidence");
    assert.equal(f.get().state, "closed");
  } finally { f.store.close(); }
});

test("correction recursively invalidates dependency outcomes and does not retain orphaned descendants", () => {
  const f = setup(); try {
    const parent = f.assign("parent", "owner", ["src"]); f.bind(parent.actor, "owner");
    const child = f.assign("child", "worker", ["src/a.ts"], "owner"); f.bind(child.actor, "child");
    const proof = f.pass("child", "child-proof"); f.engine.result(f.id, "child", "child-report", child.id, "Verified", [proof]); f.engine.acceptAssignment(f.id, "owner", "child-accepted", child.id);
    f.engine.assign(f.id, "gm", "dependent", { role: "worker", objective: "Dependent outcome", boundaries: "Separate source", acceptance: "Verified", dependencies: [child.id], writes: ["dependent.ts"] });
    const dependent = Object.values(f.get().assignments).at(-1)!;
    f.engine.correct(f.id, "invalidate-owner", "human-2", "Change owner outcome", [parent.id]);
    for (const t of [parent, child, dependent]) { assert.equal(f.get().assignments[t.id]!.state, "stale"); assert.equal(f.get().assignments[t.id]!.revision, 1); }
    assert.equal(f.get().cancellations.child, "pending"); assert.equal(f.get().evidence[proof]!.revision, 1);
  } finally { f.store.close(); }
});

test("retention excludes a current orphan whose owner was already historical stale", () => {
  const f = setup(); try {
    const parent = f.assign("owner", "owner", ["src"]); f.bind(parent.actor, "owner");
    const child = f.assign("child", "worker", ["src/a.ts"], "owner");
    const changed = f.assign("separate", "worker", ["other.ts"]);
    f.store.change(f.id, "orphan-fixture", w => { w!.assignments[parent.id]!.state = "stale"; return w!; });
    f.engine.correct(f.id, "bounded", "human-2", "Change the separate outcome", [changed.id]);
    assert.equal(f.get().assignments[parent.id]!.revision, 1); assert.equal(f.get().assignments[child.id]!.state, "stale"); assert.equal(f.get().assignments[child.id]!.revision, 1);
  } finally { f.store.close(); }
});

test("closed evidence and accepted outcomes remain immutable while late reports stay separately useful", () => {
  const f = setup(); try {
    const t = f.assign("task"); f.bind(t.actor, "worker"); const proof = f.pass("worker", "proof");
    f.engine.result(f.id, "worker", "reported", t.id, "Accepted report", [proof]); f.engine.acceptAssignment(f.id, "gm", "accepted", t.id); f.ready();
    const integrated = f.pass("gm", "integrated"); f.engine.accept(f.id, "gm", "close", "final-v1", [integrated], "Done");
    const accepted = f.get().assignments[t.id]!; const observations = f.get().evidence;
    assert.throws(() => f.pass("worker", "forbidden-closed-proof"), /immutable/i);
    f.engine.result(f.id, "worker", "late", t.id, "Late failure observation preserved outside acceptance", []);
    assert.deepEqual(f.get().assignments[t.id], accepted); assert.deepEqual(f.get().evidence, observations);
    assert.equal(f.get().acceptedArtifact, "final-v1"); assert.equal(f.get().state, "closed"); assert.equal(Object.values(f.get().lateReports!)[0]!.report, "Late failure observation preserved outside acceptance");
  } finally { f.store.close(); }
});

test("fresh integrated evidence must follow the latest assignment acceptance and rework", () => {
  const f = setup(); try {
    const t = f.assign("task"); f.bind(t.actor, "worker"); const proof = f.pass("worker", "component");
    f.engine.result(f.id, "worker", "reported", t.id, "First result", [proof]);
    const beforeRework = f.pass("gm", "before-rework");
    f.engine.rework(f.id, "gm", "rework", t.id, "Recheck required behavior");
    const rechecked = f.pass("worker", "rechecked-after-rework");
    f.engine.result(f.id, "worker", "reworked", t.id, "Rechecked", [rechecked]);
    const beforeAccept = f.pass("gm", "before-accept"); f.engine.acceptAssignment(f.id, "gm", "accept-task", t.id); f.ready();
    for (const eid of [beforeRework, beforeAccept]) assert.throws(() => f.engine.accept(f.id, "gm", `stale:${eid}`, "final-v1", [eid], "Done"), /fresh original.*last assignment/i);
    const fresh = f.pass("gm", "after-accept"); f.engine.accept(f.id, "gm", "done", "final-v1", [fresh], "Fresh integrated validation"); assert.equal(f.get().state, "closed");
  } finally { f.store.close(); }
});

test("closure fences sending delivery and atomically reports cancellation of redundant pending inbound", () => {
  const f = setup(); try {
    const proof = f.pass("gm", "proof"); f.ready();
    const pending = Object.values(f.get().messages).find(m => m.kind === "missing-review")!;
    f.store.change(f.id, "sending", w => { w!.messages[pending.id]!.state = "sending"; return w!; });
    assert.throws(() => f.engine.accept(f.id, "gm", "unsafe", "final-v1", [proof], "Done"), /delivery remains sending/i);
    f.store.change(f.id, "reconciled", w => { w!.messages[pending.id]!.state = "delivered"; return w!; });
    f.engine.accept(f.id, "gm", "safe", "final-v1", [proof], "Done");
    const w = f.get(); assert.equal(Object.values(w.messages).filter(m => m.state === "pending").length, 1);
    const summary = JSON.parse(Object.values(w.messages).find(m => m.kind === "acceptance")!.text);
    assert.ok(summary.cancelledAtClose.length > 0); assert.ok(summary.cancelledAtClose.every((m: { reason: string }) => m.reason === "cancelled-at-close"));
  } finally { f.store.close(); }
});

test("closure cannot strand pending delivery to a confirmed cancellation target", () => {
  const f = setup(); try {
    const proof = f.pass("gm", "proof"); f.ready();
    f.store.change(f.id, "confirmed-cancel", w => { w!.cancellations.nenya = "confirmed"; return w!; });
    assert.throws(() => f.engine.accept(f.id, "gm", "unsafe", "final-v1", [proof], "Done"), /delivery targets a cancellation/i);
  } finally { f.store.close(); }
});

test("Stop and superseded callbacks preserve uncertain native creation and observed cancellation obligations", () => {
  const f = setup(); try {
    const t = f.assign("task"); const d = Object.values(f.get().dispatches).find(d => d.actor === t.actor)!;
    f.engine.transitionDispatch(f.id, d.id, "starting");
    f.store.change(f.id, "orphan-observed", w => { w!.dispatches[d.id]!.observedSessions = ["observed-orphan"]; w!.cancellations["already-confirmed"] = "confirmed"; return w!; });
    f.engine.stop(f.id, "stop"); assert.equal(f.get().dispatches[d.id]!.state, "uncertain"); assert.equal(f.get().cancellations["observed-orphan"], "pending");
    f.engine.transitionDispatch(f.id, d.id, "started"); assert.equal(f.get().dispatches[d.id]!.state, "uncertain");
    f.engine.transitionDispatch(f.id, d.id, "cancelled"); assert.equal(f.get().dispatches[d.id]!.state, "uncertain");
    f.engine.stop(f.id, "stop-again"); assert.equal(f.get().cancellations["already-confirmed"], "confirmed"); assert.equal(f.get().dispatches[d.id]!.state, "uncertain");
  } finally { f.store.close(); }
});

test("correction cannot turn a starting old-review creation into known cancellation", () => {
  const f = setup(); try {
    const d = Object.values(f.get().dispatches).find(d => d.actor === "nenya")!; f.engine.transitionDispatch(f.id, d.id, "starting");
    f.engine.correct(f.id, "correct", "human-2", "New objective"); assert.equal(f.get().dispatches[d.id]!.state, "uncertain");
    f.engine.plan(f.id, "gm", "new-plan", "plan", "new-plan", "New opportunities");
    assert.equal(Object.values(f.get().dispatches).filter(d => d.actor === "nenya").length, 1);
    assert.ok(Object.values(f.get().messages).some(m => m.to === "nenya" && m.kind === "review" && m.revision === 2));
  } finally { f.store.close(); }
});

test("explicit human resume recreates only a proven unstarted unbound Game Master", () => {
  const f = setup(false); try {
    const fresh = f.engine.start("other-root", "/fixture", { source: "human", text: "Goal", interpretation: "Goal", constraints: "", acceptance: "Pass" }, "other-start");
    f.engine.stop(fresh.id, "other-stop");
    assert.throws(() => f.engine.resume(fresh.id, "before-cancellation-confirmed"), /cancellation/i);
    f.store.change(fresh.id, "verified-human-session-interruption", w => { w!.cancellations["other-root"] = "confirmed"; return w!; });
    const resumed = f.engine.resume(fresh.id, "explicit-human-resume");
    assert.equal(resumed.state, "active"); assert.equal(Object.values(resumed.dispatches).filter(d => d.actor === "gm" && d.state === "pending").length, 1);
  } finally { f.store.close(); }
});

test("a concern author's self-response alone cannot commission a Wizard", () => {
  const f = setup(); try {
    f.bind("nenya", "nenya"); const r = Object.values(f.get().reviews).find(r => r.perspective === "nenya")!;
    f.engine.reviewResult(f.id, "nenya", "review", r.id, "Investigate this premise", { property: "correctness", claim: "Retry duplicates delivery", evidence: [], resolution: "Experiment", reopen: "New evidence" });
    const concern = Object.values(f.get().concerns)[0]!;
    f.engine.respond(f.id, "nenya", "self", concern.id, "I still believe my own claim", false);
    const wizard = { role: "wizard" as const, objective: "Investigate", boundaries: "Read only", acceptance: "Evidence", dependencies: [], writes: [], dispute: concern.id };
    assert.throws(() => f.engine.assign(f.id, "gm", "early-wizard", wizard), /direct response attempt/i);
    f.engine.respond(f.id, "gm", "actual-response", concern.id, "Here is the alternative evidence", false);
    f.engine.assign(f.id, "gm", "independent-wizard", wizard); assert.equal(Object.values(f.get().actors).filter(a => a.role === "wizard").length, 1);
  } finally { f.store.close(); }
});

test("disposition response clocks start at verified admission and unavailable notification is explicit", () => {
  const f = setup(); try {
    f.bind("nenya", "nenya"); const r = Object.values(f.get().reviews).find(r => r.perspective === "nenya")!;
    f.engine.reviewResult(f.id, "nenya", "review", r.id, "Tradeoff", { property: "simplicity", claim: "Complexity", evidence: [], resolution: "Explain", reopen: "New facts" });
    const c = Object.values(f.get().concerns)[0]!;
    f.engine.dispose(f.id, "gm", "dispose", c.id, "tradeoff", "Bounded complexity is necessary");
    assert.equal(f.get().concerns[c.id]!.responseDue, undefined); assert.equal(f.get().concerns[c.id]!.notificationDue, 110);
    f.tick(); f.engine.expire(f.id); assert.equal(f.get().concerns[c.id]!.missingReason, "notification-unconfirmed"); assert.equal(f.get().concerns[c.id]!.acknowledged, false);
    f.engine.markNotified(f.id, "late-verified-disposition", `proposal:${c.id}:${f.get().concerns[c.id]!.dispositionVersion}`); assert.equal(f.get().concerns[c.id]!.notifiedAt, 120); assert.equal(f.get().concerns[c.id]!.responseDue, 130); assert.equal(f.get().concerns[c.id]!.notificationDue, undefined);
    const integrated = f.pass("gm", "integrated"); f.ready();
    // ready advances time; expiry now explicitly records missing response, not agreement.
    assert.equal(f.get().concerns[c.id]!.missingReason, "response-missing"); assert.equal(f.get().concerns[c.id]!.acknowledged, false);
    f.engine.accept(f.id, "gm", "advisory-not-veto", "final-v1", [integrated], "Unacknowledged tradeoff reported explicitly"); assert.equal(f.get().state, "closed");
  } finally { f.store.close(); }
});

test("coordination notices never masquerade as verified author notification", () => {
  const f = setup(); try {
    f.bind("nenya", "nenya"); const r = Object.values(f.get().reviews).find(r => r.perspective === "nenya")!;
    f.engine.reviewResult(f.id, "nenya", "review", r.id, "Concern", { property: "simplicity", claim: "Complexity", evidence: [], resolution: "Explain", reopen: "New evidence" });
    const concern = Object.values(f.get().concerns)[0]!;
    f.engine.respond(f.id, "gm", "response", concern.id, "Direct response without disposition admission", false);
    f.engine.dispose(f.id, "gm", "dispose", concern.id, "tradeoff", "Necessary boundary");
    f.tick(); f.engine.expire(f.id);
    for (const m of Object.values(f.get().messages)) {
      if (["missing-review", "concern-window-ended", "concern-response", "review-result"].includes(m.kind)) assert.equal(m.reference, undefined, `${m.kind} must not notify the original author`);
      if (m.reference) f.engine.markNotified(f.id, `admitted:${m.id}`, m.reference);
    }
    // Only the actual disposition carries the exact proposal reference.
    const disposition = Object.values(f.get().messages).find(m => m.kind === "disposition")!;
    assert.equal(disposition.reference, `proposal:${concern.id}:${f.get().concerns[concern.id]!.dispositionVersion}`); assert.equal(disposition.to, "nenya");
    const expiredReview = Object.values(f.get().reviews).find(r => r.perspective === "vilya")!;
    assert.equal(expiredReview.state, "unavailable");
  } finally { f.store.close(); }
});

test("late notification gets a distinct expiry notice after the full response window", () => {
  const f = setup(); try {
    const r = Object.values(f.get().reviews)[0]!;
    f.tick(); f.engine.expire(f.id);
    const first = Object.values(f.get().messages).filter(m => m.kind === "missing-review" && m.text.includes(r.id)); assert.equal(first.length, 1);
    f.engine.markNotified(f.id, "late-admission", r.id); f.tick(); f.engine.expire(f.id);
    const both = Object.values(f.get().messages).filter(m => m.kind === "missing-review" && m.text.includes(r.id));
    assert.equal(both.length, 2); assert.notEqual(both[0]!.id, both[1]!.id); assert.match(both[0]!.text, /unavailable/); assert.match(both[1]!.text, /missing.*response-missing/);
  } finally { f.store.close(); }
});

test("correction and Stop preserve sending-delivery uncertainty until native reconciliation", () => {
  const f = setup(); try {
    f.engine.message(f.id, "gm", "message", "nenya", "A pending discussion");
    const m = Object.values(f.get().messages).at(-1)!;
    f.store.change(f.id, "delivery-claimed", w => { w!.messages[m.id]!.state = "sending"; return w!; });
    f.engine.correct(f.id, "correct", "human-2", "Changed objective"); assert.equal(f.get().messages[m.id]!.state, "sending");
    f.engine.stop(f.id, "stop"); assert.equal(f.get().messages[m.id]!.state, "sending");
    assert.match(f.get().messages[m.id]!.error!, /reconciliation/i);
  } finally { f.store.close(); }
});

test("a possibly admitted creation never returns to pending or known cancellation", () => {
  const f = setup(); try {
    const t = f.assign("task"); const d = Object.values(f.get().dispatches).find(d => d.actor === t.actor)!;
    f.engine.transitionDispatch(f.id, d.id, "starting");
    assert.throws(() => f.engine.transitionDispatch(f.id, d.id, "pending"), /cannot return to pending/i);
    f.engine.transitionDispatch(f.id, d.id, "cancelled"); assert.equal(f.get().dispatches[d.id]!.state, "uncertain");
    assert.throws(() => f.engine.bind(f.id, d.id, "late-child"), /reconcile native/i);
    assert.equal(f.get().actors[t.actor]!.sessionID, undefined);
  } finally { f.store.close(); }
});

test("completion without a native child identity is uncertain, not failed or replayable", () => {
  const f = setup(); try {
    const t = f.assign("task"); const d = Object.values(f.get().dispatches).find(d => d.actor === t.actor)!;
    f.engine.transitionDispatch(f.id, d.id, "starting"); f.engine.transitionDispatch(f.id, d.id, "started");
    assert.equal(f.get().dispatches[d.id]!.state, "uncertain"); assert.equal(f.get().assignments[t.id]!.state, "blocked");
    assert.throws(() => f.engine.transitionDispatch(f.id, d.id, "pending"), /cannot return to pending/i);
  } finally { f.store.close(); }
});

test("invalidated descendants with unconfirmed cancellation cannot use the delegation overlap exemption", () => {
  const f = setup(); try {
    const owner = f.assign("owner", "owner", ["src"]); f.bind(owner.actor, "owner");
    const child = f.assign("child", "worker", ["src/a.ts"], "owner"); f.bind(child.actor, "child");
    f.engine.result(f.id, "owner", "owner-report", owner.id, "Owner report awaiting child reconciliation", []);
    f.engine.correct(f.id, "child-correction", "human-2", "Change the delegated child outcome", [child.id]);
    assert.throws(() => f.engine.rework(f.id, "gm", "unsafe-parent-rework", owner.id, "Repair owner outcome"), /conflict/i);
    f.store.change(f.id, "child-termination-verified", w => { w!.cancellations.child = "confirmed"; return w!; });
    f.engine.rework(f.id, "gm", "safe-parent-rework", owner.id, "Repair after verified child termination"); assert.equal(f.get().assignments[owner.id]!.state, "running");
  } finally { f.store.close(); }
});

test("explicit rework rejects both old normal and carried evidence until a genuinely fresh observation", () => {
  for (const carry of [false, true]) {
    const f = setup(); try {
      const t = f.assign("task"); f.bind(t.actor, "worker"); const proof = f.pass("worker", "original-proof");
      f.engine.result(f.id, "worker", "original-report", t.id, "Original observed behavior", [proof]);
      if (carry) {
        const other = f.assign("other", "worker", ["other.ts"]);
        f.engine.correct(f.id, "bounded-correction", "human-2", "Only change the unrelated outcome", [other.id]);
      }
      const old = f.get().assignments[t.id]!.evidence[0]!;
      assert.equal(!!f.get().evidence[old]!.retainedFrom, carry);
      f.engine.rework(f.id, "gm", "rework", t.id, "Change and recheck the outcome");
      const barrier = f.get().assignments[t.id]!.reworkedAtSequence!;
      assert.ok(barrier >= f.get().evidence[old]!.sequence);
      f.engine.result(f.id, "worker", "reselect-old", t.id, "The old check cannot verify the reworked artifact", [old]);
      assert.throws(() => f.engine.acceptAssignment(f.id, "gm", "reject-reused-proof", t.id), /Invalid selected evidence/i);
      f.engine.rework(f.id, "gm", "request-fresh-proof", t.id, "Run the behavioral check on the changed artifact");
      const fresh = f.pass("worker", "genuinely-fresh-proof");
      f.engine.result(f.id, "worker", "fresh-report", t.id, "Fresh check after explicit rework", [fresh]);
      f.engine.acceptAssignment(f.id, "gm", "fresh-accept", t.id);
      assert.equal(f.get().assignments[t.id]!.state, "accepted"); assert.ok(f.get().evidence[fresh]!.sequence > f.get().assignments[t.id]!.reworkedAtSequence!);
      assert.equal(f.get().evidence[proof]!.revision, 1);
    } finally { f.store.close(); }
  }
});

test("defensive rework of a blocked outcome invalidates answered acceptance reviews and requires a fresh artifact key", () => {
  const f = setup(); try {
    const t = f.assign("task"); f.bind(t.actor, "worker"); const proof = f.pass("worker", "initial-proof");
    f.engine.result(f.id, "worker", "initial-report", t.id, "Reported outcome", [proof]);
    for (const p of ["nenya", "vilya", "narya"]) f.bind(p, p);
    f.engine.acceptAssignment(f.id, "gm", "accept-initial-outcome", t.id);
    f.engine.plan(f.id, "gm", "acceptance-v1", "acceptance", "final-v1", "Review the original accepted artifact");
    for (const r of Object.values(f.get().reviews)) f.engine.reviewResult(f.id, r.perspective, `answered:${r.id}`, r.id, "No material concern in the inspected artifact");
    assert.equal(Object.values(f.get().reviews).filter(r => r.milestone === "acceptance" && r.state === "answered").length, 3);
    // Fault-inject a valid blocked projection to exercise the defensive rework
    // invalidator. Normal admission cannot review an unaccepted outcome now.
    f.store.change(f.id, "blocked-projection-fault", w => { w!.assignments[t.id]!.state = "blocked"; w!.assignments[t.id]!.changedAtSequence = w!.sequence + 1; return w!; });
    f.engine.rework(f.id, "gm", "rework", t.id, "The blocked artifact needs another change");
    assert.equal(Object.values(f.get().reviews).filter(r => r.milestone === "acceptance" && r.state === "stale").length, 3);
    const freshProof = f.pass("worker", "post-rework-proof"); f.engine.result(f.id, "worker", "repaired-report", t.id, "Freshly checked repair", [freshProof]); f.engine.acceptAssignment(f.id, "gm", "accept-repair", t.id);
    const freshIntegratedOldKey = f.pass("gm", "fresh-integrated-old-key");
    assert.throws(() => f.engine.accept(f.id, "gm", "old-reviews", "final-v1", [freshIntegratedOldKey], "Fresh evidence cannot recycle old advice"), /review opportunity remains open/i);
    assert.throws(() => f.engine.plan(f.id, "gm", "reuse-old-key", "acceptance", "final-v1", "Retry with the old key"), /fresh artifact revision key/i);
    f.engine.plan(f.id, "gm", "acceptance-v2", "acceptance", "final-v2", "Inspect the changed artifact revision");
    for (const r of Object.values(f.get().reviews).filter(r => r.artifact === "final-v2")) f.engine.reviewResult(f.id, r.perspective, `fresh:${r.id}`, r.id, "Reviewed the new artifact");
    f.engine.evidence(f.id, "gm", "fresh-integrated-new-key", { artifact: "source", identity: "final-v2", method: "Fresh integrated behavioral check", result: "pass", behavior: "Changed artifact satisfies the contract", limits: "Unit fixture" });
    const integrated = Object.keys(f.get().evidence).at(-1)!; f.engine.accept(f.id, "gm", "new-reviews", "final-v2", [integrated], "Fresh checked artifact and fresh advisory opportunities");
    assert.equal(f.get().state, "closed"); assert.equal(f.get().acceptedArtifact, "final-v2");
  } finally { f.store.close(); }
});

test("stable native envelope IDs reject payload mutation but permit delivery state and error updates", () => {
  const f = setup(); try {
    f.engine.message(f.id, "gm", "initial-message", "nenya", "An immutable native payload");
    const m = Object.values(f.get().messages).at(-1)!; assert.match(m.contentHash, /^[a-f0-9]{64}$/);
    const edits = { id: "other-id", nativeID: "other-native-id", from: "ash", to: "vilya", kind: "other", text: "Changed content", revision: 2, generation: 1, reference: "new-reference" };
    for (const [field, value] of Object.entries(edits)) {
      assert.throws(() => f.store.change(f.id, `mutate:${field}`, w => { Object.assign(w!.messages[m.id]!, { [field]: value }); return w!; }), /Envelope content changed/i);
      assert.deepEqual(f.get().messages[m.id], m, `${field} mutation rolls back`);
    }
    f.store.change(f.id, "delivery-transition", w => { w!.messages[m.id]!.state = "delivered"; w!.messages[m.id]!.error = "Historical delivery diagnostic"; return w!; });
    assert.equal(f.get().messages[m.id]!.contentHash, m.contentHash); assert.equal(f.get().messages[m.id]!.state, "delivered");
    assert.throws(() => f.store.change(f.id, "missing-hash", w => { Reflect.deleteProperty(w!.messages[m.id]!, "contentHash"); return w!; }), /old development records are unsupported/i);
  } finally { f.store.close(); }
});

test("acceptance reviews require accepted outcomes and new assignments invalidate the previous artifact's advice", () => {
  const f = setup(); try {
    const t = f.assign("first"); f.bind(t.actor, "first-worker"); const proof = f.pass("first-worker", "first-proof");
    f.engine.result(f.id, "first-worker", "first-report", t.id, "Reported is not yet accepted", [proof]);
    assert.throws(() => f.engine.plan(f.id, "gm", "too-early", "acceptance", "final-v1", "Inspect"), /rings.accept_assignment.*Reported is not accepted/i);
    f.engine.acceptAssignment(f.id, "gm", "accept-first", t.id);
    for (const p of ["nenya", "vilya", "narya"]) f.bind(p, p);
    f.engine.plan(f.id, "gm", "review-first", "acceptance", "final-v1", "Inspect the accepted outcome");
    for (const r of Object.values(f.get().reviews)) f.engine.reviewResult(f.id, r.perspective, `initial:${r.id}`, r.id, "Reviewed this artifact");
    assert.throws(() => f.engine.rework(f.id, "gm", "accepted-rework", t.id, "Cannot restart accepted work"), /reported or blocked/i);
    const next = f.assign("new-outcome", "worker", ["other.ts"]); f.bind(next.actor, "next-worker");
    assert.equal(Object.values(f.get().reviews).filter(r => r.milestone === "acceptance" && r.state === "stale").length, 3);
    const nextProof = f.pass("next-worker", "next-proof"); f.engine.result(f.id, "next-worker", "next-report", next.id, "New outcome checked", [nextProof]); f.engine.acceptAssignment(f.id, "gm", "accept-next", next.id);
    const integrated = f.pass("gm", "new-integration-old-key");
    assert.throws(() => f.engine.accept(f.id, "gm", "reuse-old-advice", "final-v1", [integrated], "Fresh evidence cannot revive stale advice"), /review opportunity remains open/i);
    assert.throws(() => f.engine.plan(f.id, "gm", "reuse-old-key", "acceptance", "final-v1", "Review again"), /fresh artifact revision key/i);
    f.engine.plan(f.id, "gm", "new-key", "acceptance", "final-v2", "Inspect the new integrated artifact");
    for (const r of Object.values(f.get().reviews).filter(r => r.artifact === "final-v2")) f.engine.reviewResult(f.id, r.perspective, `new:${r.id}`, r.id, "New artifact reviewed");
    f.engine.evidence(f.id, "gm", "new-key-integration", { artifact: "source", identity: "final-v2", method: "New integrated behavioral check", result: "pass", behavior: "All accepted outcomes work together", limits: "Unit fixture" });
    f.engine.accept(f.id, "gm", "close-new-key", "final-v2", [Object.keys(f.get().evidence).at(-1)!], "Fresh integrated evidence and fresh Three opportunities"); assert.equal(f.get().state, "closed");
  } finally { f.store.close(); }
});

test("an explicit material-change milestone invalidates acceptance advice without granting a reviewer veto", () => {
  const f = setup(); try {
    for (const p of ["nenya", "vilya", "narya"]) f.bind(p, p);
    f.engine.plan(f.id, "gm", "acceptance-v1", "acceptance", "final-v1", "Inspect original integration");
    for (const r of Object.values(f.get().reviews)) f.engine.reviewResult(f.id, r.perspective, `initial:${r.id}`, r.id, "No concern");
    f.engine.plan(f.id, "gm", "material-change", "change", "change-v2", "A material implementation boundary changed");
    assert.equal(Object.values(f.get().reviews).filter(r => r.milestone === "acceptance" && r.state === "stale").length, 3);
    for (const r of Object.values(f.get().reviews).filter(r => r.milestone === "change")) f.engine.reviewResult(f.id, r.perspective, `change:${r.id}`, r.id, "Changed boundary reviewed");
    const freshOldKey = f.pass("gm", "fresh-old-key");
    assert.throws(() => f.engine.accept(f.id, "gm", "stale-opportunities", "final-v1", [freshOldKey], "Old advice is stale"), /review opportunity remains open/i);
    assert.throws(() => f.engine.plan(f.id, "gm", "old-key", "acceptance", "final-v1", "Try old key"), /fresh artifact revision key/i);
    f.engine.plan(f.id, "gm", "fresh-key", "acceptance", "final-v2", "Inspect materially changed integration");
    f.tick(); f.engine.expire(f.id);
    f.engine.evidence(f.id, "gm", "fresh-integration-v2", { artifact: "source", identity: "final-v2", method: "Fresh integrated behavior check", result: "pass", behavior: "Changed implementation satisfies the objective", limits: "Bounded unavailable acceptance participation is reported, not approval" });
    f.engine.accept(f.id, "gm", "advisory-close", "final-v2", [Object.keys(f.get().evidence).at(-1)!], "Fresh opportunities, explicitly unavailable responses, no veto"); assert.equal(f.get().state, "closed");
  } finally { f.store.close(); }
});

test("Darwin/Windows declarations reject case and canonical-Unicode aliases while preserving spelling", { skip: !["darwin", "win32"].includes(process.platform) }, () => {
  for (const [first, second] of [["SRC/Invoice.mjs", "src/invoice.mjs"], ["src/Caf\u00e9.mjs", "src/Cafe\u0301.mjs"]]) {
    const f = setup(); try {
      const t = f.assign("first", "worker", [first!]);
      assert.deepEqual(f.get().assignments[t.id]!.writes, [first]);
      assert.throws(() => f.assign("alias", "worker", [second!]), /conflict/i);
    } finally { f.store.close(); }
  }
  const f = setup(); try {
    const owner = f.assign("owner", "owner", ["SRC/Caf\u00e9"]); f.bind(owner.actor, "owner");
    const child = f.assign("child", "worker", ["src/Cafe\u0301/Invoice.mjs"], "owner");
    assert.deepEqual(f.get().assignments[child.id]!.writes, ["src/Cafe\u0301/Invoice.mjs"]);
    f.bind(child.actor, "child"); f.engine.result(f.id, "child", "child-report", child.id, "Reported", []);
    assert.throws(() => f.assign("sibling", "worker", ["SRC/CAF\u00c9/invoice.mjs"], "owner"), /conflict/i);
    f.engine.rework(f.id, "owner", "rework-alias", child.id, "Repair");
    assert.equal(f.get().assignments[child.id]!.state, "running");
  } finally { f.store.close(); }
});

test("Linux declared paths retain exact case and canonical-Unicode distinctions", { skip: process.platform !== "linux" }, () => {
  const f = setup(); try {
    for (const [op, path] of [["upper", "SRC/Invoice.mjs"], ["lower", "src/invoice.mjs"], ["composed", "src/Caf\u00e9.mjs"], ["decomposed", "src/Cafe\u0301.mjs"]]) f.assign(op!, "worker", [path!]);
    assert.equal(Object.keys(f.get().assignments).length, 4);
  } finally { f.store.close(); }
});
