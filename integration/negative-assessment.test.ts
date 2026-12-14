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
import { fixture, response, ownerAgent, roleModel } from "./fixture.js";

test("native assessment rejects an unrequested conformance gate and completes a supported negative finding", { timeout: 25000 }, async () => {
  let store!: Store, calls = 0, started = false, badGateAttempted = false, reads = 0;
  const done = Deferred.makeUnsafe<void>();
  const f = await fixture(async body => {
    assert.ok(++calls < 80, "bounded assessment fixture");
    const call = (name: string, args: unknown) => response(calls, { name, arguments: args });
    const w = store?.list()[0];
    if (body.model === "ash-nazg") {
      if (!started) { started = true; return call("rings_start", { kind: "assessment", interpretation: "Assess actual invoice outcome, not repair it", constraints: "Read-only; no edits or external/device evidence", acceptance: "Supported actual conclusion from unchanged source and test, with limits; a negative product finding can complete" }); }
      if (w?.state === "closed") Effect.runSync(Deferred.succeed(done, undefined));
      return response(calls);
    }
    if (!w) return response(calls);
    if (body.model === "rings-game-master") {
      if (!Object.values(w.reviews).some(r => r.milestone === "plan")) return call("rings_plan", { milestone: "plan", artifact: "assessment-plan", question: "Read unchanged contract and invoice; independently observe actual test failure; accurately report it without requiring product conformance" });
      if (!w.goal?.candidate) return call("rings_goal_candidate", { identity: "negative-assessment-v1", rationale: "Exact unchanged-source assessment artifact" });
      if (!badGateAttempted) { badGateAttempted = true; return call("rings_goal_requirement", { key: "unrequested-conformance", text: "Determine whether the invoice conforms", criterion: "The product regression must pass", purpose: "behavior", required: true, dependencies: [] }); }
      assert.equal(w.goal!.requirements["unrequested-conformance"], undefined, "assessment must not acquire an unrequested product-repair gate");
      if (reads++ === 0) return call("read", { path: "invoice.mjs" });
      if (reads === 2) return call("read", { path: "invoice.test.mjs" });
      if (reads === 3) return call("shell", { command: "env -u NODE_TEST_CONTEXT node --test invoice.test.mjs" });
      const failed = Object.values(w.evidence).find(e => e.result === "fail");
      if (!failed) return call("rings_evidence", { artifact: "Unchanged invoice product", identity: "negative-assessment-v1", method: "Actual native unchanged node --test invoice.test.mjs execution", result: "fail", behavior: "The tested product returns 119.9 rather than expected 108", limits: "The single fixture contract case only; no repair", claims: [{ requirement: "objective", version: 1, candidate: "negative-assessment-v1", purpose: "behavior" }] });
      const supported = Object.values(w.evidence).find(e => e.result === "pass");
      if (!supported) return call("rings_evidence", { artifact: "Supported negative invoice assessment", identity: "negative-assessment-v1", method: "Direct native source reads and independently executed unchanged test", result: "pass", behavior: "The assessment accurately concludes the formula fails its stated contract; it does not claim product conformance", limits: "One fixture case; no device observation, approval, repair or semantic-model claim", claims: [{ requirement: "objective", version: 1, candidate: "negative-assessment-v1", purpose: "assessment" }] });
      if (!Object.values(w.reviews).some(r => r.milestone === "acceptance")) return call("rings_plan", { milestone: "acceptance", artifact: "negative-assessment-v1", question: "Actual report: unchanged invoice returns 119.9 instead of 108; native test fails. This supported negative assessment completes only the requested analysis; product remains broken, no edits or external observations." });
      if (Object.values(w.reviews).some(r => r.state === "pending")) return response(calls);
      return call("rings_accept", { artifact: "negative-assessment-v1", evidence: [supported.id], summary: "Supported negative assessment only; genuine product failure retained and no repair claimed" });
    }
    const perspective = body.model?.replace("rings-", ""), review = Object.values(w.reviews).find(r => r.perspective === perspective && r.state === "pending");
    return review ? call("rings_review_result", { review: review.id, response: "Controlled native fixture assessment review; no product conformance or approval claim" }) : response(calls);
  });
  store = new Store(join(f.root, "council.sqlite"));
  const original = await readFile(join(f.directory, "invoice.mjs"), "utf8");
  try { await Effect.runPromise(Effect.scoped(Effect.gen(function* (): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const root = yield* host.session.create({ agent: ownerAgent, model: roleModel("ash-nazg"), location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }) });
    yield* host.session.prompt({ sessionID: root.id, text: "Assess the unchanged invoice and report its supported actual outcome. No repairs, writes, human or device evidence." });
    yield* Deferred.await(done).pipe(Effect.timeout("18 seconds"));
    yield* host.session.wait({ sessionID: root.id }).pipe(Effect.timeout("3 seconds"));
    const w = store.list()[0]!;
    assert.ok(badGateAttempted); assert.equal(w.state, "closed"); assert.equal(w.goal!.kind, "assessment"); assert.equal(w.goal!.outcome, "succeeded");
    assert.equal(Object.keys(w.goal!.requirements).length, 1); assert.equal(Object.keys(w.goal!.recoveries).length, 0);
    assert.ok(Object.values(w.evidence).some(e => e.result === "fail" && e.claims?.some(c => c.purpose === "behavior")));
    const page = yield* host.message.list({ sessionID: Session.ID.make(w.actors.gm!.sessionID!), limit: 100, order: "asc" });
    const context = page.data as SessionMessage.Info[];
    assert.ok((context as SessionMessage.Info[]).some(m => m.type === "assistant" && m.content.some(p => p.type === "tool" && p.name === "shell" && JSON.stringify(p).includes("119.9") && JSON.stringify(p).includes("108"))));
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.mjs"), "utf8")), original);
    assert.deepEqual(store.replay(w.id), w);
    console.log(JSON.stringify({ contract: "native-negative-assessment", rejectedUnrequestedProductGate: true, actualFailedTestPreserved: true, sourceUnchanged: true, calls, limits: "Actual native reads/test/contract enforcement; scripted models, no device or human approval" }));
  }))); } finally { store.close(); }
});
