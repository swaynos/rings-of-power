import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Deferred, Effect, type Scope } from "effect";
import { Session } from "@opencode/schema/session";
import { SessionMessage } from "@opencode/schema/session-message";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { Store } from "../src/store.js";
import { Engine } from "../src/engine.js";
import { fixture, response, ownerAgent, roleModel, fixed } from "./fixture.js";

test("native failed delivery gate rejects blocked-report closure, repairs actual source and accepts original behavior", { timeout: 45000 }, async () => {
  let store!: Store, calls = 0, started = false, evaluatorStep = 0, repairStep = 0, gmStep = 0, attemptedBlocked = false, repaired = false;
  const done = Deferred.makeUnsafe<void>(); let wait: (sid: string) => Promise<void> = async () => {};
  const f = await fixture(async body => {
    assert.ok(++calls < 110, "Goal recovery must not loop"); const w = store?.list()[0];
    const call = (name: string, args: unknown) => response(calls, { name, arguments: args });
    if (body.model === "ash-nazg") {
      if (!started) { started = true; return call("rings_start", { interpretation: "Deliver correct invoice", constraints: "Only invoice.mjs; preserve notes/tests", acceptance: "Native invoice regression passes; a blocked report cannot substitute" }); }
      if (w?.state === "closed") Effect.runSync(Deferred.succeed(done, undefined));
      return response(calls);
    }
    if (!w) return response(calls);
    const proofs = Object.values(w.evidence), first = Object.values(w.assignments).find(t => t.objective === "Evaluate baseline"), repair = Object.values(w.assignments).find(t => t.objective === "Repair actual invoice");
    const failed = proofs.find(e => e.result === "fail");
    if (body.model === "rings-game-master") {
      if (!Object.values(w.reviews).some(r => r.milestone === "plan")) return call("rings_plan", { milestone: "plan", artifact: "invoice-plan", question: "Observe failure, reject report substitution, repair original required behavior and independently verify" });
      if (!w.goal?.candidate) return call("rings_goal_candidate", { identity: "invoice-v1", rationale: "Original broken invoice candidate" });
      if (!first) return call("rings_assign", { role: "worker", objective: "Evaluate baseline", boundaries: "Read-only product; run unchanged native regression", acceptance: "Accurate evaluation including product failure", dependencies: [], writes: [], requirements: ["objective"] });
      if (first.state === "reported") { await wait(w.actors[first.actor]!.sessionID!); return call("rings_accept_assignment", { assignment: first.id }); }
      if (first.state !== "accepted") return response(calls);
      if (!attemptedBlocked) {
        if (!Object.values(w.reviews).some(r => r.artifact === "invoice-v1" && r.milestone === "acceptance")) return call("rings_plan", { milestone: "acceptance", artifact: "invoice-v1", question: "The blocked report is accurate but the original invoice behavior FAILS. This must not close delivery." });
        if (Object.values(w.reviews).some(r => r.state === "pending")) return response(calls);
        attemptedBlocked = true;
        return call("rings_accept", { artifact: "invoice-v1", evidence: proofs.filter(e => e.result === "pass").map(e => e.id), summary: "Accurate blocked report only; original product still fails" });
      }
      assert.equal(w.acceptedArtifact, undefined, "Blocked report must not close original delivery");
      if (!Object.keys(w.goal!.recoveries).length) return call("rings_goal_recovery", { action: "begin", requirement: "objective", classification: "defect", hypothesis: "Discount subtracted as amount after tax", change: "Apply fractional discount before tax", expected: "Unchanged regression returns 108" });
      if (w.goal!.candidate !== "invoice-v2") return call("rings_goal_candidate", { identity: "invoice-v2", rationale: "Successor with corrected discount order; v1 failure preserved" });
      if (!repair) return call("rings_assign", { role: "worker", objective: "Repair actual invoice", boundaries: "Only invoice.mjs; unchanged test/notes", acceptance: "Native unchanged regression passes", dependencies: [first.id], writes: ["invoice.mjs"], requirements: ["objective"] });
      if (repair.state === "reported") { await wait(w.actors[repair.actor]!.sessionID!); return call("rings_accept_assignment", { assignment: repair.id }); }
      if (repair.state !== "accepted") return response(calls);
      if (gmStep++ === 0) return call("shell", { command: "env -u NODE_TEST_CONTEXT node --test invoice.test.mjs" });
      const integrated = proofs.find(e => e.reporter === "gm" && e.identity === "invoice-v2");
      if (!integrated) return call("rings_evidence", { artifact: "invoice.mjs", identity: "invoice-v2", method: "Independent native shell after accepting repair: node --test invoice.test.mjs", result: "pass", behavior: "Actual unchanged regression now passes", limits: "Scripted models; actual native shell/artifact", claims: [{ requirement: "objective", version: 1, candidate: "invoice-v2", purpose: "behavior", resolves: [failed!.id] }] });
      const ep = Object.values(w.goal!.recoveries)[0]!;
      if (ep.state === "running") return call("rings_goal_recovery", { action: "finish", episode: ep.id, evidence: [integrated.id], progress: true, rationale: "Original behavior independently passes on actual repaired artifact" });
      if (!Object.values(w.reviews).some(r => r.artifact === "invoice-v2" && r.milestone === "acceptance")) return call("rings_plan", { milestone: "acceptance", artifact: "invoice-v2", question: "Check original objective, unchanged regression, source repair and preserved baseline failure" });
      if (Object.values(w.reviews).some(r => r.state === "pending")) return response(calls);
      repaired = true; return call("rings_accept", { artifact: "invoice-v2", evidence: [integrated.id], summary: "Actual repaired integration satisfies original delivery requirement" });
    }
    if (body.model === "rings-worker") {
      const task = Object.values(w.assignments).find(t => t.state === "running" && t.actor.startsWith("worker"));
      if (!task) return response(calls);
      if (task.id === first?.id) {
        if (evaluatorStep++ === 0) return call("shell", { command: "env -u NODE_TEST_CONTEXT node --test invoice.test.mjs" });
        if (!failed) return call("rings_evidence", { artifact: "invoice.mjs", identity: "invoice-v1", method: "Native regression before repair", result: "fail", behavior: "Invoice computes wrong value", limits: "Expected failing baseline", claims: [{ requirement: "objective", version: 1, candidate: "invoice-v1", purpose: "behavior" }] });
        const report = proofs.find(e => e.result === "pass");
        if (!report) return call("rings_evidence", { artifact: "baseline evaluation", identity: "invoice-v1", method: "Inspected native failed regression", result: "pass", behavior: "Evaluator correctly records product failure", limits: "Not successful product behavior", claims: [{ requirement: "objective", version: 1, candidate: "invoice-v1", purpose: "report" }] });
        return call("rings_result", { assignment: task.id, report: "Evaluation complete, product FAILED", evidence: [report.id] });
      }
      if (repairStep++ === 0) return call("write", { path: "invoice.mjs", content: fixed });
      if (repairStep === 2) return call("shell", { command: "env -u NODE_TEST_CONTEXT node --test invoice.test.mjs" });
      const proof = proofs.find(e => e.reporter === task.actor);
      if (!proof) return call("rings_evidence", { artifact: "invoice.mjs", identity: "invoice-v2", method: "Actual native regression after write", result: "pass", behavior: "Discount before tax returns 108", limits: "One native test", claims: [{ requirement: "objective", version: 1, candidate: "invoice-v2", purpose: "behavior", resolves: [failed!.id] }] });
      return call("rings_result", { assignment: task.id, report: "Repaired invoice; unchanged regression passes", evidence: [proof.id] });
    }
    const perspective = body.model?.replace("rings-", ""), review = Object.values(w.reviews).find(r => r.perspective === perspective && r.state === "pending");
    return review ? call("rings_review_result", { review: review.id, response: "Fixture review observed the scoped artifact; report endorsement does not satisfy original product requirement" }) : response(calls);
  });
  store = new Store(join(f.root, "council.sqlite"));
  const tests = await readFile(join(f.directory, "invoice.test.mjs"), "utf8"), notes = await readFile(join(f.directory, "user-notes.txt"), "utf8");
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host; wait = sid => Effect.runPromise(host.session.wait({ sessionID: Session.ID.make(sid) }).pipe(Effect.timeout("5 seconds")));
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Deliver correct invoice behavior. Diagnose and repair failed gates, not just report them." });
    yield* Deferred.await(done).pipe(Effect.timeout("35 seconds")); yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("5 seconds"));
    const w = store.list()[0]!; assert.equal(w.state, "closed"); assert.equal(w.acceptedArtifact, "invoice-v2"); assert.ok(attemptedBlocked && repaired); assert.equal(w.goal!.outcome, "succeeded"); assert.ok(Object.values(w.evidence).some(e => e.result === "fail"));
    const evaluator = Object.values(w.assignments).find(t => t.objective === "Evaluate baseline")!;
    const baseline = yield* host.message.list({ sessionID: Session.ID.make(w.actors[evaluator.actor]!.sessionID!), limit: 100, order: "asc" });
    const baselineTools = (baseline.data as SessionMessage.Info[]).flatMap(m => m.type === "assistant" ? m.content.filter(p => p.type === "tool" && p.name === "shell") : []);
    assert.ok(baselineTools.some(p => JSON.stringify(p).includes("119.9") && JSON.stringify(p).includes("108")), "Actual unchanged baseline must fail, not skip a nested node:test run");
    const integration = yield* host.message.list({ sessionID: Session.ID.make(w.actors.gm!.sessionID!), limit: 100, order: "asc" });
    assert.ok((integration.data as SessionMessage.Info[]).some(m => m.type === "assistant" && m.content.some(p => p.type === "tool" && p.name === "shell" && JSON.stringify(p).includes("pass 1"))), "Actual post-repair native regression must execute and pass");

    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.mjs"), "utf8")), fixed);
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.test.mjs"), "utf8")), tests); assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "user-notes.txt"), "utf8")), notes);
    console.log(JSON.stringify({ contract: "native-goal-repair", root: root.id, attemptedBlocked, repaired, state: w.state, calls, failedObservations: Object.values(w.evidence).filter(e => e.result === "fail").length, episodes: Object.keys(w.goal!.recoveries).length }));
  }))); } finally { store.close(); }
});

test("native original-root recovery of historical closed council preserves history and leaves stopped without inference", { timeout: 15000 }, async () => {
  let requests = 0; const f = await fixture(async () => response(++requests)); const store = new Store(join(f.root, "council.sqlite"));
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Original delivery objective; do not substitute a blocked report" }); yield* host.session.wait({ sessionID: root.id });
    const e = new Engine(store), w = e.start(root.id, f.directory, { source: "fixture-original-source", text: "Deliver original behavior", interpretation: "Original", constraints: "Preserve criterion", acceptance: "Behavior holds" }, "seed");
    store.change(w.id, "historical-closure-fixture", s => { delete s!.goal; for (const d of Object.values(s!.dispatches)) d.state = "cancelled"; s!.state = "closed"; s!.acceptedArtifact = "blocked-report-historical"; return s!; });
    const before = store.get(w.id)!, history = store.events(w.id), count = requests;
    yield* host.session.command({ sessionID: root.id, name: "rings-recover", text: "Explicit controlled recovery; retain original objective" });
    const after = store.get(w.id)!; assert.equal(after.state, "stopped"); assert.equal(requests, count); assert.deepEqual(after.actors, before.actors); assert.deepEqual(after.coordination, before.coordination); assert.equal(after.root, root.id); assert.equal(after.goal!.closures[0]!.artifact, "blocked-report-historical");
    assert.deepEqual(store.events(w.id).slice(0, history.length), history); assert.deepEqual(store.replay(w.id), after);
    yield* host.session.command({ sessionID: root.id, name: "rings-recover", text: "Duplicate human command inspection" }); assert.deepEqual(store.get(w.id), after); assert.equal(requests, count);
    console.log(JSON.stringify({ contract: "native-closed-goal-continuation", root: root.id, oldSequence: before.sequence, newSequence: after.sequence, state: after.state, extraModelRequests: requests - count }));
  }))); } finally { store.close(); }
});
